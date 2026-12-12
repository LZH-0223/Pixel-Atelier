"use strict";

// 그림판의 도구, 포인터 입력, 실행 취소와 완성 처리를 하나의 모듈로 구성
function createPaintingStudio({
  canWork,
  onExhibit,
  closingSoon,
  confirmClear,
}) {
  const dialog = document.getElementById("studio");
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const color = document.getElementById("color");
  const brush = document.getElementById("brush");
  const size = document.getElementById("size");
  const palette = document.getElementById("palette");
  const undo = document.getElementById("undo");
  const note = document.getElementById("studioNote");
  const exhibitIssue = document.getElementById("exhibitIssue");
  const config = publicConfig.canvas;
  const history = [];

  // 실제 캔버스 픽셀 크기와 브러시 범위를 공통 설정에서 가져옴
  canvas.width = config.width;
  canvas.height = config.height;
  document.documentElement.style.setProperty(
    "--painting-ratio",
    String(config.width / config.height),
  );
  size.min = config.brushMin;
  size.max = config.brushMax;
  size.value = config.brushDefault;

  let pointerId = null;
  let sprayTimer;
  let lastPoint = null;
  let brushSeconds = 0;
  let exportVersion = 0; // 닫힌 작업실에서 뒤늦게 끝난 PNG 변환을 구별할 번호

  // 그림판 안내 문구 및 마감 경고 상태 표시
  function message(text, warning = false) {
    note.textContent = text;
    note.dataset.warning = warning;
  }

  // 마감이 가까우면 아직 전시하지 않은 그림의 소실 안내
  function showHint() {
    if (closingSoon()) {
      message("곧 영업이 끝나요. 전시하지 않은 그림은 마감 때 사라져요.", true);
    } else {
      message("");
    }
  }

  // 현재 선택 색상과 팔레트 버튼의 선택 상태 동기화
  function updateSwatches() {
    for (const swatch of palette.children) {
      swatch.setAttribute(
        "aria-pressed",
        String(swatch.dataset.color === color.value),
      );
    }
  }

  // 색상 설정 파일의 계열별 기본 색상으로 팔레트 버튼 생성
  for (const [name, hex] of Object.values(colorConfig.palette)) {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.title = name;
    swatch.setAttribute("aria-label", name);
    swatch.dataset.color = hex;
    swatch.style.backgroundColor = hex;
    swatch.onclick = () => {
      color.value = hex;
      updateSwatches();
    };
    palette.append(swatch);
  }

  color.oninput = updateSwatches;
  updateSwatches();

  // 그림판이 열려 있고 게임 조작이 가능한지 검사
  function editable() {
    return dialog.open && canWork();
  }

  // 분사 타이머와 포인터 캡처를 해제하여 진행 중인 붓질 종료
  function stopStroke() {
    clearInterval(sprayTimer);
    const captured = pointerId;
    pointerId = null;
    lastPoint = null;
    if (captured !== null && canvas.hasPointerCapture(captured))
      canvas.releasePointerCapture(captured);
  }

  // 영업이 정지되거나 그림판이 닫히면 진행 중인 작업과 이전 변환 요청 무효화
  function syncActivity() {
    if (editable()) return;
    exportVersion += 1;
    stopStroke();
  }

  // 기존 확인창 및 오류 문구를 정리하고 이미지 변환 번호 갱신
  function clearStudioFeedback() {
    document.getElementById("studioConfirm").replaceChildren();
    exportVersion += 1;
    exhibitIssue.textContent = "";
  }

  // 작업 전 픽셀 데이터를 저장하고 실행 취소 기록 수 제한
  function remember() {
    history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (history.length > config.undoLimit) history.shift();
    undo.disabled = false;
    clearStudioFeedback();
    showHint();
  }

  // 그림과 실행 취소 기록 및 작업 시간을 초기 상태로 복원
  function reset() {
    stopStroke();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    history.length = 0;
    color.value = colorConfig.palette.black[1];
    updateSwatches();
    brushSeconds = 0;
    undo.disabled = true;
    clearStudioFeedback();
    showHint();
  }

  // 포인터 위치를 실제 캔버스 좌표로 변환
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * canvas.width) / rect.width,
      y: ((event.clientY - rect.top) * canvas.height) / rect.height,
      time: performance.now(),
    };
  }

  // 시작점과 같은 색으로 이어진 영역 채우기
  function fillArea(x, y) {
    const w = canvas.width,
      h = canvas.height;

    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || x >= w || y < 0 || y >= h) return;

    const bitmap = ctx.getImageData(0, 0, w, h);
    const pixels = new Uint32Array(bitmap.data.buffer); // RGBA 4바이트를 한 픽셀 단위로 비교할 수 있도록 배열 변환
    const start = y * w + x,
      target = pixels[start];
    const rgb = parseInt(color.value.slice(1), 16);
    const ink = new Uint32Array(
      new Uint8ClampedArray([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255])
        .buffer,
    )[0];

    if (target === ink) return;

    remember();
    const queue = new Int32Array(w * h); // 너비 우선 탐색에 사용할 픽셀 인덱스 대기열 생성
    let head = 0, // 다음에 검사할 픽셀 위치
      tail = 0; // 다음 픽셀을 넣을 위치

    // 원래 색과 같은 픽셀만 칠하고 즉시 색을 바꿔 중복 방문 방지
    function add(index) {
      if (pixels[index] !== target) return;
      pixels[index] = ink;
      queue[tail++] = index;
    }

    add(start);

    // 상하좌우로 이어진 동일 색상 영역을 탐색
    while (head < tail) {
      const i = queue[head++],
        column = i % w;

      if (column > 0) add(i - 1);
      if (column + 1 < w) add(i + 1);
      if (i >= w) add(i - w);
      if (i + w < pixels.length) add(i + w);
    }

    ctx.putImageData(bitmap, 0, 0);
  }

  // 선택한 브러시로 한 지점에 색 찍기
  function stamp(x, y) {
    const width = Number(size.value),
      radius = width / 2;

    if (
      x + radius <= 0 ||
      x - radius >= canvas.width ||
      y + radius <= 0 ||
      y - radius >= canvas.height
    ) {
      return false;
    }

    const mode = brush.value;

    // 지우개는 기존 픽셀의 알파를 제거하고 일반 붓은 위에 색을 합성
    ctx.globalCompositeOperation =
      mode === "erase" ? "destination-out" : "source-over";
    ctx.fillStyle = mode === "erase" ? "#000000" : color.value;

    // 원 내부에 무작위 점을 찍어 스프레이 효과 구현
    if (mode === "spray") {
      const drops = Math.max(2, Math.ceil(width * 0.65));
      for (let i = 0; i < drops; i++) {
        const angle = Math.random() * 2 * Math.PI,
          distance = radius * Math.sqrt(Math.random());

        ctx.fillRect(
          Math.floor(x + Math.cos(angle) * distance),
          Math.floor(y + Math.sin(angle) * distance),
          1,
          1,
        );
      }
    } else if (mode === "square") {
      ctx.fillRect(x - radius, y - radius, width, width);
    } else {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
    return true;
  }

  // 붓질 시작과 스프레이 연속 분사
  canvas.addEventListener("pointerdown", (event) => {
    if (!editable() || pointerId !== null || event.button !== 0) return;

    event.preventDefault();
    if (brush.value === "fill") {
      const p = point(event);
      fillArea(p.x, p.y);
      return;
    }

    remember();
    pointerId = event.pointerId;

    // 포인터가 캔버스 밖으로 이동해도 붓질 종료 이벤트를 받을 수 있도록 캡처
    canvas.setPointerCapture(pointerId);
    lastPoint = point(event);
    stamp(lastPoint.x, lastPoint.y);

    if (brush.value === "spray") {
      let lastSpray = performance.now();

      // 스프레이는 누른 상태에서도 50ms마다 계속 분사
      sprayTimer = setInterval(() => {
        if (!editable() || pointerId === null || brush.value !== "spray") {
          stopStroke();
          return;
        }

        const now = performance.now();

        if (stamp(lastPoint.x, lastPoint.y)) {
          brushSeconds += Math.min(
            config.maxBrushInterval,
            (now - lastSpray) / 1000,
          );
        }

        lastSpray = now;
      }, 50);
    }
  });

  // 빠르게 그려도 선이 끊기지 않도록 두 점 사이 보간
  canvas.addEventListener("pointermove", (event) => {
    if (!editable() || pointerId !== event.pointerId) return;

    const next = point(event);
    const dx = next.x - lastPoint.x,
      dy = next.y - lastPoint.y;

    // 이동 거리와 브러시 크기에 따라 보간 횟수 계산
    const steps = Math.ceil(
      Math.hypot(dx, dy) / Math.max(1, Number(size.value) / 4),
    );

    let painted = false;

    for (let step = 1; step <= steps; step += 1) {
      if (
        stamp(
          lastPoint.x + (dx * step) / steps,
          lastPoint.y + (dy * step) / steps,
        )
      ) {
        painted = true;
      }
    }

    // 지우개와 스프레이를 제외한 일반 붓질 시간 누적
    if (painted && brush.value !== "erase" && brush.value !== "spray") {
      brushSeconds += Math.min(
        config.maxBrushInterval,
        (next.time - lastPoint.time) / 1000,
      );
    }

    lastPoint = next;
  });
  for (const eventName of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ]) {
    canvas.addEventListener(eventName, (event) => {
      if (event.pointerId === pointerId) stopStroke();
    });
  }

  // 저장했던 픽셀 스냅샷을 복원하여 마지막 작업 취소
  undo.onclick = () => {
    if (!editable() || !history.length) return;

    stopStroke();
    ctx.putImageData(history.pop(), 0, 0);
    undo.disabled = history.length === 0;
    clearStudioFeedback();
    showHint();
  };

  // 전체 지우기 전 확인 후 실행 취소용 기록 저장
  document.getElementById("clear").onclick = () => {
    if (!editable()) return;

    stopStroke();
    confirmClear(() => {
      if (!editable()) return;
      remember();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
  };

  // 알파 기준을 통과한 픽셀 수로 최소 채움 면적 확인
  function hasEnoughPaint() {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const required = Math.ceil(
      (canvas.width * canvas.height * config.minCoverage) / 100,
    );
    let painted = 0;

    for (
      let alpha = 3;
      painted < required && alpha < pixels.length;
      alpha += 4
    ) {
      if (pixels[alpha] >= colorConfig.alphaMin) painted++;
    }

    return painted >= required;
  }

  // 배경까지 합쳐 제출용 PNG 만들기
  function exportPng() {
    return new Promise((resolve, reject) => {
      // 현재 캔버스를 PNG로 변환한 뒤 용량 확인
      canvas.toBlob((blob) => {
        if (!blob || blob.size > config.maxPngBytes) {
          reject(new Error("작품을 준비하지 못했어요. 다시 시도해 주세요."));
          return;
        }

        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("그림을 불러오지 못했어요."));
        reader.readAsDataURL(blob);
      }, "image/png");
    });
  }

  // 그림을 마무리하고 전시, 제출 화면 열기
  async function finishPainting() {
    if (!editable()) return;
    stopStroke();
    const request = ++exportVersion;

    exhibitIssue.textContent = "";
    if (!hasEnoughPaint()) {
      exhibitIssue.textContent =
        "아직 캔버스가 많이 비어 있어요. 조금 더 그려 주세요.";
      return;
    }

    try {
      // 작업 시간을 서버로 전달하고 실제 색상 특징은 서버에서 분석
      const features = { brushTime: brushSeconds };
      const png = await exportPng();

      if (request !== exportVersion || !editable()) return;
      close();
      onExhibit(features, png);
    } catch (error) {
      if (request === exportVersion && editable())
        exhibitIssue.textContent = error.message;
    }
  }

  // 그림판을 닫되 현재 픽셀 데이터는 유지
  function close() {
    if (dialog.open) dialog.close();
    syncActivity();
  }

  // 현재 작업을 이어 그릴 수 있도록 그림판 열기
  function open() {
    if (!canWork()) return;
    if (!dialog.open) dialog.showModal();
    syncActivity();
    showHint();
  }

  document.getElementById("complete").onclick = finishPainting;
  document.getElementById("closeStudio").onclick = close;
  dialog.addEventListener("close", () => {
    document.getElementById("studioConfirm").replaceChildren();
    syncActivity();
  });
  reset();

  return {
    open,
    close,
    reset,
    syncActivity,
    showHint,
  };
}
