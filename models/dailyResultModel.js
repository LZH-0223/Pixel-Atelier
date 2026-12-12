"use strict";

const mongoose = require("mongoose");
const { owner, id } = require("./schemaFields");

// 게임과 영업일별 결산 기록
const dailyResultSchema = new mongoose.Schema(
  {
    token: String,
    // 결산 화면 복원에 사용할 결과 객체 저장
    summary: mongoose.Schema.Types.Mixed,
    userId: owner,
    gameId: id,
    day: { type: Number, min: 1, required: true },
  },
  { timestamps: true },
);

// 같은 게임과 일차의 결산이 중복 저장되지 않도록 고유 인덱스 지정
dailyResultSchema.index({ gameId: 1, day: 1 }, { unique: true });
const DailyResult = mongoose.model(
  "DailyResult",
  dailyResultSchema,
  "dailyResults",
);

module.exports = DailyResult;
