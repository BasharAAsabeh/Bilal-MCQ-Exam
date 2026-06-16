(function () {
  "use strict";

  const STORAGE_KEY = "biology-quiz-state-v1";
  const questions = Array.isArray(window.BIOLOGY_QUESTIONS) ? window.BIOLOGY_QUESTIONS : [];
  const ARABIC_KEYS = {
    A: "أ",
    B: "ب",
    C: "ج",
    D: "د"
  };

  const els = {
    total: document.getElementById("totalCount"),
    answered: document.getElementById("answeredCount"),
    correct: document.getElementById("correctCount"),
    incorrect: document.getElementById("incorrectCount"),
    progress: document.getElementById("progressBar"),
    visible: document.getElementById("visibleCount"),
    error: document.getElementById("dataError"),
    list: document.getElementById("questionList"),
    difficulty: document.getElementById("difficultyFilter"),
    language: document.getElementById("languageFilter"),
    status: document.getElementById("statusFilter"),
    search: document.getElementById("searchInput"),
    reset: document.getElementById("resetProgress")
  };

  const state = loadState();
  let searchTimer = 0;

  init();

  function init() {
    hydrateFilters();
    bindEvents();
    render();
  }

  function bindEvents() {
    els.difficulty.addEventListener("change", updateFilter);
    els.language.addEventListener("change", updateFilter);
    els.status.addEventListener("change", updateFilter);
    els.search.addEventListener("input", () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(updateFilter, 140);
    });
    els.reset.addEventListener("click", resetProgress);
    els.list.addEventListener("change", onQuestionChange);
    els.list.addEventListener("click", onQuestionClick);
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        filters: {
          difficulty: parsed.filters?.difficulty || "all",
          language: parsed.filters?.language || "all",
          status: parsed.filters?.status || "all",
          search: parsed.filters?.search || ""
        },
        answers: parsed.answers || {},
        submitted: parsed.submitted || {},
        hints: parsed.hints || {},
        reveals: parsed.reveals || {}
      };
    } catch {
      return {
        filters: { difficulty: "all", language: "all", status: "all", search: "" },
        answers: {},
        submitted: {},
        hints: {},
        reveals: {}
      };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function hydrateFilters() {
    els.difficulty.value = state.filters.difficulty;
    els.language.value = state.filters.language;
    els.status.value = state.filters.status;
    els.search.value = state.filters.search;
  }

  function updateFilter() {
    state.filters.difficulty = els.difficulty.value;
    state.filters.language = els.language.value;
    state.filters.status = els.status.value;
    state.filters.search = els.search.value.trim();
    saveState();
    render();
  }

  function resetProgress() {
    const ok = window.confirm("Reset all selected choices, submitted results, revealed hints, and revealed answers?");
    if (!ok) return;
    state.answers = {};
    state.submitted = {};
    state.hints = {};
    state.reveals = {};
    saveState();
    render();
  }

  function onQuestionChange(event) {
    const input = event.target.closest("input[type='radio'][data-question-id]");
    if (!input) return;
    const id = input.dataset.questionId;
    state.answers[id] = input.value;
    delete state.submitted[id];
    saveState();
    updateCard(id);
    updateStats();
  }

  function onQuestionClick(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.dataset.questionId;
    const question = questions.find((item) => item.id === id);
    if (!question) return;

    if (button.dataset.action === "submit") {
      submitQuestion(question);
    }

    if (button.dataset.action === "hint") {
      state.hints[id] = !state.hints[id];
      saveState();
      updateCard(id);
    }

    if (button.dataset.action === "answer") {
      state.reveals[id] = !state.reveals[id];
      saveState();
      updateCard(id);
    }
  }

  function submitQuestion(question) {
    const selected = state.answers[question.id];
    if (!selected) {
      state.submitted[question.id] = "missing";
    } else {
      state.submitted[question.id] = selected === question.correctKey ? "correct" : "incorrect";
    }
    saveState();
    updateCard(question.id);
    updateStats();
  }

  function render() {
    const visible = filteredQuestions();
    els.error.hidden = questions.length > 0;
    els.visible.textContent = String(visible.length);
    els.list.innerHTML = visible.map(renderQuestion).join("");
    updateStats();
  }

  function filteredQuestions() {
    const search = normalize(state.filters.search);
    return questions.filter((question) => {
      if (state.filters.difficulty !== "all" && question.difficulty !== state.filters.difficulty) return false;
      if (state.filters.language !== "all" && question.language !== state.filters.language) return false;
      if (state.filters.status !== "all") {
        const submitted = state.submitted[question.id];
        if (state.filters.status === "unanswered" && submitted && submitted !== "missing") return false;
        if (state.filters.status === "correct" && submitted !== "correct") return false;
        if (state.filters.status === "incorrect" && submitted !== "incorrect") return false;
      }
      if (!search) return true;
      return normalize(searchText(question)).includes(search);
    });
  }

  function searchText(question) {
    const partText = (question.parts || []).map((part) => `${part.label} ${part.text}`).join(" ");
    const choiceText = question.choices.map((choice) => `${choice.key} ${choice.text}`).join(" ");
    return `${question.id} ${question.section} ${question.prompt} ${partText} ${choiceText}`;
  }

  function normalize(value) {
    return String(value || "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
  }

  function renderQuestion(question) {
    const isArabic = question.language === "ar";
    const dir = isArabic ? "rtl" : "ltr";
    const selected = state.answers[question.id] || "";
    const status = state.submitted[question.id];
    const hintOpen = Boolean(state.hints[question.id]);
    const answerOpen = Boolean(state.reveals[question.id]);
    const hintId = `${question.id}-hint`;
    const answerId = `${question.id}-answer`;
    const feedbackId = `${question.id}-feedback`;
    const groupName = `choice-${question.id}`;
    const correctChoice = question.choices.find((choice) => choice.key === question.correctKey);

    return `
      <article class="question-card" id="${escapeAttr(question.id)}" data-card-id="${escapeAttr(question.id)}" dir="${dir}" lang="${isArabic ? "ar" : "en"}">
        <div class="card-meta">
          <span class="badge">${escapeHtml(question.id)}</span>
          <span class="badge">${escapeHtml(question.difficultyLabel || question.difficulty)}</span>
          <span class="badge">${isArabic ? "العربية" : "English"}</span>
          <span class="badge">${escapeHtml(question.section || "Original section")}</span>
          <span class="badge">#${escapeHtml(question.originalNumber)}</span>
        </div>

        <p class="prompt">${escapeHtml(question.prompt)}</p>
        ${renderParts(question.parts)}

        <fieldset>
          <legend>${isArabic ? "اختر إجابة" : "Choose an answer"}</legend>
          <div class="choices">
            ${question.choices.map((choice) => renderChoice(question, choice, selected, groupName)).join("")}
          </div>
        </fieldset>

        <div class="card-actions">
          <button class="button primary" type="button" data-action="submit" data-question-id="${escapeAttr(question.id)}">
            ${isArabic ? "إرسال" : "Submit"}
          </button>
          <button class="button secondary" type="button" data-action="hint" data-question-id="${escapeAttr(question.id)}" aria-expanded="${hintOpen}" aria-controls="${hintId}">
            ${isArabic ? "تلميح" : "Hint"}
          </button>
          <button class="button neutral" type="button" data-action="answer" data-question-id="${escapeAttr(question.id)}" aria-expanded="${answerOpen}" aria-controls="${answerId}">
            ${isArabic ? "إظهار الإجابة" : "Show Answer"}
          </button>
        </div>

        <div class="feedback ${feedbackClass(status)}" id="${feedbackId}" aria-live="polite">
          ${feedbackText(status, isArabic)}
        </div>

        <div class="reveal-panel" id="${hintId}" ${hintOpen ? "" : "hidden"}>
          ${escapeHtml(question.hint || fallbackHint(isArabic, question.parts?.length))}
        </div>

        <div class="reveal-panel" id="${answerId}" ${answerOpen ? "" : "hidden"}>
          ${answerText(isArabic, question.correctKey, correctChoice?.text || "")}
        </div>
      </article>
    `;
  }

  function renderParts(parts) {
    if (!Array.isArray(parts) || parts.length === 0) return "";
    return `
      <ul class="parts">
        ${parts.map((part) => `<li class="part-item"><strong>${escapeHtml(part.label)}:</strong> ${escapeHtml(part.text)}</li>`).join("")}
      </ul>
    `;
  }

  function renderChoice(question, choice, selected, groupName) {
    const checked = selected === choice.key ? "checked" : "";
    const inputId = `${question.id}-${choice.key}`;
    const isArabic = question.language === "ar";
    const label = isArabic && ARABIC_KEYS[choice.key] ? ARABIC_KEYS[choice.key] : choice.key;
    const input = `<input id="${escapeAttr(inputId)}" type="radio" name="${escapeAttr(groupName)}" value="${escapeAttr(choice.key)}" data-question-id="${escapeAttr(question.id)}" ${checked}>`;
    const text = `<span class="choice-text"><strong>${escapeHtml(label)}.</strong> ${escapeHtml(choice.text)}</span>`;

    return `
      <label class="choice-row" for="${escapeAttr(inputId)}">
        ${isArabic ? `${text}${input}` : `${input}${text}`}
      </label>
    `;
  }

  function updateCard(id) {
    const card = document.querySelector(`[data-card-id="${cssEscape(id)}"]`);
    const question = questions.find((item) => item.id === id);
    if (!card || !question) return;
    const replacement = document.createElement("div");
    replacement.innerHTML = renderQuestion(question).trim();
    card.replaceWith(replacement.firstElementChild);
  }

  function updateStats() {
    const answered = questions.filter((question) => ["correct", "incorrect"].includes(state.submitted[question.id])).length;
    const correct = questions.filter((question) => state.submitted[question.id] === "correct").length;
    const incorrect = questions.filter((question) => state.submitted[question.id] === "incorrect").length;
    const percent = questions.length ? Math.round((answered / questions.length) * 100) : 0;

    els.total.textContent = String(questions.length);
    els.answered.textContent = String(answered);
    els.correct.textContent = String(correct);
    els.incorrect.textContent = String(incorrect);
    els.progress.style.width = `${percent}%`;
  }

  function feedbackClass(status) {
    if (status === "correct") return "correct";
    if (status === "incorrect") return "incorrect";
    if (status === "missing") return "warning";
    return "";
  }

  function feedbackText(status, isArabic) {
    if (status === "correct") return isArabic ? "✓ صحيح" : "✓ True — Correct";
    if (status === "incorrect") return isArabic ? "✕ خطأ" : "✕ False — Incorrect";
    if (status === "missing") return isArabic ? "اختر إجابة قبل الإرسال." : "Choose an answer before submitting.";
    return "";
  }

  function answerText(isArabic, key, text) {
    const displayKey = isArabic && ARABIC_KEYS[key] ? ARABIC_KEYS[key] : key;
    const label = isArabic ? "الإجابة الصحيحة" : "Correct answer";
    return `${escapeHtml(label)}: ${escapeHtml(displayKey)} — ${escapeHtml(text)}`;
  }

  function fallbackHint(isArabic, partCount) {
    if (isArabic) {
      return partCount ? "راجع الجزأين معا، ثم اختر الخيار الذي يطابقهما دون الاعتماد على جزء واحد فقط." : "قارن صياغة السؤال بكل خيار وانتبه للكلمات التي تغيّر المعنى.";
    }
    return partCount ? "Check both parts together, then choose the option that satisfies the full prompt." : "Compare the wording of the question with each choice, paying attention to words that change the meaning.";
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return window.CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  }

})();
