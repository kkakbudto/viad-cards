(function () {
  "use strict";

  const DATA = window.VIAD_DATA;
  const STORAGE_KEY = "viad_quizlet_pwa_state_v1";

  const allCards = [];
  const summaryCards = [];
  const allSyncCards = [];
  const topicById = new Map();
  const cardById = new Map();

  DATA.topics.forEach((topic) => {
    topicById.set(topic.id, topic);
    const exclude = !!topic.excludeFromOverall;
    topic.cards.forEach((card) => {
      const enriched = Object.assign({}, card, {
        topicId: topic.id,
        topicTitle: topic.title,
        excludeFromOverall: exclude,
        isSummary: false
      });
      allCards.push(enriched);
      cardById.set(card.id, enriched);
    });
  });

  DATA.topics.forEach((topic) => {
    const exclude = !!topic.excludeFromOverall;
    (topic.summaryCards || []).forEach((card) => {
      const enriched = Object.assign({}, card, {
        topicId: topic.id,
        topicTitle: topic.title,
        excludeFromOverall: exclude,
        isSummary: true
      });
      summaryCards.push(enriched);
      cardById.set(card.id, enriched);
    });
  });

  const coreCards = allCards.filter((c) => !c.excludeFromOverall);
  const extraCards = allCards.filter((c) => c.excludeFromOverall);
  const coreSummaryCards = summaryCards.filter((c) => !c.excludeFromOverall);
  const extraSummaryCards = summaryCards.filter((c) => c.excludeFromOverall);
  const coreIdSet = new Set(coreCards.concat(coreSummaryCards).map((c) => c.id));
  coreCards.concat(coreSummaryCards, extraCards, extraSummaryCards).forEach((c) => allSyncCards.push(c));

  const defaultState = () => ({
    known: [],
    review: [],
    theme: "dark"
  });

  function normalizeCardIds(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    list.forEach((rawId) => {
      const migrated = typeof rawId === "string" ? rawId.replace(/^([ts])11-/, "$10-") : rawId;
      if (cardById.has(migrated) && !seen.has(migrated)) {
        seen.add(migrated);
        out.push(migrated);
      }
    });
    return out;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        known: normalizeCardIds(parsed.known),
        review: normalizeCardIds(parsed.review),
        theme: parsed.theme === "light" ? "light" : "dark"
      };
    } catch (_) {
      return defaultState();
    }
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore quota errors in private browsing
    }
  }

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const views = {
    home: $("view-home"),
    study: $("view-study"),
    quiz: $("view-quiz")
  };

  function showView(name) {
    Object.keys(views).forEach((k) => {
      const active = k === name;
      views[k].classList.toggle("view-active", active);
      views[k].hidden = !active;
    });
    window.scrollTo(0, 0);
  }

  function renderMath(el) {
    if (!el || typeof window.renderMathInElement !== "function") return;
    window.renderMathInElement(el, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false }
      ],
      throwOnError: false
    });
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  // Theme
  function applyTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.theme);
    $("theme-color-meta").setAttribute("content", state.theme === "light" ? "#f1f5f9" : "#0b1120");
    $("icon-sun").classList.toggle("hidden", state.theme === "light");
    $("icon-moon").classList.toggle("hidden", state.theme === "dark");
    saveState();
  }

  // Exam countdown
  function updateCountdown() {
    const el = $("exam-countdown");
    if (!DATA.examDate) return;
    const parts = DATA.examDate.split("-").map(Number);
    const exam = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((exam - today) / 86400000);

    if (diffDays > 1) {
      el.textContent = `Экзамен 26 декабря · осталось ${diffDays} дн.`;
    } else if (diffDays === 1) {
      el.textContent = "Экзамен завтра (26 декабря)!";
    } else if (diffDays === 0) {
      el.textContent = "Экзамен сегодня! Удачи!";
    } else {
      el.textContent = `${DATA.topics.length} топиков · ${allCards.length} карточек`;
    }
  }

  // Home rendering
  function renderHome() {
    const knownSet = new Set(state.known);
    const reviewSet = new Set(state.review);

    const total = coreCards.length;
    const knownCount = coreCards.filter((c) => knownSet.has(c.id)).length;
    const pct = total ? Math.round((knownCount / total) * 100) : 0;

    const sumTotal = coreSummaryCards.length;
    const sumKnown = coreSummaryCards.filter((c) => knownSet.has(c.id)).length;
    const coreReviewCount = state.review.filter((id) => coreIdSet.has(id)).length;

    $("overall-known").textContent = String(knownCount);
    $("overall-total").textContent = String(total);
    $("overall-percent").textContent = `${pct}%`;
    $("overall-progress-bar").style.width = `${pct}%`;
    $("overall-review-count").textContent = `На повтор: ${coreReviewCount}`;
    $("overall-summary-count").textContent = `Итог: ${sumKnown} / ${sumTotal}`;
    $("quick-summary-sub").textContent = `${sumTotal} базовых · выучено ${sumKnown}`;
    $("quick-review-sub").textContent =
      reviewSet.size > 0 ? `${reviewSet.size} отмеченных карточек` : "Пока пусто — свайпай ←";

    const list = $("topics-list");
    list.innerHTML = "";

    DATA.topics.forEach((topic) => {
      const tTotal = topic.cards.length;
      const tKnown = topic.cards.filter((c) => knownSet.has(c.id)).length;
      const tPct = tTotal ? Math.round((tKnown / tTotal) * 100) : 0;
      const sumList = topic.summaryCards || [];
      const sTotal = sumList.length;
      const sKnown = sumList.filter((c) => knownSet.has(c.id)).length;

      const cardEl = document.createElement("article");
      cardEl.className = topic.highlight ? "topic-card highlight" : "topic-card";
      const hotBadge = topic.highlight
        ? '<span class="topic-hot-badge">Гл. 4–11 · вне общего счёта</span>'
        : "";
      cardEl.innerHTML = `
        <div class="topic-main">
          <div class="topic-num" style="background: ${topic.color}">${topic.id}</div>
          <div class="topic-info">
            <h3 class="topic-title">${topic.title}${hotBadge}</h3>
            <p class="topic-sub">${topic.subtitle}</p>
          </div>
        </div>
        <div class="topic-progress-row">
          <div class="progress-track">
            <div class="progress-fill" style="width: ${tPct}%; background: ${topic.color}"></div>
          </div>
          <span class="topic-count">${tKnown}/${tTotal} · итог ${sKnown}/${sTotal}</span>
        </div>
        <div class="topic-actions">
          <button class="topic-btn primary" type="button" data-action="study" data-topic="${topic.id}">Карточки</button>
          <button class="topic-btn summary-btn" type="button" data-action="summary" data-topic="${topic.id}">Итог (${sTotal})</button>
          <button class="topic-btn" type="button" data-action="quiz" data-topic="${topic.id}">Тест</button>
          <button class="topic-btn reset-btn" type="button" data-action="reset" data-topic="${topic.id}" title="Сбросить прогресс топика">↺</button>
        </div>
      `;
      list.appendChild(cardEl);
    });
  }

  // Study session state
  let studySession = {
    mode: "topic", // 'topic' | 'summary_all' | 'review' | 'blitz' | 'custom'
    topicId: 1,
    title: "",
    filter: "all", // 'all' | 'summary' | 'review'
    reverse: false,
    shuffled: false,
    baseIds: [],
    summaryIds: [],
    deckIds: [],
    index: 0,
    flipped: false
  };

  function buildStudyDeck(preserveCardId) {
    const reviewSet = new Set(state.review);
    let ids;

    if (studySession.mode === "topic") {
      if (studySession.filter === "summary") {
        ids = studySession.summaryIds.slice();
      } else if (studySession.filter === "review") {
        ids = studySession.baseIds.concat(studySession.summaryIds).filter((id) => reviewSet.has(id));
      } else {
        ids = studySession.baseIds.slice();
      }
    } else {
      ids = studySession.baseIds.slice();
      if (studySession.filter === "review") {
        ids = ids.filter((id) => reviewSet.has(id));
      }
    }

    if (studySession.shuffled) {
      ids = shuffleArray(ids);
    }

    studySession.deckIds = ids;
    if (preserveCardId && ids.includes(preserveCardId)) {
      studySession.index = ids.indexOf(preserveCardId);
    } else if (studySession.index >= ids.length) {
      studySession.index = Math.max(0, ids.length - 1);
    }
  }

  function startStudyTopic(topicId, initialFilter) {
    const topic = topicById.get(topicId);
    if (!topic) return;
    studySession = {
      mode: "topic",
      topicId,
      title: `Топик ${topic.id}. ${topic.title}`,
      filter: initialFilter === "summary" ? "summary" : "all",
      reverse: false,
      shuffled: false,
      baseIds: topic.cards.map((c) => c.id),
      summaryIds: (topic.summaryCards || []).map((c) => c.id),
      deckIds: [],
      index: 0,
      flipped: false
    };
    buildStudyDeck();
    showView("study");
    renderStudy();
  }

  function startStudySummaryAll() {
    studySession = {
      mode: "summary_all",
      topicId: null,
      title: `Итог перед экзаменом (${coreSummaryCards.length})`,
      filter: "all",
      reverse: false,
      shuffled: false,
      baseIds: coreSummaryCards.map((c) => c.id),
      summaryIds: [],
      deckIds: [],
      index: 0,
      flipped: false
    };
    buildStudyDeck();
    showView("study");
    renderStudy();
  }

  function startStudyReviewAll() {
    const ids = state.review.filter((id) => cardById.has(id));
    if (ids.length === 0) {
      alert("Пока нет карточек в списке «На повтор». Свайпай сложные карточки влево или жми «Повторить».");
      return;
    }
    studySession = {
      mode: "review",
      topicId: null,
      title: "Повторение сложных",
      filter: "all",
      reverse: false,
      shuffled: true,
      baseIds: ids,
      deckIds: [],
      index: 0,
      flipped: false
    };
    buildStudyDeck();
    showView("study");
    renderStudy();
  }

  function startStudyBlitz() {
    const ids = shuffleArray(allCards.map((c) => c.id)).slice(0, 20);
    studySession = {
      mode: "blitz",
      topicId: null,
      title: "Смешанный блиц (20)",
      filter: "all",
      reverse: false,
      shuffled: false,
      baseIds: ids,
      deckIds: [],
      index: 0,
      flipped: false
    };
    buildStudyDeck();
    showView("study");
    renderStudy();
  }

  function startStudyCustom(ids, title) {
    studySession = {
      mode: "custom",
      topicId: null,
      title,
      filter: "all",
      reverse: false,
      shuffled: false,
      baseIds: ids,
      deckIds: [],
      index: 0,
      flipped: false
    };
    buildStudyDeck();
    showView("study");
    renderStudy();
  }

  function renderStudy() {
    $("study-topic-label").textContent = studySession.title;
    $("filter-all").classList.toggle("active", studySession.filter === "all");
    $("filter-summary").classList.toggle("hidden", studySession.mode !== "topic");
    $("filter-summary").classList.toggle("active", studySession.filter === "summary");
    $("filter-review").classList.toggle("active", studySession.filter === "review");
    $("btn-shuffle").classList.toggle("active", studySession.shuffled);
    $("btn-reverse").classList.toggle("active", studySession.reverse);
    $("btn-start-topic-quiz").classList.toggle("hidden", studySession.mode !== "topic");

    const total = studySession.deckIds.length;
    const wrap = $("flashcard-wrap");
    const empty = $("empty-deck-state");
    const controls = document.querySelector(".study-controls");

    if (total === 0) {
      wrap.classList.add("hidden");
      empty.classList.remove("hidden");
      controls.classList.add("hidden");
      $("study-counter").textContent = "0 / 0";
      $("study-progress-bar").style.width = "0%";
      $("empty-title").textContent =
        studySession.filter === "review" ? "Сложных карточек нет!" : "Карточек нет";
      $("empty-desc").textContent =
        studySession.filter === "review"
          ? "В этом топике ни одна карточка не отмечена «На повтор»."
          : "Список карточек пуст.";
      $("btn-empty-quiz").classList.toggle("hidden", studySession.mode !== "topic");
      return;
    }

    wrap.classList.remove("hidden");
    empty.classList.add("hidden");
    controls.classList.remove("hidden");

    const cardId = studySession.deckIds[studySession.index];
    const card = cardById.get(cardId);
    const knownSet = new Set(state.known);
    const reviewSet = new Set(state.review);

    $("study-counter").textContent = `${studySession.index + 1} / ${total}`;
    $("study-progress-bar").style.width = `${Math.round(((studySession.index + 1) / total) * 100)}%`;

    const flashcard = $("flashcard");
    flashcard.classList.toggle("flipped", studySession.flipped);
    wrap.style.transform = "";
    wrap.style.transition = "";
    $("swipe-badge-know").style.opacity = "0";
    $("swipe-badge-review").style.opacity = "0";

    const frontTag = $("front-side-tag");
    const backTag = $("back-side-tag");
    const frontEl = $("card-front-content");
    const backEl = $("card-back-content");
    const frontFaceBody = frontEl.parentElement;
    const backFaceBody = backEl.parentElement;

    if (studySession.reverse) {
      frontTag.textContent = "ОТВЕТ";
      frontTag.className = "side-tag answer";
      backTag.textContent = card.isSummary ? "★ ИТОГ · ВОПРОС" : "ВОПРОС";
      backTag.className = card.isSummary ? "side-tag summary" : "side-tag";
      frontFaceBody.classList.add("scrollable");
      frontEl.className = "card-answer";
      backFaceBody.classList.remove("scrollable");
      backEl.className = "card-question";
      frontEl.innerHTML = card.a;
      backEl.innerHTML = card.q;
    } else {
      frontTag.textContent = card.isSummary ? "★ ИТОГ ЭКЗАМЕНА" : "ВОПРОС";
      frontTag.className = card.isSummary ? "side-tag summary" : "side-tag";
      backTag.textContent = "ОТВЕТ";
      backTag.className = "side-tag answer";
      frontFaceBody.classList.remove("scrollable");
      frontEl.className = "card-question";
      backFaceBody.classList.add("scrollable");
      backEl.className = "card-answer";
      frontEl.innerHTML = card.q;
      backEl.innerHTML = card.a;
    }

    const statusPill = $("front-status-pill");
    if (knownSet.has(card.id)) {
      statusPill.textContent = "✓ Знаю";
      statusPill.className = "status-pill known";
    } else if (reviewSet.has(card.id)) {
      statusPill.textContent = "↻ Повторить";
      statusPill.className = "status-pill review";
    } else {
      statusPill.className = "status-pill hidden";
      statusPill.textContent = "";
    }

    $("card-id-tag").textContent = `Т${card.topicId} · ${card.id}`;

    const hintBox = $("card-hint-box");
    hintBox.classList.add("hidden");
    hintBox.innerHTML = card.hint || "";
    $("btn-hint").classList.toggle("hidden", !card.hint);

    backFaceBody.scrollTop = 0;
    frontFaceBody.scrollTop = 0;

    renderMath(frontEl);
    renderMath(backEl);
    renderMath(hintBox);
  }

  function flipCard() {
    if (!studySession.deckIds.length) return;
    studySession.flipped = !studySession.flipped;
    $("flashcard").classList.toggle("flipped", studySession.flipped);
  }

  function goCard(delta) {
    const len = studySession.deckIds.length;
    if (!len) return;
    studySession.index = (studySession.index + delta + len) % len;
    studySession.flipped = false;
    renderStudy();
  }

  function markCurrentCard(status) {
    const len = studySession.deckIds.length;
    if (!len) return;
    const cardId = studySession.deckIds[studySession.index];

    state.known = state.known.filter((id) => id !== cardId);
    state.review = state.review.filter((id) => id !== cardId);
    if (status === "known") state.known.push(cardId);
    if (status === "review") state.review.push(cardId);
    saveState();
    renderHome();

    if (studySession.filter === "review" && status === "known") {
      buildStudyDeck();
      studySession.flipped = false;
      renderStudy();
      return;
    }

    if (studySession.index < len - 1) {
      studySession.index += 1;
    } else {
      studySession.index = 0;
    }
    studySession.flipped = false;
    renderStudy();
  }

  // Swipe gestures on flashcard
  function setupSwipe() {
    const wrap = $("flashcard-wrap");
    const knowBadge = $("swipe-badge-know");
    const reviewBadge = $("swipe-badge-review");

    let startX = 0;
    let startY = 0;
    let dx = 0;
    let tracking = false;
    let dragging = false;
    let suppressNextClick = false;

    wrap.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        dx = 0;
        tracking = true;
        dragging = false;
        wrap.style.transition = "none";
      },
      { passive: true }
    );

    wrap.addEventListener(
      "touchmove",
      (e) => {
        if (!tracking || e.touches.length !== 1) return;
        const curX = e.touches[0].clientX;
        const curY = e.touches[0].clientY;
        const diffX = curX - startX;
        const diffY = curY - startY;

        if (!dragging) {
          if (Math.abs(diffX) > 14 && Math.abs(diffX) > Math.abs(diffY) * 1.3) {
            dragging = true;
          } else if (Math.abs(diffY) > 14) {
            tracking = false;
            return;
          } else {
            return;
          }
        }

        e.preventDefault();
        dx = diffX;
        const rot = dx * 0.04;
        wrap.style.transform = `translateX(${dx}px) rotate(${rot}deg)`;

        const strength = Math.min(1, Math.abs(dx) / 90);
        if (dx > 0) {
          knowBadge.style.opacity = String(strength);
          reviewBadge.style.opacity = "0";
        } else {
          reviewBadge.style.opacity = String(strength);
          knowBadge.style.opacity = "0";
        }
      },
      { passive: false }
    );

    wrap.addEventListener("touchend", () => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;

      suppressNextClick = true;
      setTimeout(() => {
        suppressNextClick = false;
      }, 250);

      if (Math.abs(dx) >= 85) {
        const isKnow = dx > 0;
        wrap.style.transition = "transform 0.22s ease-out, opacity 0.2s ease-out";
        wrap.style.transform = `translateX(${isKnow ? 340 : -340}px) rotate(${isKnow ? 14 : -14}deg)`;
        setTimeout(() => {
          wrap.style.transition = "none";
          wrap.style.transform = "";
          markCurrentCard(isKnow ? "known" : "review");
        }, 190);
      } else {
        wrap.style.transition = "transform 0.22s ease";
        wrap.style.transform = "";
        knowBadge.style.opacity = "0";
        reviewBadge.style.opacity = "0";
      }
    });

    $("flashcard").addEventListener("click", (e) => {
      if (suppressNextClick) return;
      if (e.target.closest("#btn-hint")) return;
      flipCard();
    });
  }

  // Mini-test (Quiz)
  let quizSession = {
    mode: "topic",
    topicId: null,
    title: "",
    questions: [],
    index: 0,
    score: 0,
    answered: false,
    mistakes: []
  };

  function pickDistractors(targetCard, pool, count) {
    const sameTopic = shuffleArray(
      pool.filter((c) => c.topicId === targetCard.topicId && c.id !== targetCard.id)
    );
    const otherTopic = shuffleArray(
      pool.filter((c) => c.topicId !== targetCard.topicId && c.id !== targetCard.id)
    );
    const chosen = [];
    const seenTexts = new Set([targetCard.short]);

    sameTopic.concat(otherTopic).forEach((candidate) => {
      if (chosen.length >= count) return;
      if (!seenTexts.has(candidate.short)) {
        seenTexts.add(candidate.short);
        chosen.push(candidate.short);
      }
    });
    return chosen;
  }

  function startQuiz(mode, topicId) {
    let sourceCards = [];
    let title = "Экзамен-тест";
    let limit = 15;

    if (mode === "topic") {
      const topic = topicById.get(topicId);
      if (!topic) return;
      sourceCards = topic.cards.map((c) => cardById.get(c.id));
      title = `Мини-тест · Топик ${topic.id}`;
      limit = Math.min(topicId === 0 ? 15 : 10, sourceCards.length);
    } else {
      sourceCards = allCards;
      limit = Math.min(15, sourceCards.length);
    }

    const picked = shuffleArray(sourceCards).slice(0, limit);
    const questions = picked.map((card) => {
      const distractors = pickDistractors(card, allCards, 3);
      const options = shuffleArray(
        [{ text: card.short, correct: true }].concat(
          distractors.map((text) => ({ text, correct: false }))
        )
      );
      return { card, options };
    });

    quizSession = {
      mode,
      topicId: topicId || null,
      title,
      questions,
      index: 0,
      score: 0,
      answered: false,
      mistakes: []
    };

    $("quiz-active-pane").classList.remove("hidden");
    $("quiz-result-pane").classList.add("hidden");
    showView("quiz");
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const qObj = quizSession.questions[quizSession.index];
    const total = quizSession.questions.length;

    $("quiz-topic-label").textContent = quizSession.title;
    $("quiz-counter").textContent = `${quizSession.index + 1} / ${total}`;
    $("quiz-score-pill").textContent = `${quizSession.score} ✓`;
    $("quiz-progress-bar").style.width = `${Math.round(((quizSession.index + 1) / total) * 100)}%`;
    $("quiz-card-topic").textContent = `Топик ${qObj.card.topicId}`;

    const qText = $("quiz-question-text");
    qText.innerHTML = qObj.card.q;
    renderMath(qText);

    const optionsEl = $("quiz-options");
    optionsEl.innerHTML = "";
    quizSession.answered = false;
    $("quiz-feedback").classList.add("hidden");

    qObj.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-option";
      btn.dataset.idx = String(idx);
      btn.innerHTML = opt.text;
      renderMath(btn);
      btn.addEventListener("click", () => handleQuizAnswer(idx));
      optionsEl.appendChild(btn);
    });
  }

  function handleQuizAnswer(selectedIdx) {
    if (quizSession.answered) return;
    quizSession.answered = true;

    const qObj = quizSession.questions[quizSession.index];
    const chosen = qObj.options[selectedIdx];
    const buttons = $("quiz-options").querySelectorAll(".quiz-option");

    buttons.forEach((btn, idx) => {
      btn.disabled = true;
      if (qObj.options[idx].correct) {
        btn.classList.add("correct");
      } else if (idx === selectedIdx && !chosen.correct) {
        btn.classList.add("wrong");
      }
    });

    const fbTitle = $("quiz-feedback-title");
    const fbDetail = $("quiz-feedback-detail");

    if (chosen.correct) {
      quizSession.score += 1;
      fbTitle.textContent = "✓ Верно!";
      fbTitle.style.color = "var(--know)";
    } else {
      fbTitle.textContent = "✕ Неточно — карточка добавлена «На повтор»";
      fbTitle.style.color = "var(--danger)";
      quizSession.mistakes.push(qObj.card.id);
      if (!state.review.includes(qObj.card.id)) {
        state.known = state.known.filter((id) => id !== qObj.card.id);
        state.review.push(qObj.card.id);
        saveState();
        renderHome();
      }
    }

    fbDetail.innerHTML = qObj.card.a;
    renderMath(fbDetail);
    $("quiz-score-pill").textContent = `${quizSession.score} ✓`;
    $("btn-quiz-next").textContent =
      quizSession.index === quizSession.questions.length - 1
        ? "Показать результат"
        : "Следующий вопрос →";
    $("quiz-feedback").classList.remove("hidden");
  }

  function showQuizResult() {
    $("quiz-active-pane").classList.add("hidden");
    $("quiz-result-pane").classList.remove("hidden");

    const total = quizSession.questions.length;
    const score = quizSession.score;
    const ratio = total ? score / total : 0;

    $("quiz-result-score").textContent = `${score} / ${total}`;
    if (ratio >= 0.85) {
      $("quiz-result-emoji").textContent = "🏆";
      $("quiz-result-title").textContent = "Отличный результат!";
      $("quiz-result-subtitle").textContent = "Материал уверенно держится в памяти.";
    } else if (ratio >= 0.6) {
      $("quiz-result-emoji").textContent = "💪";
      $("quiz-result-title").textContent = "Хороший темп!";
      $("quiz-result-subtitle").textContent = "Пробегись ещё раз по ошибкам, и будет 100%.";
    } else {
      $("quiz-result-emoji").textContent = "📚";
      $("quiz-result-title").textContent = "Стоит закрепить";
      $("quiz-result-subtitle").textContent = "Ошибки уже сохранены в список «На повтор».";
    }

    $("btn-quiz-review-mistakes").classList.toggle("hidden", quizSession.mistakes.length === 0);
  }

  // Cross-device progress transfer (compact VIAD5-... bitmask code, compatible with VIAD4/VIAD2/VIAD1)
  function encodeSyncCode() {
    const byteLen = Math.ceil(allSyncCards.length / 8);
    const buf = new Uint8Array(1 + byteLen * 2 + 1);
    buf[0] = (5 << 4) | (state.theme === "light" ? 1 : 0);

    const knownSet = new Set(state.known);
    const reviewSet = new Set(state.review);

    for (let i = 0; i < allSyncCards.length; i++) {
      const id = allSyncCards[i].id;
      const byteIdx = Math.floor(i / 8);
      const bit = 1 << (i % 8);
      if (knownSet.has(id)) {
        buf[1 + byteIdx] |= bit;
      } else if (reviewSet.has(id)) {
        buf[1 + byteLen + byteIdx] |= bit;
      }
    }

    let sum = 0;
    for (let k = 0; k < buf.length - 1; k++) {
      sum = (sum * 31 + buf[k]) & 0xff;
    }
    buf[buf.length - 1] = sum;

    let bin = "";
    for (let k = 0; k < buf.length; k++) {
      bin += String.fromCharCode(buf[k]);
    }
    const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return "VIAD5-" + b64;
  }

  function decodeSyncCode(raw) {
    const cleaned = String(raw || "").trim().replace(/\s+/g, "");
    if (!cleaned) {
      throw new Error("Сначала вставь код прогресса.");
    }
    const upper = cleaned.toUpperCase();
    let version = 0;
    if (upper.startsWith("VIAD5-")) {
      version = 5;
    } else if (upper.startsWith("VIAD4-")) {
      version = 4;
    } else if (upper.startsWith("VIAD2-")) {
      version = 2;
    } else if (upper.startsWith("VIAD1-")) {
      version = 1;
    } else {
      throw new Error("Код должен начинаться с VIAD5-, VIAD4-, VIAD2- или VIAD1-");
    }

    let b64 = cleaned.slice(6).replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";

    let bin;
    try {
      bin = atob(b64);
    } catch (_) {
      throw new Error("Код повреждён или скопирован не полностью.");
    }

    let pool;
    if (version === 5) {
      pool = allSyncCards;
    } else if (version === 4) {
      pool = coreCards.concat(extraCards, coreSummaryCards, extraSummaryCards);
    } else if (version === 2) {
      pool = coreCards.concat(coreSummaryCards);
    } else {
      pool = coreCards;
    }
    const byteLen = Math.ceil(pool.length / 8);
    const expectedLen = 1 + byteLen * 2 + 1;
    if (bin.length !== expectedLen) {
      throw new Error("Неверная длина кода — проверь, что скопировала его целиком.");
    }

    const buf = new Uint8Array(expectedLen);
    for (let k = 0; k < expectedLen; k++) {
      buf[k] = bin.charCodeAt(k);
    }

    if ((buf[0] >> 4) !== version) {
      throw new Error("Неподдерживаемая версия кода.");
    }

    let sum = 0;
    for (let k = 0; k < expectedLen - 1; k++) {
      sum = (sum * 31 + buf[k]) & 0xff;
    }
    if (buf[expectedLen - 1] !== sum) {
      throw new Error("Контрольная сумма не сошлась — похоже, часть кода потерялась.");
    }

    const known = [];
    const review = [];
    for (let i = 0; i < pool.length; i++) {
      const byteIdx = Math.floor(i / 8);
      const bit = 1 << (i % 8);
      if (buf[1 + byteIdx] & bit) {
        known.push(pool[i].id);
      } else if (buf[1 + byteLen + byteIdx] & bit) {
        review.push(pool[i].id);
      }
    }

    return {
      known,
      review,
      theme: (buf[0] & 1) ? "light" : "dark"
    };
  }

  function showSyncFeedback(msg, isError) {
    const el = $("sync-feedback");
    el.textContent = msg;
    el.className = "sync-feedback " + (isError ? "err" : "ok");
  }

  function refreshSyncModal() {
    $("sync-current-stats").textContent = `${state.known.length} выучено · ${state.review.length} на повтор`;
    $("sync-export-code").value = encodeSyncCode();
    $("btn-copy-sync").textContent = "Копировать";
  }

  function openSyncModal() {
    refreshSyncModal();
    $("sync-import-input").value = "";
    $("sync-feedback").className = "sync-feedback hidden";
    $("sync-feedback").textContent = "";
    $("sync-modal").hidden = false;
    $("sync-modal").classList.remove("hidden");
  }

  function closeSyncModal() {
    $("sync-modal").hidden = true;
    $("sync-modal").classList.add("hidden");
  }

  function handleSyncImport(mode) {
    let decoded;
    try {
      decoded = decodeSyncCode($("sync-import-input").value);
    } catch (err) {
      showSyncFeedback(err.message, true);
      return;
    }

    if (mode === "replace") {
      if (
        (state.known.length > 0 || state.review.length > 0) &&
        !confirm(
          `Заменить текущий прогресс на этом устройстве (${state.known.length} выучено) прогрессом из кода (${decoded.known.length} выучено)?`
        )
      ) {
        return;
      }
      state.known = decoded.known;
      state.review = decoded.review;
      applyTheme(decoded.theme);
      renderHome();
      refreshSyncModal();
      showSyncFeedback(
        `Готово! Загружено: ${state.known.length} выучено, ${state.review.length} на повтор.`,
        false
      );
      return;
    }

    // Merge mode: combine both devices without losing known cards
    const knownSet = new Set(state.known);
    const reviewSet = new Set(state.review);

    decoded.known.forEach((id) => {
      reviewSet.delete(id);
      knownSet.add(id);
    });
    decoded.review.forEach((id) => {
      if (!knownSet.has(id)) {
        reviewSet.add(id);
      }
    });

    state.known = Array.from(knownSet);
    state.review = Array.from(reviewSet);
    saveState();
    renderHome();
    refreshSyncModal();
    showSyncFeedback(
      `Объединено! Теперь: ${state.known.length} выучено, ${state.review.length} на повтор.`,
      false
    );
  }

  // Event bindings
  function bindEvents() {
    $("btn-theme").addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    $("btn-sync-header").addEventListener("click", openSyncModal);
    $("btn-open-sync").addEventListener("click", openSyncModal);
    $("btn-close-sync").addEventListener("click", closeSyncModal);
    $("sync-modal-backdrop").addEventListener("click", closeSyncModal);

    $("btn-copy-sync").addEventListener("click", () => {
      const input = $("sync-export-code");
      const text = input.value;
      const markCopied = () => {
        $("btn-copy-sync").textContent = "✓ Скопировано";
        setTimeout(() => {
          $("btn-copy-sync").textContent = "Копировать";
        }, 1800);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(markCopied).catch(() => {
          input.select();
          input.setSelectionRange(0, text.length);
          document.execCommand("copy");
          markCopied();
        });
      } else {
        input.select();
        input.setSelectionRange(0, text.length);
        document.execCommand("copy");
        markCopied();
      }
    });

    $("btn-sync-merge").addEventListener("click", () => handleSyncImport("merge"));
    $("btn-sync-replace").addEventListener("click", () => handleSyncImport("replace"));

    $("btn-install-help").addEventListener("click", () => {
      $("install-modal").hidden = false;
      $("install-modal").classList.remove("hidden");
    });
    $("btn-close-modal").addEventListener("click", () => {
      $("install-modal").hidden = true;
      $("install-modal").classList.add("hidden");
    });
    $("install-modal-backdrop").addEventListener("click", () => {
      $("install-modal").hidden = true;
      $("install-modal").classList.add("hidden");
    });

    $("btn-reset-all").addEventListener("click", () => {
      if (!confirm(`Сбросить прогресс по всем ${allSyncCards.length} карточкам (основным и итоговым)?`)) return;
      state.known = [];
      state.review = [];
      saveState();
      renderHome();
    });

    $("btn-quick-summary").addEventListener("click", startStudySummaryAll);
    $("btn-quick-review").addEventListener("click", startStudyReviewAll);
    $("btn-quick-blitz").addEventListener("click", startStudyBlitz);
    $("btn-quick-quiz").addEventListener("click", () => startQuiz("all"));

    $("topics-list").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const topicId = Number(btn.dataset.topic);

      if (action === "study") {
        startStudyTopic(topicId, "all");
      } else if (action === "summary") {
        startStudyTopic(topicId, "summary");
      } else if (action === "quiz") {
        startQuiz("topic", topicId);
      } else if (action === "reset") {
        const topic = topicById.get(topicId);
        if (!topic) return;
        const topicIds = new Set(
          topic.cards.concat(topic.summaryCards || []).map((c) => c.id)
        );
        state.known = state.known.filter((id) => !topicIds.has(id));
        state.review = state.review.filter((id) => !topicIds.has(id));
        saveState();
        renderHome();
      }
    });

    // Study controls
    $("btn-study-back").addEventListener("click", () => {
      renderHome();
      showView("home");
    });

    $("btn-start-topic-quiz").addEventListener("click", () => {
      if (studySession.mode === "topic") {
        startQuiz("topic", studySession.topicId);
      }
    });

    $("filter-all").addEventListener("click", () => {
      studySession.filter = "all";
      studySession.flipped = false;
      buildStudyDeck();
      renderStudy();
    });

    $("filter-summary").addEventListener("click", () => {
      studySession.filter = "summary";
      studySession.flipped = false;
      buildStudyDeck();
      renderStudy();
    });

    $("filter-review").addEventListener("click", () => {
      studySession.filter = "review";
      studySession.flipped = false;
      buildStudyDeck();
      renderStudy();
    });

    $("btn-shuffle").addEventListener("click", () => {
      studySession.shuffled = !studySession.shuffled;
      studySession.index = 0;
      studySession.flipped = false;
      buildStudyDeck();
      renderStudy();
    });

    $("btn-reverse").addEventListener("click", () => {
      studySession.reverse = !studySession.reverse;
      studySession.flipped = false;
      renderStudy();
    });

    $("btn-hint").addEventListener("click", (e) => {
      e.stopPropagation();
      $("card-hint-box").classList.toggle("hidden");
    });

    $("btn-prev").addEventListener("click", () => goCard(-1));
    $("btn-next").addEventListener("click", () => goCard(1));
    $("btn-mark-know").addEventListener("click", () => markCurrentCard("known"));
    $("btn-mark-review").addEventListener("click", () => markCurrentCard("review"));

    $("btn-empty-all").addEventListener("click", () => {
      studySession.filter = "all";
      buildStudyDeck();
      renderStudy();
    });

    $("btn-empty-quiz").addEventListener("click", () => {
      if (studySession.mode === "topic") {
        startQuiz("topic", studySession.topicId);
      }
    });

    // Quiz controls
    $("btn-quiz-back").addEventListener("click", () => {
      renderHome();
      showView("home");
    });

    $("btn-quiz-next").addEventListener("click", () => {
      if (quizSession.index < quizSession.questions.length - 1) {
        quizSession.index += 1;
        renderQuizQuestion();
      } else {
        showQuizResult();
      }
    });

    $("btn-quiz-retry").addEventListener("click", () => {
      startQuiz(quizSession.mode, quizSession.topicId);
    });

    $("btn-quiz-review-mistakes").addEventListener("click", () => {
      if (quizSession.mistakes.length) {
        startStudyCustom(quizSession.mistakes.slice(), "Ошибки из теста");
      }
    });

    $("btn-quiz-done").addEventListener("click", () => {
      renderHome();
      showView("home");
    });

    // Keyboard shortcuts for desktop testing
    document.addEventListener("keydown", (e) => {
      if (!views.study.classList.contains("view-active")) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        flipCard();
      } else if (e.code === "ArrowRight") {
        goCard(1);
      } else if (e.code === "ArrowLeft") {
        goCard(-1);
      }
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      let refreshing = false;
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (hadController && !refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });

      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
          // Non-fatal if opened directly via file://
        });
      });
    }
  }

  // Init
  if (window.history && "scrollRestoration" in window.history) {
    window.history.scrollRestoration = "manual";
  }
  applyTheme(state.theme);
  updateCountdown();
  renderHome();
  closeSyncModal();
  $("install-modal").hidden = true;
  $("install-modal").classList.add("hidden");
  showView("home");
  bindEvents();
  setupSwipe();
  registerServiceWorker();
})();
