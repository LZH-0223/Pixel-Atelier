"use strict";

const { commissionSenders } = require("../config/publicConfig");

// 영업 시작을 기준으로 편지가 도착할 초 선택
function deliverySecond() {
  return 25 + Math.floor(Math.random() * 126);
}

// 영업지와 이전 의뢰 기록에서 다음 의뢰인 선택
function next(book, day, region, sold, retry = false) {
  const last = book.at(-1);

  // 첫 의뢰는 판매가 있었을 때 준비하며 재시도는 별도 조건으로 처리
  if (!retry && !last && !sold) return null;
  if (
    !retry &&
    last?.result &&
    (day + 1 < last.nextDay || day <= last.finished)
  )
    return null;
  if (
    !retry &&
    book.some(
      (job) =>
        !job.result && (job.parcel || (job.brief?.letter && day < job.dueDay)),
    )
  )
    return null;

  // 현재 영업지 소속이며 직전 의뢰와 같은 인덱스가 아닌 의뢰인 후보 구성
  const options = [];

  commissionSenders.forEach((sender, kind) => {
    if (sender.region === region && kind !== last?.kind) options.push(kind);
  });
  const kind = options[Math.floor(Math.random() * options.length)];

  // 다음 의뢰의 도착일, 마감일, 다음 발생 가능 일차 설정
  return {
    kind,
    receivedAt: Date.now(),
    day: day + 1,
    dueDay: day + 3,
    nextDay: day + 3 + Math.floor(Math.random() * 2),
  };
}

// 마감이 지난 의뢰에 실망한 답장과 명성 차감 기록
function expire(job, day, reputation) {
  const { lateTitle, lateLetter } = job.brief || {};
  if (!lateTitle || !lateLetter) return;

  job.replySecond = deliverySecond();
  job.finished = day;
  job.repliedAt = Date.now();
  job.result = {
    expired: true,
    money: 0,
    appliedRep: reputation > 0 ? -1 : 0,
    replyTitle: lateTitle,
    replyBody: lateLetter,
  };
}

module.exports = { next, expire, deliverySecond };
