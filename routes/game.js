"use strict";

const express = require("express");
const {
  getGameState,
  updateVenue,
  startGame,
  performAction,
  abandonGame,
  finishGame,
} = require("../controllers/game");
const {
  getPaintingImage,
  getCollectionImage,
  getCollection,
  saveCollectionArt,
  setRepresentative,
  deleteCollection,
  getRanking,
  getRepresentativeImage,
} = require("../controllers/gallery");

const { getSettings, updateSettings } = require("../controllers/settings");

const router = express.Router();

// 의뢰 전용 라우터의 경로를 게임 API 아래에 연결
router.use("/game/commission", require("./commission"));
router.get("/game/state", getGameState);
router.post("/game/venue", updateVenue);
for (const mode of ["new", "continue", "next"]) {
  router.post("/game/" + mode, startGame(mode));
}

// 영업 중 조작과 하루 마감
router.post("/game/action", performAction);
router.post("/game/abandon", abandonGame);
router.post("/game/finish", finishGame);

// 전시작, 보관함, 대표작 조회
router.get("/paintings/:id/image", getPaintingImage);
router.get("/collection/:id/image", getCollectionImage);
router.get("/collection", getCollection);
router.post("/collection", saveCollectionArt);
router.post("/collection/:id/representative", setRepresentative);
router.delete("/collection/:id", deleteCollection);
router.get("/ranking", getRanking);
router.get("/representatives/:id", getRepresentativeImage);

// 계정 설정 조회, 변경
router.route("/settings").get(getSettings).patch(updateSettings);

module.exports = router;
