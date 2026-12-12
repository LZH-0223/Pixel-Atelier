"use strict";

const mongoose = require("mongoose");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const models = require("../models");

// 게임 기록과 로그인 세션에 같은 DB 연결 사용
async function connectSession() {
  // 환경 변수에서 DB 접속 주소와 세션 서명용 비밀 키 확인
  const uri = process.env.MONGODB_URI,
    secret = process.env.SESSION_SECRET;

  if (!uri?.trim()) throw Error("MONGODB_URI 설정 필요");
  if (!secret || secret.trim().length < 32)
    throw Error("SESSION_SECRET 32자 이상 세션 키 설정");

  // 환경 변수로 지정한 DB 이름을 연결 옵션으로 전달
  const explicitName = process.env.MONGODB_DB_NAME;
  await mongoose.connect(uri, {
    dbName: explicitName,
    maxPoolSize: 10, // 연결 풀 최대 연결 수
    serverSelectionTimeoutMS: 12000, // 대기 시간
  });
  const dbName = mongoose.connection.name;

  await Promise.all(Object.values(models).map((model) => model.init())); // 모델 초기화

  // 세션 저장소 생성
  const store = MongoStore.create({
    client: mongoose.connection.getClient(),
    dbName,
  });
  await store.collectionP;

  // MongoDB를 세션 저장소로 사용하며 변경되지 않은 세션의 불필요한 저장 방지
  return session({
    name: "atelier.sid",
    secret,
    resave: false,
    saveUninitialized: false,
    store,

    // 스크립트 접근 제한, 교차 사이트 쿠키 제한, 운영 환경 보안 연결 및 24시간 유효 기간 설정
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      secure:
        process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
      maxAge: 86400000,
    },
  });
}

module.exports = connectSession;
