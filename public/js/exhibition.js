"use strict";

// 전시용 이젤 프레임을 픽셀 형태로 생성
function easelFrame() {
  const frame = el("canvas", undefined, "easel-frame");
  frame.width = 32;
  frame.height = 48;
  frame.setAttribute("aria-hidden", "true");
  const ctx = frame.getContext("2d");

  function block(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  block(1, 45, 29, 1, "#ac856a");
  block(4, 46, 24, 1, "#b89173");
  for (let y = 31; y < 46; y++) {
    const spread = Math.floor((y - 31) / 3);
    block(7 - spread, y, 3, 1, "#805038");
    block(7 - spread, y, 1, 1, "#bd8250");
    block(19 + spread, y, 3, 1, "#694635");
    block(19 + spread, y, 1, 1, "#a76d42");
    if (y < 43) {
      block(17 + spread * 2, y, 2, 1, "#8f674b");
    }
  }

  block(7, 38, 15, 2, "#9d6c49");
  block(7, 38, 15, 1, "#b88c61");
  block(17, 1, 3, 7, "#87583d");
  block(17, 1, 1, 7, "#cc9863");
  block(4, 4, 25, 31, "#8d644d");
  block(4, 4, 25, 30, "#ddbd8d");
  block(5, 5, 23, 29, "#f4e2bc");
  block(4, 4, 25, 1, "#fff0cb");
  block(2, 35, 28, 2, "#84583e");
  block(2, 35, 28, 1, "#cc9562");
  return frame;
}

// 전시대 네 곳에 현재 작품 배치
function renderSlots() {
  document.querySelectorAll(".slot").forEach((slot, index) => {
    slot.replaceChildren(easelFrame());
    const painting = state.slots[index];

    if (painting) {
      const img = el("img");
      img.src = painting.image;
      img.alt = painting.title;
      slot.append(img, el("b", painting.title));
    } else {
      slot.append(el("span", "전시 " + (index + 1)));
    }

    const title = painting ? painting.title : "빈 이젤";

    slot.setAttribute("aria-label", "전시 " + (index + 1) + ", " + title);
    slot.disabled = !painting;
    slot.onclick = () => {
      if (canWork() && painting) {
        showPainting(index);
      }
    };
  });
  $("modalBody")
    .querySelector(".exhibit-layout")
    ?.dispatchEvent(new Event("easelschange"));
}

// 작품 이미지와 제목을 묶어 상세 보기 요소 생성
function artFigure(painting) {
  const figure = el("figure", undefined, "art-detail");
  figure.append(image(painting), el("figcaption", painting.title));
  return figure;
}

// 공통 제목 규칙으로 입력값을 확인하고 실패 시 오류 표시
function readPaintingTitle(field, message) {
  const title = field.value.trim();
  if (gameRules.validTitle(title)) return title;

  message.textContent = "제목을 1~30자로 적어 주세요.";
  field.focus();
  return null;
}

// 한글 조합 중이 아닐 때 Enter 입력을 버튼 클릭으로 연결
function activateOnEnter(field, button) {
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      button.click();
    }
  });
}

// 선택한 작품의 확대 보기와 관리 메뉴
function showPainting(index, returnTo = close) {
  const painting = state.slots[index];
  if (!painting || !canWork()) {
    return;
  }

  const figure = el("figure", undefined, "gallery-wall");
  const artwork = image(painting);

  figure.append(artwork);
  const workName = el("strong", painting.title, "inspector-name");
  const tools = el("div", undefined, "inspector-controls");
  const pane = el("section", undefined, "art-inspector");
  const actions = el("div", undefined, "art-actions"),
    editor = el("div", undefined, "inline-editor"),
    msg = feedback();
  const token = state.token;
  // 라운드 토큰과 슬롯 객체가 일치하는지 확인하여 오래된 응답 반영 방지
  const isCurrent = () =>
    inRound() && state.token === token && state.slots[index] === painting;
  const available = () => isCurrent() && canWork() && pane.isConnected;

  // 작품 관리 편집 폼을 닫고 기존 조작 버튼 복원
  function resetEditor(focus) {
    editor.replaceChildren();
    actions.hidden = false;
    msg.textContent = "";
    if (focus) {
      focus.focus();
    }
  }

  // 작품 제목 수정 폼 구성 및 서버 요청 처리
  function rename() {
    const field = input(painting.title),
      form = el("div", undefined, "stack"),
      save = el("button", "저장", "primary");

    save.type = "button";
    field.maxLength = 60;
    activateOnEnter(field, save);
    const cancel = btn("취소", () => resetEditor(renameButton));

    cancel.type = "button";
    form.append(label("작품 제목", field), smallActions(cancel, save));
    editor.replaceChildren(form);
    actions.hidden = true;
    msg.textContent = "";
    field.focus();
    field.select();
    save.onclick = async () => {
      if (!available() || form.inert) {
        return;
      }

      const title = readPaintingTitle(field, msg);

      if (!title) return;
      form.inert = true;
      try {
        // 서버에서 제목을 검증하고 성공한 결과만 화면 및 구매 제안에 반영
        const result = await store.action("rename", {
          paintingId: painting.id,
          title,
        });
        if (!isCurrent()) {
          return;
        }

        painting.title = result.title;
        workName.textContent = result.title;
        artwork.alt = result.title;
        const entry = activeOffers.get(painting.id);

        if (entry) {
          entry.title.textContent = result.title;
          entry.card.setAttribute("aria-label", result.title + " 구매 제안");
        }

        renderSlots();
        resetEditor(renameButton);
        msg.textContent = "제목을 저장했습니다.";
      } catch (error) {
        msg.textContent = error.message;
      } finally {
        form.inert = false;
      }
    };
  }

  // 폐기 전에 확인하고 비워진 전시대 갱신
  function discard() {
    const cancel = btn("취소", () => resetEditor(discardButton));
    const confirm = btn(
      "폐기 확인",
      async () => {
        if (!available() || editor.inert) {
          return;
        }

        editor.inert = true;
        try {
          // 서버에서 작품 폐기 후 슬롯과 관련 제안 정리
          await store.action("discard", { paintingId: painting.id });
          if (!isCurrent()) {
            return;
          }

          painting.status = "discarded";
          state.slots[index] = null;
          clearOffer(painting.id);
          if (suspendedDialog === modal) {
            suspendedDialog = null;
          }

          renderSlots();
          if (pane.isConnected) {
            returnTo();
          }
        } catch (error) {
          msg.textContent = error.message;
        } finally {
          editor.inert = false;
        }
      },
      "danger-action",
    );

    actions.hidden = true;
    msg.textContent = "";
    editor.replaceChildren(
      el("strong", "이 작품을 전시에서 내리고 폐기할까요?"),
      el("p", "폐기한 작품은 다시 전시할 수 없어요."),
      smallActions(cancel, confirm),
    );
    cancel.focus();
  }

  const renameButton = btn("이름 변경", rename, "art-rename"),
    discardButton = btn("폐기", discard, "art-discard");

  actions.append(renameButton, discardButton);
  tools.append(
    el("h3", "작품 관리"),
    el("small", "작품명"),
    workName,
    actions,
    editor,
  );

  // 전시작 또는 완성작에 제출 가능한 의뢰 UI 연결
  const renderDelivery = () =>
    addDelivery(
      tools,
      pane,
      msg,
      () => (available() ? { paintingId: painting.id } : null),
      () => {
        const entry = activeOffers.get(painting.id);
        if (entry) street.react(entry.offer.visitId, false);
        clearOffer(painting.id);
        state.slots[index] = null;
        renderSlots();
        returnTo();
      },
    );

  let delivery = renderDelivery();

  if (!delivery) {
    const empty = el("section", undefined, "inspector-empty");
    empty.append(
      el("small", "의뢰 제출"),
      el("p", "현재 진행 중인 의뢰가 없어요."),
    );
    tools.append(empty);
  }

  // 의뢰 도착 시 현재 작품 관리 화면의 제출 선택지 갱신
  pane.addEventListener("letterarrival", () => {
    if (pane.inert) return;
    delivery?.remove();
    tools.querySelector(".inspector-empty")?.remove();
    delivery = renderDelivery();
  });

  tools.append(msg);
  pane.append(figure, tools);
  show("전시 작품", [pane], () => {
    if (!pane.inert && !editor.inert) returnTo();
  });
}

// 완성한 그림의 제목과 전시 위치 선택
function prepareExhibition(features, png) {
  const pane = el("section", undefined, "exhibit-layout"),
    controls = el("div", undefined, "exhibit-controls");
  const title = input("");

  title.required = true;
  title.maxLength = 60;
  title.placeholder = "작품에 이름을 붙여 주세요";
  const preview = el("figure", undefined, "gallery-wall exhibit-preview");

  preview.append(image({ image: png, title: "완성한 작품 미리보기" }));
  const field = el("fieldset", undefined, "easel-picker"),
    choices = el("div", undefined, "easel-options");

  field.append(el("legend", "전시 위치"), choices);
  const radios = state.slots.map((painting, index) => {
    const radio = el("input");
    radio.type = "radio";
    radio.name = "exhibitSlot";
    radio.value = index;
    const text = el("span"),
      tile = el("label");

    tile.append(radio, el("i"), el("b", "이젤 " + (index + 1)), text);
    const inspect = btn(
      "",
      () => showPainting(index, restore),
      "occupied-easel",
    );

    choices.append(tile, inspect);
    return { radio, text, tile, inspect };
  });

  // 전시 슬롯 점유 상태를 반영해 빈 슬롯만 선택 가능하게
  function refresh() {
    radios.forEach(({ radio, text, tile, inspect }, i) => {
      const painting = state.slots[i],
        occupied = Boolean(painting);

      tile.hidden = occupied;
      inspect.hidden = !occupied;
      if (occupied) {
        inspect.replaceChildren(
          image(painting),
          el("b", "이젤 " + (i + 1)),
          el("span", painting.title),
        );
        inspect.setAttribute(
          "aria-label",
          painting.title + " · 전시 작품 보기",
        );
      }

      radio.disabled = occupied;
      text.textContent = occupied ? "전시 중" : "빈자리";
      if (occupied) {
        radio.checked = false;
      }
    });

    submit.disabled = radios.every(({ radio }) => radio.disabled);
    if (!radios.some(({ radio }) => radio.checked)) {
      const empty = radios.find(({ radio }) => !radio.disabled);
      if (empty) {
        empty.radio.checked = true;
      }
    }
  }

  const msg = feedback(),
    submit = el("button", "전시하기", "primary");

  submit.type = "button";
  activateOnEnter(title, submit);
  controls.append(label("제목", title), field, msg, submit);

  const renderDelivery = () =>
    addDelivery(
      controls,
      pane,
      msg,
      () => {
        const name = readPaintingTitle(title, msg);
        return name && { title: name, image: png };
      },
      () => {
        drawing.reset();
        close();
      },
    );

  pane.addEventListener("letterarrival", () => {
    if (!pane.inert) {
      slip?.remove();
      slip = renderDelivery();
    }
  });
  pane.append(preview, controls);
  pane.addEventListener("easelschange", refresh);

  // 작품 제목과 빈 슬롯 확인 후 서버에 PNG와 작업 시간 전송
  submit.onclick = async () => {
    tick();
    if (!canWork() || pane.inert) return;

    const name = readPaintingTitle(title, msg);
    if (!name) return;

    const selected = radios.find(({ radio }) => radio.checked);
    if (!selected) {
      msg.textContent = "빈 이젤을 선택해 주세요.";
      return;
    }

    const slot = Number(selected.radio.value);
    if (state.slots[slot]) {
      refresh();
      msg.textContent = "이젤에 다른 작품이 걸려 있어요.";
      return;
    }

    const token = state.token;
    pane.inert = true;
    submit.textContent = "전시 중…";

    try {
      const { painting } = await store.action("exhibit", {
        title: name,
        slot,
        image: png,
        features,
      });

      if (!inRound() || state.token !== token) return;

      // 서버 등록에 성공한 작품만 슬롯에 반영하고 그림판 초기화
      state.slots[slot] = painting;
      drawing.reset();
      renderSlots();

      if (suspendedDialog === modal) suspendedDialog = null;
      if (pane.isConnected && modal.open) close();
    } catch (error) {
      msg.textContent = error.message;
    } finally {
      pane.inert = false;
      submit.textContent = "전시하기";
    }
  };

  const back = () => {
    if (!pane.inert) {
      close();
      drawing.open();
    }
  };

  let slip;

  // 작품 완성 화면으로 복귀할 때 슬롯과 의뢰 선택지 재구성
  function restore() {
    slip?.remove();
    slip = renderDelivery();
    refresh();
    show("작품 완성", [pane], back);
  }

  restore();
  if (!matchMedia("(pointer:coarse)").matches) title.focus();
}

function image(p) {
  const im = el("img", undefined, "large-art");
  im.src = p.image;
  im.alt = p.title;
  return im;
}
