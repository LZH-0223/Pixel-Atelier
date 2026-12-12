"use strict";

const { PNG } = require("pngjs");
const { canvas } = require("../config/publicConfig");
const palette = require("../config/colorConfig");
const { analyzeRgba } = require("./imageFeatures");

// 파일 크기와 화폭을 확인한 뒤 픽셀 읽기
function readPng(buffer) {
  if (
    buffer.length < 33 ||
    buffer.length > canvas.maxPngBytes ||
    buffer.readUInt32BE(16) !== canvas.width ||
    buffer.readUInt32BE(20) !== canvas.height
  ) {
    throw new Error("320×400 PNG 파일을 확인하세요.");
  }

  return PNG.sync.read(buffer);
}

// 색 분포를 구하고 투명한 부분은 흰 바탕에 합성
function preparePainting(buffer) {
  const png = readPng(buffer),
    rgba = png.data;

  // 배경 합성 전에 원본 투명도를 기준으로 작품 특징 계산
  const features = analyzeRgba(rgba, palette);

  // RGBA 픽셀을 순회하며 투명 영역을 흰 배경과 알파 합성
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255;
    if (alpha === 1) continue;

    for (let c = 0; c < 3; c++)
      rgba[i + c] = Math.round(255 + (rgba[i + c] - 255) * alpha);

    rgba[i + 3] = 255;
  }

  // 가공된 PNG 바이너리와 원본에서 추출한 특징값 반환
  return { bytes: PNG.sync.write(png), features };
}

function decodeSubmission(image) {
  const prefix = "data:image/png;base64,";
  if (typeof image !== "string" || !image.startsWith(prefix))
    throw Object.assign(new Error("PNG 그림을 선택하세요."), { status: 400 });

  let painting;

  try {
    painting = preparePainting(
      Buffer.from(image.slice(prefix.length), "base64"),
    );
  } catch {
    throw Object.assign(new Error("320 × 400 PNG 그림을 확인하세요."), {
      status: 400,
    });
  }

  // 최소 채움 면적을 만족하지 못한 작품은 등록 거부
  if (painting.features.coverage < canvas.minCoverage) {
    throw Object.assign(
      new Error("캔버스의 " + canvas.minCoverage + "% 이상 그려 주세요."),
      { status: 400 },
    );
  }

  return painting;
}

module.exports = { decodeSubmission };
