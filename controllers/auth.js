"use strict";

const bcrypt = require("bcrypt");
const { User } = require("../models");

const {
  validNickname,
  normalizedNickname,
  validPassword,
  matchesPassword,
} = require("../services/accountFields");

// 로그인
function loginForm(req, res) {
  if (req.session.userId) return res.redirect("/");
  res.render("auth", { register: false, error: "" });
}

// 회원가입
function registrationForm(req, res) {
  res.render("auth", { register: true, error: "" });
}

// 가입 정보 확인 후 비밀번호 해시 저장
async function register(req, res, next) {
  const { password, confirmation } = req.body;
  const loginId =
    typeof req.body.loginId === "string" ? req.body.loginId.trim() : "";
  const nickname =
    typeof req.body.nickname === "string" ? req.body.nickname.trim() : "";

  // Accept 헤더에 따라 가입 결과를 HTML 또는 JSON으로 반환
  const json = req.accepts(["html", "json"]) === "json";

  // 입력값 검증 실패시 사용하는 내부 함수
  function invalid(field, error) {
    if (json) return res.status(400).json({ field, error });
    return res.status(400).render("auth", {
      register: true,
      error,
      loginId,
      nickname,
    });
  }

  if (!/^[A-Za-z0-9]{8,20}$/.test(loginId))
    return invalid("loginId", "아이디(영문, 숫자)는 8-20자까지 입력하세요.");

  if (!validNickname(nickname))
    return invalid("nickname", "닉네임은 2-10자까지 입력하세요.");

  if (!validPassword(password))
    return invalid("password", "비밀번호는 8-20자까지 입력하세요.");

  if (password !== confirmation)
    return invalid("confirmation", "비밀번호가 일치하지 않아요.");

  try {
    const passwordHash = await bcrypt.hash(password, 12); // 해시
    await User.create({
      loginId,
      nickname,
      normalizedLoginId: loginId.toLowerCase(),
      normalizedNickname: normalizedNickname(nickname),
      passwordHash,
    });
    if (json) return res.json({ redirect: "/login" });
    res.redirect("/login");
  } catch (error) {
    // DB 고유 인덱스의 중복 오류를 회원가입 입력 오류로 변환
    if (error.code === 11000) {
      const field = error.keyPattern?.normalizedNickname
        ? "nickname"
        : "loginId";
      return invalid(field, "이미 사용 중인 아이디 또는 닉네임이에요.");
    }
    next(error);
  }
}

// 비밀번호 확인 후 로그인 세션 재생성
async function login(req, res, next) {
  const { loginId, password } = req.body;
  const id = typeof loginId === "string" ? loginId.trim().toLowerCase() : "";

  try {
    const user = await User.findOne({ normalizedLoginId: id }).select(
      "+passwordHash",
    );
    if (!user || !(await matchesPassword(password, user.passwordHash))) {
      return res.status(401).render("auth", {
        register: false,
        loginId: id,
        error: "아이디 또는 비밀번호가 올바르지 않아요.",
      });
    }

    // 기존 세션 ID를 재사용하지 않고 새 세션을 발급
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = String(user._id);
      req.session.save((error) => (error ? next(error) : res.redirect("/"))); // 세션 저장 후 게임 화면 이동
    });
  } catch (error) {
    next(error);
  }
}

// 세션 제거 후 로그인 화면 이동
function logout(req, res, next) {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("atelier.sid");
    res.redirect("/login");
  });
}

module.exports = {
  loginForm,
  registrationForm,
  register,
  login,
  logout,
};
