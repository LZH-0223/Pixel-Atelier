"use strict";

// RGB의 최댓값과 최솟값으로 HSV 색상각, 채도, 명도 계산
function rgbToHsv(red, green, blue) {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;

  // RGB 중 최댓값인 채널에 따라 색상환 각도 산출(무채색은 0 유지)
  if (delta > 0) {
    if (max === red) {
      hue = (green - blue) / delta;
    } else if (max === green) {
      hue = 2 + (blue - red) / delta;
    } else {
      hue = 4 + (red - green) / delta;
    }
    hue = (hue * 60 + 360) % 360;
  }

  return { h: hue, s: max ? (100 * delta) / max : 0, v: (100 * max) / 255 };
}

// 색상, 채도, 밝기로 팔레트 계열 분류
function familyFor(h, s, v, rules) {
  // 검정 및 무채색을 유채색 구간보다 먼저 분류
  if (v < rules.blackV) return "black";
  if (s < rules.neutralS) return v >= rules.whiteV ? "white" : "gray";

  const { brown, pink } = rules;
  if (h >= brown.h[0] && h < brown.h[1] && v < brown.vMax && s >= brown.sMin)
    return "brown";
  if ((h >= pink.hMin || h < pink.hMax) && v >= pink.vMin && s < pink.sMax)
    return "pink";

  for (const [name, start, end] of rules.hue) {
    if (start > end ? h >= start || h < end : h >= start && h < end)
      return name;
  }

  throw new RangeError("색상 설정에 분류되지 않은 색상환 구간이 있습니다.");
}

// 채색된 픽셀로 색 비율과 명암 계산
function analyzeRgba(rgba, rules) {
  // 팔레트에 정의된 모든 색 계열의 픽셀 개수를 0으로 초기화
  const counts = Object.fromEntries(
    Object.keys(rules.palette).map((key) => [key, 0]),
  );
  let painted = 0;
  let valueSum = 0;
  let saturationSum = 0;
  let lumaSum = 0,
    lumaSquareSum = 0;

  // RGBA 배열을 네 칸씩 순회하고 투명도가 높은 픽셀 제외
  for (let offset = 0; offset < rgba.length; offset += 4) {
    if (rgba[offset + 3] < rules.alphaMin) continue;

    const red = rgba[offset],
      green = rgba[offset + 1],
      blue = rgba[offset + 2];
    const { h, s, v } = rgbToHsv(red, green, blue);

    counts[familyFor(h, s, v, rules)] += 1;
    painted += 1;
    valueSum += v;
    saturationSum += s;

    // RGB 가중 밝기와 제곱합을 누적하여 명암 대비 계산에 사용
    const luma = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 2.55;

    lumaSum += luma;
    lumaSquareSum += luma * luma;
  }

  const colorRatios = {};

  // 채색된 픽셀 수를 기준으로 색 계열별 비율을 백분율로 계산
  for (const [key, count] of Object.entries(counts))
    colorRatios[key] = painted ? (100 * count) / painted : 0;

  return {
    // 전체 픽셀 대비 채색 면적과 유효 색 계열 개수 계산
    coverage: (100 * painted) / (rgba.length / 4),
    colorFamilyCount: Object.values(colorRatios).filter(
      (p) => p >= rules.significantRatio,
    ).length,
    colorRatios,
    brightness: painted ? valueSum / painted : 0,

    // 가중 밝기의 표준편차를 두 배로 환산하고 100점으로 제한
    contrast: painted
      ? Math.min(
          100,
          2 *
            Math.sqrt(
              Math.max(0, lumaSquareSum / painted - (lumaSum / painted) ** 2),
            ),
        )
      : 0,
    saturation: painted ? saturationSum / painted : 0,
  };
}

module.exports = { analyzeRgba };
