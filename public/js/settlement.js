"use strict";

// 중복 결산을 막고 게임 조작, 제안, 그림판을 정지한 뒤 저장 요청
async function result() {
  if (state.ended) return;

  showGameNotice();
  state.ended = true;
  state.paused = true;
  readingPaused = false;
  clearOffer();

  screenPaused = false;
  suspendedDialog = null;
  pauseRevision++;
  drawing.close();
  syncPause();
  show("영업 마감", [el("p", "오늘의 거래와 작품을 저장하고 있습니다…")], null);

  // 현재 일차에 수령할 의뢰 감정이 끝난 후 결산 요청
  async function finish() {
    try {
      const due = [...activeReviews.values()].filter(
        (r) => r.due && r.token === state.token,
      );
      if (due.length) {
        $("modalBody").firstChild.textContent =
          "보낸 그림의 답장을 장부에 반영하고 있어요…";
        await Promise.all(due.map((r) => r.task));
      }

      const sum = await store.finish();

      // 서버에 남은 영업 시간이 있으면 결산을 보류하고 타이머 동기화
      if (sum.remaining) {
        state.ended = false;
        state.paused = false;
        state.seconds = sum.remaining;
        lastTick = performance.now();
        syncPause();
        close();
        return;
      }

      drawing.reset();
      window.removeEventListener("beforeunload", warnOnLeave);
      showResult(sum); // 자동 저장이 완료된 서버 결산 결과 표시
    } catch (e) {
      show(
        "결산 저장 대기",
        [el("p", e.message), btn("다시 저장", finish, "primary")],
        null,
      );
    }
  }

  await finish();
}

// 하루 정산과 생존 여부에 따른 다음 행동 표시
function showResult(sum) {
  // 최종 상태에 따라 생존 결산 화면 또는 게임 오버 화면 구성
  const survived = sum.status === "active";
  const balance = el("dl", undefined, "day-ledger");

  function addRow(label, value, className) {
    balance.append(el("dt", label, className), el("dd", value, className));
  }

  addRow("영업 전 자산", sum.openingMoney + " G");
  addRow("판매 수익", "+ " + sum.revenue + " G");
  if (sum.commissionMoney)
    addRow("의뢰 보상", "+ " + sum.commissionMoney + " G");
  if (sum.venueFees) addRow("입점비", "− " + sum.venueFees + " G");

  addRow("자릿세", "− " + sum.rent + " G");
  addRow("마감 자산", sum.closingMoney + " G", "ledger-total");
  addRow(
    "명성",
    sum.reputation + " (" + (sum.gain >= 0 ? "+" : "") + sum.gain + ")",
  );
  addRow("최고 생존", sum.bestDays + "일");

  const cover = el(
      "div",
      undefined,
      survived ? "result-cover" : "gameover-cover",
    ),
    caption = el("div");
  const saveLabel = "자동 저장 완료";
  const items = [cover];

  if (survived) {
    caption.append(
      el("h3", "오늘 영업을 마쳤어요"),
      el("p", "자릿세를 냈어요."),
      el("small", saveLabel),
    );
    cover.append(illustration("ledger"), caption);
    items.push(balance);
  } else {
    cover.dataset.region = sum.region || "alley";
    caption.append(
      el(
        "span",
        regionName(sum.region) + " · " + sum.day + "일차",
        "last-place",
      ),
      el("h3", "화실의 마지막 밤"),
      el(
        "p",
        "자릿세 " +
          sum.rent +
          " G를 내기엔 " +
          Math.abs(sum.closingMoney) +
          " G가 부족했어요.",
      ),
    );
    cover.append(caption);

    const records = el("dl", undefined, "last-records");
    for (const [title, value] of [
      ["생존 기간", Math.max(0, sum.day - 1) + "일"],
      ["최고 기록", (sum.bestDays || 0) + "일"],
      ["마지막 명성", String(sum.reputation)],
    ]) {
      const item = el("div");
      item.append(el("dt", title), el("dd", value));
      records.append(item);
    }

    const ledger = el("details", undefined, "last-ledger");
    ledger.append(el("summary", "마지막 날 장부"), balance);
    items.push(records, ledger);
  }

  if (survived) {
    // 개방된 지역이 여러 곳이면 다음 영업지 변경 기능 제공
    if (sum.venues.open.length > 1) items.push(venueSummary(sum));
    items.push(
      btn(
        sum.day + 1 + "일차 시작 · " + regionName(sum.nextRegion),
        () => start("next"),
        "primary",
      ),
    );
  } else {
    const actions = smallActions(
      btn("메뉴로 돌아가기", leaveRound),
      btn("새 게임 시작", () => start("new"), "primary"),
    );
    actions.classList.add("last-actions");
    items.push(actions, el("small", saveLabel, "last-save"));
  }

  const columns = el("div", undefined, "settlement");
  const ledger = el("section", undefined, "settlement-ledger");
  ledger.append(...items);
  columns.append(ledger);

  if (sum.art.length) columns.append(settlementGallery(sum.art));
  show(survived ? sum.day + "일차 결산" : "게임 오버", [columns], leaveRound);
  if (!survived) $("closeModal").hidden = true;
}

// 오늘의 작품을 네 점씩 나눠 표시
function settlementGallery(paintings) {
  const gallery = el("section", undefined, "settlement-gallery");
  const sheets = el("div", undefined, "settlement-sheets"),
    msg = feedback();
  const pages = Math.ceil(paintings.length / 4);
  let page = 0;

  // 작품 상태와 개인 보관 여부를 표시하고 보관 요청 연결
  function card(p) {
    const box = el("div", undefined, "art-card"),
      saved = state.archive.some((a) => a.sourcePaintingId === p.id);

    const save = btn(saved ? "보관됨" : "보관", async () => {
      save.disabled = true;
      try {
        // 서버에서 저장된 보관 작품을 중복 없이 로컬 목록에 추가
        const a = await store.saveArt(p);
        if (!state.archive.some((x) => x.id === a.id)) state.archive.push(a);
        save.textContent = "보관됨";
      } catch (e) {
        msg.textContent = e.message;
        save.disabled = false;
      }
    });

    save.disabled = saved;
    const info = el("div", undefined, "work-caption");

    info.append(
      el("strong", p.title),
      el("small", { exhibited: "전시 중", sold: "판매 완료" }[p.status]),
      save,
    );
    box.append(image(p), info);
    return box;
  }

  for (let i = 0; i < pages; i++) {
    const grid = el("div", undefined, "settlement-cards");
    grid.append(...paintings.slice(i * 4, i * 4 + 4).map(card));
    sheets.append(grid);
  }

  const nav = el("nav", undefined, "guide-nav");
  nav.setAttribute("aria-label", "오늘의 작품 페이지");

  const counter = el("span");
  counter.setAttribute("aria-live", "polite");

  const prev = btn("← 이전", () => display(page - 1)),
    next = btn("다음 →", () => display(page + 1));

  // 현재 페이지의 작품 카드만 조작 가능하게 하고 페이지 버튼 상태 갱신
  function display(index) {
    page = index;
    Array.from(sheets.children).forEach((sheet, i) => {
      sheet.inert = i !== page;
    });
    prev.disabled = page === 0;
    next.disabled = page === pages - 1;
    counter.textContent = page + 1 + " / " + pages;
  }

  const title = el("h3", "오늘의 작품");
  title.append(el("small", paintings.length + "점"));
  gallery.append(title, sheets, msg);
  if (pages > 1) {
    nav.append(prev, counter, next);
    gallery.append(nav);
  }

  display(0);
  return gallery;
}
