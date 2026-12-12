"use strict";

const mongoose = require("mongoose");
const { ObjectId, owner, id } = require("./schemaFields");
const { slots } = require("../config/publicConfig");

// 다음 영업일에 복원할 저장 기록
const gameStateSchema = new mongoose.Schema(
  {
    // 회원당 하나의 최신 게임 저장 기록 유지
    userId: { ...owner, unique: true },
    gameId: { ...id, index: true },

    // 의뢰 내용과 생성 상태 및 영업지 기록 저장
    jobs: mongoose.Schema.Types.Mixed,
    pendingBrief: Boolean,
    briefBlocked: String,
    venues: mongoose.Schema.Types.Mixed,

    // 완료한 일차와 다음 시작 일차, 결산 후 자산
    completedDay: { type: Number, min: 0, required: true },
    nextDay: { type: Number, min: 1, required: true },
    money: { type: Number, required: true },
    reputation: { type: Number, min: 0, required: true },
    region: {
      type: String,
      enum: ["alley", "market", "noble"],
      required: true,
    },

    // 생존 또는 파산 상태와 최근 저장 시각 및 변경 버전
    status: { type: String, enum: ["active", "bankrupt"], required: true },
    savedAt: Date,
    version: { type: Number, min: 0, default: 0 },

    // 전시 슬롯 수에 맞춘 작품 ID 배열(빈 슬롯은 null)
    slotPaintingIds: {
      type: [ObjectId],
      validate: (v) => v.length === slots,
      default: () => Array(slots).fill(null),
    },
  },
  { timestamps: true },
);

const GameState = mongoose.model("GameState", gameStateSchema, "gameStates");

module.exports = GameState;
