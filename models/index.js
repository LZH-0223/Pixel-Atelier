"use strict";

// 개별 모델을 한곳에서 불러와 컨트롤러와 DB 초기화에서 공통 사용
const User = require("./userModel");
const GameState = require("./gameStateModel");
const Painting = require("./paintingModel");
const DailyResult = require("./dailyResultModel");
const Record = require("./recordModel");
const ArtCollection = require("./artCollectionModel");
const CommissionParcel = require("./commissionParcel");
const { LiveRound, LiveImage } = require("./liveRound");

module.exports = {
  User,
  GameState,
  Painting,
  DailyResult,
  Record,
  ArtCollection,
  CommissionParcel,
  LiveRound,
  LiveImage,
};
