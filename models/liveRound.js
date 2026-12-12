"use strict";

const mongoose = require("mongoose");
const { owner } = require("./schemaFields");

// 진행 중인 영업과 마지막 요청 결과
const liveRoundSchema = new mongoose.Schema(
  {
    userId: { ...owner, unique: true },
    round: { type: mongoose.Schema.Types.Mixed, required: true },
    receipt: mongoose.Schema.Types.Mixed,
    expiresAt: { type: Date, expires: 0 },
  },
  { versionKey: false },
);
const LiveRound = mongoose.model("LiveRound", liveRoundSchema, "liveRounds");

// 결산 때 정식 작품으로 옮길 임시 그림
const liveImageSchema = new mongoose.Schema({
  userId: owner,
  token: String,
  image: Buffer,
  expiresAt: { type: Date, expires: 0 },
});

const LiveImage = mongoose.model("LiveImage", liveImageSchema, "liveImages");

module.exports = { LiveRound, LiveImage };
