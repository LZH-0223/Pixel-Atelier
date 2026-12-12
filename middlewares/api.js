"use strict";

// 로그인한 사용자 요청을 JSON 응답으로 변환
module.exports = function jsonAction(action) {
  return async (req, res, next) => {
    try {
      const data = await action(req, req.session.userId, res);
      res.json(data);
    } catch (error) {
      next(error);
    }
  };
};
