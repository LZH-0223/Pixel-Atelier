"use strict";

// 게임 규칙과 작품 평가 알고리즘
const gameRules = (() => {
  const types = // NPC 종류
    typeof module === "undefined"
      ? visitorProfiles
      : require("./visitorProfiles");
  const config = // 게임 설정
    typeof module === "undefined"
      ? publicConfig
      : require("../../config/publicConfig");
  const comments = // NPC 대사
    typeof module === "undefined"
      ? visitorDialogue
      : require("./data/visitorDialogue");

  // 지역
  const regions = [
    {
      id: "alley",
      name: "초라한 골목",
      baseRent: 50, // 자릿세
      rentStep: 10, // 인상
      budgetMultiplier: 1, // NPC 예산
      reputation: 0, // 명성
      fee: 0, // 입점비
    },
    {
      id: "market",
      name: "상가 골목",
      baseRent: 150,
      rentStep: 25,
      budgetMultiplier: 1.5,
      reputation: 12,
      fee: 200,
    },
    {
      id: "noble",
      name: "귀족들의 거리",
      baseRent: 400,
      rentStep: 60,
      budgetMultiplier: 2,
      reputation: 40,
      fee: 600,
    },
  ];

  // 작품의 특징이 NPC의 선호 범위 안에 드는지 검사하는 함수
  function rangeScore(value, [low, high], tolerance) {
    const distance = Math.max(0, low - value, value - high);
    return Math.max(0, 100 * (1 - distance / tolerance));
  }

  // NPC 취향으로 작품 점수 산출
  function visitorScore(profile, features) {
    const weights = config.evaluation.weights;
    const sum = (keys) =>
      keys.reduce((total, key) => total + (features.colorRatios[key] || 0), 0);
    const color = Math.max(
      0,
      Math.min(
        100,
        46 + 0.54 * sum(profile.like) - 0.75 * sum(profile.dislike),
      ),
    ); // 선호 색상과 기피 색상 반영

    // 선호 범위 일치도와 작업량에 각 평가 가중치 적용 (붓질 12초에서 작업량 점수 상한)
    let points =
      color * weights.color +
      rangeScore(features.colorFamilyCount, profile.count, 3) *
        weights.diversity +
      rangeScore(features.brightness, profile.brightness, 28) *
        weights.brightness +
      rangeScore(features.coverage, profile.coverage, 28) * weights.coverage +
      100 * Math.min((features.brushTime || 0) / 12, 1) * weights.effort;

    let total = 100 - weights.saturation - weights.contrast;

    // 채도 또는 대비가 없는 경우
    for (const key of ["saturation", "contrast"]) {
      if (Number.isFinite(features[key])) {
        points += rangeScore(features[key], profile[key], 25) * weights[key];
        total += weights[key];
      }
    }

    return Math.round(points / total);
  }

  // 점수에 맞는 NPC 대사 선택
  function evaluatePainting(type, painting, visitId) {
    const profile = types[type];
    const score = visitorScore(profile, painting.features);

    let roll = 2166136261; // 같은 방문객과 작품 조합에서 같은 대사를 고를 해시 초깃값
    for (const ch of visitId + "|" + painting.id)
      roll = Math.imul(roll ^ ch.charCodeAt(0), 16777619) >>> 0;
    const chance = roll / 4294967296;

    // 호평 무관심 혹평 판정
    let tone = "praise";
    if (score < config.npc.minScore) {
      if (chance < profile.criticism) {
        tone = "critique";
      } else if (
        score >= 40 &&
        chance < profile.criticism + (1 - profile.criticism) * 0.25
      ) {
        tone = "neutral";
      } else {
        return { score };
      }
    }

    const lines = comments[type][tone];
    let index = (roll >>> 12) % lines.length;

    if (tone === "critique") {
      const f = painting.features;

      const affinity = (keys) =>
        keys.reduce((sum, key) => sum + (f.colorRatios[key] || 0), 0);

      const gap = (key, tolerance) =>
        Number.isFinite(f[key])
          ? 100 - rangeScore(f[key], profile[key], tolerance)
          : 0;

      // 색상, 채도
      const palette =
        Math.max(0, 55 - affinity(profile.like) + affinity(profile.dislike)) +
        gap("saturation", 25) / 2;

      // 밝기, 명암
      const light = gap("brightness", 28) + gap("contrast", 25);

      // 채움 면적, 색상 다양성
      const layout =
        gap("coverage", 28) +
        100 -
        rangeScore(f.colorFamilyCount, profile.count, 3);

      // 취향 불일치가 큰 항목의 혹평이 더 자주 선택되도록 가중치 부여
      const weights = [palette + 8, light + 8, layout + 8];

      const pick =
        (((roll >>> 8) % 65536) / 65536) *
        (weights[0] + weights[1] + weights[2]);

      const cue =
        pick < weights[0] ? 0 : pick < weights[0] + weights[1] ? 1 : 2;

      index = cue * 2 + (roll & 1);
    }

    return { score, review: { tone, line: lines[index] } };
  }

  // 고유 식별자 생성
  const id = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");

  // 공백 제거 후 유니코드 코드 포인트 기준으로 작품 제목 길이 검사
  function validTitle(value) {
    if (typeof value !== "string") return false;
    const length = [...value.trim()].length;
    return length >= 1 && length <= 30;
  }

  // 의뢰인 정보와 의뢰서 결합
  function commissionBrief(job) {
    return { ...config.commissionSenders[job.kind], ...job.brief };
  }

  return {
    commissionBrief,
    regions,
    visitorScore,
    evaluatePainting,
    id,
    validTitle,
  };
})();

if (typeof module !== "undefined") module.exports = gameRules;
