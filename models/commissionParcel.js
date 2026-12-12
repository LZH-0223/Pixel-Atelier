"use strict";

const mongoose = require("mongoose");
const { owner } = require("./schemaFields");

// 의뢰에 보낸 그림과 감정 결과
const schema = new mongoose.Schema({
  userId: owner,
  title: { type: String, required: true },
  image: { type: Buffer, required: true },
  
  // 감정 예약 번호 및 만료 시간, AI 감정 결과 보관
  lease: String,
  until: Date,
  assessment: mongoose.Schema.Types.Mixed,
});

module.exports = mongoose.model(
  "CommissionParcel",
  schema,
  "commissionParcels",
);
