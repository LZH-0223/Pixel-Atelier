"use strict";

const slotCenters = [9, 22, 78, 91]; // 골목 너비에 대한 전시대 중심 위치

// 이동 거리에 맞춰 걷기 프레임 선택
function walkingColumn(profile, pose, distance) {
  if (pose === "observe") return 8;
  const first = pose === "left" ? 4 : 0; // 방향별 걷기 프레임의 첫 열
  return first + (Math.floor(distance / profile.stride) % 4);
}

const visitorSheet = document.getElementById("visitorSheet");
const painterSheet = document.getElementById("painterSheet");

// 스프라이트 시트에서 지정 행과 열의 픽셀 영역을 잘라 캔버스에 그림
function drawStrip(ctx, sheet, row, column, y, height) {
  ctx.drawImage(sheet, column * 32, row * 40 + y, 32, height, 0, y, 32, height);
}

function showVisitorFrame(element, profile, pose, distance) {
  const column = walkingColumn(profile, pose, distance);
  if (!visitorSheet.naturalWidth) return;

  if (element.dataset.column === String(column)) return;

  element.dataset.column = column;
  const ctx = element.getContext("2d");

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 32, 40);
  if (pose === "observe") {
    drawStrip(ctx, visitorSheet, profile.row, 8, 0, 40);
    return;
  }

  const head = profile.headHeight;

  drawStrip(ctx, visitorSheet, profile.row, pose === "left" ? 4 : 0, 0, head);
  drawStrip(ctx, visitorSheet, profile.row, column, head, 40 - head);
}

// 화가의 붓질 애니메이션 프레임 전환
const brushFrames = [
  [0.75, 0],
  [1.03, 1],
  [1.44, 2],
  [1.69, 1],
  [2.18, 2],
  [2.5, 1],
  [2.9, 2],
  [3.22, 1],
  [3.8, 0],
];

// 붓질 속도에 맞춰 화가 프레임 교체
function paintBrushFrame(canvas, elapsed) {
  if (!painterSheet.naturalWidth) return;

  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 32, 40);

  const cycle = elapsed % 3.8;
  const column = brushFrames.find(([end]) => cycle < end)[1];

  ctx.drawImage(
    painterSheet,
    column * 128,
    0,
    128,
    160,
    column === 2 ? 1 : 0,
    0,
    32,
    40,
  );
}

// 방문객 목록과 등장 일정, 이동 및 감상 애니메이션을 관리하는 모듈
function createStreet(road, painter, config, onObserve, offerFor) {
  const guests = [];
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let elapsed = 0,
    visits = [];
  const minScore = config.minScore;
  let sceneWidth = road.clientWidth;

  new ResizeObserver(([entry]) => {
    sceneWidth = entry.contentRect.width;
  }).observe(road);

  // 이전 방문객을 제거하고 서버에서 받은 새 방문 일정 적용
  function reset(schedule = []) {
    guests.length = 0;
    road.replaceChildren();
    elapsed = 0;
    visits = [...schedule];

    paintBrushFrame(painter, 0);
  }

  // 등장 방향과 이동 경로를 무작위로 정해 NPC 및 반응 요소 생성
  function spawn(visit) {
    const dir = Math.random() < 0.5 ? 1 : -1,
      lane = 112 + Math.floor(Math.random() * 41);

    const element = document.createElement("canvas");
    element.width = 32;
    element.height = 40;
    element.className = "visitor";
    element.setAttribute("role", "img");
    element.dataset.visit = visit.id;

    const marker = document.createElement("canvas");
    marker.width = 22;
    marker.height = 14;
    marker.hidden = true;
    marker.className = "npc-marker";
    marker.setAttribute("aria-hidden", "true");

    const reaction = document.createElement("img");
    reaction.className = "npc-marker";
    reaction.hidden = true;

    const bubble = document.createElement("span");
    bubble.hidden = true;
    bubble.className = "visitor-review";

    road.append(element, marker, reaction, bubble);
    guests.push({
      visit,
      element,
      marker,
      reaction,
      bubble,
      profile: visitorProfiles[visit.type],
      dir,
      lane,
      y: lane,
      x: dir === 1 ? -6 : 106,
      phase: "walk",
      speed:
        100 *
        visitorProfiles[visit.type].walkSpeed *
        (0.97 + 0.06 * Math.random()),
      walk: 0,
      seen: new Set(),
    });
  }

  // 프레임 경과 시간과 이동 속도에 따라 목표 지점까지 이동
  function toward(g, x, y, delta) {
    const dx = (x - g.x) * 3.2,
      dy = y - g.y,
      dist = Math.hypot(dx, dy);
    const ratio = dist ? Math.min(1, (g.speed * 3.2 * delta) / dist) : 1;

    g.x += (x - g.x) * ratio;
    g.y += dy * ratio;

    return ratio === 1;
  }

  // 구매 제안 또는 접근, 감상 중인 방문객이 있는 작품인지 검사
  function occupied(art, guest) {
    return (
      offerFor(art.id) ||
      guests.some(
        (other) =>
          other !== guest &&
          other.painting === art &&
          ["approach", "observe"].includes(other.phase),
      )
    );
  }

  // 방문객의 이동, 감상, 퇴장 진행
  function update(delta, slots) {
    elapsed += delta;
    // 등장 예정 시간이 지난 NPC를 최대 표시 인원 조건에 맞춰 생성
    while (visits.length && visits[0].at <= elapsed) {
      const visit = visits.shift();
      if (guests.length < config.maxVisible && elapsed - visit.at < 2)
        spawn(visit);
    }

    const breath = still.matches
      ? 0
      : (1 - Math.cos((elapsed * 2 * Math.PI) / 3.6)) / 2;
    painter.style.transform = "scaleY(" + (1 + 0.018 * breath) + ")";
    paintBrushFrame(painter, still.matches ? 0 : elapsed);

    for (let j = guests.length - 1; j >= 0; j--) {
      const g = guests[j];
      const oldX = g.x,
        oldY = g.y;

      if (
        ["approach", "observe"].includes(g.phase) &&
        !slots.includes(g.painting)
      ) {
        g.phase = "return";
      }

      // 걷는 방향에 맞춰 지나칠 전시대의 작품 평가 및 감상 대상 탐색
      if (g.phase === "walk") {
        const next = g.x + g.dir * g.speed * delta;
        for (let k = 0; !g.reviewed && k < slots.length; k++) {
          const i = g.dir === 1 ? k : slots.length - 1 - k,
            p = slots[i];
          const trigger = slotCenters[i] - g.dir * 5;

          if (
            !p ||
            g.seen.has(p.id) ||
            (trigger - g.x) * g.dir < 0 ||
            (next - trigger) * g.dir < 0
          ) {
            continue;
          }

          g.seen.add(p.id);

          // 클라이언트 공통 규칙으로 작품 반응을 예측해 이동 여부 결정
          const evaluation = gameRules.evaluatePainting(
            g.visit.type,
            p,
            g.visit.id,
          );

          if (!evaluation.review || occupied(p, g)) continue;

          if (
            evaluation.score < minScore &&
            slots.some(
              (art, index) =>
                art &&
                (slotCenters[index] - slotCenters[i]) * g.dir > 0 &&
                !occupied(art, g) &&
                gameRules.visitorScore(g.profile, art.features) >= minScore,
            )
          ) {
            continue;
          }

          g.viewOnly = evaluation.score < minScore;
          g.x = trigger;
          g.target = slotCenters[i];
          g.painting = p;
          g.offerId = null;
          g.phase = "approach";
          break;
        }

        // 감상 대상이 없으면 기존 방향으로 계속 이동
        if (g.phase === "walk") g.x = next;
      } else if (g.phase === "approach") {
        // 작품 앞에 접근한 뒤 서버 감상 요청을 보내고 반응 및 대사 수신
        if (toward(g, g.target, 111, delta)) {
          g.phase = "observe";
          g.wait =
            config.observeMin +
            Math.random() * (config.observeMax - config.observeMin);
          g.pending = true;

          onObserve(g.visit.id, g.painting, g.viewOnly)
            .then((result) => {
              g.pending = false;
              if (g.phase !== "observe" || !result) return;

              if (result.offer) g.offerId = result.offer.id;

              if (result.review) {
                g.reviewed = true;
                g.bubble.textContent = result.review.line;
                g.bubble.dataset.tone = result.review.tone;
                const duration = 2 + result.review.line.length * 0.055;

                g.bubbleUntil = elapsed + duration;
                g.wait = Math.max(g.wait, duration);
              }
            })
            .catch(() => {
              g.pending = false;
            });
        }
      } else if (g.phase === "observe") {
        // 감상 시간과 구매 제안 유지 상태에 따라 퇴장 경로로 복귀
        g.wait -= delta;
        const held = g.offerId && offerFor(g.painting.id)?.id === g.offerId;
        if (!g.pending && !held && (g.offerId || g.wait <= 0))
          g.phase = "return";
      } else if (toward(g, g.target + g.dir * 5, g.lane, delta)) {
        g.phase = "walk";
      }

      // 화면 밖으로 이동한 NPC 제거
      if (g.x < -7 || g.x > 107) {
        g.element.remove();
        g.marker.remove();
        g.reaction.remove();
        g.bubble.remove();
        guests.splice(j, 1);
        continue;
      }

      g.walk += Math.hypot((g.x - oldX) * 3.2, g.y - oldY);

      // 화면 너비와 기기 픽셀 비율에 맞춰 스프라이트 위치 보정
      const nativePixel = sceneWidth / 320,
        dpr = window.devicePixelRatio || 1;
      const snap = (cssPixels) => Math.round(cssPixels * dpr) / dpr + "px";

      g.element.style.left = snap((g.x * 3.2 - 16) * nativePixel);
      g.element.style.top = snap((g.y - 37) * nativePixel);
      g.element.style.zIndex = String(Math.round(g.y));
      g.element.dataset.phase = g.phase;
      g.element.setAttribute(
        "aria-label",
        g.profile.name +
          (g.phase === "observe"
            ? " · " + g.painting.title + " 감상 중"
            : " · 걷는 중"),
      );

      showVisitorFrame(
        g.element,
        g.profile,
        g.phase === "observe" ? "observe" : g.dir === 1 ? "right" : "left",
        still.matches ? 0 : g.walk,
      );

      const offer =
        g.phase === "observe" && g.offerId && offerFor(g.painting.id);
      const bidding = offer && offer.id === g.offerId;

      // 거래 성공, 실패 반응 및 구매 제안 표시 상태 결정
      const reacting = g.mood && elapsed < g.reactUntil;
      const crown =
        g.phase === "observe"
          ? (g.profile.backCrownY ?? g.profile.crownY)
          : g.profile.crownY;
      const headTop = ((g.y - 37 + crown - 1) / 160) * 100;

      g.bubble.hidden =
        g.phase !== "observe" || reacting || !(g.bubbleUntil > elapsed);

      if (!g.bubble.hidden) {
        g.bubble.style.setProperty("--head-x", g.x + "cqw");
        g.bubble.style.setProperty(
          "--head-top",
          "calc(" + headTop + "% - " + (bidding ? "5px" : "1px") + ")",
        );
        g.bubble.style.zIndex = String(Math.round(g.y) + 2);
      }

      g.reaction.hidden = !reacting;
      g.marker.hidden = Boolean(reacting || !bidding);

      if (!g.marker.hidden) {
        const ctx = g.marker.getContext("2d");
        ctx.fillStyle = "#372a22";
        ctx.fillRect(0, 11, 22, 3);
        ctx.fillStyle = "#e9b65e";
        ctx.fillRect(1, 12, Math.ceil(20 * offer.fraction), 1);
      }

      if (reacting || bidding) {
        const marker = reacting ? g.reaction : g.marker;
        marker.style.left = g.x + "%";
        marker.style.top = headTop + "%";
        marker.style.zIndex = String(Math.round(g.y) + 1);
      }
    }
  }

  // 거래 결과에 따른 NPC 반응 표시
  function react(visitId, happy) {
    const g = guests.find((guest) => guest.visit.id === visitId);
    if (g) {
      g.mood = happy ? "happy" : "disappointed";
      g.reaction.src = happy
        ? "assets/reaction-heart.png"
        : "assets/reaction-spiral.png";
      g.reaction.alt = happy ? "기쁨" : "실망";
      g.reaction.dataset.reaction = g.mood;
      g.reactUntil = elapsed + 2.2;
    }
  }

  return { reset, update, react };
}
