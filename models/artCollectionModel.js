"use strict";

const { validTitle } = require("../public/js/gameRules");
const mongoose = require("mongoose");
const { canvas } = require("../config/publicConfig");
const { ObjectId, owner } = require("./schemaFields");

// 플레이어가 보관함에 따로 저장한 작품
const artCollectionSchema = new mongoose.Schema({
  userId: owner,
  title: {
    type: String,
    required: true,
    trim: true,
    validate: validTitle,
  },
  image: {
    type: Buffer,
    required: true,
    validate: (b) => b.length <= canvas.maxPngBytes,
  },
  
  // 게임 원본 작품 ID를 저장하여 같은 그림의 중복 보관 여부 확인
  sourcePaintingId: { type: ObjectId, required: true },
  savedAt: { type: Date, default: Date.now },
});

// 사용자와 원본 작품 ID의 조합에 고유 인덱스 적용
artCollectionSchema.index({ userId: 1, sourcePaintingId: 1 }, { unique: true });
const ArtCollection = mongoose.model(
  "ArtCollection",
  artCollectionSchema,
  "artCollection",
);

module.exports = ArtCollection;
