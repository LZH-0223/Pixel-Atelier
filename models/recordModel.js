"use strict";

const mongoose = require("mongoose");
const { owner } = require("./schemaFields");

// 예술의 전당에 올릴 개인 최고 기록
const recordSchema = new mongoose.Schema({
  userId: { ...owner, unique: true },
  bestDays: { type: Number, min: 0, default: 0 },
  assetsAtBestDays: { type: Number, min: 0, default: 0 },
  achievedAt: Date,
});

// 생존 일수와 자산 내림차순, 달성 시각과 사용자 ID 오름차순 순위 조회
recordSchema.index({
  bestDays: -1,
  assetsAtBestDays: -1,
  achievedAt: 1,
  userId: 1,
});
const Record = mongoose.model("Record", recordSchema, "records");

module.exports = Record;
