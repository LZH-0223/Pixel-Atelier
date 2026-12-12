"use strict";

// 의뢰 관련 URL을 생성, 제출, 감정 및 답장 처리 함수에 연결
const router = require("express").Router();
const {
  submitCommission,
  reviewParcel,
  collectReply,
  readJob,
} = require("../controllers/commission");

const api = require("../middlewares/api");
const { generateBrief } = require("../services/briefDelivery");

// 의뢰 생성 재시도와 발송, 답장 수령
router.post(
  "/request",
  api((req, userId) => generateBrief(userId, req.body.token, "retry")),
);
router.post("/", submitCommission);
router.post("/review", reviewParcel);
router.post("/collect", collectReply);
router.post("/read", readJob);

module.exports = router;
