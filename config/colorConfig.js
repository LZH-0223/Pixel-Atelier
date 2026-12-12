"use strict";

// 물감 색 계열을 구분하는 경계값
const colorConfig = Object.freeze({
  // 알파값 128 미만은 채색 픽셀에서 제외, 색 비율 1% 이상이면 유효 색 계열로 집계
  alphaMin: 128,
  significantRatio: 1,

  // HSV 명도와 채도에 따라 검정, 회색, 흰색 분류
  blackV: 15,
  neutralS: 12,
  whiteV: 88,

  // 일반 색상환 분류 전에 갈색과 분홍색의 별도 조건 적용
  brown: { h: [15, 55], vMax: 65, sMin: 25 },
  pink: {
    hMin: 330,
    hMax: 15,
    vMin: 75,
    sMax: 65,
  },

  // HSV 색상 각도(0~360도)를 계열별 구간으로 분류
  hue: [
    ["red", 345, 15],
    ["orange", 15, 45],
    ["yellow", 45, 70],
    ["green", 70, 165],
    ["cyan", 165, 195],
    ["blue", 195, 255],
    ["purple", 255, 345],
  ],

  // 색 계열별 표시 이름과 그림판 기본 색상 코드
  palette: {
    red: ["빨강", "#d84545"],
    orange: ["주황", "#e58b36"],
    yellow: ["노랑", "#e6c84c"],
    green: ["초록", "#57a65b"],
    cyan: ["청록", "#4ab6b3"],
    blue: ["파랑", "#477ccb"],
    purple: ["보라", "#8658bc"],
    pink: ["분홍", "#e68bb6"],
    brown: ["갈색", "#835a3d"],
    white: ["흰색", "#ffffff"],
    gray: ["회색", "#929292"],
    black: ["검정", "#000000"],
  },
});

if (typeof module !== "undefined") module.exports = colorConfig;
