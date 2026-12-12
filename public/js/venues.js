"use strict";

// 아직 읽지 않은 초대장과 의뢰 우편 집계
function mailBadge(book) {
  const invitations =
    book?.letters.filter((letter) => !letter.read).length || 0;
  const unread = (state.jobs || []).reduce(
    (count, job) =>
      count +
      Number(!job.read && mailDue(job.day, job.arrivalSecond)) +
      Number(Boolean(visibleReply(job) && !job.replyRead)),
    invitations,
  );

  const button = $("mailbox");
  button.dataset.unread = String(unread > 0);
  button.setAttribute(
    "aria-label",
    unread ? "우편함 · 새 편지 " + unread + "통" : "우편함",
  );
}

// 영업지별 입점 초대장 발신자, 본문 및 서명 정의
const invitationText = {
  market: {
    sender: "상가 골목 상인회",
    seal: "商",
    greeting: "화가 양반께,",
    paragraphs: [
      "요 며칠 장 보러 온 손님들이 화실 위치부터 묻더이다. 이왕이면 우리 골목에도 이젤 하나 놓아 주겠소?",
      "빵집 옆자리를 비워 뒀소. 입점비는 처음에 한 번만 내면 되니 서두르지 마시오. 오시는 날엔 내가 커피 한 잔 사리다.",
    ],
    signature: "상가 골목 상인회 일동",
  },
  noble: {
    sender: "귀족가 전시 위원회",
    seal: "冠",
    greeting: "골목의 화가에게,",
    paragraphs: [
      "어제 만찬에서 자네 그림 이야기가 나왔네. 내 손님들이 한 화가를 두 번 입에 올리는 일은 드물지. 이번엔 나도 직접 볼 생각이네.",
      "회랑 끝 한 자리를 내주겠네. 등록금을 치르면 장을 여는 날은 자네가 정해도 좋아. 다만 첫날 걸 작품은 신중히 고르게.",
    ],
    signature: "귀족가 전시 위원장 백작 올림",
  },
};

// 결산 화면에 다음 영업지와 변경 버튼 표시
function venueSummary(sum) {
  const row = el("div", undefined, "venue-summary");
  row.append(
    el("small", "내일 영업지"),
    el("strong", regionName(sum.nextRegion)),
    btn("변경", () => showVenuePicker(sum), "small"),
  );
  return row;
}

// 개방한 영업지 중 다음 날 장소 선택
function showVenuePicker(sum) {
  let selected = sum.nextRegion,
    busy = false;
  const grid = el("div", undefined, "venue-grid"),
    message = feedback();
  const cards = [];

  // 현재 선택한 지역 카드의 선택 상태 표시
  function highlight() {
    for (const card of cards) {
      card.setAttribute(
        "aria-pressed",
        String(card.dataset.region === selected),
      );
    }
  }

  for (const r of gameRules.regions.filter((region) =>
    sum.venues.open.includes(region.id),
  )) {
    const card = btn(
      "",
      () => {
        selected = r.id;
        highlight();
      },
      "venue-card",
    );

    card.dataset.region = r.id;
    card.append(
      el("span", undefined, "venue-picture scene-" + r.id),
      el("strong", r.name),
    );
    cards.push(card);
    grid.append(card);
  }

  highlight();
  const back = () => {
    if (!busy) showResult(sum);
  };
  const confirm = btn(
    "선택",
    async () => {
      if (busy) return;
      busy = true;
      confirm.disabled = true;
      grid.inert = true;

      try {
        Object.assign(
          sum,
          await store.venue("select", selected, {
            gameId: sum.gameId,
            day: sum.day,
          }),
        );
        showResult(sum);
      } catch (e) {
        message.textContent = e.message;
      } finally {
        busy = false;
        confirm.disabled = false;
        grid.inert = false;
      }
    },
    "primary",
  );

  show("내일 영업지 선택", [grid, message, confirm], back);
}

// 종류별 편지 목록과 편지 본문 전환
function showMailbox(letterId, filter = "전체", page = 0) {
  const context = { gameId: state.gameId, day: state.day, token: state.token };
  const panel = el("div", undefined, "mail-desk"),
    message = feedback();
  let busy = false;

  // 초대장 읽음 또는 결제 요청 후 자산 및 우편함 상태 갱신
  async function change(action, id) {
    if (busy) return;
    busy = true;
    panel.inert = true;

    try {
      Object.assign(state, await store.venue(action, id, context));
      mailBadge(state.venues);
      renderClock();
      showMailbox(id, filter, page);
    } catch (e) {
      message.textContent = e.message;
    } finally {
      busy = false;
      panel.inert = false;
    }
  }

  // 편지 ID가 없으면 종류별 목록을 만들고 있으면 초대장 상세 표시
  if (!letterId) {
    const tabs = el("div", undefined, "section-tabs");
    for (const name of ["전체", "초대장", "의뢰서", "답장"]) {
      const tab = btn(name, () => showMailbox(null, name));
      tab.setAttribute("aria-pressed", String(name === filter));
      tabs.append(tab);
    }

    panel.append(tabs);
    panel.addEventListener("replychange", () => {
      if (!busy && modal.open && panel.isConnected)
        showMailbox(null, filter, page);
    });

    const entries = [];
    // 제출했지만 아직 결과가 없는 의뢰의 대기 상태 표시
    const sent = (state.jobs || []).filter((job) => job.parcel && !job.result);

    for (const pending of filter === "초대장" ? [] : sent) {
      const waiting = el("section", undefined, "delivery-slip");
      waiting.append(
        el(
          "strong",
          gameRules.commissionBrief(pending).client + "에게 그림을 보냈어요",
        ),
      );
      if (
        mailDue(pending.replyDay, pending.replySecond) &&
        !activeReviews.has(pending.parcel)
      ) {
        waiting.append(
          btn("답장 다시 요청", () => reviewPainting(pending), "small"),
        );
      }

      entries.push({
        day: pending.replyDay - 1,
        time: pending.sentAt,
        row: waiting,
      });
    }

    for (const job of state.jobs || []) {
      if (
        mailDue(job.day, job.arrivalSecond) &&
        (filter === "전체" || filter === "의뢰서")
      )
        entries.push({
          day: job.day,
          time: job.receivedAt,
          row: jobRow(job, false, filter, page),
        });

      if (visibleReply(job) && (filter === "전체" || filter === "답장"))
        entries.push({
          day: job.finished,
          time: job.repliedAt,
          row: jobRow(job, true, filter, page),
        });
    }

    const invitations = ["전체", "초대장"].includes(filter)
      ? state.venues.letters
      : [];

    if (!invitations.length && !entries.length) {
      const empty = el("div", undefined, "mail-empty");
      empty.append(
        illustration("mail"),
        el(
          "strong",
          filter === "전체"
            ? "아직 도착한 편지가 없어요"
            : "아직 받은 " + filter + " 없음",
        ),
        el("small", "이름이 알려지면 골목에서 먼저 소식을 보내와요."),
      );
      panel.append(empty);
    }

    for (const l of invitations) {
      const copy = invitationText[l.region],
        owned = state.venues.open.includes(l.region);
      const row = btn(
        "",
        () =>
          l.read
            ? showMailbox(l.region, filter, page)
            : change("read", l.region),
        "mail-row",
      );
      const title = el("span", undefined, "mail-address");

      title.append(
        el("small", copy.sender + " · " + l.day + "일차"),
        el("strong", regionName(l.region) + " 입점 초대장"),
      );

      row.append(
        el("span", undefined, "envelope-art"),
        title,
        el(
          "small",
          owned ? "입점 완료" : l.read ? "읽음" : "새 편지",
          "mail-status",
        ),
      );

      entries.push({ day: l.day, time: l.receivedAt, row });
    }

    // 편지를 일차와 도착 시각의 최신 순서로 정렬하여 페이지별 표시
    entries
      .reverse()
      .sort((a, b) => b.day - a.day || (b.time || 0) - (a.time || 0));
    const pages = Math.ceil(entries.length / 5);

    page = Math.min(page, Math.max(0, pages - 1));
    panel.append(
      ...entries.slice(page * 5, page * 5 + 5).map((entry) => entry.row),
    );

    if (pages > 1)
      panel.append(
        pageControls(page, pages, (i) => showMailbox(null, filter, i)),
      );
  } else {
    const l = state.venues.letters.find((item) => item.region === letterId);
    const r = gameRules.regions.find((item) => item.id === letterId),
      copy = invitationText[letterId];
    const paper = el("article", undefined, "letter-paper " + letterId);
    const heading = el("header");

    heading.append(
      el("small", l.day + "일차 도착"),
      el("b", copy.seal, "letter-seal"),
    );
    paper.append(
      heading,
      el("h3", r.name + " 입점 초대장"),
      el("strong", copy.greeting),
    );
    for (const paragraph of copy.paragraphs) {
      paper.append(el("p", paragraph));
    }

    paper.append(el("footer", copy.signature));
    panel.append(paper);
    const actions = el("div", undefined, "mail-reply");

    actions.append(
      btn("편지 목록", () => showMailbox(null, filter, page), "small"),
    );
    if (state.venues.open.includes(r.id)) {
      actions.append(el("strong", "입점 완료"));
    } else {
      const pay = btn(
        r.fee + " G 내고 입점",
        () => change("pay", r.id),
        "primary",
      );

      // 입점비가 부족하면 결제 버튼 비활성화(서버에서도 자산 확인)
      pay.disabled = state.money < r.fee;
      actions.append(
        el(
          "small",
          pay.disabled
            ? r.fee - state.money + " G 부족"
            : "보유 " + state.money + " G",
        ),
        pay,
      );
    }

    panel.append(actions);
  }

  panel.append(message);
  show("우편함", [panel], () => {
    if (!busy) closeReading();
  });
}
