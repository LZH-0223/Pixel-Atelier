"use strict";

const mongoose = require("mongoose");
const {
  ArtCollection,
  LiveImage,
  Painting,
  Record,
  User,
} = require("../models");
const { check, validId } = require("../services/survival");
const api = require("../middlewares/api");

// PNG 바이너리 대신 조회 URL을 포함한 보관 작품 정보 구성
function collectionEntry(painting) {
  return {
    id: String(painting._id),
    sourcePaintingId: String(painting.sourcePaintingId),
    title: painting.title,
    image: "/api/collection/" + painting._id + "/image",
  };
}

// 현재 사용자의 보관 작품을 최신 저장 순서로 조회
async function listCollection(userId) {
  const paintings = await ArtCollection.find({ userId })
    // 최근 저장 순서로 보관 작품 조회
    .sort({ savedAt: -1 })
    .select("-image")
    .lean();
  return paintings.map(collectionEntry);
}

// 조회한 그림을 PNG로 전송
function imageHandler(find) {
  return async (req, res, next) => {
    try {
      if (!validId(req.params.id)) {
        return res.sendStatus(404);
      }

      const p = await find(req.params.id, req.session.userId);

      if (!p) {
        return res.sendStatus(404);
      }

      res.type("png").send(p.image);
    } catch (e) {
      next(e);
    }
  };
}

// 정식 저장 작품을 먼저 찾고 없으면 본인 임시 작품 조회
const getPaintingImage = imageHandler(async (_id, userId) => {
  const owner = { _id, userId };
  const saved = await Painting.findOne(owner).select("image");

  return saved || LiveImage.findOne(owner).select("image");
});

// 사용자 소유의 보관 작품만 이미지 응답 허용
const getCollectionImage = imageHandler((_id, userId) =>
  ArtCollection.findOne({ _id, userId }).select("image"),
);

const getCollection = api((req, userId) => listCollection(userId));

// 게임 속 작품을 개인 보관함에 복사
const saveCollectionArt = api((req, userId) =>
  mongoose.connection.transaction(async (session) => {
    const id = req.body.paintingId;
    check(validId(id), "작품을 선택하세요.");
    const p = await Painting.findOne({
      _id: id,
      userId,
      status: { $in: ["exhibited", "sold"] },
    }).session(session);

    check(p, "결산에 저장된 작품을 찾을 수 없습니다.", 404);
    // 원본 작품 ID 기준 중복 보관 방지 및 이미지 복사
    const saved = await ArtCollection.findOneAndUpdate(
      { userId, sourcePaintingId: id },
      { $setOnInsert: { title: p.title, image: p.image } },
      { upsert: true, new: true, session },
    );

    return collectionEntry(saved);
  }),
);

// 예술의 전당에 걸 대표작 선택
const setRepresentative = api((req, userId) =>
  mongoose.connection.transaction(async (session) => {
    const id = req.params.id;
    check(
      validId(id) &&
        (await ArtCollection.exists({ _id: id, userId }).session(session)),
      "보관 작품을 찾을 수 없습니다.",
      404,
    );
    await User.updateOne(
      { _id: userId },
      { $set: { representativeArtId: id } },
      { session },
    );
    return {};
  }),
);

// 개인 보관 작품 삭제 시 대표작 참조도 함께 해제
const deleteCollection = api((req, userId) =>
  mongoose.connection.transaction(async (session) => {
    const id = req.params.id;
    check(validId(id), "작품을 선택하세요.");
    await ArtCollection.deleteOne({ _id: id, userId }, { session });
    await User.updateOne(
      { _id: userId, representativeArtId: id },
      { $set: { representativeArtId: null } },
      { session },
    );

    return {};
  }),
);

// 생존 기록과 대표작을 묶어 순위 조회
const getRanking = api(async () => {
  // 생존 일수, 자산, 달성 시각, 사용자 ID 순으로 순위 정렬
  const rows = await Record.find()
    .sort({
      bestDays: -1,
      assetsAtBestDays: -1,
      achievedAt: 1,
      userId: 1,
    })
    .limit(50)
    .populate({
      path: "userId",
      select: "nickname representativeArtId",
      populate: { path: "representativeArtId", select: "title userId" },
    })
    .lean();

  return rows
    .filter((r) => r.userId)
    .map((r) => {
      const user = r.userId,
        art = user.representativeArtId;
      // 대표작의 소유자와 순위 사용자가 일치할 때만 공개
      const shared = art && String(art.userId) === String(user._id);

      return {
        nickname: user.nickname,
        days: r.bestDays,
        money: r.assetsAtBestDays,
        title: shared ? art.title : null,
        image: shared ? "/api/representatives/" + art._id : null,
      };
    });
});

// 실제로 대표작으로 지정된 보관 이미지에 한해 조회 허용
const getRepresentativeImage = imageHandler(async (id) => {
  const owner = await User.findOne({ representativeArtId: id }).select("_id");
  return (
    owner &&
    ArtCollection.findOne({ _id: id, userId: owner._id }).select("image")
  );
});

module.exports = {
  listCollection,
  getPaintingImage,
  getCollectionImage,
  getCollection,
  saveCollectionArt,
  setRepresentative,
  deleteCollection,
  getRanking,
  getRepresentativeImage,
};
