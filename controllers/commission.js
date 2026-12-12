"use strict";

const mongoose = require("mongoose");
const {
  CommissionParcel: Parcel,
  LiveRound,
  GameState,
  LiveImage,
  Painting,
} = require("../models");
const { decodeSubmission } = require("../services/imageAnalysis");
const { judge } = require("../services/commissionJudge");
const engine = require("../services/survival");
const api = require("../middlewares/api");

const { validId } = engine;

// 새 그림 또는 전시작을 의뢰인에게 발송
async function submitCommission(req, userId, res) {
  const { token, day, title, image, parcel, paintingId = null } = req.body;

  engine.check(
    validId(token) &&
      Number.isInteger(day) &&
      validId(parcel) &&
      (paintingId === null || validId(paintingId)),
    "의뢰와 작품을 확인하세요.",
  );
  // 현재 사용자와 라운드 토큰으로 접근 대상 제한
  const query = { userId, "round.token": token };
  const job = await mongoose.connection.transaction(async (session) => {
    const live = await LiveRound.findOne(query).session(session).lean();
    engine.check(live, "영업이 종료되었어요.", 409);
    // 같은 제출 번호로 재요청하면 기존 접수 결과 반환
    const previous = live.round.jobs.find((job) => job.parcel === parcel);

    if (previous?.parcel === parcel) return previous;
    engine.check(
      process.env.GEMINI_API_KEY?.trim(),
      "지금은 의뢰인에게 그림을 보낼 수 없어요. 잠시 뒤 다시 시도해 주세요.",
      503,
    );
    // 의뢰 유효성과 마감 조건을 검사하고 작품 제출 상태 반영
    const job = engine.postPainting(
      live.round,
      day,
      parcel,
      paintingId,
      req.body.jobId,
    );
    let name, bytes;

    // 기존 전시 작품은 제작 일차에 맞는 임시 또는 영구 이미지 조회, 새 그림은 직접 검증
    if (paintingId) {
      const art = live.round.art.find((p) => p.id === paintingId);
      const owner = { _id: paintingId, userId };
      const picture =
        art.createdDay === live.round.day
          ? await LiveImage.findOne({ ...owner, token }).session(session)
          : await Painting.findOne({
              ...owner,
              gameId: live.round.gameId,
            }).session(session);

      engine.check(picture, "전시 작품을 불러오지 못했어요.", 409);
      name = art.title;
      bytes = picture.image;
    } else {
      name = engine.cleanTitle(title);
      bytes = decodeSubmission(image).bytes;
    }

    // 감정에 사용할 그림과 제목을 의뢰 전용 컬렉션에 저장
    await Parcel.create([{ _id: parcel, userId, title: name, image: bytes }], {
      session,
    });
    await LiveRound.updateOne(
      query,
      { $set: { round: live.round } },
      { session },
    );
    return job;
  });

  res.status(202);
  return { job };
}

// 제출한 그림의 감정 결과 보관
async function reviewParcel(req, userId, res) {
  const { parcel, token } = req.body;
  engine.check(validId(parcel) && validId(token), "보낸 작품을 확인하세요.");

  const live = await LiveRound.findOne({ userId, "round.token": token })
    .select("round.jobs")
    .lean();
  const job = live?.round.jobs.find((job) => job.parcel === parcel);

  engine.check(job?.parcel === parcel, "보낸 작품을 찾지 못했어요.", 409);

  const owner = { _id: parcel, userId };
  const lease = engine.id();
  // 우편함을 여러 번 열어도 그림 한 점당 감정은 한 번
  // 결과가 없고 예약이 비어 있거나 만료된 작품만 감정 예약
  const item = await Parcel.findOneAndUpdate(
    {
      ...owner,
      assessment: null,
      $or: [{ until: null }, { until: { $lte: new Date() } }],
    },
    { $set: { lease, until: new Date(Date.now() + 50000) } },
    { new: true },
  );

  // 다른 요청이 감정 중이거나 이미 결과가 있는지 확인
  if (!item) {
    const existing = await Parcel.findOne(owner).select("assessment").lean();
    engine.check(existing, "보낸 작품을 찾지 못했어요.", 404);
    if (!existing.assessment) res.status(202);
    return { ready: Boolean(existing.assessment) };
  }

  const lock = { ...owner, lease };
  let assessment;

  try {
    // DB 예약 이후 외부 AI 감정을 수행
    assessment = await judge(job, item.image, item.title);
  } catch (error) {
    console.warn("의뢰 그림 평가 실패", error.message);
    // 실패하면 해당 예약을 해제하여 재시도 가능하게 처리
    await Parcel.updateOne(lock, { $unset: { lease: 1, until: 1 } });
    res.status(503);
    return {
      error: "보낸 그림은 보관 중이에요. 우편함에서 다시 답장을 요청해 주세요.",
    };
  }

  // 예약 번호가 여전히 일치할 때만 감정 결과 저장
  const saved = await Parcel.updateOne(lock, {
    $set: { assessment },
    $unset: { lease: 1, until: 1 },
  });

  return { ready: saved.modifiedCount === 1 };
}

// 도착한 답장 확인 후 보상 반영
async function collectReply(req, userId) {
  const { token, parcel } = req.body;
  engine.check(validId(parcel) && validId(token), "답장을 확인하세요.");
  return mongoose.connection.transaction(async (session) => {
    const query = { userId, "round.token": token };
    const live = await LiveRound.findOne(query).session(session).lean();

    engine.check(live, "영업이 종료되었어요.", 409);
    const item = await Parcel.findOne({ _id: parcel, userId })
      .select("assessment")
      .session(session)
      .lean();

    engine.check(item?.assessment, "의뢰인이 그림을 살펴보고 있어요.", 409);
    // 답장 도착 여부 확인 및 보상과 명성 반영
    const result = engine.collectReply(live.round, parcel, item.assessment);

    await LiveRound.updateOne(
      query,
      { $set: { round: live.round } },
      { session },
    );
    return result;
  });
}

// 의뢰서와 답장의 읽음 상태를 따로 기록
async function readJob(req, userId) {
  const { day, reply, token } = req.body;
  engine.check(
    validId(token) && Number.isInteger(day) && typeof reply === "boolean",
    "편지를 확인하세요.",
  );
  // 의뢰서 읽음과 답장 읽음을 서로 다른 필드로 관리
  const field = reply ? "replyRead" : "read";

  await mongoose.connection.transaction(async (session) => {
    const live = await LiveRound.findOne({ userId, "round.token": token })
      .session(session)
      .lean();
    const index =
      live?.round.jobs?.findIndex(
        (job) =>
          job.day === day && (!req.body.jobId || job.id === req.body.jobId),
      ) ?? -1;

    engine.check(
      index >= 0 && (!reply || live.round.jobs[index].result),
      "편지를 찾지 못했어요.",
      404,
    );
    await LiveRound.updateOne(
      { _id: live._id },
      { $set: { ["round.jobs." + index + "." + field]: true } },
      { session },
    );
    const match = reply ? { day, result: { $exists: true } } : { day };

    match.id = live.round.jobs[index].id || { $exists: false };
    // 결산 저장 기록에도 해당 편지의 읽음 상태 반영
    await GameState.updateOne(
      { userId, gameId: live.round.gameId, jobs: { $elemMatch: match } },
      { $set: { ["jobs.$." + field]: true } },
      { session },
    );
  });

  return {};
}

module.exports = {
  submitCommission: api(submitCommission),
  reviewParcel: api(reviewParcel),
  collectReply: api(collectReply),
  readJob: api(readJob),
};
