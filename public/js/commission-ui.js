"use strict";

let scheduledMail = [];

// 일차와 실제 영업 경과 초를 기준으로 우편 도착 여부 확인
function mailDue(day, second = 0) {
  return (
    state.day > day ||
    (state.day === day && publicConfig.roundSeconds - state.seconds >= second)
  );
}

// 기한 초과 답장은 다음 날 지정 시각부터 표시
function visibleReply(job) {
  return (
    job.result &&
    (!job.result.expired || mailDue(job.finished + 1, job.replySecond))
  );
}

// 오늘 도착할 의뢰서와 답장을 시간순으로 정렬
function scheduleMail(jobs) {
  scheduledMail = [];

  for (const job of jobs) {
    if (
      job.day === state.day &&
      job.brief &&
      !job.parcel &&
      !job.result &&
      !job.read
    ) {
      scheduledMail.push({
        job,
        type: "brief",
        second: job.arrivalSecond || 0,
      });
    }

    // 제출된 의뢰는 미리 감정 요청하거나 답장 도착 일정에 등록
    if (job.parcel && !job.result) {
      if (state.day < job.replyDay) reviewPainting(job);
      else
        scheduledMail.push({
          job,
          type: "review",
          second: state.day === job.replyDay ? job.replySecond || 0 : 0,
        });
    }

    if (
      job.result?.expired &&
      job.finished + 1 === state.day &&
      !job.replyRead
    ) {
      scheduledMail.push({
        job,
        type: "expired",
        second: job.replySecond || 0,
      });
    }

    if (job.brief && !job.parcel && !job.result && job.dueDay === state.day) {
      showGameNotice(
        "오늘이 의뢰 마지막 날이에요",
        job.brief.title,
        "commission",
      );
    }
  }

  // 도착 예정 시각이 빠른 순서로 정렬
  scheduledMail.sort((a, b) => a.second - b.second);
  deliverMail();
}

// 도착 시각이 지난 편지의 알림 표시
function deliverMail() {
  const elapsed = publicConfig.roundSeconds - state.seconds;

  // 도착 시간이 지난 편지의 알림과 감정 요청 처리
  while (scheduledMail.length && scheduledMail[0].second <= elapsed) {
    const { job, type } = scheduledMail.shift();
    if (type === "review") {
      reviewPainting(job);
      continue;
    }

    const brief = gameRules.commissionBrief(job);

    if (type === "brief") {
      showGameNotice(
        "새 의뢰서가 도착했어요",
        brief.client + "의 부탁 · " + brief.title,
        "commission",
      );
      document
        .querySelector(".exhibit-layout, .art-inspector")
        ?.dispatchEvent(new Event("letterarrival"));
    } else {
      showGameNotice(
        brief.client + "에게서 편지가 도착했어요",
        "우편함을 확인해 주세요.",
        "reply",
      );
    }

    mailBadge(state.venues);
    document
      .querySelector(".mail-desk")
      ?.dispatchEvent(new Event("replychange"));
  }
}

// 편지 목록 항목과 상세 보기 연결
function jobRow(job, reply, filter, page) {
  const brief = gameRules.commissionBrief(job);
  const title = reply ? job.result.replyTitle : brief.title;
  const body = reply ? job.result.replyBody : brief.letter;
  const heading = title || (reply ? "이전 답장 기록" : "이전 의뢰 기록");

  // 답장과 의뢰서의 읽음 상태를 구분
  const field = reply ? "replyRead" : "read";
  const row = btn(
    "",
    async () => {
      row.disabled = true;
      try {
        if (!job[field]) {
          await store.readJob(job, reply);
          job[field] = true;
          mailBadge(state.venues);
        }

        if (!row.isConnected || !modal.open) return;
        const paper = el("article", undefined, "letter-paper");

        paper.append(
          el("small", brief.client + " · " + (reply ? "답장" : "의뢰서")),
          el("h3", heading),
        );
        if (body) paper.append(el("p", body));
        else paper.append(el("small", "저장된 편지 본문이 없어요."));

        if (!reply) {
          if (brief.criteria?.length)
            paper.append(
              el("small", "부탁한 장면 · " + brief.criteria.join(" / ")),
            );
          if (job.dueDay) paper.append(el("p", job.dueDay + "일차 마감까지"));
        }

        const signature = el("footer", undefined, "letter-signature");

        signature.append(el("strong", brief.client + " 드림"));
        if (reply) {
          const { money, appliedRep } = job.result;
          const signed = (value) => (value > 0 ? "+" + value : String(value));

          signature.append(
            el("span", "명성 " + signed(appliedRep), "reward-stamp"),
            el("span", "골드 " + signed(money) + " G", "reward-stamp"),
          );
        }

        paper.append(signature);
        show(
          reply ? "의뢰인의 답장" : "의뢰서",
          [
            paper,
            btn("편지 목록", () => showMailbox(null, filter, page), "small"),
          ],
          closeReading,
        );
      } catch (error) {
        if (row.isConnected)
          row.closest(".mail-desk").querySelector(".feedback").textContent =
            error.message;
      } finally {
        row.disabled = false;
      }
    },
    "mail-row",
  );
  const address = el("span", undefined, "mail-address");

  address.append(
    el(
      "small",
      brief.client + " · " + (reply ? job.finished : job.day) + "일차",
    ),
    el("strong", heading),
  );
  row.append(
    el("span", undefined, "envelope-art"),
    address,
    el("small", job[field] ? "읽음" : "새 편지", "mail-status"),
  );

  return row;
}

const activeReviews = new Map(); // 제출 번호별로 진행 중인 감정 요청

// 작품 감정과 답장 수령을 게임 진행 중 처리
function reviewPainting(job) {
  const token = state.token,
    parcel = job.parcel;
  const previous = activeReviews.get(parcel); // 동일 라운드의 제출 번호별 감정 요청을 재사용

  if (previous?.token === token) return previous.task;
  const due = mailDue(job.replyDay ?? state.day, job.replySecond);
  const review = { token, due };

  activeReviews.set(parcel, review);
  const refreshMailbox = () =>
    $("modalBody")
      .querySelector(".mail-desk")
      ?.dispatchEvent(new Event("replychange"));

  review.task = (async () => {
    try {
      // 아직 감정 결과가 없으면 간격을 두고 다시 조회
      while (!(await store.review(token, parcel)).ready) {
        await new Promise((resolve) => setTimeout(resolve, 1800));
        if (state.token !== token) return;
      }

      // 답장 도착 시간이 아니거나 라운드가 바뀌었다면 보상 수령 보류
      if (!due || state.token !== token) return;

      // 도착한 답장에 대해서만 보상 수령 요청
      const updated = await store.collect(token, parcel);

      if (state.token !== token) return;
      Object.assign(
        job,
        updated.jobs.find((item) => item.parcel === parcel),
      );
      state.money = updated.money;
      state.reputation = updated.reputation;

      mailBadge(state.venues);
      renderClock();
      showGameNotice(
        gameRules.commissionBrief(job).client + "에게서 답장이 도착했어요",
        "우편함에서 편지를 펼쳐 보세요.",
        "reply",
      );
    } catch (error) {
      if (due && state.token === token)
        showGameNotice(
          "답장이 조금 늦어지고 있어요",
          "보낸 그림은 보관 중이에요. 우편함에서 다시 요청할 수 있어요.",
          "reply",
        );
    } finally {
      if (activeReviews.get(parcel) === review) activeReviews.delete(parcel);
      if (state.token === token) refreshMailbox();
    }
  })();
  refreshMailbox();

  return review.task;
}

// 제출 가능한 의뢰와 그림 보내기 버튼 구성
function addDelivery(controls, pane, msg, getWork, onSent) {
  // 도착했고 마감 전이며 아직 제출하지 않은 의뢰만 선택지에 표시
  const choices = (state.jobs || []).filter(
    (job) =>
      job.brief?.letter &&
      !job.result &&
      !job.parcel &&
      state.day <= job.dueDay &&
      mailDue(job.day, job.arrivalSecond),
  );

  if (!choices.length) return;

  let job = choices[0];
  let brief = gameRules.commissionBrief(job);
  const area = el("section", undefined, "delivery-slip");
  const heading = el("strong", brief.client + "의 의뢰");
  const title = el("b", brief.title);
  const deadline = el("small", job.dueDay + "일차 마감까지");

  area.append(heading, title);
  controls.append(area);

  if (choices.length > 1) {
    const select = el("select");
    select.setAttribute("aria-label", "제출할 의뢰");
    for (const choice of choices) {
      const info = gameRules.commissionBrief(choice);
      select.append(
        new Option(info.client + " · " + info.title, String(select.length)),
      );
    }

    select.onchange = () => {
      job = choices[select.selectedIndex];
      brief = gameRules.commissionBrief(job);
      heading.textContent = brief.client + "의 의뢰";
      title.textContent = brief.title;
      deadline.textContent = job.dueDay + "일차 마감까지";
      parcel = undefined;
    };
    area.append(select);
  }

  let parcel;
  const send = btn(
    "의뢰에 제출",
    async () => {
      if (!canWork() || pane.inert || job.parcel || job.result) return;
      const work = getWork();

      if (!work) return;
      const token = state.token;

      pane.inert = true;
      msg.textContent = "그림을 보내는 중이에요…";
      try {
        // 동일 제출을 재시도할 때 같은 식별자 사용
        parcel ??= gameRules.id();

        // 새 그림 또는 기존 전시작을 서버에 제출
        const receipt = await store.postPainting(job, parcel, work);

        if (state.token !== token) return;
        Object.assign(job, receipt.job);

        if (inRound()) {
          onSent();
          showGameNotice(
            "그림을 보냈어요",
            brief.client + "에게 작품을 전달했어요.",
            "commission",
          );
          reviewPainting(job);
        }
      } catch (error) {
        msg.textContent = error.message;
      } finally {
        pane.inert = false;
      }
    },
    "primary",
  );

  area.append(deadline, el("p", "보낸 그림은 의뢰인이 소장해요."), send);
  return area;
}

let requestingLetter = null; // 의뢰 생성 요청을 보낸 라운드 토큰

// 생성에 실패한 의뢰를 영업 중 다시 요청
async function requestLetter() {
  const token = state.token;
  if (!inRound() || state.paused || requestingLetter === token) return;
  requestingLetter = token;

  // 같은 라운드 내 의뢰 생성 재시도 횟수 관리
  state.briefRetries++;

  try {
    const result = await store.requestBrief(token);
    if (state.token !== token || !inRound()) return;

    state.pendingBrief = result.pending;
    if (result.job) {
      state.jobs.push(result.job);
      mailBadge(state.venues);

      document
        .querySelector(".mail-desk")
        ?.dispatchEvent(new Event("replychange"));
      document
        .querySelector(".exhibit-layout, .art-inspector")
        ?.dispatchEvent(new Event("letterarrival"));
      const brief = gameRules.commissionBrief(result.job);

      showGameNotice(
        "새 의뢰서가 도착했어요",
        brief.client + "의 부탁 · " + brief.title,
        "commission",
      );
    }
  } finally {
    if (requestingLetter === token) requestingLetter = null;
  }
}
