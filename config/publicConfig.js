"use strict";

// 서버와 브라우저에서 함께 사용하는 게임 수치
const publicConfig = Object.freeze({
  // 초기 자산과 명성, 영업 시간, 구매 제안 시간 및 가격 조절 단위
  startMoney: 0,
  startReputation: 0,
  roundSeconds: 240,
  offerSeconds: 20,
  priceStep: 5,
  closingWarningSeconds: 30,
  slots: 4,

  // 손님 평가에 반영할 작품 특성별 가중치
  evaluation: {
    weights: {
      color: 36, // 색상 취향
      diversity: 14, // 색상 다양성
      brightness: 12, // 명도
      coverage: 13, // 채움 면적
      saturation: 10, // 채도
      contrast: 10, //명암
      effort: 5, // 작업량
    },
  },

  // 의뢰인 종류
  commissionSenders: [
    { client: "제빵사", region: "alley" },
    { client: "제빵사", region: "market" },
    { client: "꽃장수", region: "alley" },
    { client: "꽃장수", region: "market" },
    { client: "백작", region: "noble" },
    { client: "백작", region: "noble" },
    { client: "학생", region: "alley" },
    { client: "어린이", region: "alley" },
    { client: "직장인", region: "market" },
    { client: "미니멀리스트", region: "market" },
    { client: "예술가", region: "market" },
    { client: "평론가", region: "noble" },
    { client: "수집가", region: "noble" },
    { client: "우편배달부", region: "alley" },
    { client: "굴뚝 청소부", region: "alley" },
    { client: "바이올리니스트", region: "noble" },
    { client: "등대지기", region: "alley" },
    { client: "천문학자", region: "noble" },
  ],

  // 손님 등장 간격 및 작품 관람 시간
  npc: {
    firstSpawn: 3,
    spawnMin: 10,
    spawnMax: 15,
    maxVisible: 5,
    observeMin: 3,
    observeMax: 4,
    minScore: 70,
  },

  // 그림 관련 설정
  canvas: {
    width: 320,
    height: 400,
    minCoverage: 1,
    maxPngBytes: 512 * 1024,
    undoLimit: 10,
    brushMin: 1,
    brushMax: 64,
    brushDefault: 6,
    maxBrushInterval: 0.1,
  },
});

if (typeof module !== "undefined") module.exports = publicConfig;
