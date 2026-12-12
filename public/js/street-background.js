"use strict";

const { setStreetBackground, setStreetTime } = (() => {
  const canvas = document.getElementById("streetArt"),
    paving = document.getElementById("paving");
  const base = document.createElement("canvas");

  base.width = canvas.width;
  base.height = canvas.height;
  const ctx = canvas.getContext("2d");
  const studioLight = ctx.createRadialGradient(190, 73, 4, 190, 73, 54);

  studioLight.addColorStop(0, "rgba(250,181,104,.25)");
  studioLight.addColorStop(1, "rgba(250,181,104,0)");

  // 아침부터 밤까지 골목에 입힐 조명 색
  const sky = [
    { at: 0, multiply: [213, 196, 186], ambient: [18, 14, 25] },
    { at: 0.45, multiply: [255, 255, 255], ambient: [0, 0, 0] },
    { at: 0.72, multiply: [238, 181, 149], ambient: [13, 8, 19] },
    { at: 1, multiply: [94, 106, 149], ambient: [8, 14, 35] },
  ];
  const outdoor = document.querySelector(
    "#outdoor-light feComponentTransfer",
  ).children;
  const studio = document.querySelector(
    "#studio-light feComponentTransfer",
  ).children;

  // SVG 색상 필터의 채널별 기울기와 밝기를 갱신
  function setSurfaceLight(channels, multiply, ambient, lampStrength) {
    const lamplight = [250, 181, 104];
    for (let i = 0; i < channels.length; i++) {
      const transmission =
        (1 - ambient[i] / 255) * (1 - (lampStrength * lamplight[i]) / 255);
      channels[i].setAttribute("slope", (transmission * multiply[i]) / 255);
      channels[i].setAttribute("intercept", 1 - transmission);
    }
  }

  let active,
    progress = 0;

  // 시간대 사이의 색을 보간해 골목 조명 갱신
  // 경과 시간에 따른 조명 색과 주변 밝기를 계산해 배경에 적용
  function lightScene() {
    if (!canvas.dataset.region) return;

    const i = sky.findIndex((stop, index) => index > 0 && progress <= stop.at);
    const from = sky[i - 1],
      to = sky[i];
    const t = (progress - from.at) / (to.at - from.at); // 두 시간대 사이에서 지난 비율
    const ease = t * t * (3 - 2 * t);

    function color(key) {
      return from[key].map((v, j) => Math.round(v + (to[key][j] - v) * ease));
    }

    const multiply = color("multiply"),
      ambient = color("ambient");

    ctx.drawImage(base, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "rgb(" + multiply + ")";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgb(" + ambient + ")";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (progress > sky[2].at) {
      ctx.globalAlpha = ease;
      ctx.fillStyle = studioLight;
      ctx.fillRect(136, 19, 108, 108);
    }

    ctx.restore();
    setSurfaceLight(outdoor, multiply, ambient, 0);
    setSurfaceLight(
      studio,
      multiply,
      ambient,
      progress > sky[2].at ? ease * 0.21 : 0,
    );
    extendPaving();
  }

  // 남은 영업 시간을 기준으로 현재 시간대와 조명 갱신
  function setStreetTime(seconds, duration) {
    const next =
      1 - Math.max(0, Math.min(1, Math.round(seconds * 4) / (duration * 4)));
    if (next === progress) return;
    progress = next;
    lightScene();
  }

  // 화면에 맞추어 거리 바닥 영역을 캔버스로 그리기
  function extendPaving() {
    if (!paving.clientWidth || !canvas.dataset.region) return;

    const height = Math.max(
      1,
      Math.round((paving.clientHeight * 320) / paving.clientWidth),
    );
    if (paving.height !== height) paving.height = height;

    const fore = paving.getContext("2d");
    fore.imageSmoothingEnabled = false;

    for (let y = 0; y < paving.height; y += 20) {
      const h = Math.min(20, paving.height - y),
        offset = (64 + y * 3) % 320;

      fore.drawImage(
        canvas,
        offset,
        140,
        320 - offset,
        h,
        0,
        y,
        320 - offset,
        h,
      );

      fore.drawImage(canvas, 0, 140, offset, h, 320 - offset, y, offset, h);
    }
  }

  new ResizeObserver(extendPaving).observe(paving);

  // 선택한 영업지 배경을 불러와 캔버스에 적용
  function setStreetBackground(region) {
    const source =
      document.getElementById("district-" + region) ||
      document.getElementById("district-alley");
    if (active === source) return;

    active = source;

    // 원본 이미지의 픽셀 비율을 기준으로 배경과 화실 세부 요소 그리기
    function paint() {
      if (active !== source) return;

      const ctx = base.getContext("2d"),
        unit = source.naturalWidth / 320;

      ctx.imageSmoothingEnabled = false;

      // 배경 원본의 지정 영역을 캔버스로 복사
      function strip(x, y, w, h, dx, dy) {
        ctx.drawImage(
          source,
          x * unit,
          y * unit,
          w * unit,
          h * unit,
          dx,
          dy,
          w,
          h,
        );
      }

      strip(0, 0, 320, 123, 0, 0);
      for (const [y, h, offset] of [
        [123, 17, 93],
        [140, 20, 189],
      ]) {
        strip(offset, 123 - h, 320 - offset, h, 0, y);
        strip(0, 123 - h, offset, h, 320 - offset, y);
      }

      if (region !== "market") {
        ctx.fillStyle = "#614730";
        ctx.fillRect(200, 50, 5, 47);
        ctx.fillRect(192, 84, 3, 14);
        ctx.fillRect(214, 84, 3, 14);
        ctx.fillStyle = "#a87946";
        ctx.fillRect(189, 82, 31, 3);
      }

      ctx.fillStyle = "#825a40";
      ctx.fillRect(190, 52, 29, 32);
      ctx.fillStyle = "#d3ab79";
      ctx.fillRect(190, 52, 27, 31);
      ctx.fillStyle = "#fae8c5";
      ctx.fillRect(191, 53, 25, 29);
      canvas.dataset.region = region;
      lightScene();
    }

    if (source.complete && source.naturalWidth) {
      paint();
    } else {
      source.addEventListener("load", paint, { once: true });
    }
  }

  return { setStreetBackground, setStreetTime };
})();
