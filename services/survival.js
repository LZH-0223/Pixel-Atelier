"use strict";

const jobs = require("./commissions");
const types = require("../public/js/visitorProfiles");
const comments = require("../public/js/data/visitorDialogue");
const config = require("../config/publicConfig");
const {
  regions,
  id,
  evaluatePainting,
  validTitle,
} = require("../public/js/gameRules");

// 기본 자릿세에 전체 생존 일차 기준 3일 단위 인상액을 더함
function rentFor(region, day) {
  return region.baseRent + Math.floor((day - 1) / 3) * region.rentStep;
}

// 저장 기록에서 개방한 영업지와 초대장 복원
function venueBook(saved) {
  const last = Math.max(
    0,
    regions.findIndex((r) => r.id === saved?.region),
  );
  const prior = saved?.venues;
  const open = prior
    ? [...prior.open]
    : regions.slice(0, last + 1).map((r) => r.id);
  const letters = prior ? prior.letters.map((letter) => ({ ...letter })) : [];

  // 명성이 입점 조건을 충족하면 중복되지 않는 초대장 생성
  for (const region of regions.slice(1)) {
    if (
      !letters.some((l) => l.region === region.id) &&
      (open.includes(region.id) || saved?.reputation >= region.reputation)
    ) {
      letters.push({
        receivedAt: Date.now(),
        region: region.id,
        day: saved?.completedDay || 1,
        read: open.includes(region.id),
      });
    }
  }

  return { open, letters };
}

// 초대장 읽음, 입점비 지불, 영업지 선택에 따라 저장 상태 변경
function changeVenue(save, action, id) {
  const region = regions.find((r) => r.id === id);
  check(
    region && ["read", "pay", "select"].includes(action),
    "영업 장소를 확인하세요.",
  );
  const book = venueBook(save);
  const letter = book.letters.find((l) => l.region === id);

  if (action === "select") {
    check(book.open.includes(id), "입점 등록이 필요해요.", 409);
    save.region = id;
  } else {
    check(letter, "도착한 초대장이 없어요.", 409);
    letter.read = true;
    if (action === "pay" && !book.open.includes(id)) {
      check(save.money >= region.fee, "입점비가 부족해요.", 409);
      save.money -= region.fee;
      book.open.push(id);
    }
  }

  save.venues = book;
  return { venues: book, nextRegion: save.region, availableMoney: save.money };
}

function check(condition, message, status = 400) {
  if (!condition) {
    throw Object.assign(new Error(message), { status });
  }
}

function validId(value) {
  return typeof value === "string" && /^[a-f0-9]{24}$/.test(value);
}

function cleanTitle(value) {
  check(validTitle(value), "제목을 1-30자로 입력하세요.");
  return value.trim();
}

// 방문객의 등장 시각과 구매 예산 결정
function makeVisit(type, region, at) {
  const [lo, hi] = types[type].budget;
  return {
    id: id(),
    at,
    type,
    budget:
      Math.floor(
        ((lo + Math.floor(Math.random() * (hi - lo + 1))) *
          region.budgetMultiplier) /
          5,
      ) * 5,
    seen: [],
  };
}

// 저장된 작품을 배치하고 하루 방문 일정 생성
function begin(saved, art, now = Date.now()) {
  const regionIndex = Math.max(
    0,
    regions.findIndex((r) => r.id === saved?.region),
  );
  const region = regions[regionIndex],
    day = saved?.nextDay || 1;
  const book = structuredClone(saved?.jobs || []);
  const active = book.at(-1);

  if (active && !active.result && active.dueDay == null)
    active.dueDay = day + 2;

  for (const job of book) {
    if (job.day === day && !job.read && !job.parcel && !job.result)
      job.arrivalSecond ??= jobs.deliverySecond();

    if (
      job.replyDay === day ||
      (job.result?.expired && job.finished + 1 === day)
    ) {
      job.replySecond ??= jobs.deliverySecond();
    }
  }

  // 지역별 가중치에 따라 방문객 유형과 등장 시각을 미리 결정
  const visits = [];
  for (
    let at = config.npc.firstSpawn;
    at < config.roundSeconds;
    at +=
      config.npc.spawnMin +
      Math.random() * (config.npc.spawnMax - config.npc.spawnMin)
  ) {
    let roll = Math.random() * 100;
    const type = Object.keys(types).find(
      (key) => (roll -= types[key].weights[regionIndex]) < 0,
    );

    visits.push(makeVisit(type, region, at));
  }

  return {
    token: id(),
    gameId: saved?.gameId || id(),
    day,
    region: region.id,
    venues: venueBook(saved),
    jobs: book,
    pendingBrief: Boolean(saved?.pendingBrief),
    briefAttempts: 0,
    briefBlocked: saved?.briefBlocked,
    rent: rentFor(region, day),

    // 이전 결산 자산과 명성을 새 라운드의 기준값으로 사용
    openingMoney: saved?.money ?? config.startMoney,
    openingRep: saved?.reputation ?? config.startReputation,
    started: now,
    pausedAt: null,
    art,
    visits,
    sales: [],
    offers: [],
  };
}

// 일시정지 시간을 뺀 실제 영업 시간
function elapsed(r, now) {
  return ((r.pausedAt ?? now) - r.started) / 1000;
}

// 영업 시작 후 발생한 거래와 의뢰 보상 집계
function ledger(r) {
  const revenue = r.sales.reduce((n, s) => n + s.price, 0);
  // 판매 작품의 평가 점수 구간에 따라 명성 1-3 증가
  const gain = r.sales.reduce(
    (n, s) => n + (s.score >= 90 ? 3 : s.score >= 80 ? 2 : 1),
    0,
  );

  // 오늘 완료된 의뢰에서 발생한 보상만 집계
  const awards = (r.jobs || []).filter(
    (job) => job.finished === r.day && job.result,
  );
  const commissionMoney = awards.reduce(
    (sum, job) => sum + job.result.money,
    0,
  );
  const rep = awards.reduce((sum, job) => sum + job.result.appliedRep, 0);

  return {
    commissionMoney,
    money: commissionMoney + r.openingMoney + revenue - (r.venueFees || 0),
    reputation: r.openingRep + gain + rep,
    revenue,
    gain: gain + rep,
  };
}

// 일시정지 상태에서 초대장 읽음과 입점비 결제를 처리
function roundMail(r, action, region) {
  check(
    ["pay", "read"].includes(action) &&
      r.pausedAt != null &&
      elapsed(r, Date.now()) < config.roundSeconds,
    "우편함을 다시 열어 주세요.",
    409,
  );
  const { money } = ledger(r);
  const view = changeVenue(
    {
      region: r.region,
      venues: r.venues,
      reputation: r.openingRep,
      money,
    },
    action,
    region,
  );

  // 실제 차감된 입점 비용을 당일 장부에 누적
  r.venueFees = (r.venueFees || 0) + money - view.availableMoney;
  r.venues = view.venues;
  return { venues: r.venues, money: view.availableMoney };
}

// 제출한 작품에 의뢰 번호와 답장 도착 일정 연결
function postPainting(r, day, parcel, paintingId = null, jobId) {
  const job = r.jobs?.find(
    (j) => j.day === day && (jobId ? j.id === jobId : true),
  );
  check(job, "진행 중인 의뢰를 확인하세요.", 409);
  if (job.parcel === parcel) return job;
  check(
    r.day > job.day || elapsed(r, Date.now()) >= (job.arrivalSecond || 0),
    "아직 도착하지 않은 의뢰예요.",
    409,
  );
  check(!job.result && !job.parcel, "이미 그림을 보낸 의뢰예요.", 409);
  check(job.brief?.letter, "현재 제출할 수 있는 의뢰가 아닙니다.", 409);
  check(
    r.day <= (job.dueDay ?? Infinity) &&
      elapsed(r, Date.now()) < config.roundSeconds,
    "의뢰 마감 전에 그림을 보내 주세요.",
    409,
  );

  // 전시 작품을 의뢰에 제출하면 슬롯과 구매 제안 제거
  if (paintingId) {
    const art = r.art.find(
      (p) => p.id === paintingId && p.status === "exhibited",
    );
    check(art, "현재 전시 중인 작품을 선택하세요.", 409);
    art.status = "submitted";
    art.slot = null;
    r.offers = r.offers.filter((offer) => offer.paintingId !== paintingId);
  }

  job.sentAt = Date.now();
  job.replyDay = r.day + 1;
  job.replySecond = jobs.deliverySecond();
  job.parcel = parcel;

  return job;
}

// 도착한 답장 확인 후 보상 반영
function collectReply(r, parcel, assessment) {
  const job = r.jobs?.find((j) => j.parcel === parcel);
  check(job, "보낸 작품을 확인하세요.", 409);
  check(
    r.day > (job.replyDay ?? r.day) ||
      (r.day === (job.replyDay ?? r.day) &&
        elapsed(r, Date.now()) >= (job.replySecond || 0)),
    "아직 도착하지 않은 답장이에요.",
    409,
  );

  // 이미 보상을 받은 의뢰는 다시 반영하지 않음
  if (!job.result) {
    const { replyTitle, replyBody, money, rep } = assessment;
    job.result = {
      replyTitle,
      replyBody,
      money,
      appliedRep: Math.max(-ledger(r).reputation, rep),
    };
    job.repliedAt = Date.now();
    job.finished = r.day;
  }

  const { money, reputation } = ledger(r);

  return { jobs: r.jobs, money, reputation };
}

// 화면에 필요한 라운드 정보만 반환
function startView(r) {
  return {
    gameId: r.gameId,
    venues: r.venues || venueBook(r),
    jobs: r.jobs || [],
    pendingBrief: r.pendingBrief,
    token: r.token,
    day: r.day,
    region: r.region,
    rent: r.rent,
    ...ledger(r),
    art: r.art,
    visits: r.visits.map(({ id, at, type }) => ({ id, at, type })),
    seconds: config.roundSeconds,
  };
}

// 영업 중 조작을 현재 라운드에 반영
function act(r, action, data, now = Date.now()) {
  const t = elapsed(r, now);

  // 일시정지 요청을 다른 행동의 영업 시간 검사보다 먼저 처리
  if (action === "pause") {
    if (data.paused && r.pausedAt === null && t < config.roundSeconds)
      r.pausedAt = now;

    // 일시정지 기간을 영업 경과 시간에서 제외하기 위해 시작 시각 보정
    if (!data.paused && r.pausedAt !== null) {
      r.started += now - r.pausedAt;
      r.pausedAt = null;
    }

    return { seconds: Math.max(0, config.roundSeconds - elapsed(r, now)) };
  }

  check(
    r.pausedAt === null && t < config.roundSeconds,
    "영업이 정지되었거나 마감되었어요.",
    409,
  );

  // 슬롯 번호와 점유 상태를 검사하고 새 전시 작품 등록
  if (action === "exhibit") {
    check(
      Number.isInteger(data.slot) && data.slot >= 0 && data.slot < config.slots,
      "전시 위치를 선택하세요.",
    );
    check(
      !r.art.some((p) => p.status === "exhibited" && p.slot === data.slot),
      "이미 그림이 걸려 있어요.",
      409,
    );

    const p = {
      id: id(),
      title: cleanTitle(data.title),
      slot: data.slot,
      features: data.features,
      status: "exhibited",
      createdDay: r.day,
    };
    r.art.push(p);

    return { painting: p };
  }

  // 기존 제안 형식을 호환하고 유효 시간이 지난 제안 제거
  const pending = r.offers ?? (r.offer ? [r.offer] : []);

  r.offers = pending.filter((offer) => offer.until > t);
  delete r.offer;
  if (action === "respond") return respondToOffer(r, data);

  const p = r.art.find(
    (p) => p.id === data.paintingId && p.status === "exhibited",
  );

  check(p, "현재 전시 중인 작품을 찾을 수 없어요.", 409);
  // 전시 중인 작품의 제목만 수정
  if (action === "rename") {
    p.title = cleanTitle(data.title);
    return { title: p.title };
  }

  // 폐기 상태로 변경하고 전시 위치 및 구매 제안 해제
  if (action === "discard") {
    p.status = "discarded";
    p.slot = null;
    r.offers = r.offers.filter((item) => item.paintingId !== p.id);
    return {};
  }

  check(action === "observe", "알 수 없는 요청입니다.");
  return observePainting(r, p, data, t);
}

// 수락, 거절, 협상 결과를 거래 기록에 반영
function respondToOffer(r, data) {
  const offer = r.offers.find((item) => item.id === data.offerId);
  check(offer, "종료된 구매 제안이에요.", 409);

  const p = r.art.find((p) => p.id === offer.paintingId);
  check(p?.status === "exhibited", "전시가 종료된 작품이에요.", 409);
  check(
    ["accept", "refuse", "negotiate"].includes(data.choice),
    "거래 선택을 확인하세요.",
  );

  // 협상은 입력 가격을, 수락과 거절은 최초 제안 가격 사용
  const price = data.choice === "negotiate" ? data.price : offer.price;
  check(
    Number.isInteger(price) &&
      price % config.priceStep === 0 &&
      price >= offer.price &&
      price <= offer.price * 2,
    "협상 가격 범위를 확인하세요.",
  );

  // 응답한 제안을 제거하여 같은 제안에 반복 응답하지 못하도록 처리
  r.offers = r.offers.filter((item) => item.id !== offer.id);
  if (data.choice === "refuse" || price > offer.max) return { sold: false };

  // 판매 성공 시 작품 상태와 슬롯을 변경하고 거래 내역 기록
  p.status = "sold";
  p.soldPrice = price;
  p.slot = null;
  r.sales.push({
    paintingId: p.id,
    npcType: offer.type,
    score: offer.score,
    price,
  });

  return {
    sold: true,
    paintingId: p.id,
    price,
    ...ledger(r),
  };
}

// 방문객 취향으로 작품 평가와 구매 제안 결정
function observePainting(r, p, data, t) {
  const visit = r.visits.find((v) => v.id === data.visitId);
  check(
    visit && t >= visit.at - 0.5 && t < visit.at + 60,
    "방문 시간이 지났어요.",
    409,
  );

  // 이전 방문 기록 형식을 호환하고 중복 감상 또는 구매 제한
  if (visit.reviewed == null) visit.reviewed = visit.seen.length > 0;
  if (visit.reviewed || visit.used || visit.seen.includes(p.id)) return {};

  // 같은 작품에 이미 구매 제안이 있다면 추가 제안 방지
  if (!data.viewOnly && r.offers.some((item) => item.paintingId === p.id))
    return {};

  visit.seen.push(p.id);
  const profile = types[visit.type];

  // 공통 게임 규칙을 이용해 NPC 취향 점수와 반응 계산
  const { score, review } = evaluatePainting(visit.type, p, visit.id);

  if (!review) return {};
  visit.reviewed = true;

  // 같은 NPC 유형의 직전 대사를 기억해 연속 반복 방지
  const recent = (r.lastReviews ??= {});
  const key = visit.type + "-" + review.tone,
    lines = comments[visit.type][review.tone];

  if (recent[key] === review.line) {
    const index = lines.indexOf(review.line);
    review.line =
      lines[
        review.tone === "critique" ? index ^ 1 : (index + 1) % lines.length
      ];
  }

  recent[key] = review.line;
  if (score < config.npc.minScore || data.viewOnly) return { review };

  // 예산과 평가 점수에 따라 최대 허용가를 계산하고 최초 제안 비율 적용
  const step = config.priceStep;
  const max =
    step * Math.floor((visit.budget * (0.35 + (0.65 * score) / 100)) / step);
  const price = Math.max(step, step * Math.floor((max * profile.ratio) / step));

  // 구매 제안 유효 시간은 라운드 마감 시각을 넘지 않도록 설정
  const offer = {
    id: id(),
    paintingId: p.id,
    visitId: visit.id,
    price,
    type: visit.type,
    startedAt: t,
    until: Math.min(t + config.offerSeconds, config.roundSeconds),
  };

  visit.used = true;

  // 최대 허용 가격과 내부 평가 점수는 서버 상태에만 저장
  r.offers.push({ ...offer, max, score });
  return { offer, review };
}

// 매출과 자릿세를 정산해 다음 날 영업 여부 결정
function settle(r, now = Date.now()) {
  const remaining = config.roundSeconds - elapsed(r, now);
  // 서버 기준으로 영업 시간이 남아 있으면 아직 결산하지 않음
  if (remaining > 0.1) return { remaining };

  // | [])|제출하지 않고 기한을 넘긴 의뢰를 마감 처리
  for (const job of r.jobs || []) {
    if (!job.result && !job.parcel && job.dueDay <= r.day)
      jobs.expire(job, r.day, ledger(r).reputation);
  }

  // 당일 수익을 집계하고 자릿세 차감 후 생존 여부 결정
  const { money, reputation, revenue, gain, commissionMoney } = ledger(r),
    closingMoney = money - r.rent;
  const venues = venueBook({ ...r, reputation, completedDay: r.day });

  return {
    day: r.day,
    gameId: r.gameId,
    jobs: [...r.jobs],
    commissionMoney,
    openingMoney: r.openingMoney,
    venueFees: r.venueFees || 0,
    revenue,
    rent: r.rent,
    closingMoney,
    reputation,
    gain,
    region: r.region,
    nextRegion: r.region,
    venues,
    availableMoney: closingMoney,
    status: closingMoney < 0 ? "bankrupt" : "active",
    sales: r.sales.length,
  };
}

module.exports = {
  begin,
  startView,
  act,
  settle,
  elapsed,
  venueBook,
  changeVenue,
  roundMail,
  postPainting,
  collectReply,
  check,
  id,
  validId,
  cleanTitle,
};
