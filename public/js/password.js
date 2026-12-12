"use strict";

// 비밀번호 표시 상태 전환
function attachPasswordToggle(input) {
  const field = document.createElement("span");
  field.className = "password-field";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "eye-toggle";
  button.setAttribute("aria-controls", input.id);
  button.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="eye-slash" d="m3 3 18 18"/></svg>';

  // 눈 버튼의 상태를 현재 입력 방식과 동기화
  function update() {
    const visible = input.type === "text";
    button.setAttribute(
      "aria-label",
      input.dataset.title + (visible ? " 숨기기" : " 보기"),
    );
    button.setAttribute("aria-pressed", String(visible));
  }

  button.onclick = () => {
    input.type = input.type === "password" ? "text" : "password";
    update();
  };

  input.replaceWith(field);
  field.append(input, button);
  update();
}

document
  .querySelectorAll('input[type="password"][data-title]')
  .forEach(attachPasswordToggle);

// 회원가입 입력 오류를 해당 칸에 표시
const registration = document.querySelector('form[action="/register"]');
if (registration) {
  registration.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submit = registration.querySelector(".primary"),
      message = document.getElementById("authError");

    if (submit.disabled) return;
    submit.disabled = true; // 제출 버튼 비활성화

    registration
      .querySelector("[aria-invalid]")
      ?.removeAttribute("aria-invalid");

    try {
      // 회원가입 폼을 URL 인코딩 데이터로 보내고 JSON 응답 요청
      const response = await fetch("/register", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new URLSearchParams(new FormData(registration)),
      });
      const result = await response.json();

      // 성공
      if (response.ok) {
        location.assign(result.redirect);
        return;
      }

      // 실패
      message.textContent = result.error;
      const field = registration.elements.namedItem(result.field);
      if (field) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    } catch {
      message.textContent =
        "서버와 연결되지 않았어요. 입력한 내용으로 다시 시도해 주세요.";
    } finally {
      submit.disabled = false; // 제출 버튼 활성화
    }
  });
}

const loginDesk = document.querySelector(".login-desk");
if (loginDesk) {
  const card = loginDesk.querySelector(".login");
  loginDesk.style.position = "relative";
  card.style.position = "absolute";
  card.style.margin = "0";
  card.style.transformOrigin = "center";

  function fitLoginCard() {
    if (!loginDesk.clientWidth) return;
    const css = getComputedStyle(loginDesk);
    const width =
      loginDesk.clientWidth -
      parseFloat(css.paddingLeft) -
      parseFloat(css.paddingRight);
    const height =
      loginDesk.clientHeight -
      parseFloat(css.paddingTop) -
      parseFloat(css.paddingBottom);

    card.style.width = width + "px";

    // 오류 문구가 늘어나도 최초 카드 높이를 기준으로 축소
    const scale = Math.min(
      1,
      Math.max(0, height - 1) / Math.max(1, card.offsetHeight),
    );

    card.style.left = parseFloat(css.paddingLeft) + width / 2 + "px";
    card.style.top = parseFloat(css.paddingTop) + height / 2 + "px";
    card.style.transform = "translate(-50%, -50%) scale(" + scale + ")";
  }

  // 화면 또는 카드의 크기가 바뀔 때 로그인 폼 배치 재계산
  const resize = new ResizeObserver(fitLoginCard);
  resize.observe(loginDesk);
  resize.observe(card);
  fitLoginCard();
}
