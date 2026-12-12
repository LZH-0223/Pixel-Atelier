"use strict";

const { createHash } = require("node:crypto");
const mongoose = require("mongoose");
const { LiveRound } = require("../models");
const engine = require("./survival");
const commissions = require("./commissions");
const { writeBrief } = require("./commissionJudge");
const { roundSeconds } = require("../config/publicConfig");

// 결산 또는 영업 중 재시도에서 새 의뢰 준비
async function generateBrief(userId, token, mode) {
  engine.check(engine.validId(token), "영업 기록을 확인하세요.");

  const closing = mode === "closing";
  const query = { userId, "round.token": token };
  const lease = engine.id(); // 생성 요청의 소유권을 확인할 번호

  // 잘못된 키나 모델로 같은 요청을 반복하지 않도록 설정 변경 감지
  const configId = createHash("sha256")
    .update(
      JSON.stringify([process.env.GEMINI_MODEL, process.env.GEMINI_API_KEY]),
    )
    .digest("hex");

  // 같은 라운드에서 두 요청이 동시에 편지를 만들지 않도록 예약
  const reserve = () =>
    mongoose.connection.transaction(async (session) => {
      const live = await LiveRound.findOne(query).session(session).lean();
      if (!live) return { pending: false };
      const r = live.round;
      const pending = Boolean(r.pendingBrief);

      if (r.briefBlocked === configId) return { pending: false };
      if (r.briefLease?.until > Date.now()) return { busy: true, pending };
      const elapsed = engine.elapsed(r, Date.now());

      // 마감 시 생존 여부를 검사하고 영업 중에는 재시도 조건 검사
      if (closing) {
        if (pending || r.closeChecked) return { pending };
        const summary = engine.settle(r);
        if (summary.status !== "active") return { pending };
      } else {
        if (elapsed >= roundSeconds || r.pausedAt != null) return { pending };
        const active = r.jobs.some(
          (job) => !job.result && (job.parcel || job.brief?.letter),
        );

        if (active) return { pending: false };

        const attempts = r.briefAttempts || 0;
        if (!pending || attempts >= 2 || elapsed < (attempts ? 60 : 20))
          return { pending };
      }

      // 현재 의뢰 기록 및 지역에 맞는 새 의뢰 후보 생성
      const job = commissions.next(
        r.jobs,
        closing ? r.day : r.day - 1,
        r.region,
        r.sales.length,
        !closing,
      );

      if (!job) return { pending };
      job.id = engine.id();
      // 임시 예약 번호와 만료 시간을 기록하여 다른 요청의 중복 생성 제한
      const fields = {
        "round.briefLease": { id: lease, until: Date.now() + 18000 },
      };

      if (!closing) fields["round.briefAttempts"] = (r.briefAttempts || 0) + 1;
      await LiveRound.updateOne(query, { $set: fields }, { session });
      return { job, previous: r.jobs.at(-1)?.brief?.title, pending };
    });

  let task = await reserve();

  // 결산 시 다른 의뢰 생성 예약이 끝나거나 만료될 때까지 재확인
  while (closing && task.busy) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    task = await reserve();
  }

  if (!task.job) return task;

  const job = task.job;
  let permanent = false;

  try {
    // DB 트랜잭션 밖에서 Gemini 의뢰서 생성 요청
    job.brief = await writeBrief(job, task.previous);
    job.receivedAt = Date.now();
  } catch (error) {
    permanent = Boolean(error.permanent);
    console.warn("의뢰서 생성 실패", error.message);
  }

  const pending = !job.brief && (closing || task.pending);

  // 생성 중 마감된 편지는 다음 날 우편으로 넘김
  return mongoose.connection.transaction(async (session) => {
    // 현재 예약 번호가 일치하는 경우에만 생성 결과 반영
    const owner = { ...query, "round.briefLease.id": lease };
    const live = await LiveRound.findOne(owner)
      .select("round")
      .session(session)
      .lean();

    if (!live) return { pending: false };
    const late =
      !closing &&
      job.brief &&
      engine.elapsed(live.round, Date.now()) >= roundSeconds;
    const fields = {
      "round.pendingBrief": pending,
      "round.briefBlocked": permanent ? configId : null,
    };
    const update = { $set: fields, $unset: { "round.briefLease": 1 } };

    if (closing || late) {
      fields["round.closeChecked"] = true;
      if (job.brief) {
        job.arrivalSecond = commissions.deliverySecond();
        fields["round.nextBrief"] = late
          ? {
              ...job,
              day: job.day + 1,
              dueDay: job.dueDay + 1,
              nextDay: job.nextDay + 1,
            }
          : job;
      }
    } else if (job.brief) {
      update.$push = { "round.jobs": job };
    }

    await LiveRound.updateOne(owner, update, { session });
    return {
      pending: pending && !permanent,
      job: job.brief && !late ? job : undefined,
    };
  });
}

module.exports = { generateBrief };
