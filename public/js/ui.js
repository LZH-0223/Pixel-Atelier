"use strict";

// ID로 HTML 요소를 찾는 공통 단축 함수
const $ = (id) => document.getElementById(id);

// 태그와 텍스트, 클래스 이름을 받아 DOM 요소 생성 (텍스트는 textContent로 삽입)
function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

// 클릭 이벤트가 연결된 공통 버튼 생성
function btn(text, onClick, className) {
  const button = el("button", text, className);
  button.addEventListener("click", onClick);
  return button;
}

// 공용 대화창의 본문과 닫기 동작
const modal = $("modal");
let dismissModal = close;

// 공통 대화창의 제목·내용·닫기 동작을 설정한 뒤 모달 표시
function show(title, items, dismiss = close) {
  $("modalTitle").textContent = title;
  $("modalBody").replaceChildren(...items);
  $("modalBody").className = "stack";
  $("closeModal").hidden = dismiss === null;
  dismissModal = dismiss;
  if (!modal.open) modal.showModal();
}

// 여러 조작 버튼을 같은 컨테이너로 묶음
function smallActions(...controls) {
  const actions = el("div", undefined, "art-actions");
  actions.append(...controls);
  return actions;
}

// 열려 있는 공통 대화창 닫기
function close() {
  if (modal.open) modal.close();
}

$("closeModal").onclick = () => dismissModal?.();
// Escape 키의 기본 종료를 막고 지정된 닫기 동작 실행
modal.addEventListener("cancel", (event) => {
  event.preventDefault();
  dismissModal?.();
});

// 입력 요소와 설명을 하나의 레이블로 구성
function label(text, input) {
  const n = el("label", text);
  n.append(input);
  return n;
}

// 초깃값이 설정된 입력 요소 생성
function input(value) {
  const n = el("input");
  n.value = value;
  return n;
}

// 사용자 안내 및 오류 표시용 접근성 상태 요소 생성
function feedback() {
  const p = el("p", "", "note feedback");
  p.setAttribute("role", "status");
  return p;
}

// 오류 메시지와 재시도 버튼을 공통 대화창에 표시
function showError(error, retry) {
  show("연결을 확인해 주세요", [
    el("p", error.message),
    btn("다시 시도", retry),
  ]);
}

// 처음과 마지막 페이지에 맞춰 이동 버튼 전환
function pageControls(page, total, draw) {
  const nav = el("nav", undefined, "guide-nav");
  const prev = btn("← 이전", () => draw(page - 1)),
    next = btn("다음 →", () => draw(page + 1));

  prev.disabled = page === 0;
  next.disabled = page === total - 1;
  nav.append(prev, el("span", page + 1 + " / " + total), next);
  return nav;
}
