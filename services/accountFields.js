"use strict";

const bcrypt = require("bcrypt");

// 비밀번호 확인
async function matchesPassword(password, hash) {
  return (
    typeof password === "string" &&
    Buffer.byteLength(password) <= 72 &&
    bcrypt.compare(password, hash)
  );
}

// 닉네임 검증
function validNickname(value) {
  return typeof value === "string" && value.length >= 2 && value.length <= 10;
}

// 중복 확인용 닉네임 정규화
function normalizedNickname(name) {
  return name.normalize("NFKC").toLowerCase();
}

// 비밀번호 검증
function validPassword(value) {
  return typeof value === "string" && value.length >= 8 && value.length <= 20;
}

module.exports = {
  validNickname,
  normalizedNickname,
  validPassword,
  matchesPassword,
};
