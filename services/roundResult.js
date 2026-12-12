"use strict";

const {
  GameState,
  Painting,
  DailyResult,
  Record,
  LiveRound,
  LiveImage,
  CommissionParcel,
} = require("../models");
const engine = require("./survival");
const { slots: slotCount } = require("../config/publicConfig");

// 작품 ID로 PNG 조회 API 주소 생성
function picture(id) {
  return "/api/paintings/" + id + "/image";
}

// 클라이언트용 작품 정보 구성
function publicArt({ id, title, slot, status, features, createdDay }) {
  return {
    id,
    title,
    slot,
    status,
    features,
    createdDay,
    image: picture(id),
  };
}

// 결산에 남길 작품과 전시 위치 저장
async function savePaintings(userId, round, token, session) {
  const slots = Array(slotCount).fill(null);

  for (const art of round.art) {
    const { title, status, slot } = art;

    // 폐기 또는 의뢰 제출된 작품은 정식 저장 대상에서 제외
    if (status === "discarded" || status === "submitted") continue;
    const fields = {
      title,
      status,
      slot,
      soldPrice: art.soldPrice ?? null,
    };

    // 오늘 만든 그림은 임시 이미지에서 신규 저장, 기존 그림은 상태만 수정
    if (art.createdDay === round.day) {
      const image = await LiveImage.findOne({
        _id: art.id,
        userId,
        token,
      }).session(session);

      engine.check(image, "임시 작품을 불러오지 못했습니다.", 409);
      await Painting.create(
        [
          {
            _id: art.id,
            userId,
            gameId: round.gameId,
            image: image.image,
            createdDay: round.day,
            features: art.features,
            ...fields,
          },
        ],
        { session },
      );
    } else {
      await Painting.updateOne(
        { _id: art.id, userId },
        { $set: fields },
        { session },
      );
    }

    // 미판매 작품의 ID를 다음 날 복원할 슬롯 위치에 기록
    if (status === "exhibited") slots[slot] = art.id;
  }

  return slots;
}

// 이번 생존 기록을 개인 최고 기록과 비교
async function updateBestDays(userId, day, summary, session) {
  const best = await Record.findOne({ userId }).session(session);

  // 생존 일수를 우선 비교하고 같으면 결산 후 자산으로 최고 기록 비교
  const improvesRecord =
    !best ||
    day > best.bestDays ||
    (day === best.bestDays && summary.closingMoney > best.assetsAtBestDays);

  // 파산한 날 또는 최고 기록 미달 시 기존 기록 유지
  if (summary.status !== "active" || !improvesRecord)
    return best?.bestDays || 0;

  await Record.updateOne(
    { userId },
    {
      $set: {
        bestDays: day,
        assetsAtBestDays: summary.closingMoney,
        achievedAt: new Date(),
      },
    },
    { upsert: true, session },
  );

  return day;
}

// 오늘의 정산액과 다음 날 이어하기 기록 저장
async function finishRound(userId, token, session) {
  // 이미 결산한 토큰이면 최근 저장 요약을 반환하여 중복 처리 방지
  const previous = await DailyResult.findOne({ userId, token })
    .session(session)
    .select("summary")
    .lean();
  if (previous) {
    return previous.summary;
  }

  const live = await LiveRound.findOne({ userId, "round.token": token })
    .session(session)
    .lean();

  engine.check(
    live,
    "종료된 라운드입니다. 메뉴에서 최근 결산을 확인하세요.",
    409,
  );

  const round = live.round;
  // 게임 엔진에서 마감 가능 여부와 최종 경제 상태 계산
  const summary = engine.settle(round);

  if (summary.remaining) return summary;

  // 생존한 경우 준비된 다음 날 의뢰 추가
  if (round.nextBrief && summary.status === "active")
    summary.jobs.push(round.nextBrief);
  const slotPaintingIds = await savePaintings(userId, round, token, session);

  // 이어하기에 필요한 다음 일차, 자산, 영업지, 의뢰 및 전시 슬롯 저장
  await GameState.updateOne(
    { userId },
    {
      $set: {
        gameId: round.gameId,
        completedDay: round.day,
        nextDay: round.day + 1,
        money: summary.closingMoney,
        reputation: summary.reputation,
        region: summary.nextRegion,
        jobs: summary.jobs,
        briefBlocked: round.briefBlocked || null,
        pendingBrief:
          summary.status === "active" && Boolean(round.pendingBrief),
        venues: summary.venues,
        status: summary.status,
        savedAt: new Date(),
        slotPaintingIds,
      },
      $inc: { version: 1 },
    },
    { upsert: true, session },
  );
  summary.bestDays = await updateBestDays(userId, round.day, summary, session);

  // 결산 화면에는 전시 중이거나 판매된 작품만 표시
  summary.art = round.art
    .filter((p) => p.status === "exhibited" || p.status === "sold")
    .map(({ id, title, status }) => ({
      id,
      title,
      status,
      image: picture(id),
    }));

  // 아직 결과가 없는 의뢰의 제출 이미지만 유지
  const pending =
    summary.status === "active"
      ? summary.jobs.filter((job) => job.parcel && !job.result)
      : [];

  await CommissionParcel.deleteMany(
    { userId, _id: { $nin: pending.map((job) => job.parcel) } },
    { session },
  );

  delete summary.jobs;
  delete summary.sales;

  // 최근 결산에 필요하지 않은 기존 게임 작품 정리
  await Painting.deleteMany(
    {
      userId,
      gameId: round.gameId,
      _id: { $nin: summary.art.map((p) => p.id) },
    },
    { session },
  );

  // 게임별 최근 결산 기록만 유지하도록 이전 기록 제거
  await DailyResult.deleteMany({ userId, gameId: round.gameId }, { session });
  await DailyResult.create(
    [{ userId, token, gameId: round.gameId, day: round.day, summary }],
    { session },
  );

  // 영구 저장에 성공한 임시 라운드와 이미지 제거
  await LiveRound.deleteOne({ _id: live._id }, { session });
  await LiveImage.deleteMany({ userId, token }, { session });
  return summary;
}

module.exports = { finishRound, publicArt, picture };
