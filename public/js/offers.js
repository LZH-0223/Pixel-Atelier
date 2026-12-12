"use strict";

const activeOffers = new Map();
const field = document.querySelector(".playfield"),
  offerStack = $("offerBar"),
  hud = document.querySelector(".stage-hud");

// 동시에 들어온 구매 제안이 화면에 맞도록 배치
function fitOfferStack() {
  field.style.setProperty(
    "--speech-top",
    hud.offsetTop + hud.offsetHeight + 6 + "px",
  );
  const stackHeight = offerStack.hidden ? 0 : offerStack.offsetHeight;
  const bottomGap = parseFloat(getComputedStyle($("streetOffer")).bottom) || 0;
  const needed =
    hud.offsetTop + hud.offsetHeight + stackHeight + bottomGap + 12;

  field.style.setProperty(
    "--stack-space",
    stackHeight ? Math.ceil(needed) + "px" : "0px",
  );
}

const fitObserver = new ResizeObserver(fitOfferStack);
fitObserver.observe(offerStack);
fitObserver.observe(hud);

// 수락, 협상, 거절용 아이콘 버튼에 이벤트 연결
function iconAction(label, kind, fn) {
  const control = btn("", fn, "tile-icon tile-" + kind);
  control.setAttribute("aria-label", label);
  control.title = label;
  return control;
}

// 작품별 구매 제안과 관련 알림을 제거하고 제안 목록 갱신
function clearOffer(paintingId) {
  if (paintingId === undefined) {
    for (const key of [...activeOffers.keys()]) clearOffer(key);
    return;
  }

  const entry = activeOffers.get(paintingId);
  if (!entry) return;

  activeOffers.delete(paintingId);
  entry.card.remove();
  entry.dismissNotice();
  offerStack.hidden = activeOffers.size === 0;
}

// 남은 제안 시간과 협상 금액 표시
function updateOffers() {
  const elapsed = publicConfig.roundSeconds - state.seconds;
  for (const [id, entry] of activeOffers) {
    const left = entry.offer.until - elapsed;
    if (left <= 0) {
      street.react(entry.offer.visitId, false);
      clearOffer(id);
      continue;
    }

    const duration = entry.offer.until - entry.offer.startedAt;
    entry.offer.fraction = Math.max(0, Math.min(1, left / duration));
    entry.meter.value = entry.offer.fraction;
    entry.time.textContent = left <= duration / 3 ? "곧 떠나요" : "기다리는 중";
  }
}

// 서버로 NPC 감상 요청을 보내 평가 반응과 구매 제안 수신
async function observe(visitId, painting, viewOnly = false) {
  const token = state.token;
  if (!inRound()) return;

  try {
    const { offer, review } = await store.action("observe", {
      visitId,
      paintingId: painting.id,
      viewOnly,
    });

    if (
      !inRound() ||
      token !== state.token ||
      !state.slots.includes(painting)
    ) {
      return;
    }

    if (!offer) return { review };

    const card = el("article", undefined, "offer-card");
    const details = el("div", undefined, "offer-details"),
      customer = el(
        "small",
        visitorProfiles[offer.type].name + " · 전시 " + (painting.slot + 1),
      );
    const title = el("strong", painting.title),
      amount = el("b", offer.price + " G", "offer-price");
    const thumbnail = image(painting);

    thumbnail.alt = "";
    details.append(customer, title, amount);
    card.append(thumbnail, details);

    const timer = el("div", undefined, "offer-timer"),
      meter = el("progress"),
      time = el("span");
    meter.max = 1;
    meter.value = 1;
    meter.setAttribute("aria-label", "구매 제안 남은 시간");
    timer.append(meter, time);

    const msg = feedback(),
      actions = el("div", undefined, "art-actions");
    card.append(timer, actions, msg);
    card.setAttribute("aria-label", painting.title + " 구매 제안");
    let busy = false;

    // 현재 유효한 제안인지 확인하고 서버에 거래 선택 전달
    async function respond(choice, price) {
      if (
        busy ||
        !canWork() ||
        activeOffers.get(painting.id)?.offer.id !== offer.id
      ) {
        return;
      }

      busy = true;
      try {
        const r = await store.action("respond", {
          offerId: offer.id,
          choice,
          price,
        });
        if (token !== state.token) return;

        street.react(offer.visitId, r.sold);
        if (activeOffers.get(painting.id)?.offer.id === offer.id)
          clearOffer(painting.id);

        // 판매 성공 응답에 따라 자산, 명성과 전시 슬롯 갱신
        if (r.sold) {
          state.money = r.money;
          state.reputation = r.reputation;
          if (state.slots[painting.slot] === painting)
            state.slots[painting.slot] = null;

          painting.status = "sold";
          painting.slot = null;

          renderSlots();
          renderClock();
        }
      } catch (e) {
        msg.textContent = e.message;
      } finally {
        busy = false;
      }
    }

    // 최초 가격부터 허용 입력 범위까지 금액을 조절하는 협상 UI
    function negotiate() {
      let price = offer.price;
      const stepper = el("div", undefined, "price-stepper"),
        value = el("output");

      value.setAttribute("aria-label", "협상 가격");
      value.setAttribute("aria-live", "polite");

      const step = publicConfig.priceStep;
      const less = btn("‹", () => update(-step));
      const more = btn("›", () => update(step));

      less.setAttribute("aria-label", "가격 " + step + " G 낮추기");
      more.setAttribute("aria-label", "가격 " + step + " G 높이기");

      // 최초 제안가와 두 배 사이로 협상 금액 제한
      function update(delta) {
        price = Math.max(offer.price, Math.min(offer.price * 2, price + delta));
        value.textContent = price + " G";
        less.disabled = price === offer.price;
        more.disabled = price === offer.price * 2;
      }

      stepper.append(less, value, more);
      update(0);
      const decision = el("div", undefined, "price-decisions");

      decision.append(
        btn("제시", () => respond("negotiate", price), "primary"),
        btn("취소", choices),
      );

      actions.classList.add("bargaining");
      actions.replaceChildren(stepper, decision);
      more.focus({ preventScroll: true });
    }

    // 수락, 협상, 거절 기본 버튼을 복원
    function choices() {
      actions.classList.remove("bargaining");
      actions.replaceChildren(
        iconAction("수락", "accept", () => respond("accept")),
        iconAction("협상", "deal", negotiate),
        iconAction("거절", "refuse", () => respond("refuse")),
      );
    }

    choices();
    offerStack.prepend(card);
    offerStack.hidden = false;

    // 작품 ID별 제안, 카드, 타이머와 알림 삭제 함수 관리
    activeOffers.set(painting.id, {
      offer,
      card,
      title,
      meter,
      time,
      dismissNotice: notifyOffer(offer, painting),
    });
    updateOffers();

    return { offer, review };
  } catch (e) {
    if (inRound() && token === state.token) showGameNotice(e.message);
  }
}
