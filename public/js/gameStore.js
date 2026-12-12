"use strict";

// 라운드 상태를 바꾸는 요청은 보낸 순서대로 처리
function createGameStore() {
  let token; // 현재 진행 중인 라운드
  let tail = Promise.resolve(); // 마지막으로 대기열에 들어간 요청
  const ordered = (fn) => {
    // 새 요청을 기존 요청 뒤에 연결
    const result = tail.then(fn);
    // 이전 요청의 실패가 다음 요청의 실행을 막지 않도록 대기열 유지
    tail = result.catch(() => {});
    return result;
  };

  // API 경로, HTTP 메서드, 전송 데이터를 받아 서버에 요청
  async function request(path, method = "GET", body) {
    const options = {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    };

    const response = await fetch("/api" + path, options);
    if (response.status === 401) {
      location.assign("/login");
      throw new Error("다시 로그인해 주세요.");
    }

    // HTTP 오류와 JSON 변환 실패를 공통 오류로 처리
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(
        data?.error || "서버에 연결하지 못했어요. 다시 시도해 주세요.",
      );
    }

    return data;
  }

  return {
    // 의뢰서 생성 요청
    requestBrief: (token) =>
      request("/game/commission/request", "POST", { token }),

    // 상태 조회
    state: () => request("/game/state"),

    // 라운드 시작 및 행동 요청
    begin: (mode) =>
      ordered(async () => {
        const round = await request("/game/" + mode, "POST", {
          requestId: gameRules.id(),
        });
        token = round.token;
        return round;
      }),

    // 게임 내 행동
    action: (action, data) =>
      ordered(() =>
        request("/game/action", "POST", {
          token,
          action,
          data,
          requestId: gameRules.id(),
        }),
      ),

    // 라운드 결산
    finish: () => ordered(() => request("/game/finish", "POST", { token })),

    // 우편함 읽음 처리
    readJob: (job, reply) =>
      ordered(() =>
        request("/game/commission/read", "POST", {
          token,
          day: job.day,
          jobId: job.id,
          reply,
        }),
      ),

    // 의뢰 작품 제출
    postPainting: (job, parcel, work) =>
      ordered(() => {
        const { paintingId, title, image } = work;
        const artwork = paintingId ? { paintingId } : { title, image };
        return request("/game/commission", "POST", {
          token,
          day: job.day,
          jobId: job.id,
          parcel,
          ...artwork,
        });
      }),

    // 작품 감정 요청
    review: (roundToken, parcel) =>
      request("/game/commission/review", "POST", { token: roundToken, parcel }),

    // 의뢰 보상 수령
    collect: (roundToken, parcel) =>
      ordered(() =>
        request("/game/commission/collect", "POST", {
          token: roundToken,
          parcel,
        }),
      ),

    // 영업지 처리
    venue: (action, region, context) =>
      ordered(() =>
        request("/game/venue", "POST", { action, region, ...context }),
      ),

    // 라운드 포기
    abandon: () => ordered(() => request("/game/abandon", "POST", { token })),

    // 작품 보관
    saveArt: (painting) =>
      request("/collection", "POST", { paintingId: painting.id }),

    // 대표작 지정
    choose: (id) =>
      request("/collection/" + id + "/representative", "POST", {}),

    // 보관 작품 삭제
    remove: (id) => request("/collection/" + id, "DELETE"),

    // 순위 조회
    ranking: () => request("/ranking"),
  };
}
