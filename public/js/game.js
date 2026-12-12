// 클라이언트 게임 진행 총괄
"use strict";

// home.ejs의 body 데이터 속성에서 로그인 계정 정보 참조
const account = document.body.dataset;

// 화면 일시정지와 열린 팝업 복원 상태, 최신 정지 요청 번호 관리
let screenPaused = false,
  suspendedDialog = null,
  pauseRevision = 0;

// 게임 상태
const state = {
  page: "menu",
  slots: Array(publicConfig.slots).fill(null),
  archive: [],
  representative: null, // 대표 작품 ID
  seconds: publicConfig.roundSeconds,
  paused: false,
  started: false,
  ended: false,
  money: publicConfig.startMoney,
  warningShown: false, // 마감 경고 표시
};

let changingDay = false;
const store = createGameStore(); // API 통신 객체
const street = createStreet(
  $("road"),
  document.querySelector(".painter .sprite"),
  publicConfig.npc,
  observe,
  (id) => activeOffers.get(id)?.offer,
); // NPC, 거리 애니메이션 관리 객체

document.querySelectorAll(".slot").forEach((slot, index) => {
  slot.style.left = slotCenters[index] + "%";
});

let lastTick = performance.now();
let readingPaused = false;

// 게임 진행 여부
function inRound() {
  return state.page === "game" && state.started && !state.ended;
}

// 조작 가능 여부
function canWork() {
  return (
    inRound() &&
    !state.paused &&
    !document.hidden &&
    state.seconds > (performance.now() - lastTick) / 1000
  );
}

// 작업실에서 완성한 그림을 전시 화면으로 전달
const drawing = createPaintingStudio({
  canWork,
  confirmClear: (clearPainting) => {
    const area = $("studioConfirm");
    area.replaceChildren(
      el("p", "지금 그린 내용을 모두 지울까요?"),
      smallActions(
        btn("취소", () => area.replaceChildren()),
        btn(
          "전체 지우기 확인",
          () => {
            area.replaceChildren();
            clearPainting();
          },
          "danger-action",
        ),
      ),
    );
  },
  onExhibit: prepareExhibition,
  closingSoon: () =>
    inRound() && state.seconds <= publicConfig.closingWarningSeconds,
});

// 현재 페이지를 제외한 나머지 화면을 숨기고 닉네임 표시
function page(id) {
  state.page = id;
  document
    .querySelectorAll(".page")
    .forEach((p) => p.classList.toggle("hidden", p.id !== id));
  $("userLabel").textContent = account.nickname;
}

// 진행 중 페이지를 떠날 때 브라우저의 종료 확인 요청
function warnOnLeave(event) {
  event.preventDefault();
  event.returnValue = "";
}

document.querySelector(".brand").onclick = (event) => {
  event.preventDefault();
  if (inRound()) {
    $("exit").click();
  }
};

// 지역 ID에 해당하는 표시 이름 조회
function regionName(id) {
  return gameRules.regions.find((r) => r.id === id)?.name || "골목";
}

// 서버의 영업 기록으로 화면과 남은 시간 복원
async function start(mode = "new") {
  if (changingDay) return;
  changingDay = true;

  try {
    const r = await store.begin(mode);
    close();
    state.slots = Array(publicConfig.slots).fill(null);

    // 이전 결산에서 남은 전시 작품을 지정된 슬롯에 복원
    for (const painting of r.art) {
      if (painting.status === "exhibited") {
        state.slots[painting.slot] = painting;
      }
    }

    // 서버 상태 복원
    Object.assign(state, {
      gameId: r.gameId,
      jobs: r.jobs,
      pendingBrief: r.pendingBrief,
      briefRetries: 0,
      retryTimes: [
        25 + Math.floor(Math.random() * 46),
        90 + Math.floor(Math.random() * 61),
      ],
      venues: r.venues,
      token: r.token,
      money: r.money,
      reputation: r.reputation,
      day: r.day,
      region: r.region,
      rent: r.rent,
      started: true,
      ended: false,
      paused: false,
      warningShown: false,
      seconds: r.seconds,
    });

    // 새 라운드의 시간 측정 기준 갱신
    lastTick = performance.now();
    lastStreetFrame = null;

    clearOffer();
    window.addEventListener("beforeunload", warnOnLeave);

    showGameNotice();
    mailBadge(state.venues);
    setStreetBackground(r.region);
    street.reset(r.visits);

    page("game");
    drawing.reset();
    renderSlots();
    renderClock();
    syncPause();

    // 전날 결산에서 받은 미확인 입점 초대장 안내
    const invitations = r.venues.letters.filter(
      (letter) => !letter.read && letter.day === r.day - 1,
    );

    if (invitations.length) {
      showGameNotice(
        "입점 초대장이 도착했어요",
        invitations.map((letter) => regionName(letter.region)).join(" · "),
        "invitation",
      );
    }

    scheduleMail(r.jobs);
  } catch (e) {
    showError(e, () => start(mode));
  } finally {
    changingDay = false;
  }
}

// 현재 라운드 화면, 타이머 관련 상태, 제안과 그림판을 초기화하고 메뉴 복귀
function leaveRound() {
  showGameNotice();

  window.removeEventListener("beforeunload", warnOnLeave);
  state.started = false;
  state.ended = false;
  state.token = null;

  readingPaused = false;
  screenPaused = false;
  suspendedDialog = null;
  pauseRevision++;

  syncPause();
  clearOffer();
  drawing.close();
  drawing.reset();
  close();
  page("menu");
}

// 서버의 임시 영업 데이터를 포기한 뒤 화면 초기화
async function abandon() {
  try {
    await store.abandon();
    leaveRound();
  } catch (e) {
    showError(e, abandon);
  }
}

// 서버에서 받은 개인 보관함과 대표작 정보를 클라이언트 상태에 저장
function remember(info) {
  state.archive = info.archive;
  state.representative = info.representativeId;
}

page("menu");
$("logout").onclick = () => (inRound() ? confirmDeparture(true) : logout());

// 세션 종료 후 로그인 화면으로 이동
async function logout() {
  if (inRound()) {
    try {
      await store.abandon();
    } catch (e) {
      showError(e, logout);
      return;
    }
  }

  leaveRound();
  const form = document.createElement("form");

  form.method = "POST";
  form.action = "/logout";
  document.body.append(form);
  form.submit();
}

// 메뉴 버튼의 data-menu 값으로 실행할 기능 연결
const menuActions = { start: startMenu, help: () => help(), ranking, settings };

for (const button of document.querySelectorAll("[data-menu]")) {
  button.onclick = menuActions[button.dataset.menu];
}

// 일시정지 상태를 화면과 조작 버튼에 반영
function syncPause() {
  $("game").classList.toggle("paused", state.paused);
  const dimmed = inRound() && screenPaused;

  $("pauseShade").hidden = !dimmed;
  $("game").classList.toggle("screen-paused", dimmed);
  const pause = $("pause"),
    label = dimmed ? "재개" : "일시정지";

  pause.setAttribute("aria-label", label);
  pause.setAttribute("aria-pressed", String(dimmed));
  pause.title = label;
  pause.disabled = state.ended;

  for (const id of ["draw", "helpGame", "mailbox", "exit"])
    $(id).disabled = state.paused || state.ended;

  for (const selector of [".street", "#streetOffer", "body > header"])
    document.querySelector(selector).inert = dimmed;

  if (dimmed) pause.focus({ preventScroll: true });

  drawing.syncActivity();
}

// 남은 시간을 시계 바늘 각도로 변환하고 자산, 일차, 명성, 지역 갱신
function renderClock() {
  setStreetTime(state.seconds, publicConfig.roundSeconds);
  $("roundClock").setAttribute(
    "aria-label",
    state.seconds <= publicConfig.closingWarningSeconds
      ? "마감 시간이 다가옵니다"
      : "영업 중",
  );
  $("hudNickname").textContent = account.nickname;
  const angle = 360 * (1 - state.seconds / publicConfig.roundSeconds);

  $("hand").setAttribute("transform", "rotate(" + angle + " 30 30)");
  $("money").textContent = state.money + " G";
  $("day").textContent = String(state.day || 1).padStart(2, "0");
  $("rep").textContent = state.reputation || 0;
  $("region").textContent = regionName(state.region || "alley");
  $("region").title = "오늘 자릿세 " + (state.rent || 50) + " G";
}

// 영업 시간에 맞춰 편지·거래·마감 처리
function tick() {
  const now = performance.now();
  const delta = (now - lastTick) / 1000;

  lastTick = now;
  if (!inRound() || state.paused) return;

  state.seconds = Math.max(0, state.seconds - delta);
  deliverMail();
  const retryAt = state.retryTimes[state.briefRetries]; // 영업 시작 후 다음 재시도까지의 초

  if (
    state.pendingBrief &&
    publicConfig.roundSeconds - state.seconds >= retryAt &&
    state.seconds > 0
  ) {
    requestLetter().catch((error) =>
      console.warn("의뢰서 재요청 실패", error.message),
    );
  }

  updateOffers();
  renderClock();

  // 영업 시간이 끝나면 결산 처리 시작
  if (state.seconds === 0) {
    result();
    return;
  }

  if (
    !state.warningShown &&
    state.seconds <= publicConfig.closingWarningSeconds
  ) {
    state.warningShown = true;
    showGameNotice(
      "마감 시간이 다가와요.",
      "그리던 작품을 마무리할 시간이에요.",
      "closing",
    );
    drawing.showHint();
  }
}

setInterval(tick, 100);
let lastStreetFrame = null;

// 브라우저 프레임 주기에 맞추어 NPC 이동과 화가 애니메이션 갱신
function animateStreet(now) {
  if (inRound() && !state.paused && !document.hidden) {
    const delta =
      lastStreetFrame === null
        ? 0
        : Math.max(0, (now - lastStreetFrame) / 1000);
    street.update(delta, state.slots);
    lastStreetFrame = now;
  } else {
    lastStreetFrame = null;
  }
  requestAnimationFrame(animateStreet);
}

requestAnimationFrame(animateStreet);

// 로컬 일시정지 상태를 서버에 반영하고 남은 시간 동기화
function setPaused(value) {
  tick();
  if (!inRound()) return;

  if (state.paused === value) {
    syncPause();
    return true;
  }

  state.paused = value;
  lastStreetFrame = null;
  syncPause();

  // 라운드 토큰과 요청 순번으로 이전 응답이 최신 상태를 덮어쓰지 않도록 구분
  const token = state.token,
    revision = ++pauseRevision;

  return store
    .action("pause", { paused: value })
    .then((r) => {
      if (
        inRound() &&
        state.token === token &&
        revision === pauseRevision &&
        state.paused === value
      ) {
        state.seconds = r.seconds;
        lastTick = performance.now();
        renderClock();
      }

      return inRound() && state.token === token && revision === pauseRevision;
    })
    .catch((e) => {
      if (!inRound() || state.token !== token || revision !== pauseRevision) {
        return false;
      }

      if (value) {
        if (readingPaused) {
          close();
          readingPaused = false;
        }

        state.paused = false;
        screenPaused = false;
        syncPause();
        restoreDialog();
      } else {
        state.paused = true;
        screenPaused = true;
        suspendDialog();
        syncPause();
      }

      showGameNotice(e.message);
      return false;
    });
}

// 일시정지 시 열려 있던 대화창을 기억하고 임시로 닫기
function suspendDialog() {
  const dialog = document.querySelector("dialog[open]");
  if (dialog) {
    suspendedDialog = dialog;
    dialog.close();
  }
}

// 재개 시 임시로 닫았던 대화창 복원
function restoreDialog() {
  const dialog = suspendedDialog;
  suspendedDialog = null;
  if (dialog && !dialog.open) {
    dialog.showModal();
    drawing.syncActivity();
  }
}

// 게임 화면을 정지하고 대화창을 임시로 숨김
function pauseGame() {
  if (!inRound()) return;
  screenPaused = true;
  suspendDialog();
  setPaused(true);
}

// 우편 읽기 상태를 고려하여 게임 재개
function resumeGame() {
  if (document.hidden || !inRound()) return;
  screenPaused = false;
  setPaused(readingPaused);
  restoreDialog();
}

// 읽기용 대화창을 닫고 정지 상태 갱신
function closeReading() {
  close();
  if (!readingPaused) return;
  readingPaused = false;
  setPaused(screenPaused);
}

$("pause").onclick = () => (screenPaused ? resumeGame() : pauseGame());
document.addEventListener("visibilitychange", () => {
  lastStreetFrame = null;
  if (document.hidden) pauseGame();
});
$("helpGame").onclick = () => {
  if (!canWork()) return;
  readingPaused = true;
  setPaused(true);
  if (inRound()) help();
};
$("exit").onclick = () => confirmDeparture(false);

// 영업 중 메뉴 이동과 로그아웃 확인
function confirmDeparture(signOut) {
  if (!canWork()) return;

  const summary = el("div", undefined, "exit-summary");
  const location = el("div", undefined, "exit-location");

  location.append(
    el("b", "DAY " + String(state.day).padStart(2, "0")),
    el("span", regionName(state.region)),
  );
  summary.append(
    location,
    el(
      "p",
      signOut
        ? "지금 로그아웃하면 오늘 작품과 거래 내역은 저장되지 않아요. 지난 결산 기록과 보관한 작품은 그대로 남아요."
        : "지금 나가면 오늘 작품과 거래 내역은 저장되지 않아요. 하루를 마치면 자동으로 저장됩니다.",
    ),
  );
  const stay = btn("계속 그리기", close, "primary");
  const leave = btn(signOut ? "로그아웃" : "메뉴로 나가기", async () => {
    leave.disabled = true;
    stay.disabled = true;
    dismissModal = null;
    await (signOut ? logout() : abandon());
  });

  show(signOut ? "로그아웃할까요?" : "화실을 나갈까요?", [
    summary,
    smallActions(stay, leave),
  ]);
  $("closeModal").hidden = true;
  stay.focus({ preventScroll: true });
}
$("mailbox").onclick = async () => {
  if (!canWork()) return;
  readingPaused = true;
  if (await setPaused(true)) showMailbox();
};
$("draw").onclick = drawing.open;

renderSlots();
renderClock();
