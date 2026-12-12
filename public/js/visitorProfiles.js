"use strict";

// 손님별 걷기 프레임과 작품 취향
// NPC 유형별 스프라이트 행, 이동 속도, 취향, 구매 예산과 등장 가중치
const visitorProfiles = {
  student: {
    name: "학생",
    row: 0,
    walkSpeed: 0.119,
    stride: 7.2,
    headHeight: 20,
    crownY: 9,

    // 선호, 기피 색상과 색 계열 수, 명도, 채움 면적, 채도, 명암 대비 선호 범위
    like: ["blue", "yellow", "green"],
    dislike: ["brown", "black"],
    count: [2, 5],
    brightness: [60, 100],
    coverage: [35, 90],
    saturation: [40, 100],
    contrast: [18, 65],

    // 구매 예산 범위, 최초 제안 비율, 혹평 성향, 지역별 등장 가중치(골목 상가 귀족 순)
    budget: [50, 110],
    ratio: 0.8,
    criticism: 0.2,
    weights: [21, 7, 0],
  },

  child: {
    name: "어린이",
    row: 1,
    walkSpeed: 0.137,
    stride: 5.6,
    headHeight: 24,
    crownY: 14,

    like: ["red", "yellow", "pink", "orange"],
    dislike: ["gray", "black"],
    count: [4, 8],
    brightness: [65, 100],
    coverage: [45, 100],
    saturation: [65, 100],
    contrast: [35, 90],

    budget: [35, 75],
    ratio: 0.9,
    criticism: 0.35,
    weights: [15, 5, 0],
  },

  worker: {
    name: "직장인",
    row: 2,
    walkSpeed: 0.143,
    stride: 7.2,
    headHeight: 20,
    crownY: 8,

    like: ["blue", "green", "gray"],
    dislike: ["pink", "red"],
    count: [2, 4],
    brightness: [35, 75],
    coverage: [40, 90],
    saturation: [12, 66],
    contrast: [14, 55],

    budget: [90, 160],
    ratio: 0.8,
    criticism: 0.2,
    weights: [13, 11, 5],
  },

  minimalist: {
    name: "미니멀리스트",
    row: 3,
    walkSpeed: 0.113,
    stride: 7.2,
    headHeight: 21,
    crownY: 9,

    like: ["white", "gray", "black"],
    dislike: ["orange", "pink"],
    count: [1, 2],
    brightness: [35, 85],
    coverage: [10, 45],
    saturation: [0, 28],
    contrast: [0, 44],

    budget: [100, 180],
    ratio: 0.75,
    criticism: 0.55,
    weights: [9, 9, 5],
  },

  artist: {
    name: "예술가",
    row: 4,
    walkSpeed: 0.125,
    stride: 7.2,
    headHeight: 20,
    crownY: 5,

    like: ["red", "purple", "cyan", "orange"],
    dislike: ["gray"],
    count: [4, 8],
    brightness: [40, 90],
    coverage: [55, 100],
    saturation: [44, 100],
    contrast: [35, 90],

    budget: [130, 240],
    ratio: 0.7,
    criticism: 0.45,
    weights: [0, 10, 11],
  },

  critic: {
    name: "평론가",
    row: 5,
    walkSpeed: 0.105,
    stride: 7.2,
    headHeight: 20,
    crownY: 7,
    backCrownY: 8,

    like: ["brown", "gray", "blue"],
    dislike: ["pink"],
    count: [2, 5],
    brightness: [25, 75],
    coverage: [45, 85],
    saturation: [10, 60],
    contrast: [22, 67],

    budget: [140, 260],
    ratio: 0.7,
    criticism: 0.8,
    weights: [0, 6, 13],
  },

  collector: {
    name: "수집가",
    row: 6,
    walkSpeed: 0.11,
    stride: 7.2,
    headHeight: 20,
    crownY: 7,

    like: ["blue", "purple", "green"],
    dislike: ["yellow", "orange"],
    count: [2, 5],
    brightness: [30, 80],
    coverage: [55, 100],
    saturation: [35, 87],
    contrast: [26, 72],

    budget: [180, 350],
    ratio: 0.75,
    criticism: 0.35,
    weights: [0, 5, 16],
  },

  noble: {
    name: "귀족",
    row: 7,
    walkSpeed: 0.099,
    stride: 7.2,
    headHeight: 20,
    crownY: 6,

    like: ["purple", "red", "yellow", "brown"],
    dislike: ["cyan", "gray"],
    count: [3, 6],
    brightness: [35, 85],
    coverage: [65, 100],
    saturation: [38, 88],
    contrast: [36, 82],

    budget: [280, 500],
    ratio: 0.65,
    criticism: 0.55,
    weights: [0, 0, 12],
  },

  postman: {
    name: "우편배달부",
    row: 8,
    walkSpeed: 0.085,
    stride: 5,
    headHeight: 20,
    crownY: 6,

    like: ["blue", "gray", "orange"],
    dislike: ["pink", "purple"],
    count: [2, 4],
    brightness: [43, 82],
    coverage: [35, 72],
    saturation: [22, 68],
    contrast: [22, 60],

    budget: [75, 145],
    ratio: 0.82,
    criticism: 0.32,
    weights: [9, 9, 9],
  },

  sweep: {
    name: "굴뚝 청소부",
    row: 9,
    walkSpeed: 0.082,
    stride: 4.8,
    headHeight: 20,
    crownY: 7,

    like: ["orange", "yellow", "brown"],
    dislike: ["gray", "black"],
    count: [2, 5],
    brightness: [53, 90],
    coverage: [45, 85],
    saturation: [34, 85],
    contrast: [25, 75],

    budget: [45, 105],
    ratio: 0.82,
    criticism: 0.42,
    weights: [17, 4, 1],
  },

  baker: {
    name: "제빵사",
    row: 10,
    walkSpeed: 0.07,
    stride: 4.2,
    headHeight: 20,
    crownY: 4,

    like: ["brown", "yellow", "orange"],
    dislike: ["cyan", "purple"],
    count: [2, 5],
    brightness: [55, 93],
    coverage: [55, 93],
    saturation: [24, 76],
    contrast: [14, 55],

    budget: [100, 195],
    ratio: 0.78,
    criticism: 0.42,
    weights: [4, 17, 4],
  },

  violinist: {
    name: "바이올리니스트",
    row: 11,
    walkSpeed: 0.085,
    stride: 4.5,
    headHeight: 20,
    crownY: 4,

    like: ["blue", "purple", "red"],
    dislike: ["orange", "green"],
    count: [2, 5],
    brightness: [30, 73],
    coverage: [30, 73],
    saturation: [32, 80],
    contrast: [32, 80],

    budget: [165, 320],
    ratio: 0.7,
    criticism: 0.57,
    weights: [1, 4, 12],
  },

  florist: {
    name: "꽃장수",
    row: 12,
    walkSpeed: 0.075,
    stride: 4.4,
    headHeight: 22,
    crownY: 6,

    like: ["pink", "green", "yellow"],
    dislike: ["black", "gray"],
    count: [3, 6],
    brightness: [59, 91],
    coverage: [36, 78],
    saturation: [40, 81],
    contrast: [17, 55],

    budget: [65, 150],
    ratio: 0.81,
    criticism: 0.36,
    weights: [2, 8, 3],
  },

  keeper: {
    name: "등대지기",
    row: 13,
    walkSpeed: 0.103,
    stride: 7.2,
    headHeight: 18,
    crownY: 5,

    like: ["blue", "orange", "yellow"],
    dislike: ["purple", "pink"],
    count: [2, 4],
    brightness: [36, 73],
    coverage: [33, 75],
    saturation: [40, 85],
    contrast: [54, 95],

    budget: [85, 160],
    ratio: 0.78,
    criticism: 0.48,
    weights: [8, 3, 1],
  },

  astronomer: {
    name: "천문학자",
    row: 14,
    walkSpeed: 0.113,
    stride: 4.7,
    headHeight: 18,
    crownY: 4,

    like: ["blue", "purple", "white"],
    dislike: ["orange", "brown"],
    count: [2, 4],
    brightness: [15, 58],
    coverage: [23, 69],
    saturation: [22, 74],
    contrast: [44, 90],

    budget: [155, 300],
    ratio: 0.72,
    criticism: 0.54,
    weights: [1, 2, 8],
  },
};

if (typeof module !== "undefined") module.exports = visitorProfiles;
