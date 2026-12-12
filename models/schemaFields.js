"use strict";

const mongoose = require("mongoose");
const ObjectId = mongoose.Schema.Types.ObjectId;

// 플레이어 소유 데이터의 공통 사용자 필드
const owner = {
  type: ObjectId,
  ref: "User",
  required: true,
  index: true,
};

// 게임 및 라운드 식별 문자열에 사용할 공통 필수 필드
const id = { type: String, required: true };

module.exports = { ObjectId, owner, id };
