"use strict";

const mongoose = require("mongoose");
const {
  User,
  GameState,
  Painting,
  DailyResult,
  Record,
  CommissionParcel: Parcel,
  LiveRound,
  LiveImage,
} = require("../models");
const engine = require("../services/survival");
const { generateBrief } = require("../services/briefDelivery");
const { decodeSubmission } = require("../services/imageAnalysis");
const { finishRound, publicArt, picture } = require("../services/roundResult");
const { listCollection } = require("./gallery");
const api = require("../middlewares/api");

const { validId } = engine;

// 임시 데이터의 TTL 만료 시각을 24시간 후로 지정
function temporaryExpiry() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000);
}

// 이어하기에 필요한 마지막 결산과 보관함 조회
const getGameState = api(async (req, userId) => {
  // 독립적인 저장 기록, 최고 기록, 보관함, 대표작 조회를 병렬 처리
  const [save, record, archive, user] = await Promise.all([
    GameState.findOne({ userId }).lean(),
    Record.findOne({ userId }).lean(),
    listCollection(userId),
    User.findById(userId).select("representativeArtId").lean(),
  ]);
  // 저장 기록과 일치하는 최근 결산 요약 조회
  const last =
    save &&
    (await DailyResult.findOne({
      userId,
      gameId: save.gameId,
      day: save.completedDay,
    })
      .select("summary")
      .lean());

  return {
    save,
    bestDays: record?.bestDays || 0,
    archive,
    representativeId: user?.representativeArtId,
    lastSummary: last && {
      ...last.summary,
      venues: engine.venueBook(save),
      availableMoney: save.money,
      nextRegion: save.region,
    },
  };
});

// 영업 중에는 초대장 처리, 결산 후에는 다음 영업지 선택
const updateVenue = api((req, userId) =>
  mongoose.connection.transaction(async (session) => {
    const { gameId, day, action, region, token } = req.body;
    engine.check(
      validId(gameId) && Number.isInteger(day),
      "영업 기록을 확인하세요.",
    );
    const save = await GameState.findOne({ userId, gameId })
      .session(session)
      .lean();
    // 사용자별 임시 영업 기록 조회
    const live = await LiveRound.findOne({ userId }).session(session).lean();

    // 라운드 토큰이 있으면 현재 영업 중의 초대장 요청으로 처리
    if (token) {
      engine.check(
        live?.round.token === token &&
          live.round.gameId === gameId &&
          live.round.day === day,
        "이 영업은 종료되었습니다.",
        409,
      );
      const round = live.round;
      const view = engine.roundMail(round, action, region);

      // 영업 중 초대장과 입점 비용을 임시 라운드에 반영
      await LiveRound.updateOne(
        { _id: live._id },
        {
          $set: {
            "round.venues": round.venues,
            "round.venueFees": round.venueFees,
          },
        },
        { session },
      );
      // 이미 저장된 초대장의 읽음 상태도 반영하여 다시 표시되지 않도록 처리
      if (save && action === "read") {
        const savedBook = engine.changeVenue(save, "read", region).venues;
        await GameState.updateOne(
          { _id: save._id },
          { $set: { venues: savedBook } },
          { session },
        );
      }

      return view;
    }

    engine.check(
      save && save.completedDay === day && save.status === "active" && !live,
      "최근 결산에서 다시 확인하세요.",
      409,
    );
    engine.check(
      action === "select",
      "결산에서는 영업지만 선택할 수 있습니다.",
    );
    const view = engine.changeVenue(save, action, region);

    await GameState.updateOne(
      { _id: save._id },
      {
        $set: { venues: save.venues, money: save.money, region: save.region },
        $inc: { version: 1 },
      },
      { session },
    );

    return view;
  }),
);

// 시작 방식에 맞춰 하루치 영업 기록 준비
function startGame(mode) {
  return api((req, userId) =>
    mongoose.connection.transaction(async (session) => {
      const live = await LiveRound.findOne({ userId }).session(session).lean();
      if (
        // 직전 시작 요청과 같은 ID일 경우 기존 응답 재사용
        live?.receipt?.id === req.body.requestId &&
        validId(req.body.requestId)
      ) {
        return live.receipt.output;
      }

      let save;

      // 새 게임은 이전 결산과 게임 작품을 삭제하고 이어하기는 생존 기록을 복원
      if (mode === "new") {
        await GameState.deleteOne({ userId }, { session });
        await DailyResult.deleteMany({ userId }, { session });
        await Painting.deleteMany({ userId }, { session });
      } else {
        save = await GameState.findOneAndUpdate(
          { userId, status: "active" },
          { $inc: { version: 1 } },
          { session },
        ).lean();
        engine.check(save, "이어갈 수 있는 결산 기록이 없습니다.", 409);
      }

      // 미판매 작품의 ID를 기준으로 이미지 바이너리를 제외한 정보 조회
      const paintings = save
        ? await Painting.find({
            userId,
            _id: { $in: save.slotPaintingIds.filter(Boolean) },
          })
            .select("-image")
            .session(session)
            .lean()
        : [];
      // 감정 결과를 기다리는 의뢰의 제출 번호만 보존
      const pending = (save?.jobs || [])
        .filter((job) => job.parcel && !job.result)
        .map((job) => job.parcel);

      await Parcel.deleteMany({ userId, _id: { $nin: pending } }, { session });
      // 게임 엔진에서 새로운 하루의 상태와 방문 일정 생성
      const r = engine.begin(
        save,
        paintings.map((p) => publicArt({ ...p, id: String(p._id) })),
      );
      const output = engine.startView(r);

      // 지난 미완료 라운드의 임시 그림을 정리한 뒤 새 라운드 저장
      await LiveImage.deleteMany({ userId }, { session });
      await LiveRound.updateOne(
        { userId },
        {
          $set: {
            round: r,
            receipt: { id: req.body.requestId, output },
            expiresAt: temporaryExpiry(),
          },
        },
        { upsert: true, session },
      );

      return output;
    }),
  );
}

// 작품과 거래 내역을 같은 트랜잭션에 기록
const performAction = api(async (req, userId) => {
  const { token, action, requestId, data = {} } = req.body;
  engine.check(
    validId(token) && validId(requestId) && data && typeof data === "object",
    "라운드 요청을 확인하세요.",
  );
  // 전시 요청에서만 PNG를 서버에서 검증하고 특징값 추출
  const png = action === "exhibit" ? decodeSubmission(data.image) : null;

  return mongoose.connection.transaction(async (session) => {
    const live = await LiveRound.findOne({ userId, "round.token": token })
      .session(session)
      .lean();
    engine.check(live, "다른 창에서 시작했거나 종료된 라운드입니다.", 409);
    // 직전 행동 요청의 재전송이면 기존 응답으로 중복 처리 방지
    if (live.receipt?.id === requestId) {
      return live.receipt.output;
    }

    const r = live.round;

    // 전시 요청의 브러시 작업 시간을 추가 검증
    if (png) {
      const elapsed = engine.elapsed(r, Date.now());
      // 클라이언트가 보낸 작업 시간을 실제 영업 경과 시간 이내로 제한
      png.features.brushTime = Math.max(
        0,
        Math.min(elapsed, Number(data.features?.brushTime) || 0),
      );
    }

    // 검증된 이미지 특징값을 사용하여 게임 규칙 실행
    const output = engine.act(
      r,
      action,
      png ? { ...data, features: png.features } : data,
    );

    if (png) {
      const p = output.painting;
      p.image = picture(p.id);
      await LiveImage.create(
        [
          {
            _id: p.id,
            userId,
            token,
            image: png.bytes,
            expiresAt: temporaryExpiry(),
          },
        ],
        { session },
      );
    }

    await LiveRound.updateOne(
      { _id: live._id },
      {
        $set: {
          round: r,
          // 다음 재전송 확인을 위해 이번 요청 ID 및 응답 저장
          receipt: { id: requestId, output },
          expiresAt: temporaryExpiry(),
        },
      },
      { session },
    );

    return output;
  });
});

// 진행 중인 하루의 임시 기록 정리
const abandonGame = api((req, userId) =>
  mongoose.connection.transaction(async (session) => {
    const token = req.body.token;
    engine.check(validId(token), "라운드를 확인하세요.");
    await LiveRound.deleteOne({ userId, "round.token": token }, { session });
    await LiveImage.deleteMany({ userId, token }, { session });
    return {};
  }),
);

// 다음 의뢰 확인 후 오늘의 결산 저장
const finishGame = api(async (req, userId) => {
  const { token } = req.body;
  engine.check(validId(token), "라운드를 확인하세요.");

  // 다음 의뢰서 준비 후 결산을 하나의 DB 트랜잭션으로 처리
  await generateBrief(userId, token, "closing");
  return mongoose.connection.transaction((session) =>
    finishRound(userId, token, session),
  );
});

module.exports = {
  getGameState,
  updateVenue,
  startGame,
  performAction,
  abandonGame,
  finishGame,
};
