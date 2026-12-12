"use strict";

// 로그인 하지 않은 사용자 제한 미들웨어
module.exports = function requireAuth(req, res, next) {
  // 세션에 사용자 ID가 있으면 다음 요청 처리 단계로 이동
  if (req.session?.userId) return next();

  if (req.originalUrl.startsWith("/api/"))
    return res.status(401).json({ error: "로그인 필요" });

  res.redirect("/login");
};
