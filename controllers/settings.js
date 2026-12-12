"use strict";

const bcrypt = require("bcrypt");

const {
  validNickname,
  normalizedNickname,
  validPassword,
  matchesPassword,
} = require("../services/accountFields");
const { User } = require("../models");

// 세션의 ID로 사용자 조회
async function getSettings(req, res, next) {
  try {
    const user = await User.findById(req.session.userId)
      .select("loginId nickname -_id") // 아이디와 닉네임만
      .lean();
    if (!user) return res.status(401).json({ error: "다시 로그인해 주세요." });
    res.json(user);
  } catch (error) {
    next(error);
  }
}

// 현재 비밀번호 확인 후 계정 정보 변경
async function updateSettings(req, res, next) {
  try {
    const { field, currentPassword, nickname, newPassword, confirmation } =
      req.body;

    if (!["nickname", "password"].includes(field))
      return res.status(400).json({ error: "변경 항목을 확인하세요." });

    const user = await User.findById(req.session.userId).select(
      "+passwordHash",
    );

    if (!user) return res.status(401).json({ error: "다시 로그인해 주세요." });

    if (!(await matchesPassword(currentPassword, user.passwordHash))) {
      return res
        .status(403)
        .json({ error: "현재 비밀번호가 일치하지 않아요." });
    }

    let changes;
    if (field === "nickname") {
      const name = typeof nickname === "string" ? nickname.trim() : "";
      if (!validNickname(name))
        return res.status(400).json({ error: "닉네임은 2-10자로 입력하세요." });

      changes = {
        nickname: name,
        normalizedNickname: normalizedNickname(name),
      }; // 닉네임과 중복 검사용 닉네임 함께 변경
    } else {
      if (!validPassword(newPassword)) {
        return res
          .status(400)
          .json({ error: "새 비밀번호는 8-20자까지 입력하세요." });
      }

      if (newPassword !== confirmation) {
        return res
          .status(400)
          .json({ error: "새 비밀번호가 일치하지 않아요." });
      }

      changes = { passwordHash: await bcrypt.hash(newPassword, 12) };
    }

    // 조회 당시 비밀번호 해시가 여전히 일치하는 경우에만 수정하여 동시 변경 충돌 방지
    const result = await User.updateOne(
      { _id: user._id, passwordHash: user.passwordHash },
      { $set: changes },
      { runValidators: true },
    );

    // 수정 조건에 맞는 계정이 없다면 다시 인증하도록 안내
    if (!result.matchedCount) {
      return res.status(409).json({
        error: "계정 정보가 변경되었어요. 현재 비밀번호를 다시 확인하세요.",
      });
    }

    res.json(
      field === "nickname" ? { nickname: changes.nickname } : { updated: true },
    );
  } catch (error) {
    if (error.code === 11000)
      return res.status(409).json({ error: "이미 사용 중인 닉네임이에요." });
    next(error);
  }
}

module.exports = { getSettings, updateSettings };
