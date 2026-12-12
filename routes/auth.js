"use strict";

const express = require("express");
const router = express.Router();

const {
  loginForm,
  registrationForm,
  register,
  login,
  logout,
} = require("../controllers/auth");

// 로그인 회원가입 로그아웃 연결
router.route("/login").get(loginForm).post(login);
router.route("/register").get(registrationForm).post(register);
router.post("/logout", logout);

module.exports = router;
