"use strict";

const mongoose = require("mongoose");
const { ObjectId } = require("./schemaFields");

// 계정 정보와 대표작 참조
const userSchema = new mongoose.Schema(
  {
    loginId: { type: String, required: true },
    normalizedLoginId: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    nickname: { type: String, required: true },
    normalizedNickname: { type: String, required: true, unique: true },

    // 개인 보관함 작품을 참조하는 대표작 ID
    representativeArtId: {
      type: ObjectId,
      ref: "ArtCollection",
      default: null,
    },
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema, "users");

module.exports = User;
