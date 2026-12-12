"use strict";

const helpPages = [
  [
    "open",
    "골목에 화실 열기",
    "문을 열면 먼저 왼쪽 아래 붓 아이콘을 눌러 첫 작품을 그려 보세요.",
    "오늘의 목표는 시계가 한 바퀴 돌기 전에 자릿세를 마련하는 거예요.",
  ],
  [
    "paint",
    "첫 붓질 해 보기",
    "색과 붓 굵기를 고르고 종이 위를 쓸어 보세요. 넓은 곳은 채우기로 칠하고, 스프레이로 별처럼 점을 뿌릴 수 있어요.",
    "마음에 안 든 붓질은 실행 취소로 되돌리세요. 오늘 안에는 그림판을 닫았다 열어도 이어 그릴 수 있어요.",
  ],
  [
    "exhibit",
    "이젤에 그림 걸기",
    "작품 완성을 누르고 그림에 이름을 붙이세요. 비어 있는 이젤을 고르면 바로 손님에게 보여 줄 수 있어요.",
    "골목에서 전시한 그림을 누르면 크게 감상하거나 제목을 고치고 자리를 비울 수 있어요.",
  ],
  [
    "visitors",
    "손님의 발걸음 살피기",
    "골목을 지나던 손님이 그림 앞에 멈춰 서면 잠시 지켜보세요. 구경만 하고 가는 손님도, 가격을 제안하는 손님도 있어요.",
    "그리던 중 구매 알림이 뜨면 그림판을 닫으세요. 골목 오른쪽 아래에서 남은 시간과 제안을 볼 수 있어요.",
  ],
  [
    "sale",
    "그림값 정하기",
    "제안이 마음에 들면 수락하세요. 조금 더 받고 싶다면 협상을 눌러 양옆 화살표로 값을 조절하고 제시하세요.",
    "손님이 새 가격을 받아들이지 않거나 시간이 다 되면 거래는 끝나요. 여러 제안이 오면 시간이 적게 남은 작품부터 살펴보세요.",
  ],
  [
    "mail",
    "우편함 살피기",
    "우편함에 표시가 생기면 새 편지가 온 거예요. 편지를 읽는 동안 골목의 시간은 멈춰요.",
    "초대장에 적힌 입점비를 내면 하루 결산에서 내일 영업할 골목을 고를 수 있어요.",
  ],
  [
    "paint",
    "의뢰인에게 그림 보내기",
    "첫 작품이 팔리고 나면 영업 중 의뢰서가 올 수 있어요. 의뢰인이 어떤 장면을 기다리는지 편지에 담겨 있어요.",
    "도착일을 포함해 사흘 안에 완성 창이나 이젤에서 그림을 보내세요. 기한을 넘기면 의뢰인이 아쉬워하고 명성이 조금 내려가요. 보낸 뒤에는 다음 그림을 그려도 좋아요. 답장이 도착하면 알림이 뜨고, 우편함에서 읽을 수 있어요.",
  ],
  [
    "ledger",
    "하루를 마치고 이어가기",
    "마감하면 그날의 자산에서 자릿세를 내고 하루의 기록을 저장해요. 간직할 작품 아래의 ‘보관’을 누르세요.",
    "보관한 그림은 게임 설정의 작품 보관함에서 대표작으로 고를 수 있어요. 예술의 전당에서 다른 화가의 대표작도 눌러 보세요.",
  ],
];

// 이어하기 기록에 맞춰 시작 메뉴 구성
async function startMenu() {
  const status = feedback();
  show("게임 시작", [status]);
  status.textContent = "저장 기록을 불러오는 중…";

  try {
    const info = await store.state();
    remember(info);
    if (!status.isConnected || !modal.open) return;

    const save = info.save,
      active = save?.status === "active";
    const choices = el("div", undefined, "start-choices");

    // 시작 메뉴 버튼에 설명과 삽화 및 클릭 동작 구성
    function choice(title, caption, art, action) {
      const button = btn("", action, "start-choice");
      button.append(
        illustration(art),
        el("strong", title),
        el("small", caption),
      );
      return button;
    }

    // 기존 생존 기록이 있으면 새 게임 시작 전 삭제 확인
    const fresh = choice("처음부터", "첫날의 화실 열기", "open", () => {
      if (!active) {
        start("new");
        return;
      }

      status.textContent =
        "첫날부터 새로 시작할까요? 이전 생존 기록을 덮어쓰며 최고 기록과 보관한 작품은 유지됩니다.";
      const confirm = btn("첫날부터 시작", () => start("new"), "primary");

      choices.hidden = true;
      confirmArea.replaceChildren(
        btn("취소", () => {
          confirmArea.replaceChildren();
          status.textContent = "";
          choices.hidden = false;
          fresh.focus();
        }),
        confirm,
      );
      confirmArea.firstChild.focus();
    });
    const resume = choice(
      "이어하기",
      active
        ? save.nextDay + "일차 · " + regionName(save.region)
        : save
          ? "생존을 마친 기록이에요"
          : "아직 저장된 하루가 없어요",
      "ledger",
      () => start("continue"),
    );

    if (save) {
      const stamp = save.savedAt && new Date(save.savedAt);
      const valid = stamp && Number.isFinite(stamp.getTime());
      const details = el("span", undefined, "resume-details"),
        funds = el("span", undefined, "resume-funds");

      funds.append(
        el("small", "자산"),
        el("b", save.money.toLocaleString("ko-KR") + " G"),
      );
      const saved = el("span", undefined, "resume-stamp"),
        time = el("time");

      if (valid) {
        time.dateTime = stamp.toISOString();
        time.append(
          el(
            "span",
            stamp.toLocaleDateString("ko-KR", {
              year: "numeric",
              month: "short",
              day: "numeric",
            }),
          ),
          el(
            "span",
            stamp.toLocaleTimeString("ko-KR", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          ),
        );
      } else {
        time.textContent = "시각 미기록";
      }

      saved.append(el("small", "마지막 저장"), time);
      details.append(funds, saved);
      resume.append(details);
    }

    // 생존 중인 저장 기록이 존재할 때만 이어하기 가능
    resume.disabled = !active;
    choices.append(fresh, resume);
    const confirmArea = el("div", undefined, "start-confirm");
    const items = [choices, status, confirmArea];

    if (info.lastSummary) {
      items.push(
        btn(
          "최근 결산 보기",
          () => showResult(info.lastSummary),
          "last-receipt",
        ),
      );
    }

    status.textContent = "";
    show("게임 시작", items);
  } catch (e) {
    if (status.isConnected) showError(e, startMenu);
  }
}

// 게임 설명과 메뉴에서 사용하는 삽화 요소 생성
function illustration(scene) {
  const art = el("div", undefined, "guide-art scene-" + scene);
  art.setAttribute("aria-hidden", "true");
  return art;
}

// 게임 설명 페이지와 이전, 다음 이동
function help(i = 0) {
  const [scene, title, action, tip] = helpPages[i];
  const sheet = el("div", undefined, "guide-sheet"),
    copy = el("div", undefined, "guide-copy");

  copy.append(el("h3", title), el("p", action), el("p", tip));
  sheet.append(illustration(scene), copy);
  const nav = el("div", undefined, "guide-nav");
  const prev = btn("← 이전", () => help(i - 1)),
    next = btn("다음 →", () => help(i + 1));

  prev.disabled = i === 0;
  next.disabled = i === helpPages.length - 1;
  nav.append(prev, el("span", i + 1 + " / " + helpPages.length), next);
  show(readingPaused ? "도움말" : "게임 설명", [sheet, nav], closeReading);
  if (i > 0) {
    (next.disabled ? prev : next).focus({ preventScroll: true });
  }
}

// 예술의 전당 순위와 대표작 감상
async function ranking() {
  const panel = el("div", undefined, "stack");
  show("예술의 전당", [panel]);
  try {
    const rows = await store.ranking();
    if (!rows.length) {
      panel.append(el("p", "아직 생존 기록이 없어요. 첫날을 마쳐 보세요."));
      return;
    }

    const pageSize = 5,
      total = Math.ceil(rows.length / pageSize);

    // 순위 목록을 페이지 단위로 표시
    function drawPage(page) {
      const table = el("table", undefined, "ranking"),
        head = el("tr");

      for (const title of [
        "순위",
        "화가",
        "최고 생존",
        "기록 자산",
        "대표작",
      ]) {
        head.append(el("th", title));
      }

      table.append(head);
      rows.slice(page * pageSize, (page + 1) * pageSize).forEach((r, i) => {
        const tr = el("tr"),
          art = el("td");

        if (!r.image) {
          const empty = el("span", "?", "rank-art rank-empty");
          empty.setAttribute("aria-label", "등록된 대표작 없음");
          art.append(empty);
        } else {
          const caption = r.nickname + "의 대표작",
            im = el("img", undefined, "thumb");
          const zoom = btn(
            "",
            () => {
              const heading = el("h3", r.title || "무제"),
                author = el("p", "작가 · " + r.nickname, "artist-credit"),
                picture = image({ title: r.title || caption, image: r.image });
              const back = () => {
                show("예술의 전당", [panel]);
                zoom.focus();
              };
              const figure = el(
                "figure",
                undefined,
                "art-detail ranking-detail",
              );

              figure.append(picture, heading, author);
              show("대표작 감상", [figure], back);
              $("closeModal").focus();
            },
            "rank-art",
          );

          im.src = r.image;
          im.alt = caption;
          zoom.setAttribute("aria-label", caption + " 확대");
          zoom.append(im);
          art.append(zoom);
        }

        tr.append(
          el("td", String(page * pageSize + i + 1)),
          el("td", r.nickname),
          el("td", r.days + "일"),
          el(
            "td",
            Number.isFinite(r.money)
              ? r.money.toLocaleString("ko-KR") + " G"
              : "—",
          ),
          art,
        );
        table.append(tr);
      });
      panel.replaceChildren(table);
      if (total > 1) {
        panel.append(pageControls(page, total, drawPage));
      }
    }

    drawPage(0);
  } catch (e) {
    panel.textContent = e.message;
  }
}

// 닉네임, 비밀번호 변경에 필요한 입력란 구성
function accountForm(field) {
  const changingName = field === "nickname";
  const form = el("form", undefined, "stack");
  const message = el("p", "", "note");

  message.setAttribute("role", "status");

  // 계정 변경 항목에 맞는 입력란 및 비밀번호 표시 기능 구성
  function addField(name, caption, isPassword, autocomplete) {
    const control = document.createElement("input");
    control.id = "change-" + name;
    control.name = name;
    control.type = isPassword ? "password" : "text";
    control.required = true;
    control.autocomplete = autocomplete;
    control.maxLength = name === "currentPassword" ? 64 : isPassword ? 20 : 10;

    const captionLabel = el("label", caption);
    captionLabel.htmlFor = control.id;
    const group = el("div", undefined, "auth-field");

    group.append(captionLabel, control);
    form.append(group);
    if (isPassword) {
      control.dataset.title = caption;
      attachPasswordToggle(control);
    }

    return control;
  }

  const current = addField(
    "currentPassword",
    "현재 비밀번호",
    true,
    "current-password",
  );

  if (changingName) {
    addField("nickname", "새 닉네임", false, "nickname").minLength = 2;
  } else {
    addField("newPassword", "새 비밀번호", true, "new-password").minLength = 8;
    addField("confirmation", "새 비밀번호 확인", true, "new-password");
  }

  const submit = el("button", "변경 저장", "primary");

  submit.type = "submit";
  form.append(message, smallActions(submit));
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;

    submit.disabled = true;
    message.textContent = "";
    try {
      const values = Object.fromEntries(new FormData(form));
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, ...values }),
      });

      if (response.status === 401) {
        location.assign("/login");
        return;
      }

      const result = await response.json();

      if (!response.ok) {
        message.textContent =
          result.error || "변경하지 못했어요. 다시 시도하세요.";
        if (response.status === 403) {
          current.value = "";
          current.focus();
        }
        return;
      }

      if (changingName) {
        account.nickname = result.nickname;
        $("userLabel").textContent = result.nickname;
      }

      form.reset();
      message.textContent = changingName
        ? "닉네임을 변경했어요."
        : "비밀번호를 변경했어요.";
      if (changingName && $("settingsNickname"))
        $("settingsNickname").textContent = result.nickname;
    } catch {
      message.textContent =
        "서버 응답을 확인할 수 없습니다. 연결 상태를 확인하세요.";
    } finally {
      submit.disabled = false;
    }
  };

  return form;
}

// 서버 계정 정보를 불러와 계정 설정 및 보관함 탭 구성
async function settings() {
  const panel = el("div", undefined, "stack settings-content"),
    pending = feedback();

  show("게임 설정", [panel]);
  panel.append(pending);
  pending.textContent = "불러오는 중…";
  let records;

  try {
    records = await store.state();
    remember(records);
  } catch (e) {
    pending.textContent = e.message;
    return;
  }

  if (!panel.isConnected) return;

  const info = el("dl", undefined, "account-info"),
    nickname = el("dd", account.nickname);

  nickname.id = "settingsNickname";
  info.append(
    el("dt", "아이디"),
    el("dd", account.login),
    el("dt", "닉네임"),
    nickname,
    el("dt", "최고 생존"),
    el("dd", records.bestDays + "일"),
    el("dt", "최근 결산"),
    el(
      "dd",
      records.save
        ? records.save.money + " G · 명성 " + records.save.reputation
        : "첫 영업 전",
    ),
  );
  const tabs = el("div", undefined, "section-tabs"),
    detail = el("div", undefined, "settings-detail stack");

  // 설정 메뉴의 탭 버튼과 렌더링 기능 연결
  function tab(title, render) {
    const b = btn(title, () => {
      for (const other of tabs.children)
        other.setAttribute("aria-pressed", String(other === b));
      detail.replaceChildren(render());
    });

    tabs.append(b);
  }

  tab("닉네임 변경", () => accountForm("nickname"));
  tab("비밀번호 변경", () => accountForm("password"));
  tab("작품 보관함", galleryPanel);
  panel.replaceChildren(info, tabs, detail);
  tabs.firstChild.click();
}

// 보관함에서 대표작 선택과 작품 정리
function galleryPanel() {
  const grid = el("div", undefined, "artgrid"),
    pane = el("div", undefined, "stack"),
    detail = el("div", undefined, "stack");
  let page = 0;

  pane.classList.add("collection-browser");
  const paging = el("div");
  pane.append(grid, paging, detail);

  // 보관 작품을 페이지별로 표시하고 대표작 및 삭제 UI 갱신
  function render() {
    grid.replaceChildren();
    detail.replaceChildren();
    paging.replaceChildren();
    grid.hidden = false;
    paging.hidden = false;
    if (!state.archive.length) {
      detail.append(
        el(
          "p",
          "아직 보관한 그림이 없습니다. 하루 결산에서 마음에 드는 작품을 보관하세요.",
          "note",
        ),
      );

      return;
    }

    const total = Math.ceil(state.archive.length / 6);

    page = Math.min(page, total - 1);
    if (total > 1)
      paging.append(
        pageControls(page, total, (i) => {
          page = i;
          render();
        }),
      );

    state.archive.slice(page * 6, page * 6 + 6).forEach((p) => {
      const b = btn("", () => {
        const msg = feedback();
        const choose = btn("대표작 지정", async () => {
          try {
            // 서버에 대표작 지정 요청 후 로컬 대표작 상태 갱신
            await store.choose(p.id);
            state.representative = p.id;
            render();
          } catch (e) {
            msg.textContent = e.message;
          }
        });

        choose.disabled = state.representative === p.id;
        const remove = btn("삭제", () => {
          msg.textContent = "이 작품을 보관함에서 삭제할까요?";
          remove.replaceWith(
            btn(
              "삭제 확인",
              async () => {
                try {
                  // 서버 삭제 성공 후 보관함과 대표작 참조 갱신
                  await store.remove(p.id);
                  state.archive = state.archive.filter((a) => a.id !== p.id);
                  if (state.representative === p.id)
                    state.representative = null;
                  render();
                } catch (e) {
                  msg.textContent = e.message;
                }
              },
              "danger-action",
            ),
          );
        });

        grid.hidden = paging.hidden = true;
        detail.replaceChildren(
          artFigure(p),
          smallActions(btn("작품 목록", render), choose, remove),
          msg,
        );
      });

      if (state.representative === p.id) b.classList.add("current-art");
      b.append(
        image(p),
        el(
          "small",
          (state.representative === p.id ? "대표작 · " : "") + p.title,
        ),
      );
      grid.append(b);
    });
  }
  render();

  return pane;
}
