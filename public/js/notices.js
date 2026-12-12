"use strict";

const noticeHost = $("offerNotices");

// 게임 화면과 열린 대화창 위에 알림 표시
function showNotices(raise = false) {
  if (!noticeHost.childElementCount) return;

  if (typeof noticeHost.showPopover === "function") {
    if (raise && noticeHost.matches(":popover-open")) noticeHost.hidePopover();
    if (!noticeHost.matches(":popover-open")) noticeHost.showPopover();
  } else {
    const parent = document.querySelector("dialog[open]") || document.body;
    if (noticeHost.parentElement !== parent) parent.append(noticeHost);
  }
}

// 대화창 열림 상태가 달라질 때 알림 레이어를 다시 표시
const noticeLayerObserver = new MutationObserver(() => showNotices(true));

for (const dialog of document.querySelectorAll("dialog")) {
  noticeLayerObserver.observe(dialog, {
    attributes: true,
    attributeFilter: ["open"],
  });
}

// NPC 구매 제안 알림을 표시하고 일정 시간 뒤 제거
function notifyOffer(offer, painting) {
  const host = noticeHost,
    item = el("div", undefined, "offer-notice");
  const picture = image(painting),
    body = el("div");

  picture.alt = "";
  body.append(
    el("strong", visitorProfiles[offer.type].name + "의 구매 제안"),
    el("span", "「" + painting.title + "」 · " + offer.price + " G"),
  );
  item.append(picture, body);
  host.append(item);
  showNotices();

  function dismiss() {
    clearTimeout(timer);
    item.remove();
    if (!host.childElementCount && host.hidePopover) host.hidePopover();
  }

  const timer = setTimeout(dismiss, 3100);

  return dismiss;
}

const bannerTimers = new Map();

// 동일 유형의 기존 배너를 제거하고 영업 관련 알림을 표시
function showGameNotice(title, detail = "", kind = "info") {
  function dismiss(card) {
    clearTimeout(bannerTimers.get(card));
    bannerTimers.delete(card);
    card.remove();

    if (
      !noticeHost.childElementCount &&
      noticeHost.hidePopover &&
      noticeHost.matches(":popover-open")
    )
      noticeHost.hidePopover();
  }

  for (const card of bannerTimers.keys()) {
    if (!title || card.dataset.kind === kind) dismiss(card);
  }

  if (!title || !inRound()) return;
  const card = el("div", undefined, "game-banner");

  card.dataset.kind = kind;
  const emblem = el("span", undefined, "banner-emblem");

  emblem.setAttribute("aria-hidden", "true");
  const copy = el("div", undefined, "banner-copy");
  copy.append(el("strong", title));

  if (detail) copy.append(el("small", detail));
  card.append(emblem, copy);
  noticeHost.prepend(card);
  showNotices(true);
  bannerTimers.set(
    card,
    setTimeout(() => dismiss(card), 6500),
  );
}
