(() => {
  "use strict";

  const OPTION_LETTERS = ["A", "B", "C", "D", "E"];
  const SUBTES_LIST = ["TWK", "TIU", "TKP"];
  const FULL_QUOTA = { TWK: 30, TIU: 35, TKP: 45 };
  const HISTORY_KEY = "skd_tryout_2026_history_v1";

  const KEBUTUHAN_CONFIG = {
    umum: {
      label: "Kebutuhan Umum",
      durationMinutes: 100,
      checks: [
        { name: "TWK", min: 65, metric: "twk" },
        { name: "TIU", min: 80, metric: "tiu" },
        { name: "TKP", min: 166, metric: "tkp" },
      ],
    },
    cumlaude_diaspora: {
      label: "Cum Laude & Diaspora",
      durationMinutes: 100,
      checks: [
        { name: "Total SKD", min: 311, metric: "total" },
        { name: "TIU", min: 85, metric: "tiu" },
      ],
    },
    disabilitas_papua: {
      label: "Disabilitas (Non-Netra) / Putra-Putri Papua",
      durationMinutes: 100,
      checks: [
        { name: "Total SKD", min: 286, metric: "total" },
        { name: "TIU", min: 60, metric: "tiu" },
      ],
    },
    disabilitas_netra: {
      label: "Disabilitas Sensorik Netra",
      durationMinutes: 130,
      checks: [
        { name: "Total SKD", min: 286, metric: "total" },
        { name: "TIU", min: 60, metric: "tiu" },
      ],
    },
    olahragawan: {
      label: "Olahragawan Berprestasi",
      durationMinutes: 100,
      checks: [],
      specialNote:
        "Berdasarkan Kepmenpan-RB 674/2026 Lampiran II huruf C angka 3, nilai ambang batas olahragawan berprestasi ditentukan dari nilai terendah pelamar pada kebutuhan khusus tersebut.",
    },
  };

  const state = {
    bank: [],
    bankSourceLabel: "",
    session: null,
    timerHandle: null,
    navFilter: "ALL",
    reviewFilter: "ALL",
    lastResult: null,
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Merender teks soal/opsi secara aman dengan dukungan <svg>...</svg> inline
   * untuk soal TIU figural sambil tetap meng-escape teks biasa.
   */
  function renderSafeRichText(raw) {
    const text = String(raw || "");
    const svgRegex = /<svg\b[^>]*>[\s\S]*?<\/svg>/gi;
    let result = "";
    let lastIndex = 0;
    let match;

    while ((match = svgRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result += escapeHtml(text.slice(lastIndex, match.index));
      }
      const cleanSvg = match[0]
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/javascript:/gi, "");
      result += cleanSvg;
      lastIndex = svgRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      result += escapeHtml(text.slice(lastIndex));
    }
    return result;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function groupRoundRobinBySubtopik(pool) {
    const buckets = new Map();
    for (const item of shuffleArray(pool)) {
      const key = (item.subtopik || "umum").trim().toLowerCase();
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }

    const keys = shuffleArray(Array.from(buckets.keys()));
    const ordered = [];
    let added = true;
    while (added) {
      added = false;
      for (const key of keys) {
        const list = buckets.get(key);
        if (list && list.length > 0) {
          ordered.push(list.pop());
          added = true;
        }
      }
    }
    return ordered;
  }

  function sampleQuestions(pool, targetCount, difficultyMode) {
    if (pool.length === 0 || targetCount <= 0) return [];
    const cap = Math.min(targetCount, pool.length);

    if (difficultyMode !== "campuran") {
      const filtered =
        difficultyMode === "SEMUA"
          ? pool
          : pool.filter((q) => (q.kesulitan || "").toLowerCase() === difficultyMode);
      return groupRoundRobinBySubtopik(filtered).slice(0, cap);
    }

    // Target campuran: 30% mudah, 50% sedang, 20% sulit
    const mudahPool = groupRoundRobinBySubtopik(
      pool.filter((q) => (q.kesulitan || "").toLowerCase() === "mudah")
    );
    const sedangPool = groupRoundRobinBySubtopik(
      pool.filter((q) => (q.kesulitan || "").toLowerCase() === "sedang")
    );
    const sulitPool = groupRoundRobinBySubtopik(
      pool.filter((q) => (q.kesulitan || "").toLowerCase() === "sulit")
    );
    const otherPool = groupRoundRobinBySubtopik(
      pool.filter((q) => !["mudah", "sedang", "sulit"].includes((q.kesulitan || "").toLowerCase()))
    );

    const qMudah = Math.round(cap * 0.3);
    const qSulit = Math.round(cap * 0.2);
    const qSedang = Math.max(0, cap - qMudah - qSulit);

    const chosen = [];
    const chosenIds = new Set();

    const take = (src, n) => {
      let taken = 0;
      for (const item of src) {
        if (taken >= n) break;
        if (!chosenIds.has(item.id)) {
          chosen.push(item);
          chosenIds.add(item.id);
          taken += 1;
        }
      }
    };

    take(mudahPool, qMudah);
    take(sedangPool, qSedang);
    take(sulitPool, qSulit);

    if (chosen.length < cap) {
      const remainder = groupRoundRobinBySubtopik([
        ...sedangPool,
        ...mudahPool,
        ...sulitPool,
        ...otherPool,
      ]);
      take(remainder, cap - chosen.length);
    }

    return shuffleArray(chosen);
  }

  function cloneForSession(item, shouldShuffleOptions) {
    const cloned = {
      id: item.id,
      subtes: item.subtes,
      subtopik: item.subtopik || "-",
      kesulitan: item.kesulitan || "-",
      pertanyaan: item.pertanyaan,
      pembahasan: item.pembahasan || "",
      opsi: {},
      kunci: item.kunci || null,
      skor_opsi: item.skor_opsi ? { ...item.skor_opsi } : null,
      optionMap: null,
    };

    if (!shouldShuffleOptions) {
      for (const letter of OPTION_LETTERS) {
        cloned.opsi[letter] = item.opsi[letter];
      }
      return cloned;
    }

    const shuffledOrig = shuffleArray(OPTION_LETTERS);
    const mapDisplayToOrig = {};
    const mapOrigToDisplay = {};
    shuffledOrig.forEach((origLetter, idx) => {
      const displayLetter = OPTION_LETTERS[idx];
      mapDisplayToOrig[displayLetter] = origLetter;
      mapOrigToDisplay[origLetter] = displayLetter;
      cloned.opsi[displayLetter] = item.opsi[origLetter];
    });

    if (item.subtes === "TKP" && item.skor_opsi) {
      const remappedScores = {};
      for (const displayLetter of OPTION_LETTERS) {
        const origLetter = mapDisplayToOrig[displayLetter];
        remappedScores[displayLetter] = item.skor_opsi[origLetter];
      }
      cloned.skor_opsi = remappedScores;
    } else if (item.kunci) {
      cloned.kunci = mapOrigToDisplay[item.kunci] || item.kunci;
    }
    cloned.optionMap = mapDisplayToOrig;
    return cloned;
  }

  function buildSessionQuestions() {
    const mode = $("mode-select").value;
    const shuffleOptions = $("shuffle-options-check").checked;

    if (mode === "simulasi") {
      const twk = sampleQuestions(
        state.bank.filter((q) => q.subtes === "TWK"),
        FULL_QUOTA.TWK,
        "campuran"
      );
      const tiu = sampleQuestions(
        state.bank.filter((q) => q.subtes === "TIU"),
        FULL_QUOTA.TIU,
        "campuran"
      );
      const tkp = sampleQuestions(
        state.bank.filter((q) => q.subtes === "TKP"),
        FULL_QUOTA.TKP,
        "campuran"
      );
      return [...twk, ...tiu, ...tkp].map((q) => cloneForSession(q, shuffleOptions));
    }

    const subtes = $("subtes-select").value;
    const subtopik = $("subtopik-select").value;
    const jumlahRaw = $("jumlah-select").value;
    const kesulitan = $("kesulitan-select").value;

    let pool = state.bank.slice();
    if (subtes !== "SEMUA") {
      pool = pool.filter((q) => q.subtes === subtes);
    }
    if (subtopik !== "SEMUA") {
      pool = pool.filter((q) => (q.subtopik || "").trim().toLowerCase() === subtopik);
    }

    if (jumlahRaw === "ALL") {
      const filtered =
        kesulitan === "campuran" || kesulitan === "SEMUA"
          ? pool
          : pool.filter((q) => (q.kesulitan || "").toLowerCase() === kesulitan);
      const ordered = [];
      for (const st of SUBTES_LIST) {
        ordered.push(...groupRoundRobinBySubtopik(filtered.filter((q) => q.subtes === st)));
      }
      return ordered.map((q) => cloneForSession(q, shuffleOptions));
    }

    const totalWanted = parseInt(jumlahRaw, 10) || 20;
    if (subtes !== "SEMUA") {
      return sampleQuestions(pool, totalWanted, kesulitan).map((q) =>
        cloneForSession(q, shuffleOptions)
      );
    }

    // Proporsional 30 : 35 : 45 terhadap totalWanted
    const twkPool = pool.filter((q) => q.subtes === "TWK");
    const tiuPool = pool.filter((q) => q.subtes === "TIU");
    const tkpPool = pool.filter((q) => q.subtes === "TKP");

    let nTwk = Math.round((totalWanted * 30) / 110);
    let nTiu = Math.round((totalWanted * 35) / 110);
    let nTkp = Math.max(0, totalWanted - nTwk - nTiu);

    const chosenTwk = sampleQuestions(twkPool, nTwk, kesulitan);
    const chosenTiu = sampleQuestions(tiuPool, nTiu, kesulitan);
    const chosenTkp = sampleQuestions(tkpPool, nTkp, kesulitan);
    let combined = [...chosenTwk, ...chosenTiu, ...chosenTkp];

    if (combined.length < Math.min(totalWanted, pool.length)) {
      const usedIds = new Set(combined.map((q) => q.id));
      const leftover = sampleQuestions(
        pool.filter((q) => !usedIds.has(q.id)),
        totalWanted - combined.length,
        kesulitan
      );
      combined = combined.concat(leftover);
      combined.sort((a, b) => SUBTES_LIST.indexOf(a.subtes) - SUBTES_LIST.indexOf(b.subtes));
    }

    return combined.map((q) => cloneForSession(q, shuffleOptions));
  }

  function computeDurationSeconds(questionCount) {
    const mode = $("mode-select").value;
    const kebutuhan = $("kebutuhan-select").value;
    if (mode === "simulasi") {
      return KEBUTUHAN_CONFIG[kebutuhan].durationMinutes * 60;
    }

    const timerMode = $("timer-mode-select").value;
    if (timerMode === "none") return null;
    if (timerMode === "custom") {
      const mins = Math.max(1, Math.min(240, parseInt($("custom-minutes-input").value, 10) || 30));
      return mins * 60;
    }
    return Math.max(60, Math.round(questionCount * 55));
  }

  function formatDuration(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
  }

  function switchView(viewId) {
    document.querySelectorAll(".view").forEach((el) => el.classList.remove("active"));
    $(viewId).classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateBankStatsUI() {
    const counts = { TWK: 0, TIU: 0, TKP: 0 };
    for (const q of state.bank) {
      if (counts[q.subtes] !== undefined) counts[q.subtes] += 1;
    }
    const total = state.bank.length;

    $("stat-total").textContent = String(total);
    $("stat-twk").textContent = String(counts.TWK);
    $("stat-tiu").textContent = String(counts.TIU);
    $("stat-tkp").textContent = String(counts.TKP);

    const readyFull =
      counts.TWK >= FULL_QUOTA.TWK &&
      counts.TIU >= FULL_QUOTA.TIU &&
      counts.TKP >= FULL_QUOTA.TKP;

    if (total === 0) {
      $("bank-status-text").textContent = "Belum ada soal di bank.";
      $("bank-empty-notice").classList.remove("hidden");
      $("start-btn").disabled = true;
    } else {
      $("bank-empty-notice").classList.add("hidden");
      $("start-btn").disabled = false;
      const readiness = readyFull
        ? "Siap untuk Simulasi Penuh 110 soal."
        : "Tersedia untuk mode latihan; simulasi penuh otomatis memakai soal yang ada.";
      $("bank-status-text").textContent = `${total} soal dimuat (${state.bankSourceLabel}). ${readiness}`;
    }

    $("header-meta").textContent = total > 0 ? `Bank Aktif: ${total} soal` : "Bank Kosong";
    populateSubtopikDropdown();
    updateSessionPreview();
  }

  function populateSubtopikDropdown() {
    const subtes = $("subtes-select").value;
    const select = $("subtopik-select");
    const prevValue = select.value;

    const set = new Set();
    for (const q of state.bank) {
      if (subtes === "SEMUA" || q.subtes === subtes) {
        if (q.subtopik) set.add(q.subtopik.trim().toLowerCase());
      }
    }

    const sorted = Array.from(set).sort();
    select.innerHTML = '<option value="SEMUA">Semua Subtopik</option>';
    for (const topic of sorted) {
      const opt = document.createElement("option");
      opt.value = topic;
      opt.textContent = topic;
      select.appendChild(opt);
    }

    if (sorted.includes(prevValue)) {
      select.value = prevValue;
    }
  }

  function updateSessionPreview() {
    const mode = $("mode-select").value;
    const kebutuhan = $("kebutuhan-select").value;
    const config = KEBUTUHAN_CONFIG[kebutuhan];
    const previewEl = $("session-preview-text");

    if (state.bank.length === 0) {
      previewEl.textContent = "Tambahkan soal ke bank terlebih dahulu untuk memulai try out.";
      return;
    }

    if (mode === "simulasi") {
      const twkAvail = Math.min(FULL_QUOTA.TWK, state.bank.filter((q) => q.subtes === "TWK").length);
      const tiuAvail = Math.min(FULL_QUOTA.TIU, state.bank.filter((q) => q.subtes === "TIU").length);
      const tkpAvail = Math.min(FULL_QUOTA.TKP, state.bank.filter((q) => q.subtes === "TKP").length);
      const sum = twkAvail + tiuAvail + tkpAvail;
      previewEl.textContent = `Akan memuat ${sum} soal (${twkAvail} TWK, ${tiuAvail} TIU, ${tkpAvail} TKP) • Waktu: ${config.durationMinutes} menit.`;
      return;
    }

    const timerMode = $("timer-mode-select").value;
    let timeText = "~55 detik/soal";
    if (timerMode === "none") timeText = "Tanpa Timer";
    if (timerMode === "custom") {
      timeText = `${$("custom-minutes-input").value || 30} menit`;
    }
    const countLabel =
      $("jumlah-select").value === "ALL" ? "semua soal cocok" : `maks ${$("jumlah-select").value} soal`;
    previewEl.textContent = `Latihan ${countLabel} (${$("subtes-select").value}) • Waktu: ${timeText}.`;
  }

  function startSession(event) {
    if (event) event.preventDefault();
    if (state.bank.length === 0) return;

    const questions = buildSessionQuestions();
    if (questions.length === 0) {
      alert("Tidak ada soal yang cocok dengan filter subtes/subtopik/kesulitan yang dipilih.");
      return;
    }

    const mode = $("mode-select").value;
    const kebutuhan = $("kebutuhan-select").value;
    const durationSec = computeDurationSeconds(questions.length);

    state.session = {
      mode,
      kebutuhan,
      questions,
      answers: new Array(questions.length).fill(null),
      flagged: new Array(questions.length).fill(false),
      currentIndex: 0,
      durationSec,
      remainingSec: durationSec,
      startedAt: Date.now(),
    };

    state.navFilter = "ALL";
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.filter === "ALL");
    });

    $("exam-mode-badge").textContent = mode === "simulasi" ? "Simulasi Penuh" : "Latihan";
    $("exam-kebutuhan-label").textContent = KEBUTUHAN_CONFIG[kebutuhan].label;

    stopTimer();
    renderTimer();
    if (durationSec !== null) {
      state.timerHandle = setInterval(() => {
        if (!state.session) return;
        state.session.remainingSec -= 1;
        renderTimer();
        if (state.session.remainingSec <= 0) {
          stopTimer();
          finishExam(true);
        }
      }, 1000);
    }

    switchView("exam-view");
    renderExamView();
  }

  function stopTimer() {
    if (state.timerHandle !== null) {
      clearInterval(state.timerHandle);
      state.timerHandle = null;
    }
  }

  function renderTimer() {
    const timerEl = $("exam-timer");
    if (!state.session || state.session.remainingSec === null) {
      timerEl.textContent = "Tanpa Batas";
      timerEl.className = "timer-box";
      return;
    }
    const rem = state.session.remainingSec;
    timerEl.textContent = formatDuration(rem);
    timerEl.className = "timer-box";
    if (rem <= 120) {
      timerEl.classList.add("timer-critical");
    } else if (rem <= 600) {
      timerEl.classList.add("timer-warn");
    }
  }

  function renderExamView() {
    const sess = state.session;
    if (!sess) return;

    const idx = sess.currentIndex;
    const q = sess.questions[idx];
    const total = sess.questions.length;

    $("q-number-label").textContent = `Soal ${idx + 1} / ${total}`;
    const subtesBadge = $("q-subtes-badge");
    subtesBadge.textContent = q.subtes;
    subtesBadge.className = `badge badge-${q.subtes.toLowerCase()}`;

    $("q-subtopik-badge").textContent = q.subtopik;
    $("q-kesulitan-badge").textContent = q.kesulitan;
    $("q-id-label").textContent = q.id;
    $("q-text").innerHTML = renderSafeRichText(q.pertanyaan);

    const optionsWrap = $("q-options");
    optionsWrap.innerHTML = "";
    const picked = sess.answers[idx];

    for (const letter of OPTION_LETTERS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `option-item${picked === letter ? " selected" : ""}`;
      btn.innerHTML = `<span class="option-letter">${letter}</span><span class="option-body">${renderSafeRichText(q.opsi[letter])}</span>`;
      btn.addEventListener("click", () => selectAnswer(letter));
      optionsWrap.appendChild(btn);
    }

    const flagBtn = $("flag-btn");
    const isFlagged = sess.flagged[idx];
    flagBtn.classList.toggle("active", isFlagged);
    flagBtn.textContent = isFlagged ? "Batalkan Ragu-ragu" : "Tandai Ragu-ragu";

    $("prev-btn").disabled = idx === 0;
    $("next-btn").textContent = idx === total - 1 ? "Selesai →" : "Berikutnya →";

    const answeredCount = sess.answers.filter((a) => a !== null).length;
    const flaggedCount = sess.flagged.filter(Boolean).length;
    $("count-answered").textContent = String(answeredCount);
    $("count-flagged").textContent = String(flaggedCount);
    $("count-empty").textContent = String(total - answeredCount);

    renderQuestionGrid();
  }

  function renderQuestionGrid() {
    const sess = state.session;
    if (!sess) return;
    const grid = $("question-grid");
    grid.innerHTML = "";

    sess.questions.forEach((q, i) => {
      if (state.navFilter !== "ALL" && q.subtes !== state.navFilter) return;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = String(i + 1);
      btn.className = "nav-num";
      if (sess.flagged[i]) {
        btn.classList.add("flagged");
      } else if (sess.answers[i] !== null) {
        btn.classList.add("answered");
      }
      if (i === sess.currentIndex) {
        btn.classList.add("current");
      }
      btn.addEventListener("click", () => {
        sess.currentIndex = i;
        renderExamView();
      });
      grid.appendChild(btn);
    });
  }

  function selectAnswer(letter) {
    if (!state.session) return;
    state.session.answers[state.session.currentIndex] = letter;
    renderExamView();
  }

  function toggleFlag() {
    if (!state.session) return;
    const i = state.session.currentIndex;
    state.session.flagged[i] = !state.session.flagged[i];
    renderExamView();
  }

  function clearAnswer() {
    if (!state.session) return;
    state.session.answers[state.session.currentIndex] = null;
    renderExamView();
  }

  function confirmFinishExam() {
    const sess = state.session;
    if (!sess) return;
    const emptyCount = sess.answers.filter((a) => a === null).length;
    const flagCount = sess.flagged.filter(Boolean).length;
    const warnings = [];
    if (emptyCount > 0) warnings.push(`${emptyCount} soal belum dijawab`);
    if (flagCount > 0) warnings.push(`${flagCount} soal masih ditandai ragu-ragu`);

    const msg =
      warnings.length > 0
        ? `Masih ada ${warnings.join(" dan ")}. Yakin ingin mengakhiri try out sekarang?`
        : "Semua soal sudah terjawab. Yakin ingin mengakhiri try out dan melihat hasil?";

    if (window.confirm(msg)) {
      finishExam(false);
    }
  }

  function finishExam(isTimeUp) {
    const sess = state.session;
    if (!sess) return;
    stopTimer();

    const elapsedSec = Math.max(1, Math.round((Date.now() - sess.startedAt) / 1000));
    const result = evaluateSession(sess, elapsedSec, isTimeUp);
    state.lastResult = result;
    saveHistory(result);

    state.reviewFilter = "ALL";
    renderResultView(result);
    switchView("result-view");
  }

  function evaluateSession(sess, elapsedSec, isTimeUp) {
    const scores = { TWK: 0, TIU: 0, TKP: 0 };
    const counts = { TWK: 0, TIU: 0, TKP: 0 };
    const correct = { TWK: 0, TIU: 0 };
    const subtopicMap = new Map();
    const items = [];

    sess.questions.forEach((q, idx) => {
      const userAnswer = sess.answers[idx];
      counts[q.subtes] += 1;

      let earned = 0;
      let maxItemScore = 5;
      let isCorrect = false;

      if (q.subtes === "TKP") {
        earned = userAnswer && q.skor_opsi ? Number(q.skor_opsi[userAnswer] || 0) : 0;
        isCorrect = earned === 5;
      } else {
        isCorrect = userAnswer !== null && userAnswer === q.kunci;
        earned = isCorrect ? 5 : 0;
        if (isCorrect) correct[q.subtes] += 1;
      }

      scores[q.subtes] += earned;

      const stKey = `${q.subtes}::${(q.subtopik || "-").toLowerCase()}`;
      if (!subtopicMap.has(stKey)) {
        subtopicMap.set(stKey, {
          subtes: q.subtes,
          subtopik: q.subtopik || "-",
          count: 0,
          earned: 0,
          max: 0,
          correctCount: 0,
        });
      }
      const stEntry = subtopicMap.get(stKey);
      stEntry.count += 1;
      stEntry.earned += earned;
      stEntry.max += maxItemScore;
      if (isCorrect) stEntry.correctCount += 1;

      items.push({
        index: idx + 1,
        question: q,
        userAnswer,
        earned,
        isCorrect,
      });
    });

    const maxScores = {
      TWK: counts.TWK * 5,
      TIU: counts.TIU * 5,
      TKP: counts.TKP * 5,
    };
    const totalScore = scores.TWK + scores.TIU + scores.TKP;
    const totalMax = maxScores.TWK + maxScores.TIU + maxScores.TKP;

    const isFullSimulation =
      counts.TWK === FULL_QUOTA.TWK &&
      counts.TIU === FULL_QUOTA.TIU &&
      counts.TKP === FULL_QUOTA.TKP;

    const keb = KEBUTUHAN_CONFIG[sess.kebutuhan];
    const metrics = {
      twk: scores.TWK,
      tiu: scores.TIU,
      tkp: scores.TKP,
      total: totalScore,
    };

    const thresholdChecks = keb.checks.map((chk) => ({
      name: chk.name,
      min: chk.min,
      actual: metrics[chk.metric],
      passed: metrics[chk.metric] >= chk.min,
    }));

    const subtopicStats = Array.from(subtopicMap.values())
      .map((entry) => ({
        ...entry,
        pct: entry.max > 0 ? (entry.earned / entry.max) * 100 : 0,
      }))
      .sort((a, b) => a.pct - b.pct);

    return {
      timestamp: new Date().toISOString(),
      mode: sess.mode,
      kebutuhan: sess.kebutuhan,
      kebutuhanLabel: keb.label,
      specialNote: keb.specialNote || "",
      elapsedSec,
      isTimeUp,
      isFullSimulation,
      counts,
      correct,
      scores,
      maxScores,
      totalScore,
      totalMax,
      thresholdChecks,
      subtopicStats,
      items,
    };
  }

  function renderResultView(res) {
    const pctTotal = res.totalMax > 0 ? ((res.totalScore / res.totalMax) * 100).toFixed(1) : "0.0";
    $("result-meta-text").textContent =
      `${res.kebutuhanLabel} • Durasi: ${formatDuration(res.elapsedSec)}` +
      (res.isTimeUp ? " (Waktu habis otomatis)" : "");

    $("res-total").textContent = String(res.totalScore);
    $("res-total-max").textContent = `Maks ${res.totalMax} (${pctTotal}%)`;

    $("res-twk").textContent = String(res.scores.TWK);
    $("res-twk-detail").textContent =
      res.counts.TWK > 0
        ? `Benar ${res.correct.TWK}/${res.counts.TWK} (Maks ${res.maxScores.TWK})`
        : "Tidak diujikan";

    $("res-tiu").textContent = String(res.scores.TIU);
    $("res-tiu-detail").textContent =
      res.counts.TIU > 0
        ? `Benar ${res.correct.TIU}/${res.counts.TIU} (Maks ${res.maxScores.TIU})`
        : "Tidak diujikan";

    $("res-tkp").textContent = String(res.scores.TKP);
    $("res-tkp-detail").textContent =
      res.counts.TKP > 0
        ? `${res.counts.TKP} soal (Maks ${res.maxScores.TKP})`
        : "Tidak diujikan";

    const banner = $("threshold-banner");
    if (!res.isFullSimulation) {
      banner.className = "alert alert-warning";
      banner.innerHTML =
        `<strong>Perkiraan Kasar (Sesi Parsial — ${res.items.length} soal):</strong> ` +
        `Sesi ini belum memenuhi komposisi penuh 110 soal (30 TWK, 35 TIU, 45 TKP), ` +
        `sehingga belum dapat disimpulkan lulus/tidak terhadap nilai ambang batas resmi. ` +
        `Persentase capaian sesi ini: <strong>${pctTotal}%</strong> (${res.totalScore}/${res.totalMax}).`;
    } else if (res.kebutuhan === "olahragawan") {
      banner.className = "alert alert-info";
      banner.innerHTML =
        `<strong>Catatan Khusus Olahragawan Berprestasi:</strong> ${escapeHtml(res.specialNote)}`;
    } else {
      const allPassed = res.thresholdChecks.every((c) => c.passed);
      banner.className = allPassed ? "alert alert-success" : "alert alert-danger";
      banner.innerHTML = allPassed
        ? `<strong>MEMENUHI NILAI AMBANG BATAS</strong> untuk kategori <strong>${escapeHtml(res.kebutuhanLabel)}</strong>.`
        : `<strong>BELUM MEMENUHI NILAI AMBANG BATAS</strong> untuk kategori <strong>${escapeHtml(res.kebutuhanLabel)}</strong>.`;
    }

    const thWrap = $("threshold-details");
    if (res.thresholdChecks.length === 0) {
      thWrap.innerHTML = "";
    } else {
      const rows = res.thresholdChecks
        .map((c) => {
          let badge = '<span class="badge badge-neutral">Parsial</span>';
          if (res.isFullSimulation) {
            badge = c.passed
              ? '<span class="badge badge-success">Memenuhi</span>'
              : '<span class="badge badge-danger">Belum</span>';
          }
          return `<tr>
            <td>${escapeHtml(c.name)}</td>
            <td>&ge; ${c.min}</td>
            <td><strong>${c.actual}</strong></td>
            <td>${badge}</td>
          </tr>`;
        })
        .join("");
      thWrap.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Komponen</th><th>Ambang Batas</th><th>Skor Anda</th><th>Status</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
    }

    const weakest = res.subtopicStats.slice(0, 3);
    if (weakest.length > 0) {
      const listHtml = weakest
        .map(
          (w) =>
            `<li><strong>[${w.subtes}] ${escapeHtml(w.subtopik)}</strong>: ${w.pct.toFixed(0)}% (${w.earned}/${w.max} poin)</li>`
        )
        .join("");
      $("weakest-box").innerHTML = `<strong>Subtopik yang perlu diprioritaskan:</strong><ul>${listHtml}</ul>`;
    } else {
      $("weakest-box").innerHTML = "";
    }

    const stRows = res.subtopicStats
      .map(
        (s) => `<tr>
          <td><span class="badge badge-${s.subtes.toLowerCase()}">${s.subtes}</span></td>
          <td>${escapeHtml(s.subtopik)}</td>
          <td>${s.count}</td>
          <td>${s.earned} / ${s.max}</td>
          <td><strong>${s.pct.toFixed(1)}%</strong></td>
        </tr>`
      )
      .join("");
    $("subtopic-analysis").innerHTML = `
      <table class="data-table">
        <thead><tr><th>Subtes</th><th>Subtopik</th><th>Jumlah</th><th>Poin</th><th>Capaian</th></tr></thead>
        <tbody>${stRows}</tbody>
      </table>`;

    renderReviewList();
  }

  function renderReviewList() {
    const res = state.lastResult;
    if (!res) return;

    document.querySelectorAll("#review-filters button").forEach((btn) => {
      const active = btn.dataset.review === state.reviewFilter;
      btn.className = `btn btn-sm ${active ? "btn-primary" : "btn-outline"}`;
    });

    const filtered = res.items.filter((item) => {
      const f = state.reviewFilter;
      if (f === "ALL") return true;
      if (f === "EMPTY") return item.userAnswer === null;
      if (f === "NEED_WORK") {
        return item.question.subtes === "TKP" ? item.earned < 4 : !item.isCorrect;
      }
      return item.question.subtes === f;
    });

    const listEl = $("review-list");
    if (filtered.length === 0) {
      listEl.innerHTML = '<p class="muted">Tidak ada soal pada filter ini.</p>';
      return;
    }

    listEl.innerHTML = filtered
      .map((item) => {
        const q = item.question;
        let statusBadge = "";
        if (item.userAnswer === null) {
          statusBadge = '<span class="badge badge-neutral">Kosong (0 poin)</span>';
        } else if (q.subtes === "TKP") {
          const cls = item.earned >= 4 ? "badge-success" : item.earned >= 3 ? "badge-warning" : "badge-danger";
          statusBadge = `<span class="badge ${cls}">Pilihan ${item.userAnswer} (${item.earned} poin)</span>`;
        } else if (item.isCorrect) {
          statusBadge = `<span class="badge badge-success">Benar (+5)</span>`;
        } else {
          statusBadge = `<span class="badge badge-danger">Salah (Anda: ${item.userAnswer}, Kunci: ${q.kunci})</span>`;
        }

        const optsHtml = OPTION_LETTERS.map((letter) => {
          const classes = ["review-opt"];
          let suffix = "";
          if (q.subtes === "TKP") {
            const pts = q.skor_opsi ? q.skor_opsi[letter] : 0;
            suffix = ` <strong>[Skor ${pts}]</strong>`;
            if (item.userAnswer === letter) classes.push("is-user-tkp");
            if (pts === 5) classes.push("is-correct");
          } else {
            if (letter === q.kunci) {
              classes.push("is-correct");
              suffix = " <strong>[Kunci]</strong>";
            }
            if (item.userAnswer === letter && letter !== q.kunci) {
              classes.push("is-wrong-pick");
              suffix += " <em>(Pilihan Anda)</em>";
            }
          }
          return `<div class="${classes.join(" ")}"><strong>${letter}.</strong> ${renderSafeRichText(q.opsi[letter])}${suffix}</div>`;
        }).join("");

        return `
          <article class="review-item">
            <div class="review-head">
              <div>
                <strong>No. ${item.index}</strong>
                <span class="badge badge-${q.subtes.toLowerCase()}">${q.subtes}</span>
                <span class="badge badge-neutral">${escapeHtml(q.subtopik)}</span>
                <span class="badge badge-neutral">${escapeHtml(q.kesulitan)}</span>
                <span class="muted">(${escapeHtml(q.id)})</span>
              </div>
              <div>${statusBadge}</div>
            </div>
            <div class="question-text">${renderSafeRichText(q.pertanyaan)}</div>
            <div class="review-options">${optsHtml}</div>
            <div class="review-explanation"><strong>Pembahasan:</strong> ${renderSafeRichText(q.pembahasan)}</div>
          </article>`;
      })
      .join("");
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory(res) {
    const history = loadHistory();
    history.unshift({
      timestamp: res.timestamp,
      mode: res.mode,
      kebutuhanLabel: res.kebutuhanLabel,
      totalScore: res.totalScore,
      totalMax: res.totalMax,
      twk: res.scores.TWK,
      tiu: res.scores.TIU,
      tkp: res.scores.TKP,
      count: res.items.length,
    });
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // Abaikan jika penyimpanan penuh/terkunci
    }
    renderHistory();
  }

  function renderHistory() {
    const history = loadHistory();
    const wrap = $("history-list");
    if (history.length === 0) {
      wrap.innerHTML = '<p class="muted">Belum ada riwayat try out tersimpan di browser ini.</p>';
      return;
    }

    wrap.innerHTML = history
      .map((h) => {
        const dt = new Date(h.timestamp);
        const dateStr = Number.isNaN(dt.getTime())
          ? h.timestamp
          : dt.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
        return `
          <div class="history-item">
            <div>
              <strong>${h.mode === "simulasi" ? "Simulasi Penuh" : "Latihan"} (${h.count} soal)</strong>
              <span class="muted"> &bull; ${escapeHtml(h.kebutuhanLabel)} &bull; ${escapeHtml(dateStr)}</span>
            </div>
            <div>
              <strong>Total ${h.totalScore}/${h.totalMax}</strong>
              <span class="muted"> (TWK ${h.twk} | TIU ${h.tiu} | TKP ${h.tkp})</span>
            </div>
          </div>`;
      })
      .join("");
  }

  async function loadBankData() {
    let loaded = null;
    let sourceLabel = "";

    try {
      const resp = await fetch("data/bank_merged.json", { cache: "no-store" });
      if (resp.ok) {
        loaded = await resp.json();
        sourceLabel = "bank_merged.json";
      }
    } catch {
      // Kemungkinan dibuka lewat file:// sehingga fetch diblokir CORS
    }

    if (!loaded && window.SKD_BANK_DATA) {
      loaded = window.SKD_BANK_DATA;
      sourceLabel = "bank_merged.js";
    }

    if (loaded && Array.isArray(loaded.soal)) {
      state.bank = loaded.soal;
      state.bankSourceLabel = sourceLabel;
    } else {
      state.bank = [];
      state.bankSourceLabel = "tidak ada data";
    }
    updateBankStatsUI();
  }

  async function handleManualJsonUpload(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const merged = [];
    const seen = new Set();
    let errorCount = 0;

    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.soal)) {
          for (const item of parsed.soal) {
            if (item && item.id && !seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
        } else {
          errorCount += 1;
        }
      } catch {
        errorCount += 1;
      }
    }

    if (merged.length > 0) {
      state.bank = merged;
      state.bankSourceLabel = `${files.length} file lokal`;
      updateBankStatsUI();
    }
    if (errorCount > 0) {
      alert(`${errorCount} file gagal dibaca atau tidak memiliki struktur {"soal": [...]}.`);
    }
    event.target.value = "";
  }

  function bindEvents() {
    $("mode-select").addEventListener("change", () => {
      const isLatihan = $("mode-select").value === "latihan";
      $("latihan-options").classList.toggle("hidden", !isLatihan);
      updateSessionPreview();
    });

    $("kebutuhan-select").addEventListener("change", updateSessionPreview);
    $("subtes-select").addEventListener("change", () => {
      populateSubtopikDropdown();
      updateSessionPreview();
    });
    $("subtopik-select").addEventListener("change", updateSessionPreview);
    $("jumlah-select").addEventListener("change", updateSessionPreview);
    $("kesulitan-select").addEventListener("change", updateSessionPreview);

    $("timer-mode-select").addEventListener("change", () => {
      const isCustom = $("timer-mode-select").value === "custom";
      $("custom-minutes-wrap").classList.toggle("hidden", !isCustom);
      updateSessionPreview();
    });
    $("custom-minutes-input").addEventListener("input", updateSessionPreview);

    $("manual-json-input").addEventListener("change", handleManualJsonUpload);
    $("setup-form").addEventListener("submit", startSession);

    $("prev-btn").addEventListener("click", () => {
      if (state.session && state.session.currentIndex > 0) {
        state.session.currentIndex -= 1;
        renderExamView();
      }
    });

    $("next-btn").addEventListener("click", () => {
      if (!state.session) return;
      if (state.session.currentIndex < state.session.questions.length - 1) {
        state.session.currentIndex += 1;
        renderExamView();
      } else {
        confirmFinishExam();
      }
    });

    $("flag-btn").addEventListener("click", toggleFlag);
    $("clear-answer-btn").addEventListener("click", clearAnswer);
    $("finish-exam-btn").addEventListener("click", confirmFinishExam);

    document.querySelectorAll("#nav-subtes-tabs .nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.navFilter = tab.dataset.filter;
        document.querySelectorAll("#nav-subtes-tabs .nav-tab").forEach((t) => {
          t.classList.toggle("active", t === tab);
        });
        renderQuestionGrid();
      });
    });

    document.querySelectorAll("#review-filters button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.reviewFilter = btn.dataset.review;
        renderReviewList();
      });
    });

    $("retry-btn").addEventListener("click", () => startSession(null));
    $("back-home-btn").addEventListener("click", () => {
      stopTimer();
      state.session = null;
      switchView("setup-view");
    });

    $("clear-history-btn").addEventListener("click", () => {
      localStorage.removeItem(HISTORY_KEY);
      renderHistory();
    });

    document.addEventListener("keydown", (event) => {
      if (!$("exam-view").classList.contains("active") || !state.session) return;
      const tag = (event.target && event.target.tagName) || "";
      if (["INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;

      const upper = event.key.toUpperCase();
      if (OPTION_LETTERS.includes(upper)) {
        event.preventDefault();
        selectAnswer(upper);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        if (state.session.currentIndex < state.session.questions.length - 1) {
          state.session.currentIndex += 1;
          renderExamView();
        }
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (state.session.currentIndex > 0) {
          state.session.currentIndex -= 1;
          renderExamView();
        }
      } else if (upper === "R") {
        event.preventDefault();
        toggleFlag();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    renderHistory();
    loadBankData();
  });
})();
