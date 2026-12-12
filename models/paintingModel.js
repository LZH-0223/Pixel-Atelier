"use strict";

const { validTitle } = require("../public/js/gameRules");
const mongoose = require("mongoose");
const { canvas, slots } = require("../config/publicConfig");
const { owner, id } = require("./schemaFields");

// 방문객 평가에 쓰이는 그림 통계
const featuresSchema = new mongoose.Schema(
  {
    // 브러시 작업 시간, 색 계열 개수, 색상 비율과 명도, 대비, 채도, 채움 면적
    brushTime: Number,
    colorFamilyCount: Number,
    colorRatios: { type: Map, of: Number },
    brightness: Number,
    contrast: Number,
    saturation: Number,
    coverage: Number,
  },
  { _id: false },
);

// 게임 중 제작한 작품의 소유자, 이미지 및 전시, 판매 상태 저장
const paintingSchema = new mongoose.Schema(
  {
    userId: owner,
    gameId: { ...id, index: true },
    title: {
      type: String,
      required: true,
      trim: true,
      validate: validTitle,
    },

    // PNG 바이너리 용량을 공통 설정값으로 제한
    image: {
      type: Buffer,
      required: true,
      validate: (b) => b.length <= canvas.maxPngBytes,
    },
    features: { type: featuresSchema, required: true },
    createdDay: { type: Number, min: 1, required: true },
    slot: {
      type: Number,
      min: 0,
      max: slots - 1,
      default: null,
    },

    // 전시, 판매, 폐기, 의뢰 제출 상태 구분
    status: {
      type: String,
      enum: ["exhibited", "sold", "discarded", "submitted"],
      required: true,
    },
    soldPrice: { type: Number, min: 0, default: null },
  },
  { timestamps: true },
);

const Painting = mongoose.model("Painting", paintingSchema, "paintings");

module.exports = Painting;
