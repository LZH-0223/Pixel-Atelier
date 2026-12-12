"use strict";

const path = require("node:path");
const express = require("express");
const { User } = require("./models");

const requireAuth = require("./middlewares/auth");
const connectSession = require("./config/db");

const app = express();

app.locals.version = require("./package.json").version;
app.disable("x-powered-by");

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// 정적 파일과 브라우저에서 공유하는 게임 설정
for (const dir of ["css", "assets", "js"]) {
  app.use("/" + dir, express.static(path.join(__dirname, "public", dir)));
}

app.get("/config/publicConfig.js", (req, res) =>
  res.sendFile(path.join(__dirname, "config/publicConfig.js")),
);
app.get("/config/colorConfig.js", (req, res) =>
  res.sendFile(path.join(__dirname, "config/colorConfig.js")),
);

app.use(express.urlencoded({ extended: false, limit: "16kb" })); // URL 인코딩 데이터
app.use(express.json({ limit: "800kb" })); // JSON 데이터

app.use((req, res, next) => {
  // 게임 진행 데이터, 계정 정보 캐시 X
  res.set("Cache-Control", "no-store");

  // 다른 사이트에서 발생한 게임 상태를 변경하는 HTTP 요청을 제한
  if (
    ["POST", "PATCH", "DELETE", "PUT"].includes(req.method) &&
    req.get("origin")
  ) {
    try {
      if (new URL(req.get("origin")).host !== req.get("host")) {
        return res.sendStatus(403);
      }
    } catch {
      return res.sendStatus(403);
    }
  }

  next();
});

if (process.env.VERCEL || process.env.RENDER) {
  app.set("trust proxy", 1);
}

let sessionReady; // 여러 요청에서 DB 초기 연결을 공유
app.use(async (req, res, next) => {
  try {
    // 최초 요청에서 DB 연결을 시작하고 이후 요청에서는 같은 Promise를 공유
    if (!sessionReady) {
      sessionReady = connectSession().catch((error) => {
        // 연결 실패 시 다음 요청에서 다시 연결할 수 있도록 초기화
        sessionReady = null;
        console.error("DB 연결 실패", error.name, error.code || "");
        throw Object.assign(Error("DB 연결 실패"), {
          status: 503,
        });
      });
    }
    // 연결이 준비되면 현재 요청에 세션 미들웨어 적용
    const sessions = await sessionReady;
    sessions(req, res, next);
  } catch (error) {
    next(error);
  }
});

// 인증 라우터 등록
app.use(require("./routes/auth"));
app.get("/", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.session.userId)
      .select("loginId nickname")
      .lean();

    if (!user) return req.session.destroy(() => res.redirect("/login")); // 세션 삭제 후 로그인
    res.render("home", { user }); // 게임 메인 화면
  } catch (error) {
    next(error);
  }
});

// 게임 API는 로그인된 사용자만 접근 가능
app.use("/api", requireAuth, require("./routes/game"));

// 등록된 경로에 해당하지 않는 요청 처리
app.use((req, res) => res.status(404).send("존재하지 않는 페이지"));

// 공통 오류 처리 미들웨어
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  const status = error.status || 500;
  let message = "서버 오류 발생";

  if (status === 500) {
    console.error("요청 처리 실패", error.name);
  } else if (status === 413) {
    message = "요청 용량 초과";
  } else if (error.type === "entity.parse.failed") {
    message = "요청 형식 확인";
  } else if (status < 500 || status === 503) {
    message = error.message;
  }

  if (req.originalUrl.startsWith("/api/"))
    return res.status(status).json({ error: message });

  res.status(status).send(message);
});

module.exports = app;

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.RENDER ? "0.0.0.0" : "127.0.0.1";

  app.listen(port, host, () =>
    console.log("화실 서버가 " + port + "번 포트에서 실행 중입니다."),
  );
}
