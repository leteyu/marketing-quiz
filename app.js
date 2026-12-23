/* ==========================================================================
   app.js — 市场营销 500 题 核心状态机与原生交互控制
   Zero dependencies · Interruptible · Keyboard-Instant · Mobile-Native
   ========================================================================== */
(function () {
  'use strict';

  const BANK = Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : [];
  const BY_ID = new Map(BANK.map((q) => [q.id, q]));
  const CATEGORIES = ['产品与品牌', '促销与传播', '分销渠道', '定价策略', '环境与调研', 'STP战略', '营销基础'];
  const STORAGE_KEY = 'mkt500_state_v1';
  const FX = window.QuizFX;

  /* ---------- Safe HTML Escaping ---------- */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  /* ---------- Persistent State ---------- */
  function defaultState() {
    return {
      answers: {},       // { [qid]: { choice, correct, ts } }
      wrongCounts: {},   // { [qid]: number }
      favorites: [],     // number[]
      flagged: [],       // number[]
      seqIndex: 0,
      streak: 0,
      bestStreak: 0,
      studyMode: false,
      prefs: {
        autoNext: true,
        autoRemoveWrong: true
      },
      examHistory: []    // [{ date, count, score, correct, durationSec, scope }]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        prefs: { ...defaultState().prefs, ...(parsed.prefs || {}) },
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        flagged: Array.isArray(parsed.flagged) ? parsed.flagged : [],
        examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : []
      };
    } catch (_) {
      return defaultState();
    }
  }

  let state = loadState();
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  /* ---------- Ephemeral Runtime Session ---------- */
  let currentView = 'home'; // home | practice | exam | stats
  let examScope = 'all';
  let matrixFilter = 'all';
  let autoNextTimer = null;
  let examTimerInterval = null;
  let examStartedAt = 0;
  let examDurationSec = 0;
  let examRemainingSec = 0;
  let lastExamResult = null;
  let gradingTimer = null;

  let session = {
    mode: 'sequential', // sequential | random | wrong | bookmark | single | judge | category | exam | exam-review
    label: '顺序刷题',
    category: null,
    ids: BANK.map((q) => q.id),
    index: Math.min(state.seqIndex || 0, Math.max(0, BANK.length - 1)),
    examAnswers: {} // { [qid]: choice }
  };

  /* ---------- DOM Cache ---------- */
  const $ = (id) => document.getElementById(id);
  const dom = {
    views: {
      home: $('view-home'),
      practice: $('view-practice'),
      exam: $('view-exam'),
      stats: $('view-stats')
    },
    segClip: $('seg-clip'),
    segBtns: Array.from(document.querySelectorAll('#desktop-mode-switcher .seg-btn')),
    tabItems: Array.from(document.querySelectorAll('#mobile-tabbar .tab-item')),
    btnHome: $('btn-home'),
    btnSearch: $('btn-search'),
    btnSound: $('btn-sound'),
    iconSoundOn: $('icon-sound-on'),
    iconSoundOff: $('icon-sound-off'),
    btnTheme: $('btn-theme'),
    iconSun: $('icon-sun'),
    iconMoon: $('icon-moon'),
    btnShortcuts: $('btn-shortcuts'),
    // Home
    btnHeroStart: $('btn-hero-start'),
    heroStartLabel: $('hero-start-label'),
    btnHeroExam: $('btn-hero-exam'),
    homeRingFill: $('home-ring-fill'),
    homeProgressPct: $('home-progress-pct'),
    homeAnswered: $('home-answered'),
    homeAccuracy: $('home-accuracy'),
    homeWrongCount: $('home-wrong-count'),
    homeBestStreak: $('home-best-streak'),
    modeStatSeq: $('mode-stat-seq'),
    modeStatWrong: $('mode-stat-wrong'),
    modeStatFav: $('mode-stat-fav'),
    modeStatSingle: $('mode-stat-single'),
    modeStatJudge: $('mode-stat-judge'),
    homeChapterGrid: $('home-chapter-grid'),
    btnExportData: $('btn-export-data'),
    btnImportData: $('btn-import-data'),
    importFileInput: $('import-file-input'),
    btnHoldReset: $('btn-hold-reset'),
    // Practice
    practiceModeChip: $('practice-mode-chip'),
    examTimer: $('exam-timer'),
    studyToggleWrap: $('study-toggle-wrap'),
    toggleStudyMode: $('toggle-study-mode'),
    gooeyCombo: $('gooey-combo'),
    comboText: $('combo-text'),
    questionCounter: $('question-counter'),
    progressBar: $('practice-progress-bar'),
    progressAria: $('practice-progress-aria'),
    deckViewport: $('deck-viewport'),
    questionBeamWrap: $('question-beam-wrap'),
    questionCard: $('question-card'),
    cardSpotlight: document.querySelector('.card-spotlight'),
    cardBody: document.querySelector('.card-body'),
    qTypeBadge: $('q-type-badge'),
    qCatBadge: $('q-cat-badge'),
    qIdBadge: $('q-id-badge'),
    btnFlag: $('btn-flag'),
    btnFav: $('btn-fav'),
    questionStem: $('question-stem'),
    optionsList: $('options-list'),
    answerPanel: $('answer-panel'),
    answerVerdict: $('answer-verdict'),
    answerKeyPill: $('answer-key-pill'),
    answerDetail: $('answer-detail'),
    wrongRepeatBadge: $('wrong-repeat-badge'),
    btnRelatedTopic: $('btn-related-topic'),
    btnPrev: $('btn-prev'),
    btnNext: $('btn-next'),
    btnOpenSheet: $('btn-open-sheet'),
    sheetTriggerLabel: $('sheet-trigger-label'),
    btnSubmitExam: $('btn-submit-exam'),
    practicePrefs: $('practice-prefs'),
    prefAutoNext: $('pref-auto-next'),
    prefAutoRemoveWrong: $('pref-auto-remove-wrong'),
    // Sidebar
    sidebarSummary: $('sidebar-summary'),
    desktopMatrixGrid: $('desktop-matrix-grid'),
    btnSidebarSubmit: $('btn-sidebar-submit'),
    btnSidebarShuffle: $('btn-sidebar-shuffle'),
    // Mobile Sheet
    sheetBackdrop: $('sheet-backdrop'),
    answerSheet: $('answer-sheet'),
    sheetHandleZone: $('sheet-handle-zone'),
    sheetSummary: $('sheet-summary'),
    btnCloseSheet: $('btn-close-sheet'),
    mobileMatrixGrid: $('mobile-matrix-grid'),
    btnSheetShuffle: $('btn-sheet-shuffle'),
    btnSheetSubmit: $('btn-sheet-submit'),
    // Exam Setup
    examScopeChips: $('exam-scope-chips'),
    examHistoryList: $('exam-history-list'),
    // Stats
    reportTitle: $('report-title'),
    reportSubtitle: $('report-subtitle'),
    btnReviewExamWrong: $('btn-review-exam-wrong'),
    btnReportAction: $('btn-report-action'),
    gradingBanner: $('grading-banner'),
    thinkingOrbCanvas: $('thinking-orb-canvas'),
    examReceipt: $('exam-receipt'),
    receiptScore: $('receipt-score'),
    receiptGrade: $('receipt-grade'),
    receiptDetails: $('receipt-details'),
    radarCanvas: $('radar-canvas'),
    statsChapterBars: $('stats-chapter-bars'),
    // Modals
    searchModal: $('search-modal'),
    searchInput: $('search-input'),
    btnCloseSearch: $('btn-close-search'),
    searchResults: $('search-results'),
    shortcutsModal: $('shortcuts-modal'),
    btnCloseShortcuts: $('btn-close-shortcuts')
  };

  /* ---------- Theme & Sound Sync ---------- */
  function syncThemeIcons() {
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    dom.iconSun.classList.toggle('hidden', !isDark);
    dom.iconMoon.classList.toggle('hidden', isDark);
    const color = isDark ? '#09090b' : '#f6f6f7';
    const metaL = document.getElementById('theme-color-light');
    const metaD = document.getElementById('theme-color-dark');
    if (metaL) metaL.setAttribute('content', color);
    if (metaD) metaD.setAttribute('content', color);
    if (currentView === 'stats') renderStats();
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('mkt500_theme', next); } catch (_) {}
    syncThemeIcons();
    FX.Feedback.tap();
  }

  function syncSoundIcons() {
    const on = FX.Feedback.isEnabled();
    dom.btnSound.setAttribute('aria-pressed', String(on));
    dom.iconSoundOn.classList.toggle('hidden', !on);
    dom.iconSoundOff.classList.toggle('hidden', on);
  }

  /* ---------- Navigation & Clip-Path Segmented Control ---------- */
  const NAV_ORDER = ['home', 'practice', 'exam', 'stats'];
  function updateSegIndicator(viewName) {
    const idx = Math.max(0, NAV_ORDER.indexOf(viewName));
    const leftPct = idx * 25;
    const rightPct = (3 - idx) * 25;
    if (dom.segClip) {
      dom.segClip.style.clipPath = `inset(0 ${rightPct}% 0 ${leftPct}% round 999px)`;
    }
    dom.segBtns.forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.nav === viewName));
    });
    dom.tabItems.forEach((t) => {
      t.classList.toggle('active', t.dataset.nav === viewName);
    });
  }

  function switchView(viewName, { instant = false } = {}) {
    if (!dom.views[viewName]) return;
    currentView = viewName;
    updateSegIndicator(viewName);

    Object.entries(dom.views).forEach(([k, el]) => {
      const active = k === viewName;
      el.classList.toggle('instant', instant);
      el.classList.toggle('active', active);
    });

    if (viewName === 'home') {
      renderHome();
    } else if (viewName === 'practice') {
      renderQuestion({ instant: true });
      renderMatrix();
    } else if (viewName === 'exam') {
      renderExamSetup();
    } else if (viewName === 'stats') {
      if (!lastExamResult) {
        dom.examReceipt.classList.add('hidden');
        dom.btnReviewExamWrong.classList.add('hidden');
        dom.reportTitle.textContent = '学习掌握度报告';
        dom.reportSubtitle.textContent = '基于你当前的 500 题答题记录实时分析 7 大章节掌握情况。';
      }
      renderStats();
    }

    if (viewName !== 'stats') { clearTimeout(gradingTimer); FX.ThinkingOrb.stop(); dom.gradingBanner.classList.add('hidden'); }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ---------- Compute Statistics ---------- */
  function getCategoryStats(sourceIds = null) {
    const allowed = sourceIds ? new Set(sourceIds) : null;
    const map = {};
    CATEGORIES.forEach((c) => {
      map[c] = { name: c, total: 0, answered: 0, correct: 0 };
    });

    BANK.forEach((q) => {
      if (allowed && !allowed.has(q.id)) return;
      if (!map[q.category]) map[q.category] = { name: q.category, total: 0, answered: 0, correct: 0 };
      const st = map[q.category];
      st.total += 1;
      if (allowed) {
        const picked = session.examAnswers[q.id];
        if (picked) {
          st.answered += 1;
          if (picked === q.answer) st.correct += 1;
        }
      } else {
        const rec = state.answers[q.id];
        if (rec) {
          st.answered += 1;
          if (rec.correct) st.correct += 1;
        }
      }
    });

    return CATEGORIES.map((c) => {
      const s = map[c];
      const pct = s.total > 0 ? Math.round((s.correct / (allowed ? s.total : Math.max(1, s.answered))) * 100) : 0;
      const donePct = s.total > 0 ? Math.round((s.answered / s.total) * 100) : 0;
      return { ...s, accPct: s.answered > 0 ? Math.round((s.correct / s.answered) * 100) : 0, masteryPct: allowed ? pct : (s.answered > 0 ? Math.round((s.correct / s.answered) * 100) : 0), donePct };
    });
  }

  /* ---------- Render Home Dashboard ---------- */
  function renderHome() {
    const answeredKeys = Object.keys(state.answers);
    const totalAnswered = answeredKeys.length;
    const totalCorrect = answeredKeys.filter((k) => state.answers[k].correct).length;
    const pct = BANK.length > 0 ? Math.round((totalAnswered / BANK.length) * 100) : 0;
    const acc = totalAnswered > 0 ? `${Math.round((totalCorrect / totalAnswered) * 100)}%` : '--';
    const wrongLen = Object.keys(state.wrongCounts).length;
    const favLen = state.favorites.length;

    dom.homeProgressPct.textContent = `${pct}%`;
    dom.homeAnswered.textContent = String(totalAnswered);
    dom.homeAccuracy.textContent = acc;
    dom.homeWrongCount.textContent = String(wrongLen);
    dom.homeBestStreak.textContent = String(state.bestStreak || 0);

    const circumference = 2 * Math.PI * 50;
    dom.homeRingFill.style.strokeDashoffset = String(circumference * (1 - pct / 100));

    const nextNum = Math.min((state.seqIndex || 0) + 1, BANK.length);
    dom.heroStartLabel.textContent = totalAnswered > 0 ? `继续顺序刷题 · 第 ${nextNum} 题` : '开始顺序刷题';
    dom.modeStatSeq.textContent = `第 ${nextNum} 题`;
    dom.modeStatWrong.textContent = `${wrongLen} 题`;
    dom.modeStatFav.textContent = `${favLen} 题`;

    const singleDone = BANK.filter((q) => q.type === 'single' && state.answers[q.id]).length;
    const judgeDone = BANK.filter((q) => q.type === 'judge' && state.answers[q.id]).length;
    dom.modeStatSingle.textContent = `${singleDone} / 260`;
    dom.modeStatJudge.textContent = `${judgeDone} / 240`;

    const catStats = getCategoryStats();
    dom.homeChapterGrid.innerHTML = catStats.map((c) => `
      <button class="chapter-card" data-category="${escapeHtml(c.name)}" type="button">
        <div class="chapter-top">
          <span class="chapter-name">${escapeHtml(c.name)}</span>
          <span class="chapter-cnt tabular">${c.total} 题</span>
        </div>
        <div class="chapter-bar-track">
          <div class="chapter-bar-fill" style="transform: scaleX(${(c.donePct / 100).toFixed(3)})"></div>
        </div>
        <div class="chapter-foot tabular">
          <span>已做 ${c.answered} / ${c.total}</span>
          <span>${c.answered > 0 ? `正确率 ${c.accPct}%` : '未开始'}</span>
        </div>
      </button>
    `).join('');
  }

  /* ---------- Start Practice / Specialized Modes ---------- */
  function startSession(mode, opts = {}) {
    stopExamTimer();
    clearTimeout(autoNextTimer);
    lastExamResult = null;
    matrixFilter = 'all';
    syncFilterButtons();

    let ids = [];
    let label = '顺序刷题';
    let startIdx = 0;

    if (mode === 'sequential') {
      ids = BANK.map((q) => q.id);
      label = '顺序刷题';
      startIdx = Math.min(state.seqIndex || 0, Math.max(0, ids.length - 1));
    } else if (mode === 'random') {
      ids = shuffleArray(BANK.map((q) => q.id));
      label = '随机冲刺';
    } else if (mode === 'wrong') {
      ids = Object.keys(state.wrongCounts).map(Number).filter((id) => BY_ID.has(id)).sort((a, b) => a - b);
      if (!ids.length) {
        FX.Toast.show('错题本目前是空的，继续保持！', 'success');
        return;
      }
      label = '错题消灭';
    } else if (mode === 'bookmark') {
      ids = state.favorites.filter((id) => BY_ID.has(id));
      if (!ids.length) {
        FX.Toast.show('还没有收藏题目，答题时点击书签即可收藏。', 'info');
        return;
      }
      label = '我的收藏';
    } else if (mode === 'single') {
      ids = BANK.filter((q) => q.type === 'single').map((q) => q.id);
      label = '单选题专项';
    } else if (mode === 'judge') {
      ids = BANK.filter((q) => q.type === 'judge').map((q) => q.id);
      label = '判断题专项';
    } else if (mode === 'category') {
      const cat = opts.category;
      ids = BANK.filter((q) => q.category === cat).map((q) => q.id);
      if (!ids.length) return;
      label = cat;
    } else if (mode === 'single-jump') {
      ids = BANK.map((q) => q.id);
      label = '顺序刷题';
      startIdx = Math.max(0, ids.indexOf(opts.qid));
      mode = 'sequential';
    } else if (mode === 'exam-review') {
      ids = opts.ids || [];
      if (!ids.length) {
        FX.Toast.show('本次模考全对，没有错题！', 'success');
        return;
      }
      label = '模考错题复盘';
    }

    session = {
      mode,
      label,
      category: opts.category || null,
      ids,
      index: startIdx,
      examAnswers: opts.examAnswers || {}
    };

    if (opts.jumpId) {
      const fi = ids.indexOf(opts.jumpId);
      if (fi >= 0) session.index = fi;
    }

    updatePracticeChrome();
    switchView('practice');
  }

  /* ---------- Start Mock Exam ---------- */
  function startExam(count, minutes) {
    stopExamTimer();
    clearTimeout(autoNextTimer);
    lastExamResult = null;
    matrixFilter = 'all';
    syncFilterButtons();

    const pool = examScope === 'all' ? BANK : BANK.filter((q) => q.category === examScope);
    let selected = [];

    if (examScope === 'all') {
      // Proportional single / judge split (~52% single, ~48% judge)
      const singles = shuffleArray(pool.filter((q) => q.type === 'single'));
      const judges = shuffleArray(pool.filter((q) => q.type === 'judge'));
      const singleTarget = Math.min(singles.length, Math.round(count * 0.52));
      const judgeTarget = Math.min(judges.length, count - singleTarget);
      selected = [...singles.slice(0, singleTarget), ...judges.slice(0, judgeTarget)];
      // Top up if needed
      if (selected.length < count) {
        const used = new Set(selected.map((q) => q.id));
        const rest = shuffleArray(pool.filter((q) => !used.has(q.id)));
        selected.push(...rest.slice(0, count - selected.length));
      }
    } else {
      selected = shuffleArray(pool).slice(0, Math.min(count, pool.length));
    }

    // Order singles first, then judges (real exam structure)
    selected.sort((a, b) => (a.type === b.type ? a.id - b.id : (a.type === 'single' ? -1 : 1)));

    session = {
      mode: 'exam',
      label: examScope === 'all' ? `模拟考试 (${selected.length}题)` : `${examScope} 测验`,
      category: examScope === 'all' ? null : examScope,
      ids: selected.map((q) => q.id),
      index: 0,
      examAnswers: {}
    };

    examDurationSec = minutes * 60;
    examRemainingSec = examDurationSec;
    examStartedAt = Date.now();
    state.studyMode = false;
    dom.toggleStudyMode.checked = false;

    updatePracticeChrome();
    switchView('practice');
    FX.Toast.show(`模拟考试开始，限时 ${minutes} 分钟，交卷后自动评分`, 'info', 3000);

    dom.examTimer.textContent = formatTime(examRemainingSec);
    dom.examTimer.classList.remove('urgent');

    examTimerInterval = setInterval(() => {
      examRemainingSec -= 1;
      dom.examTimer.textContent = formatTime(examRemainingSec);
      if (examRemainingSec <= 120) {
        dom.examTimer.classList.add('urgent');
      }
      if (examRemainingSec <= 0) {
        stopExamTimer();
        FX.Toast.show('考试时间到，系统已自动交卷评分！', 'warn', 3200);
        submitExam();
      }
    }, 1000);
  }

  function stopExamTimer() {
    if (examTimerInterval) {
      clearInterval(examTimerInterval);
      examTimerInterval = null;
    }
  }

  function submitExam(originEvent = null) {
    if (session.mode !== 'exam') return;
    stopExamTimer();
    closeSheet();

    const ox = originEvent && originEvent.clientX ? originEvent.clientX : window.innerWidth / 2;
    const oy = originEvent && originEvent.clientY ? originEvent.clientY : window.innerHeight / 2;

    const total = session.ids.length;
    let correct = 0;
    const wrongIds = [];
    session.ids.forEach((qid) => {
      const q = BY_ID.get(qid);
      const picked = session.examAnswers[qid];
      if (picked && picked === q.answer) {
        correct += 1;
      } else {
        wrongIds.push(qid);
        // Merge mistakes into wrong bank for targeted review
        state.wrongCounts[qid] = (state.wrongCounts[qid] || 0) + 1;
      }
    });

    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    const elapsed = Math.max(1, Math.min(examDurationSec, Math.round((Date.now() - examStartedAt) / 1000)));
    const catSnapshot = getCategoryStats(session.ids);

    lastExamResult = {
      score,
      correct,
      total,
      elapsed,
      wrongIds,
      catSnapshot,
      examAnswers: { ...session.examAnswers }
    };

    state.examHistory.unshift({
      date: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
      count: total,
      score,
      correct,
      durationSec: elapsed,
      scope: examScope === 'all' ? '全部章节' : examScope
    });
    state.examHistory = state.examHistory.slice(0, 10);
    saveState();

    // Distortion wave ripple + brief Thinking Orb grading transition
    FX.Feedback.celebrate();
    FX.playDistortionWave(ox, oy, () => {
      switchView('stats');
      dom.reportTitle.textContent = '模拟考试成绩单';
      dom.reportSubtitle.textContent = `范围：${examScope === 'all' ? '全部章节' : examScope} · 错题已自动同步至错题本`;
      dom.examReceipt.classList.add('hidden');
      dom.gradingBanner.classList.remove('hidden');
      FX.ThinkingOrb.start(dom.thinkingOrbCanvas);

      clearTimeout(gradingTimer);
      gradingTimer = setTimeout(() => {
        FX.ThinkingOrb.stop();
        dom.gradingBanner.classList.add('hidden');
        dom.examReceipt.classList.remove('hidden');
        dom.receiptScore.textContent = String(score);
        dom.receiptDetails.textContent = `答对 ${correct} / ${total} 题 · 用时 ${formatTime(elapsed)}`;
        dom.receiptGrade.className = 'receipt-pill';
        if (score >= 85) {
          dom.receiptGrade.textContent = '优秀掌握';
        } else if (score >= 60) {
          dom.receiptGrade.textContent = '顺利通过';
          dom.receiptGrade.classList.add('mid');
        } else {
          dom.receiptGrade.textContent = '仍需巩固';
          dom.receiptGrade.classList.add('low');
        }
        dom.btnReviewExamWrong.classList.toggle('hidden', wrongIds.length === 0);
        dom.btnReviewExamWrong.textContent = `复盘本次错题 (${wrongIds.length})`;
        renderStats(catSnapshot);
      }, 680);
    });
  }

  /* ---------- Update Practice Chrome ---------- */
  function updatePracticeChrome() {
    const isExam = session.mode === 'exam';
    dom.practiceModeChip.textContent = session.label;
    dom.examTimer.classList.toggle('hidden', !isExam);
    dom.studyToggleWrap.classList.toggle('hidden', isExam);
    dom.practicePrefs.classList.toggle('hidden', isExam);
    dom.gooeyCombo.classList.toggle('hidden', isExam || state.streak < 2);
    dom.btnSubmitExam.classList.toggle('hidden', !isExam);
    dom.btnSidebarSubmit.classList.toggle('hidden', !isExam);
    dom.btnSheetSubmit.classList.toggle('hidden', !isExam);
    dom.btnSidebarShuffle.classList.toggle('hidden', isExam);
    dom.btnSheetShuffle.classList.toggle('hidden', isExam);
    dom.toggleStudyMode.checked = !!state.studyMode;
    dom.prefAutoNext.checked = !!state.prefs.autoNext;
    dom.prefAutoRemoveWrong.checked = !!state.prefs.autoRemoveWrong;
    dom.questionBeamWrap.classList.toggle('beam-active', isExam);
  }

  /* ---------- Spring Card Swipe Physics ---------- */
  const cardSpring = new FX.SpringValue(0, (x) => {
    dom.questionCard.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) rotate(${(x * 0.012).toFixed(2)}deg)`;
  });

  function renderQuestion({ instant = false, direction = 0 } = {}) {
    if (!session.ids.length) return;
    session.index = Math.max(0, Math.min(session.index, session.ids.length - 1));
    const qid = session.ids[session.index];
    const q = BY_ID.get(qid);
    if (!q) return;

    if (session.mode === 'sequential') {
      state.seqIndex = session.index;
      saveState();
    }

    const isExam = session.mode === 'exam';
    const record = isExam ? null : state.answers[qid];
    const examPick = isExam ? session.examAnswers[qid] : null;
    const isFav = state.favorites.includes(qid);
    const isFlag = state.flagged.includes(qid);

    // Optional subtle blur crossfade only for pointer/swipe navigation (never keyboard)
    if (!instant && !FX.isReducedMotion()) {
      dom.cardBody.classList.add('swapping');
      setTimeout(() => dom.cardBody.classList.remove('swapping'), 120);
    } else {
      dom.cardBody.classList.remove('swapping');
    }

    // Counters & GPU scaleX progress bar
    const total = session.ids.length;
    const pos = session.index + 1;
    dom.questionCounter.textContent = `${pos} / ${total}`;
    dom.sheetTriggerLabel.textContent = `${pos}/${total}`;
    const progress = total > 0 ? pos / total : 0;
    dom.progressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
    dom.progressAria.setAttribute('aria-valuenow', String(Math.round(progress * 100)));

    // Header badges
    dom.qTypeBadge.textContent = q.type === 'single' ? '单选题' : '判断题';
    dom.qCatBadge.textContent = q.category;
    dom.qIdBadge.textContent = `#${q.id}`;
    dom.btnFav.classList.toggle('active-fav', isFav);
    dom.btnFav.setAttribute('aria-pressed', String(isFav));
    dom.btnFlag.classList.toggle('active-flag', isFlag);
    dom.btnFlag.setAttribute('aria-pressed', String(isFlag));

    // Stem
    dom.questionStem.textContent = q.question;

    // Combo badge
    if (!isExam && state.streak >= 2) {
      dom.gooeyCombo.classList.remove('hidden');
      dom.comboText.textContent = `连对 ${state.streak}`;
    } else {
      dom.gooeyCombo.classList.add('hidden');
    }

    // Determine whether answer should be revealed
    const reveal = !isExam && (state.studyMode || !!record);

    // Options
    const okSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const badSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

    dom.optionsList.innerHTML = q.options.map((opt) => {
      const cls = ['option-btn'];
      let stateIcon = '';
      if (isExam) {
        if (examPick === opt.key) cls.push('selected');
      } else if (reveal) {
        cls.push('locked');
        if (opt.key === q.answer) {
          cls.push('correct');
          stateIcon = okSvg;
        } else if (record && record.choice === opt.key) {
          cls.push('wrong');
          stateIcon = badSvg;
        } else {
          cls.push('dimmed');
        }
      }
      return `
        <button class="${cls.join(' ')}" type="button" role="radio"
                aria-checked="${(isExam ? examPick === opt.key : (record && record.choice === opt.key)) ? 'true' : 'false'}"
                data-opt="${escapeHtml(opt.key)}">
          <span class="option-key">${escapeHtml(opt.key)}</span>
          <span class="option-text">${escapeHtml(opt.text)}</span>
          <span class="option-state-icon" aria-hidden="true">${stateIcon}</span>
        </button>
      `;
    }).join('');

    // Answer panel
    if (reveal) {
      dom.answerPanel.classList.remove('hidden', 'verdict-ok', 'verdict-bad', 'verdict-study');
      if (state.studyMode && !record) {
        dom.answerPanel.classList.add('verdict-study');
        dom.answerVerdict.textContent = '背题模式 · 参考答案';
      } else if (record && record.correct) {
        dom.answerPanel.classList.add('verdict-ok');
        dom.answerVerdict.textContent = '回答正确';
      } else {
        dom.answerPanel.classList.add('verdict-bad');
        dom.answerVerdict.textContent = record ? `回答错误（你选了 ${record.choice}）` : '参考答案';
      }
      const answerLabel = q.type === 'judge' ? q.answerText : q.answer;
      dom.answerKeyPill.textContent = `正确答案：${answerLabel}`;
      dom.answerDetail.textContent = q.type === 'judge'
        ? `本题判断结果为「${q.answerText}」。`
        : `正确选项为 ${q.answer}：${q.answerText}`;

      const wCount = state.wrongCounts[qid] || 0;
      dom.wrongRepeatBadge.classList.toggle('hidden', wCount === 0);
      dom.wrongRepeatBadge.textContent = `累计答错 ${wCount} 次`;
      dom.btnRelatedTopic.textContent = `练习「${q.category}」模块 →`;
    } else {
      dom.answerPanel.classList.add('hidden');
    }

    // Prev/Next button states
    dom.btnPrev.disabled = session.index <= 0;
    if (isExam && session.index >= total - 1) {
      dom.btnNext.innerHTML = `<span>检查交卷</span>`;
    } else {
      dom.btnNext.disabled = !isExam && session.index >= total - 1;
      dom.btnNext.innerHTML = `<span>下一题</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>`;
    }

    // Card entrance from direction (skipped on keyboard/instant)
    if (instant || FX.isReducedMotion()) {
      cardSpring.set(0);
    } else if (direction !== 0) {
      cardSpring.set(direction > 0 ? 48 : -48);
      cardSpring.to(0, { response: 0.3, damping: 1.0 });
    } else {
      cardSpring.set(0);
    }

    highlightCurrentMatrixCell();
  }

  /* ---------- Answer Selection ---------- */
  function selectOption(optKey, { fromKeyboard = false } = {}) {
    if (!session.ids.length) return;
    clearTimeout(autoNextTimer);

    const qid = session.ids[session.index];
    const q = BY_ID.get(qid);
    if (!q || !q.options.some((o) => o.key === optKey)) return;

    if (session.mode === 'exam') {
      session.examAnswers[qid] = optKey;
      FX.Feedback.tap();
      renderQuestion({ instant: true });
      updateMatrixCell(qid);
      if (session.index < session.ids.length - 1) {
        autoNextTimer = setTimeout(() => goNext({ instant: fromKeyboard }), fromKeyboard ? 80 : 180);
      }
      return;
    }

    if (state.studyMode) return;

    const isCorrect = optKey === q.answer;
    state.answers[qid] = { choice: optKey, correct: isCorrect, ts: Date.now() };

    if (isCorrect) {
      state.streak = (state.streak || 0) + 1;
      if (state.streak > (state.bestStreak || 0)) state.bestStreak = state.streak;

      // Gooey combo pulse on streaks
      if (state.streak >= 2) {
        dom.gooeyCombo.classList.remove('pulse');
        void dom.gooeyCombo.offsetWidth;
        dom.gooeyCombo.classList.add('pulse');
      }

      if (state.streak === 5 || state.streak === 10 || state.streak === 20 || state.streak % 25 === 0) {
        FX.Feedback.milestone();
        FX.Toast.show(`连对 ${state.streak} 题！手感火热`, 'success', 2000);
      } else {
        FX.Feedback.correct(state.streak);
      }

      if (state.prefs.autoRemoveWrong && state.wrongCounts[qid] && session.mode === 'wrong') {
        delete state.wrongCounts[qid];
        FX.Toast.show('已掌握，该题已从错题本移出', 'success', 1800);
      }
    } else {
      state.streak = 0;
      state.wrongCounts[qid] = (state.wrongCounts[qid] || 0) + 1;
      FX.Feedback.wrong();
    }

    saveState();
    renderQuestion({ instant: true });
    updateMatrixCell(qid);

    if (isCorrect && state.prefs.autoNext && session.index < session.ids.length - 1) {
      autoNextTimer = setTimeout(() => goNext({ instant: fromKeyboard }), fromKeyboard ? 280 : 420);
    }
  }

  function goPrev({ instant = false } = {}) {
    clearTimeout(autoNextTimer);
    if (session.index <= 0) return;
    session.index -= 1;
    renderQuestion({ instant, direction: -1 });
  }

  function goNext({ instant = false } = {}) {
    clearTimeout(autoNextTimer);
    if (session.index >= session.ids.length - 1) {
      if (session.mode === 'exam') {
        submitExam();
      }
      return;
    }
    session.index += 1;
    renderQuestion({ instant, direction: 1 });
  }

  function toggleFav() {
    const qid = session.ids[session.index];
    if (!qid) return;
    const idx = state.favorites.indexOf(qid);
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      FX.Toast.show('已取消收藏', 'info', 1400);
    } else {
      state.favorites.push(qid);
      FX.Toast.show('已加入收藏夹', 'success', 1400);
    }
    FX.Feedback.tap();
    saveState();
    renderQuestion({ instant: true });
  }

  function toggleFlag() {
    const qid = session.ids[session.index];
    if (!qid) return;
    const idx = state.flagged.indexOf(qid);
    if (idx >= 0) {
      state.flagged.splice(idx, 1);
    } else {
      state.flagged.push(qid);
    }
    FX.Feedback.tap();
    saveState();
    renderQuestion({ instant: true });
    updateMatrixCell(qid);
  }

  /* ---------- Answer Matrix (Desktop Sidebar + Mobile Bottom Sheet) ---------- */
  function getMatrixCellClass(qid, idx) {
    const cls = ['matrix-cell'];
    if (idx === session.index) cls.push('current');
    if (session.mode === 'exam') {
      if (session.examAnswers[qid]) cls.push('is-answered');
    } else {
      const rec = state.answers[qid];
      if (rec) cls.push(rec.correct ? 'is-correct' : 'is-wrong');
    }
    if (state.flagged.includes(qid)) cls.push('is-flagged');
    return cls.join(' ');
  }

  function matchesMatrixFilter(qid) {
    if (matrixFilter === 'all') return true;
    if (matrixFilter === 'flagged') return state.flagged.includes(qid);
    if (matrixFilter === 'wrong') return !!state.wrongCounts[qid] || (state.answers[qid] && !state.answers[qid].correct);
    if (matrixFilter === 'unanswered') {
      return session.mode === 'exam' ? !session.examAnswers[qid] : !state.answers[qid];
    }
    return true;
  }

  function buildMatrixHtml() {
    const rows = [];
    session.ids.forEach((qid, idx) => {
      if (!matchesMatrixFilter(qid)) return;
      rows.push(`<button class="${getMatrixCellClass(qid, idx)}" data-idx="${idx}" data-qid="${qid}" type="button">${idx + 1}</button>`);
    });
    return rows.length
      ? rows.join('')
      : `<div class="empty-hint" style="grid-column: 1 / -1; text-align:center; padding: 18px 0;">当前筛选下暂无题目</div>`;
  }

  function renderMatrix() {
    const answered = session.mode === 'exam'
      ? Object.keys(session.examAnswers).length
      : session.ids.filter((id) => !!state.answers[id]).length;
    const summaryText = `${answered} / ${session.ids.length}`;
    dom.sidebarSummary.textContent = summaryText;
    dom.sheetSummary.textContent = summaryText;

    const html = buildMatrixHtml();
    dom.desktopMatrixGrid.innerHTML = html;
    dom.mobileMatrixGrid.innerHTML = html;
  }

  function updateMatrixCell(qid) {
    const answered = session.mode === 'exam'
      ? Object.keys(session.examAnswers).length
      : session.ids.filter((id) => !!state.answers[id]).length;
    const summaryText = `${answered} / ${session.ids.length}`;
    dom.sidebarSummary.textContent = summaryText;
    dom.sheetSummary.textContent = summaryText;

    const idx = session.ids.indexOf(qid);
    if (idx < 0) return;
    document.querySelectorAll(`.matrix-cell[data-qid="${qid}"]`).forEach((el) => {
      el.className = getMatrixCellClass(qid, idx);
    });
  }

  function highlightCurrentMatrixCell() {
    document.querySelectorAll('.matrix-cell.current').forEach((el) => el.classList.remove('current'));
    document.querySelectorAll(`.matrix-cell[data-idx="${session.index}"]`).forEach((el) => {
      el.classList.add('current');
      el.scrollIntoView({ block: 'nearest' });
    });
  }

  function syncFilterButtons() {
    document.querySelectorAll('.mini-filter').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === matrixFilter);
    });
  }

  /* ---------- Draggable iOS Bottom Sheet (Interruptible + Velocity Aware) ---------- */
  let sheetOpen = false;
  let sheetOffset = 0;
  let sheetDragging = false;
  let sheetStartY = 0;
  let sheetHistory = [];

  function openSheet() {
    sheetOpen = true;
    renderMatrix();
    dom.sheetBackdrop.classList.add('open');
    dom.answerSheet.classList.remove('dragging');
    dom.answerSheet.style.transform = '';
    dom.sheetBackdrop.style.opacity = '';
    dom.answerSheet.classList.add('open');
    highlightCurrentMatrixCell();
  }

  function closeSheet() {
    sheetOpen = false;
    dom.sheetBackdrop.classList.remove('open');
    dom.answerSheet.classList.remove('open', 'dragging');
    dom.answerSheet.style.transform = '';
    dom.sheetBackdrop.style.opacity = '';
  }

  function bindSheetGesture() {
    const zone = dom.sheetHandleZone;
    const sheet = dom.answerSheet;
    const backdrop = dom.sheetBackdrop;

    zone.addEventListener('pointerdown', (e) => {
      if (!sheetOpen) return;
      sheetDragging = true;
      sheetStartY = e.clientY;
      sheetOffset = 0;
      sheetHistory = [{ y: e.clientY, t: performance.now() }];
      sheet.classList.add('dragging');
      backdrop.style.transition = 'none';
      zone.setPointerCapture(e.pointerId);
    });

    zone.addEventListener('pointermove', (e) => {
      if (!sheetDragging) return;
      const dy = e.clientY - sheetStartY;
      const h = sheet.offsetHeight || 420;
      // Rubber-band upward past top; 1:1 downward
      sheetOffset = dy < 0 ? FX.rubberband(dy, h, 0.35) : dy;
      sheet.style.transform = `translate3d(0, ${sheetOffset}px, 0)`;
      const progress = Math.max(0, Math.min(1, 1 - sheetOffset / h));
      backdrop.style.opacity = String(progress);

      const now = performance.now();
      sheetHistory.push({ y: e.clientY, t: now });
      if (sheetHistory.length > 6) sheetHistory.shift();
    });

    function endDrag() {
      if (!sheetDragging) return;
      sheetDragging = false;
      sheet.classList.remove('dragging');
      backdrop.style.transition = '';

      const h = sheet.offsetHeight || 420;
      let vy = 0;
      if (sheetHistory.length >= 2) {
        const first = sheetHistory[0];
        const last = sheetHistory[sheetHistory.length - 1];
        const dt = Math.max(1, last.t - first.t) / 1000;
        vy = (last.y - first.y) / dt; // px/s
      }

      if (sheetOffset > h * 0.34 || vy > 480) {
        closeSheet();
      } else {
        sheet.style.transform = '';
        backdrop.style.opacity = '';
      }
    }

    zone.addEventListener('pointerup', endDrag);
    zone.addEventListener('pointercancel', endDrag);
  }

  /* ---------- Horizontal 1:1 Swipe Gesture for Question Card ---------- */
  function bindCardSwipe() {
    const viewport = dom.deckViewport;
    let activePointerId = null;
    let startX = 0;
    let startY = 0;
    let committed = false;
    let aborted = false;
    let history = [];

    viewport.addEventListener('pointerdown', (e) => {
      // Allow text selection or button clicks cleanly; multi-touch protection
      if (activePointerId !== null) return;
      if (e.target.closest('button, a, input, label, .answer-detail')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      committed = false;
      aborted = false;
      history = [{ x: e.clientX, t: performance.now() }];
    });

    viewport.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointerId || aborted) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!committed) {
        if (Math.hypot(dx, dy) < 10) return; // 10px hysteresis
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          aborted = true; // vertical scroll wins
          return;
        }
        committed = true;
        viewport.setPointerCapture(e.pointerId);
        cardSpring.stop();
      }

      const w = viewport.offsetWidth || 360;
      const atFirst = session.index <= 0 && dx > 0;
      const atLast = session.index >= session.ids.length - 1 && dx < 0;
      const mapped = (atFirst || atLast) ? FX.rubberband(dx, w, 0.55) : dx;
      cardSpring.value = mapped;
      dom.questionCard.style.transform = `translate3d(${mapped.toFixed(2)}px, 0, 0) rotate(${(mapped * 0.012).toFixed(2)}deg)`;

      history.push({ x: e.clientX, t: performance.now() });
      if (history.length > 6) history.shift();
    });

    function release(e) {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;
      if (!committed) return;

      const w = viewport.offsetWidth || 360;
      let vx = 0;
      if (history.length >= 2) {
        const a = history[0];
        const b = history[history.length - 1];
        vx = (b.x - a.x) / (Math.max(1, b.t - a.t) / 1000);
      }

      const currentX = cardSpring.value;
      const projected = currentX + FX.projectMomentum(vx, 0.996);

      if ((projected < -w * 0.3 || vx < -520) && session.index < session.ids.length - 1) {
        session.index += 1;
        renderQuestion({ direction: 1 });
      } else if ((projected > w * 0.3 || vx > 520) && session.index > 0) {
        session.index -= 1;
        renderQuestion({ direction: -1 });
      } else {
        cardSpring.to(0, { velocity: vx, response: 0.34, damping: 0.85 });
      }
    }

    viewport.addEventListener('pointerup', release);
    viewport.addEventListener('pointercancel', release);
  }

  /* ---------- Spotlight Hover on Desktop Card ---------- */
  function bindCardSpotlight() {
    const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (!dom.cardSpotlight) return;
    let rafPending = false;
    let lastE = null;
    dom.questionCard.addEventListener('pointermove', (e) => {
      if (!fineHover.matches) return;
      lastE = e;
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        if (!lastE) return;
        const r = dom.questionCard.getBoundingClientRect();
        const x = lastE.clientX - r.left;
        const y = lastE.clientY - r.top;
        dom.cardSpotlight.style.background = `radial-gradient(380px circle at ${x}px ${y}px, var(--spotlight-color), transparent 60%)`;
      });
    });
  }

  /* ---------- Exam Setup View ---------- */
  function renderExamSetup() {
    const scopeButtons = [`<button class="scope-chip ${examScope === 'all' ? 'active' : ''}" data-scope="all" type="button">全部章节 (${BANK.length})</button>`];
    CATEGORIES.forEach((c) => {
      const cnt = BANK.filter((q) => q.category === c).length;
      scopeButtons.push(`<button class="scope-chip ${examScope === c ? 'active' : ''}" data-scope="${escapeHtml(c)}" type="button">${escapeHtml(c)} (${cnt})</button>`);
    });
    dom.examScopeChips.innerHTML = scopeButtons.join('');

    if (!state.examHistory.length) {
      dom.examHistoryList.innerHTML = `<p class="empty-hint">暂无模考记录，完成首次模拟考试后将在此展示。</p>`;
      return;
    }
    dom.examHistoryList.innerHTML = state.examHistory.map((h) => `
      <div class="history-row">
        <span><strong>${escapeHtml(h.scope)}</strong> · ${h.count} 题 · ${escapeHtml(h.date)}</span>
        <span class="tabular ${h.score >= 85 ? 'text-success' : (h.score >= 60 ? 'text-warning' : 'text-danger')}" style="font-weight:700">${h.score} 分 (${h.correct}/${h.count})</span>
      </div>
    `).join('');
  }

  /* ---------- Stats & Radar Report View ---------- */
  function renderStats(overrideStats = null) {
    const stats = overrideStats || getCategoryStats();
    const radarItems = stats.map((s) => ({
      label: s.name,
      pct: overrideStats ? s.masteryPct : s.accPct
    }));
    FX.drawRadarChart(dom.radarCanvas, radarItems);

    dom.statsChapterBars.innerHTML = stats.map((s) => {
      const val = overrideStats ? s.masteryPct : s.accPct;
      const barColor = val >= 80 ? 'var(--success)' : (val >= 60 ? 'var(--accent)' : 'var(--danger)');
      return `
        <button class="cbar-row" data-category="${escapeHtml(s.name)}" type="button">
          <div class="cbar-head">
            <span>${escapeHtml(s.name)}</span>
            <span class="tabular">${overrideStats ? `掌握 ${val}%` : (s.answered > 0 ? `正确率 ${val}%` : '暂无作答')}</span>
          </div>
          <div class="cbar-track">
            <div class="cbar-fill" style="transform: scaleX(${(val / 100).toFixed(3)}); background: ${s.answered > 0 || overrideStats ? barColor : 'var(--border-strong)'}"></div>
          </div>
          <div class="cbar-sub tabular">已答 ${s.answered} / ${s.total} 题 · 答对 ${s.correct} 题</div>
        </button>
      `;
    }).join('');
  }

  /* ---------- Search Modal ---------- */
  function openSearch() {
    dom.searchModal.classList.add('open');
    setTimeout(() => dom.searchInput.focus(), 40);
    runSearch(dom.searchInput.value);
  }
  function closeSearch() {
    dom.searchModal.classList.remove('open');
    dom.searchInput.blur();
  }
  function runSearch(raw) {
    const q = (raw || '').trim();
    if (!q) {
      dom.searchResults.innerHTML = `<p class="empty-hint">例如搜索「恩格尔」「撇脂」「渠道冲突」或直接输入「128」跳转。</p>`;
      return;
    }

    let matches = [];
    if (/^\d+$/.test(q)) {
      const num = parseInt(q, 10);
      const exact = BY_ID.get(num);
      if (exact) matches.push(exact);
      matches.push(...BANK.filter((item) => item.id !== num && String(item.id).startsWith(q)).slice(0, 14));
    } else {
      const lower = q.toLowerCase();
      matches = BANK.filter((item) =>
        item.question.toLowerCase().includes(lower) ||
        item.category.toLowerCase().includes(lower) ||
        item.answerText.toLowerCase().includes(lower) ||
        item.options.some((o) => o.text.toLowerCase().includes(lower))
      ).slice(0, 30);
    }

    if (!matches.length) {
      dom.searchResults.innerHTML = `<p class="empty-hint">未找到与「${escapeHtml(q)}」相关的题目。</p>`;
      return;
    }

    const escQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(${escQ})`, 'gi');
    dom.searchResults.innerHTML = matches.map((item) => {
      const stem = escapeHtml(item.question).replace(re, '<mark>$1</mark>');
      return `
        <button class="search-item" data-jump-id="${item.id}" type="button">
          <span class="search-item-meta tabular">#${item.id} · ${item.type === 'single' ? '单选' : '判断'} · ${escapeHtml(item.category)}</span>
          <span class="search-item-stem">${stem}</span>
        </button>
      `;
    }).join('');
  }

  /* ---------- Hold-to-Reset Asymmetric Button ---------- */
  function bindHoldReset() {
    const btn = dom.btnHoldReset;
    let holdTimer = null;

    function cancel() {
      btn.classList.remove('holding');
      clearTimeout(holdTimer);
      holdTimer = null;
    }

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      btn.classList.add('holding');
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        holdTimer = null;
        btn.classList.remove('holding');
        state = defaultState();
        saveState();
        session.ids = BANK.map((q) => q.id);
        session.index = 0;
        session.mode = 'sequential';
        session.label = '顺序刷题';
        FX.Feedback.wrong();
        renderHome();
        FX.Toast.show('已清空全部刷题进度与错题记录', 'warn', 2800);
      }, 1500);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, cancel));
  }

  /* ---------- Export / Import JSON Progress ---------- */
  function exportProgress() {
    const payload = { version: 1, exportedAt: new Date().toISOString(), state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marketing-500-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    FX.Toast.show('进度备份 JSON 已下载', 'success');
  }

  function importProgress(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = parsed.state || parsed;
        if (!incoming || typeof incoming !== 'object' || !incoming.answers) {
          throw new Error('格式无效');
        }
        state = {
          ...defaultState(),
          ...incoming,
          prefs: { ...defaultState().prefs, ...(incoming.prefs || {}) },
          favorites: Array.isArray(incoming.favorites) ? incoming.favorites : [],
          flagged: Array.isArray(incoming.flagged) ? incoming.flagged : [],
          examHistory: Array.isArray(incoming.examHistory) ? incoming.examHistory : []
        };
        saveState();
        renderHome();
        FX.Toast.show('进度备份导入成功！', 'success');
      } catch (_) {
        FX.Toast.show('导入失败：请选择有效的 JSON 备份文件', 'error');
      }
      dom.importFileInput.value = '';
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- Event Wiring ---------- */
  function wireEvents() {
    // Header nav
    dom.btnHome.addEventListener('click', () => { FX.Feedback.tap(); switchView('home'); });
    dom.segBtns.forEach((b) => b.addEventListener('click', () => {
      FX.Feedback.tap();
      switchView(b.dataset.nav);
    }));
    dom.tabItems.forEach((t) => t.addEventListener('click', () => {
      FX.Feedback.tap();
      switchView(t.dataset.nav);
    }));

    dom.btnSearch.addEventListener('click', () => { FX.Feedback.tap(); openSearch(); });
    dom.btnSound.addEventListener('click', () => {
      FX.Feedback.setEnabled(!FX.Feedback.isEnabled());
      syncSoundIcons();
      if (FX.Feedback.isEnabled()) FX.Feedback.tap();
    });
    dom.btnTheme.addEventListener('click', toggleTheme);
    dom.btnShortcuts.addEventListener('click', () => {
      FX.Feedback.tap();
      dom.shortcutsModal.classList.add('open');
    });

    // Home actions
    dom.btnHeroStart.addEventListener('click', () => { FX.Feedback.tap(); startSession('sequential'); });
    dom.btnHeroExam.addEventListener('click', () => { FX.Feedback.tap(); switchView('exam'); });
    document.querySelectorAll('[data-start-mode]').forEach((card) => {
      card.addEventListener('click', () => {
        FX.Feedback.tap();
        startSession(card.dataset.startMode);
      });
    });
    dom.homeChapterGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.chapter-card');
      if (!card) return;
      FX.Feedback.tap();
      startSession('category', { category: card.dataset.category });
    });

    dom.btnExportData.addEventListener('click', exportProgress);
    dom.btnImportData.addEventListener('click', () => dom.importFileInput.click());
    dom.importFileInput.addEventListener('change', (e) => importProgress(e.target.files[0]));
    bindHoldReset();

    // Practice controls
    dom.practiceModeChip.addEventListener('click', () => { FX.Feedback.tap(); switchView('home'); });
    dom.toggleStudyMode.addEventListener('change', (e) => {
      state.studyMode = !!e.target.checked;
      saveState();
      renderQuestion({ instant: true });
      FX.Toast.show(state.studyMode ? '已开启背题模式（直显答案）' : '已切回刷题模式', 'info', 1600);
    });
    dom.prefAutoNext.addEventListener('change', (e) => { state.prefs.autoNext = !!e.target.checked; saveState(); });
    dom.prefAutoRemoveWrong.addEventListener('change', (e) => { state.prefs.autoRemoveWrong = !!e.target.checked; saveState(); });

    dom.optionsList.addEventListener('click', (e) => {
      const btn = e.target.closest('.option-btn');
      if (!btn) return;
      selectOption(btn.dataset.opt, { fromKeyboard: false });
    });

    dom.btnFlag.addEventListener('click', toggleFlag);
    dom.btnFav.addEventListener('click', toggleFav);
    dom.btnRelatedTopic.addEventListener('click', () => {
      const q = BY_ID.get(session.ids[session.index]);
      if (q) startSession('category', { category: q.category });
    });
    dom.btnPrev.addEventListener('click', () => { FX.Feedback.tap(); goPrev(); });
    dom.btnNext.addEventListener('click', () => { FX.Feedback.tap(); goNext(); });
    dom.btnSubmitExam.addEventListener('click', (e) => submitExam(e));
    dom.btnSidebarSubmit.addEventListener('click', (e) => submitExam(e));
    dom.btnSheetSubmit.addEventListener('click', (e) => submitExam(e));

    const doShuffle = () => {
      session.ids = shuffleArray(session.ids);
      session.index = 0;
      renderQuestion({ direction: 1 });
      renderMatrix();
      FX.Toast.show('已重新随机排序当前题组', 'info', 1500);
    };
    dom.btnSidebarShuffle.addEventListener('click', doShuffle);
    dom.btnSheetShuffle.addEventListener('click', () => { doShuffle(); closeSheet(); });

    // Matrix filter & cell clicks
    document.querySelectorAll('.matrix-filter-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        const btn = e.target.closest('.mini-filter');
        if (!btn) return;
        matrixFilter = btn.dataset.filter;
        syncFilterButtons();
        renderMatrix();
      });
    });

    const onMatrixClick = (e) => {
      const cell = e.target.closest('.matrix-cell');
      if (!cell) return;
      clearTimeout(autoNextTimer);
      session.index = Number(cell.dataset.idx);
      renderQuestion({ instant: true });
      if (sheetOpen) closeSheet();
    };
    dom.desktopMatrixGrid.addEventListener('click', onMatrixClick);
    dom.mobileMatrixGrid.addEventListener('click', onMatrixClick);

    // Bottom sheet controls
    dom.btnOpenSheet.addEventListener('click', () => { FX.Feedback.tap(); openSheet(); });
    dom.btnCloseSheet.addEventListener('click', closeSheet);
    dom.sheetBackdrop.addEventListener('click', closeSheet);

    // Exam setup controls
    document.querySelectorAll('[data-exam-count]').forEach((card) => {
      card.addEventListener('click', () => {
        FX.Feedback.tap();
        startExam(Number(card.dataset.examCount), Number(card.dataset.examMins));
      });
    });
    dom.examScopeChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.scope-chip');
      if (!chip) return;
      examScope = chip.dataset.scope;
      renderExamSetup();
    });

    // Stats controls
    dom.btnReportAction.addEventListener('click', () => { FX.Feedback.tap(); startSession('sequential'); });
    dom.btnReviewExamWrong.addEventListener('click', () => {
      if (lastExamResult && lastExamResult.wrongIds.length) {
        startSession('exam-review', { ids: lastExamResult.wrongIds });
      }
    });
    dom.statsChapterBars.addEventListener('click', (e) => {
      const row = e.target.closest('.cbar-row');
      if (!row) return;
      startSession('category', { category: row.dataset.category });
    });

    // Modals
    dom.btnCloseSearch.addEventListener('click', closeSearch);
    dom.searchModal.addEventListener('click', (e) => {
      if (e.target === dom.searchModal) closeSearch();
    });
    dom.searchInput.addEventListener('input', (e) => runSearch(e.target.value));
    dom.searchResults.addEventListener('click', (e) => {
      const item = e.target.closest('.search-item');
      if (!item) return;
      const qid = Number(item.dataset.jumpId);
      closeSearch();
      startSession('single-jump', { qid });
    });

    dom.btnCloseShortcuts.addEventListener('click', () => dom.shortcutsModal.classList.remove('open'));
    dom.shortcutsModal.addEventListener('click', (e) => {
      if (e.target === dom.shortcutsModal) dom.shortcutsModal.classList.remove('open');
    });

    // Keyboard shortcuts — STRICT ZERO ANIMATION per design-eng rules
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (e.key === 'Escape') {
        if (dom.searchModal.classList.contains('open')) closeSearch();
        else if (dom.shortcutsModal.classList.contains('open')) dom.shortcutsModal.classList.remove('open');
        else if (sheetOpen) closeSheet();
        return;
      }

      if (inInput) return;

      if (e.key === 's' || e.key === 'S' || (e.key === '/' && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        openSearch();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        dom.shortcutsModal.classList.toggle('open');
        return;
      }

      if (currentView !== 'practice') return;

      if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev({ instant: true }); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goNext({ instant: true }); }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFav(); }
      else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleFlag(); }
      else if ((e.key === 't' || e.key === 'T') && session.mode !== 'exam') {
        e.preventDefault();
        state.studyMode = !state.studyMode;
        dom.toggleStudyMode.checked = state.studyMode;
        saveState();
        renderQuestion({ instant: true });
      } else {
        const keyMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', 'a': 'A', 'b': 'B', 'c': 'C', 'd': 'D', 'A': 'A', 'B': 'B', 'C': 'C', 'D': 'D' };
        const mapped = keyMap[e.key];
        if (mapped) {
          e.preventDefault();
          selectOption(mapped, { fromKeyboard: true });
        }
      }
    });

    bindCardSwipe();
    bindSheetGesture();
    bindCardSpotlight();
  }

  /* ---------- Bootstrap ---------- */
  function init() {
    if (!BANK.length) {
      dom.questionStem.textContent = '题库数据加载失败，请确认 data/questions.js 文件完整。';
      return;
    }
    syncThemeIcons();
    syncSoundIcons();
    FX.initTooltips();
    FX.initLiquidMetalBadge(document.querySelector('.metal-badge-canvas'));
    updateSegIndicator('home');
    wireEvents();
    renderHome();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
