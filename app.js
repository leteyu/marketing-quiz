/* ==========================================================================
   app.js v7 — 市场营销 500 题 移动优先原生 App-Shell 状态机、物理弹簧抽屉、独立错题本、
               原理图解双向联动、防重复 CSPRNG 乱序与全链路无障碍焦点管理
   Zero dependencies · Interruptible · Keyboard-Instant · Mobile-Native
   ========================================================================== */
(function () {
  'use strict';

  const BANK = Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : [];
  const BY_ID = new Map(BANK.map((q) => [q.id, q]));
  const CATEGORIES = ['产品与品牌', '促销与传播', '分销渠道', '定价策略', '环境与调研', 'STP战略', '营销基础'];
  const STORAGE_KEY = 'mkt500_state_v1';
  const DISPLAY_KEYS = ['A', 'B', 'C', 'D'];
  const MK_PAGE_SIZE = 40;
  const MIN_VALID_TS = Date.UTC(2020, 0, 1);
  const FX = window.QuizFX;

  const LAB_LINK_MAP = {
    230: { id: 'fig-channel-plate', label: '查看渠道效率机械图解' },
    332: { id: 'fig-channel-plate', label: '查看渠道效率机械图解' },
    13:  { id: 'fig-channel-plate', label: '查看渠道效率机械图解' },
    25:  { id: 'fig-channel-plate', label: '查看渠道效率机械图解' },
    94:  { id: 'fig-channel-plate', label: '查看渠道效率机械图解' },
    202: { id: 'fig-channel-plate', label: '查看渠道效率机械图解' },
    242: { id: 'fig-be-plate', label: '查看盈亏平衡测算台' },
    396: { id: 'fig-be-plate', label: '查看盈亏平衡测算台' },
    199: { id: 'fig-be-plate', label: '查看盈亏平衡测算台' },
    33:  { id: 'fig-be-plate', label: '查看盈亏平衡测算台' },
    140: { id: 'fig-be-plate', label: '查看盈亏平衡测算台' },
    88:  { id: 'fig-be-plate', label: '查看盈亏平衡测算台' },
    6:   { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    62:  { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    105: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    218: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    253: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    358: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    150: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    211: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    194: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' },
    260: { id: 'fig-plc-plate', label: '查看 PLC S型仿形仪' }
  };

  /* ---------- Utilities ---------- */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeInt(v, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }

  function formatBadgeCount(n) {
    const val = safeInt(n, 0, 0, 99999);
    return val > 99 ? '99+' : String(val);
  }

  function formatTime(sec) {
    const s = safeInt(sec, 0, 0, 359999);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function formatRelativeTime(ts) {
    const num = Number(ts);
    if (!Number.isFinite(num) || num < MIN_VALID_TS) return '历史记录';
    const diffSec = Math.round((num - Date.now()) / 1000);
    const absSec = Math.abs(diffSec);
    if (absSec < 45) return '刚刚';
    try {
      if (typeof Intl !== 'undefined' && Intl.RelativeTimeFormat) {
        const rtf = new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' });
        if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
        if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
        if (absSec < 86400 * 7) return rtf.format(Math.round(diffSec / 86400), 'day');
      }
    } catch (_) {}
    const d = new Date(num);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /* ---------- Strict State Schema & Sanitization (v1 -> v6 lossless) ---------- */
  function defaultState() {
    return {
      answers: {},
      mistakes: {},
      wrongCounts: {},
      masteredCount: 0,
      favorites: [],
      flagged: [],
      seqIndex: 0,
      streak: 0,
      bestStreak: 0,
      studyMode: false,
      lastOrders: {},
      activeRound: null,
      activeExam: null,
      prefs: {
        autoNext: true,
        shuffleEveryRound: true,
        shuffleOptions: false,
        masteryThreshold: 1
      },
      examHistory: []
    };
  }

  function sanitizeIdList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of arr) {
      const id = Number(raw);
      if (Number.isInteger(id) && BY_ID.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function sanitizeOptionOrders(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.entries(obj).forEach(([k, arr]) => {
      const qid = Number(k);
      const q = BY_ID.get(qid);
      if (!q || q.type !== 'single' || !Array.isArray(arr)) return;
      const validKeys = new Set(q.options.map((o) => o.key));
      if (arr.length === validKeys.size && arr.every((x) => validKeys.has(x)) && new Set(arr).size === validKeys.size) {
        out[qid] = arr.slice();
      }
    });
    return out;
  }

  function sanitizeAnswers(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.entries(obj).forEach(([k, v]) => {
      const id = Number(k);
      const q = BY_ID.get(id);
      if (!q || !v || typeof v !== 'object') return;
      const choice = typeof v.choice === 'string' ? v.choice : '';
      if (!q.options.some((o) => o.key === choice)) return;
      out[id] = {
        choice,
        correct: choice === q.answer,
        ts: (Number.isFinite(Number(v.ts)) && Number(v.ts) >= MIN_VALID_TS) ? Number(v.ts) : 0
      };
    });
    return out;
  }

  function migrateMistakes(parsed) {
    const out = {};
    if (parsed.mistakes && typeof parsed.mistakes === 'object') {
      Object.entries(parsed.mistakes).forEach(([k, v]) => {
        const id = Number(k);
        if (!BY_ID.has(id) || !v || typeof v !== 'object') return;
        out[id] = {
          count: safeInt(v.count, 1, 1, 9999),
          lastWrongAt: (Number.isFinite(Number(v.lastWrongAt)) && Number(v.lastWrongAt) >= MIN_VALID_TS) ? Number(v.lastWrongAt) : 0,
          lastChoice: typeof v.lastChoice === 'string' ? v.lastChoice.slice(0, 20) : '',
          correctStreak: safeInt(v.correctStreak, 0, 0, 100),
          manual: !!v.manual
        };
      });
    } else if (parsed.wrongCounts && typeof parsed.wrongCounts === 'object') {
      Object.entries(parsed.wrongCounts).forEach(([k, cnt]) => {
        const id = Number(k);
        const c = safeInt(cnt, 0, 0, 9999);
        if (!BY_ID.has(id) || c <= 0) return;
        const ans = parsed.answers && parsed.answers[id];
        out[id] = {
          count: c,
          lastWrongAt: (ans && Number(ans.ts) >= MIN_VALID_TS) ? Number(ans.ts) : 0,
          lastChoice: (ans && !ans.correct && ans.choice) ? String(ans.choice).slice(0, 20) : '',
          correctStreak: 0,
          manual: false
        };
      });
    }
    return out;
  }

  function sanitizeActiveRound(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ids)) return null;
    const ids = sanitizeIdList(raw.ids);
    if (!ids.length) return null;
    const idSet = new Set(ids);
    const roundAnswers = {};
    if (raw.roundAnswers && typeof raw.roundAnswers === 'object') {
      Object.entries(raw.roundAnswers).forEach(([k, v]) => {
        const id = Number(k);
        const q = BY_ID.get(id);
        if (!idSet.has(id) || !q || !v || typeof v !== 'object') return;
        if (q.options.some((o) => o.key === v.choice)) {
          roundAnswers[id] = { choice: v.choice, correct: v.choice === q.answer };
        }
      });
    }
    return {
      mode: typeof raw.mode === 'string' ? raw.mode : 'random',
      orderKey: typeof raw.orderKey === 'string' ? raw.orderKey : 'random',
      label: typeof raw.label === 'string' ? raw.label.slice(0, 40) : '继续刷题',
      category: typeof raw.category === 'string' ? raw.category : null,
      ids,
      index: safeInt(raw.index, 0, 0, Math.max(0, ids.length - 1)),
      roundAnswers,
      optionOrders: sanitizeOptionOrders(raw.optionOrders)
    };
  }

  function sanitizeActiveExam(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ids)) return null;
    const ids = sanitizeIdList(raw.ids);
    if (!ids.length) return null;
    const idSet = new Set(ids);
    const examAnswers = {};
    if (raw.examAnswers && typeof raw.examAnswers === 'object') {
      Object.entries(raw.examAnswers).forEach(([k, choice]) => {
        const id = Number(k);
        const q = BY_ID.get(id);
        if (idSet.has(id) && q && typeof choice === 'string' && q.options.some((o) => o.key === choice)) {
          examAnswers[id] = choice;
        }
      });
    }
    const durationSec = safeInt(raw.durationSec, 600, 60, 14400);
    const startedAt = Number(raw.startedAt);
    const endsAt = Number(raw.endsAt);
    if (!Number.isFinite(startedAt) || !Number.isFinite(endsAt) || endsAt <= startedAt) return null;
    return {
      orderKey: typeof raw.orderKey === 'string' ? raw.orderKey : 'exam:all',
      label: typeof raw.label === 'string' ? raw.label.slice(0, 48) : '模拟考试',
      category: typeof raw.category === 'string' ? raw.category : null,
      ids,
      index: safeInt(raw.index, 0, 0, Math.max(0, ids.length - 1)),
      examAnswers,
      optionOrders: sanitizeOptionOrders(raw.optionOrders),
      durationSec,
      startedAt,
      endsAt
    };
  }

  function sanitizeLastOrders(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.entries(raw).forEach(([k, arr]) => {
      if (typeof k !== 'string' || !Array.isArray(arr) || k.length > 64) return;
      const clean = sanitizeIdList(arr);
      if (clean.length) out[k] = clean;
    });
    return out;
  }

  function sanitizeExamHistory(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const h of arr.slice(0, 15)) {
      if (!h || typeof h !== 'object') continue;
      const count = safeInt(h.count, 0, 1, 500);
      const correct = safeInt(h.correct, 0, 0, count);
      out.push({
        date: typeof h.date === 'string' ? h.date.slice(0, 32) : '历史',
        count,
        correct,
        score: safeInt(h.score, Math.round((correct / count) * 100), 0, 100),
        durationSec: safeInt(h.durationSec, 0, 0, 14400),
        scope: typeof h.scope === 'string' ? h.scope.slice(0, 40) : '全部章节'
      });
    }
    return out;
  }

  function sanitizeState(parsed) {
    const base = defaultState();
    if (!parsed || typeof parsed !== 'object') return base;
    const mergedPrefs = { ...base.prefs, ...(parsed.prefs && typeof parsed.prefs === 'object' ? parsed.prefs : {}) };
    mergedPrefs.autoNext = !!mergedPrefs.autoNext;
    mergedPrefs.shuffleEveryRound = !!mergedPrefs.shuffleEveryRound;
    mergedPrefs.shuffleOptions = !!mergedPrefs.shuffleOptions;
    mergedPrefs.masteryThreshold = Number(mergedPrefs.masteryThreshold) === 2 ? 2 : 1;
    const mistakes = migrateMistakes(parsed);
    const maxIdx = Math.max(0, BANK.length - 1);
    return {
      answers: sanitizeAnswers(parsed.answers),
      mistakes,
      wrongCounts: Object.fromEntries(Object.entries(mistakes).map(([id, r]) => [id, r.count])),
      masteredCount: safeInt(parsed.masteredCount, 0, 0, 999999),
      favorites: sanitizeIdList(parsed.favorites),
      flagged: sanitizeIdList(parsed.flagged),
      seqIndex: safeInt(parsed.seqIndex, 0, 0, maxIdx),
      streak: safeInt(parsed.streak, 0, 0, 999999),
      bestStreak: safeInt(parsed.bestStreak, 0, 0, 999999),
      studyMode: !!parsed.studyMode,
      lastOrders: sanitizeLastOrders(parsed.lastOrders),
      activeRound: sanitizeActiveRound(parsed.activeRound),
      activeExam: sanitizeActiveExam(parsed.activeExam),
      prefs: mergedPrefs,
      examHistory: sanitizeExamHistory(parsed.examHistory)
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return sanitizeState(JSON.parse(raw));
    } catch (_) {
      return defaultState();
    }
  }

  let state = loadState();
  let stateGeneration = 0; // Incremented on full wipe so stale Undo toasts cannot resurrect data
  let storageWarned = false;

  function saveState() {
    const mirror = {};
    Object.entries(state.mistakes).forEach(([id, r]) => { mirror[id] = r.count; });
    state.wrongCounts = mirror;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      if (!storageWarned) {
        storageWarned = true;
        FX.Toast.show('本地存储不可用（可能处于无痕模式或空间已满），进度仅在当前页面保留。', 'warn', 4200);
      }
    }
  }

  /* ---------- Runtime Session State ---------- */
  let currentView = 'home';
  let previousBrowseView = 'home';
  let examScope = 'all';
  let matrixFilter = 'all';
  let autoNextTimer = null;
  let swapTimer = null;
  let examTimerInterval = null;
  let lastExamResult = null;
  let roundSummaryShown = false;
  let lastFocusBeforeOverlay = null;
  let confirmCallback = null;
  let confirmCancelCallback = null;

  let mkFilter = 'all';
  let mkSort = 'count';
  let mkSearch = '';
  let mkLimit = MK_PAGE_SIZE;
  let mkRandomOrder = [];
  let mkExpanded = new Set();
  let mkRetestOpen = new Set();
  let mkRetestResult = {};
  let mkRetestOptOrders = {};

  let session = {
    mode: 'random',
    orderKey: 'random',
    label: '全新乱序',
    category: null,
    ids: [],
    index: 0,
    roundAnswers: {},
    optionOrders: {},
    examAnswers: {},
    overlapPct: null
  };

  /* ---------- DOM Cache ---------- */
  const $ = (id) => document.getElementById(id);
  const dom = {
    views: {
      home: $('view-home'),
      practice: $('view-practice'),
      mistakes: $('view-mistakes'),
      lab: $('view-lab'),
      exam: $('view-exam'),
      stats: $('view-stats')
    },
    segClip: $('seg-clip'),
    segBtns: Array.from(document.querySelectorAll('#desktop-mode-switcher .seg-btn')),
    tabItems: Array.from(document.querySelectorAll('#mobile-tabbar .tab-item')),
    desktopMistakesBadge: $('desktop-mistakes-badge'),
    mobileMistakesBadge: $('mobile-mistakes-badge'),
    btnHome: $('btn-home'),
    btnMobileLab: $('btn-mobile-lab'),
    btnMobileSettings: $('btn-mobile-settings'),
    btnMobileBack: $('btn-mobile-back'),
    mobilePracticeTitle: $('mobile-practice-title'),
    mobileExamTimer: $('mobile-exam-timer'),
    btnMobileStudy: $('btn-mobile-study'),
    btnMobileShuffle: $('btn-mobile-shuffle'),
    btnPracticeSettings: $('btn-practice-settings'),
    mobileProgressBar: $('mobile-progress-bar'),
    mobileStreakRow: $('mobile-streak-row'),
    mobileStreakText: $('mobile-streak-text'),
    btnDockPrev: $('btn-dock-prev'),
    btnDockNext: $('btn-dock-next'),
    btnDockSubmit: $('btn-dock-submit'),
    btnSearch: $('btn-search'),
    btnDensity: $('btn-density'),
    btnSound: $('btn-sound'),
    iconSoundOn: $('icon-sound-on'),
    iconSoundOff: $('icon-sound-off'),
    btnTheme: $('btn-theme'),
    iconSun: $('icon-sun'),
    iconMoon: $('icon-moon'),
    btnShortcuts: $('btn-shortcuts'),
    // Active exam bar
    activeExamBar: $('active-exam-bar'),
    activeExamText: $('active-exam-text'),
    btnReturnExam: $('btn-return-exam'),
    btnDiscardExam: $('btn-discard-exam'),
    // Home
    btnHeroStart: $('btn-hero-start'),
    heroStartLabel: $('hero-start-label'),
    btnHeroResume: $('btn-hero-resume'),
    heroResumeLabel: $('hero-resume-label'),
    btnHeroMistakes: $('btn-hero-mistakes'),
    btnHeroLab: $('btn-hero-lab'),
    heroMistakePill: $('hero-mistake-pill'),
    homePrefShuffleEvery: $('home-pref-shuffle-every'),
    homePrefShuffleOpts: $('home-pref-shuffle-opts'),
    homeShuffleMeta: $('home-shuffle-meta'),
    homeRingFill: $('home-ring-fill'),
    homeProgressPct: $('home-progress-pct'),
    homeAnswered: $('home-answered'),
    homeAccuracy: $('home-accuracy'),
    homeWrongCount: $('home-wrong-count'),
    metricJumpMistakes: $('metric-jump-mistakes'),
    homeBestStreak: $('home-best-streak'),
    btnHomeFavQuick: $('btn-home-fav-quick'),
    homeFavCount: $('home-fav-count'),
    modeStatSeq: $('mode-stat-seq'),
    modeStatWrong: $('mode-stat-wrong'),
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
    btnQuickShuffle: $('btn-quick-shuffle'),
    gooeyCombo: $('gooey-combo'),
    comboText: $('combo-text'),
    questionCounter: $('question-counter'),
    progressBar: $('practice-progress-bar'),
    progressAria: $('practice-progress-aria'),
    deckViewport: $('deck-viewport'),
    swipePeekPrev: $('swipe-peek-prev'),
    swipePeekNext: $('swipe-peek-next'),
    questionBeamWrap: $('question-beam-wrap'),
    questionCard: $('question-card'),
    cardSpotlight: document.querySelector('.card-spotlight'),
    cardBody: document.querySelector('.card-body'),
    qTypeBadge: $('q-type-badge'),
    qCatBadge: $('q-cat-badge'),
    qIdBadge: $('q-id-badge'),
    qOptShuffledBadge: $('q-opt-shuffled-badge'),
    btnWrongToggle: $('btn-wrong-toggle'),
    btnFlag: $('btn-flag'),
    btnFav: $('btn-fav'),
    questionStem: $('question-stem'),
    optionsList: $('options-list'),
    answerPanel: $('answer-panel'),
    answerVerdict: $('answer-verdict'),
    answerKeyPill: $('answer-key-pill'),
    answerDetail: $('answer-detail'),
    wrongRepeatBadge: $('wrong-repeat-badge'),
    masteryProgressBadge: $('mastery-progress-badge'),
    btnOpenLabLink: $('btn-open-lab-link'),
    btnRelatedTopic: $('btn-related-topic'),
    btnPrev: $('btn-prev'),
    btnNext: $('btn-next'),
    btnOpenSheet: $('btn-open-sheet'),
    sheetTriggerLabel: $('sheet-trigger-label'),
    btnSubmitExam: $('btn-submit-exam'),
    practicePrefs: $('practice-prefs'),
    prefAutoNext: $('pref-auto-next'),
    prefShuffleOpts: $('pref-shuffle-opts'),
    prefStrictMastery: $('pref-strict-mastery'),
    // Sidebar
    sidebarSummary: $('sidebar-summary'),
    desktopMatrixGrid: $('desktop-matrix-grid'),
    btnSidebarSubmit: $('btn-sidebar-submit'),
    btnSidebarShuffle: $('btn-sidebar-shuffle'),
    btnSidebarMistakes: $('btn-sidebar-mistakes'),
    // Mistakes
    btnMistakesPracticeAll: $('btn-mistakes-practice-all'),
    btnMistakesPracticeFreq: $('btn-mistakes-practice-freq'),
    btnMistakesExam: $('btn-mistakes-exam'),
    mkTotal: $('mk-total'),
    mkFreq: $('mk-freq'),
    mkMastered: $('mk-mastered'),
    mkWeakCat: $('mk-weak-cat'),
    mkSearchInput: $('mk-search-input'),
    mkFilterChips: $('mk-filter-chips'),
    btnExportMistakes: $('btn-export-mistakes'),
    btnHoldClearMistakes: $('btn-hold-clear-mistakes'),
    mistakesList: $('mistakes-list'),
    mkMoreWrap: $('mk-more-wrap'),
    btnMkLoadMore: $('btn-mk-load-more'),
    // Lab
    labStack: $('lab-stack'),
    // Exam
    examPresetGrid: $('exam-preset-grid'),
    examScopeChips: $('exam-scope-chips'),
    examHistoryList: $('exam-history-list'),
    // Stats
    reportTitle: $('report-title'),
    reportSubtitle: $('report-subtitle'),
    btnReviewExamWrong: $('btn-review-exam-wrong'),
    btnReportAction: $('btn-report-action'),
    examReceipt: $('exam-receipt'),
    receiptScore: $('receipt-score'),
    receiptGrade: $('receipt-grade'),
    receiptDetails: $('receipt-details'),
    splitSingleText: $('split-single-text'),
    splitSingleBar: $('split-single-bar'),
    splitJudgeText: $('split-judge-text'),
    splitJudgeBar: $('split-judge-bar'),
    radarCanvas: $('radar-canvas'),
    statsChapterBars: $('stats-chapter-bars'),
    // Sheet & Modals
    sheetBackdrop: $('sheet-backdrop'),
    answerSheet: $('answer-sheet'),
    sheetHandleZone: $('sheet-handle-zone'),
    sheetSummary: $('sheet-summary'),
    btnCloseSheet: $('btn-close-sheet'),
    mobileMatrixGrid: $('mobile-matrix-grid'),
    btnSheetShuffle: $('btn-sheet-shuffle'),
    btnSheetSubmit: $('btn-sheet-submit'),
    // Mobile Settings Sheet
    settingsBackdrop: $('settings-backdrop'),
    settingsSheet: $('settings-sheet'),
    settingsHandleZone: $('settings-handle-zone'),
    settingsSheetBody: $('settings-sheet-body'),
    btnCloseSettings: $('btn-close-settings'),
    msThemeLight: $('ms-theme-light'),
    msThemeDark: $('ms-theme-dark'),
    msDensComfort: $('ms-dens-comfort'),
    msDensCompact: $('ms-dens-compact'),
    msSound: $('ms-sound'),
    msShuffleEvery: $('ms-shuffle-every'),
    msShuffleOpts: $('ms-shuffle-opts'),
    msAutoNext: $('ms-auto-next'),
    msStrictMastery: $('ms-strict-mastery'),
    msExportData: $('ms-export-data'),
    msImportData: $('ms-import-data'),
    // Confirm Modal
    confirmModal: $('confirm-modal'),
    confirmModalTitle: $('confirm-modal-title'),
    confirmModalDesc: $('confirm-modal-desc'),
    btnCloseConfirm: $('btn-close-confirm'),
    btnConfirmCancel: $('btn-confirm-cancel'),
    btnConfirmOk: $('btn-confirm-ok'),
    // Round / Search / Shortcuts
    roundModal: $('round-modal'),
    roundModalTitle: $('round-modal-title'),
    btnCloseRound: $('btn-close-round'),
    roundAcc: $('round-acc'),
    roundDesc: $('round-desc'),
    btnRoundReplay: $('btn-round-replay'),
    btnRoundMistakes: $('btn-round-mistakes'),
    btnRoundHome: $('btn-round-home'),
    searchModal: $('search-modal'),
    searchInput: $('search-input'),
    btnCloseSearch: $('btn-close-search'),
    searchResults: $('search-results'),
    shortcutsModal: $('shortcuts-modal'),
    btnCloseShortcuts: $('btn-close-shortcuts')
  };

  /* ---------- Overlay Focus & Scroll Management ---------- */
  let sheetOpen = false;
  let settingsOpen = false;

  function getTopOverlay() {
    if (dom.confirmModal.classList.contains('open')) return dom.confirmModal;
    if (dom.searchModal.classList.contains('open')) return dom.searchModal;
    if (dom.shortcutsModal.classList.contains('open')) return dom.shortcutsModal;
    if (dom.roundModal.classList.contains('open')) return dom.roundModal;
    if (sheetOpen) return dom.answerSheet;
    if (settingsOpen) return dom.settingsSheet;
    return null;
  }

  function rememberFocus() {
    if (!getTopOverlay()) {
      lastFocusBeforeOverlay = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }

  function restoreFocus() {
    if (getTopOverlay()) return;
    if (lastFocusBeforeOverlay && typeof lastFocusBeforeOverlay.focus === 'function' && document.body.contains(lastFocusBeforeOverlay)) {
      lastFocusBeforeOverlay.focus();
    }
    lastFocusBeforeOverlay = null;
  }

  function syncOverlayLock() {
    document.body.classList.toggle('overlay-open', !!getTopOverlay());
  }

  function trapFocus(container, e) {
    if (e.key !== 'Tab' || !container) return;
    const focusables = Array.from(container.querySelectorAll('button:not([disabled]):not(.hidden), input:not([disabled]):not(.hidden), [href], [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ---------- In-Page Confirm Dialog (zero window.confirm) ---------- */
  function openConfirm({ title, desc, okLabel = '确认', cancelLabel = '取消', onOk, onCancel = null }) {
    clearTimeout(autoNextTimer);
    rememberFocus();
    confirmCallback = typeof onOk === 'function' ? onOk : null;
    confirmCancelCallback = typeof onCancel === 'function' ? onCancel : null;
    dom.confirmModalTitle.textContent = title || '确认操作';
    dom.confirmModalDesc.textContent = desc || '';
    dom.btnConfirmOk.textContent = okLabel;
    dom.btnConfirmCancel.textContent = cancelLabel;
    dom.confirmModal.classList.add('open');
    syncOverlayLock();
    requestAnimationFrame(() => dom.btnConfirmOk.focus());
  }

  function closeConfirm(runCancel = false) {
    if (!dom.confirmModal.classList.contains('open')) return;
    const cb = confirmCancelCallback;
    confirmCallback = null;
    confirmCancelCallback = null;
    dom.confirmModal.classList.remove('open');
    syncOverlayLock();
    restoreFocus();
    if (runCancel && cb) cb();
  }

  /* ---------- Unified Preference & Chrome Sync ---------- */
  function syncAllPrefsUI() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const isCompact = document.documentElement.getAttribute('data-density') === 'compact';
    if (dom.homePrefShuffleEvery) dom.homePrefShuffleEvery.checked = !!state.prefs.shuffleEveryRound;
    if (dom.homePrefShuffleOpts) dom.homePrefShuffleOpts.checked = !!state.prefs.shuffleOptions;
    if (dom.prefAutoNext) dom.prefAutoNext.checked = !!state.prefs.autoNext;
    if (dom.prefShuffleOpts) dom.prefShuffleOpts.checked = !!state.prefs.shuffleOptions;
    if (dom.prefStrictMastery) dom.prefStrictMastery.checked = state.prefs.masteryThreshold === 2;
    if (dom.toggleStudyMode) dom.toggleStudyMode.checked = !!state.studyMode;
    if (dom.btnMobileStudy) {
      dom.btnMobileStudy.classList.toggle('active', !!state.studyMode);
      dom.btnMobileStudy.setAttribute('aria-pressed', String(!!state.studyMode));
    }
    if (dom.msThemeLight) dom.msThemeLight.classList.toggle('active', !isDark);
    if (dom.msThemeDark) dom.msThemeDark.classList.toggle('active', isDark);
    if (dom.msDensComfort) dom.msDensComfort.classList.toggle('active', !isCompact);
    if (dom.msDensCompact) dom.msDensCompact.classList.toggle('active', isCompact);
    if (dom.msSound) dom.msSound.checked = FX.Feedback.isEnabled();
    if (dom.msShuffleEvery) dom.msShuffleEvery.checked = !!state.prefs.shuffleEveryRound;
    if (dom.msShuffleOpts) dom.msShuffleOpts.checked = !!state.prefs.shuffleOptions;
    if (dom.msAutoNext) dom.msAutoNext.checked = !!state.prefs.autoNext;
    if (dom.msStrictMastery) dom.msStrictMastery.checked = state.prefs.masteryThreshold === 2;
    if (dom.homeShuffleMeta) {
      dom.homeShuffleMeta.textContent = state.prefs.shuffleEveryRound
        ? '已开启：每次进入自动生成新顺序'
        : '已关闭：按默认顺序进入（可随时点“换序”）';
    }
  }

  function syncMistakeBadges() {
    const cnt = Object.keys(state.mistakes).length;
    const label = formatBadgeCount(cnt);
    dom.desktopMistakesBadge.textContent = label;
    dom.desktopMistakesBadge.classList.toggle('hidden', cnt === 0);
    dom.mobileMistakesBadge.textContent = label;
    dom.mobileMistakesBadge.classList.toggle('hidden', cnt === 0);
    dom.heroMistakePill.textContent = label;
    dom.heroMistakePill.classList.toggle('hidden', cnt === 0);
    dom.modeStatWrong.textContent = `${cnt} 题`;
    dom.homeWrongCount.textContent = String(cnt);
  }

  function syncThemeIcons() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    dom.iconSun.classList.toggle('hidden', !isDark);
    dom.iconMoon.classList.toggle('hidden', isDark);
    const color = isDark ? '#0b0c0e' : '#f6f5f1';
    const metaL = document.getElementById('theme-color-light');
    const metaD = document.getElementById('theme-color-dark');
    if (metaL) metaL.setAttribute('content', color);
    if (metaD) metaD.setAttribute('content', color);
    if (currentView === 'stats') renderStats(lastExamResult ? lastExamResult.catSnapshot : null, lastExamResult);
    syncAllPrefsUI();
  }

  function setTheme(next, persist = true) {
    document.documentElement.setAttribute('data-theme', next);
    if (persist) {
      try { localStorage.setItem('mkt500_theme', next); } catch (_) {}
    }
    syncThemeIcons();
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    setTheme(next, true);
    FX.Feedback.tap();
  }

  function setDensity(next) {
    document.documentElement.setAttribute('data-density', next);
    try { localStorage.setItem('mkt500_density', next); } catch (_) {}
    syncAllPrefsUI();
    FX.Feedback.tap();
  }

  function toggleDensity() {
    const next = document.documentElement.getAttribute('data-density') === 'compact' ? 'comfortable' : 'compact';
    setDensity(next);
    FX.Toast.show(next === 'compact' ? '已切换为紧凑速刷密度' : '已切换为舒朗精读密度', 'info', 1400);
  }

  function syncSoundIcons() {
    const on = FX.Feedback.isEnabled();
    dom.btnSound.setAttribute('aria-pressed', String(on));
    dom.iconSoundOn.classList.toggle('hidden', !on);
    dom.iconSoundOff.classList.toggle('hidden', on);
    syncAllPrefsUI();
  }

  /* ---------- Navigation & 6-Tab Clip-Path Segmented Control ---------- */
  const NAV_ORDER = ['home', 'practice', 'mistakes', 'lab', 'exam', 'stats'];
  function updateSegIndicator(viewName) {
    const idx = Math.max(0, NAV_ORDER.indexOf(viewName));
    const leftPct = (idx / NAV_ORDER.length) * 100;
    const rightPct = ((NAV_ORDER.length - 1 - idx) / NAV_ORDER.length) * 100;
    if (dom.segClip) {
      dom.segClip.style.clipPath = `inset(0 ${rightPct.toFixed(3)}% 0 ${leftPct.toFixed(3)}% round 999px)`;
    }
    dom.segBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.nav === viewName)));
    dom.tabItems.forEach((t) => t.classList.toggle('active', t.dataset.nav === viewName));
    document.body.classList.toggle('in-practice', viewName === 'practice');
  }

  function syncActiveExamBar() {
    const exam = state.activeExam;
    const show = !!exam && currentView !== 'practice';
    dom.activeExamBar.classList.toggle('hidden', !show);
    if (!exam) return;
    const rem = Math.max(0, Math.floor((exam.endsAt - Date.now()) / 1000));
    const done = Object.keys(exam.examAnswers || {}).length;
    dom.activeExamBar.classList.toggle('urgent', rem <= 120);
    dom.activeExamText.textContent = `模考 ${done}/${exam.ids.length} · 剩 ${formatTime(rem)}`;
  }

  function scrollActiveViewToTop(smooth = false) {
    const el = dom.views[currentView];
    if (!el) return;
    el.scrollTo({ top: 0, behavior: (smooth && !FX.isReducedMotion()) ? 'smooth' : 'auto' });
  }

  function switchView(viewName, { instant = true, scrollTargetId = null, cancelWave = true } = {}) {
    if (!dom.views[viewName]) return;
    clearTimeout(autoNextTimer);
    clearTimeout(swapTimer);
    cardSpring.stop();
    if (cancelWave) FX.cancelDistortionWave();

    // Native iOS TabBar feel: tapping the already-active browse tab smoothly scrolls to top
    if (viewName === currentView && !scrollTargetId && viewName !== 'practice') {
      scrollActiveViewToTop(true);
      return;
    }

    if (currentView !== 'practice' && viewName === 'practice') {
      previousBrowseView = currentView;
    }

    currentView = viewName;
    updateSegIndicator(viewName);
    syncMistakeBadges();
    syncActiveExamBar();

    Object.entries(dom.views).forEach(([k, el]) => {
      el.classList.toggle('instant', instant);
      el.classList.toggle('active', k === viewName);
    });

    if (window.AnatomyLab) window.AnatomyLab.setActive(viewName === 'lab');

    if (viewName === 'home') {
      renderHome();
    } else if (viewName === 'practice') {
      if (!session.ids.length) {
        if (state.activeExam) { resumeActiveExam(); return; }
        startSession(state.prefs.shuffleEveryRound ? 'random' : 'sequential', { silent: true });
        return;
      }
      updatePracticeChrome();
      renderQuestion({ instant: true });
      renderMatrix();
    } else if (viewName === 'mistakes') {
      renderMistakesView();
    } else if (viewName === 'lab') {
      if (window.AnatomyLab) {
        window.AnatomyLab.mountAll();
        window.AnatomyLab.setActive(true);
      }
    } else if (viewName === 'exam') {
      renderExamSetup();
    } else if (viewName === 'stats') {
      if (!lastExamResult) {
        dom.examReceipt.classList.add('hidden');
        dom.btnReviewExamWrong.classList.add('hidden');
        dom.reportTitle.textContent = '学习掌握度报告';
        dom.reportSubtitle.textContent = '基于当前 500 题作答历史实时分析 7 大章节与题型掌握情况。';
      }
      renderStats(lastExamResult ? lastExamResult.catSnapshot : null, lastExamResult);
    }

    if (scrollTargetId) {
      requestAnimationFrame(() => {
        const el = document.getElementById(scrollTargetId);
        if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    } else if (viewName === 'practice' || viewName === 'stats') {
      scrollActiveViewToTop(false);
    }
  }

  /* ---------- Stats Computation ---------- */
  function getCategoryStats(sourceIds = null, customAnswers = null) {
    const allowed = sourceIds ? new Set(sourceIds) : null;
    const map = {};
    CATEGORIES.forEach((c) => { map[c] = { name: c, total: 0, answered: 0, correct: 0 }; });
    BANK.forEach((q) => {
      if (allowed && !allowed.has(q.id)) return;
      if (!map[q.category]) map[q.category] = { name: q.category, total: 0, answered: 0, correct: 0 };
      const st = map[q.category];
      st.total += 1;
      if (allowed && customAnswers) {
        const picked = customAnswers[q.id];
        if (picked) { st.answered += 1; if (picked === q.answer) st.correct += 1; }
      } else {
        const rec = state.answers[q.id];
        if (rec) { st.answered += 1; if (rec.correct) st.correct += 1; }
      }
    });
    return CATEGORIES.map((c) => {
      const s = map[c];
      const accPct = s.answered > 0 ? Math.round((s.correct / s.answered) * 100) : 0;
      const masteryPct = allowed ? (s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0) : accPct;
      const donePct = s.total > 0 ? Math.round((s.answered / s.total) * 100) : 0;
      return { ...s, accPct, masteryPct, donePct };
    });
  }

  function getWeakestCategory(sourceStats = null) {
    const stats = sourceStats || getCategoryStats();
    const withErrors = stats.filter((s) => s.answered > 0).sort((a, b) => a.accPct - b.accPct);
    return (withErrors.length && withErrors[0].accPct < 100) ? withErrors[0] : null;
  }

  function getMistakeWeakestCategory() {
    const counts = {};
    Object.keys(state.mistakes).forEach((id) => {
      const q = BY_ID.get(Number(id));
      if (!q) return;
      counts[q.category] = (counts[q.category] || 0) + state.mistakes[id].count;
    });
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return entries.length ? entries[0][0] : '--';
  }

  /* ---------- Option Order Mapping (single-choice only; judge stays 对/错) ---------- */
  function buildOptionOrders(ids, forceShuffle) {
    const orders = {};
    if (!forceShuffle) return orders;
    ids.forEach((qid) => {
      const q = BY_ID.get(qid);
      if (q && q.type === 'single' && q.options.length > 2) {
        orders[qid] = FX.cryptoShuffle(q.options.map((o) => o.key));
      }
    });
    return orders;
  }

  function getRenderedOptions(q, customOrderMap = session.optionOrders) {
    const perm = (q.type === 'single' && customOrderMap && customOrderMap[q.id]) ? customOrderMap[q.id] : null;
    if (!perm) {
      return q.options.map((o, i) => ({ displayKey: DISPLAY_KEYS[i] || o.key, origKey: o.key, text: o.text }));
    }
    const byKey = new Map(q.options.map((o) => [o.key, o]));
    return perm.map((origKey, idx) => {
      const o = byKey.get(origKey);
      return { displayKey: DISPLAY_KEYS[idx] || origKey, origKey, text: o ? o.text : '' };
    });
  }

  /* ---------- Persist / Resume Active Round & Active Exam ---------- */
  function persistActiveRound() {
    if (session.mode === 'exam' || session.mode === 'exam-review') return;
    state.activeRound = {
      mode: session.mode,
      orderKey: session.orderKey,
      label: session.label,
      category: session.category,
      ids: session.ids,
      index: session.index,
      roundAnswers: session.roundAnswers,
      optionOrders: session.optionOrders
    };
    saveState();
  }

  function persistActiveExam() {
    if (session.mode !== 'exam' || !state.activeExam) return;
    state.activeExam.index = session.index;
    state.activeExam.examAnswers = { ...session.examAnswers };
    state.activeExam.optionOrders = session.optionOrders;
    saveState();
    syncActiveExamBar();
  }

  function guardActiveExam(action) {
    if (!state.activeExam) { action(); return; }
    openConfirm({
      title: '放弃进行中的模拟考试？',
      desc: `当前「${state.activeExam.label}」仍在进行中，开启新练习将放弃未提交的答卷。`,
      okLabel: '放弃并继续',
      cancelLabel: '保留考试',
      onOk: () => {
        stopExamTimer();
        state.activeExam = null;
        saveState();
        syncActiveExamBar();
        action();
      }
    });
  }

  function resumeActiveRound() {
    guardActiveExam(() => {
      const r = state.activeRound;
      if (!r || !Array.isArray(r.ids) || !r.ids.length) { startSession('random', { skipExamGuard: true }); return; }
      stopExamTimer();
      clearTimeout(autoNextTimer);
      lastExamResult = null;
      roundSummaryShown = false;
      matrixFilter = 'all';
      syncFilterButtons();
      const clean = sanitizeActiveRound(r);
      if (!clean) { startSession('random', { skipExamGuard: true }); return; }
      session = {
        mode: clean.mode,
        orderKey: clean.orderKey,
        label: clean.label,
        category: clean.category,
        ids: clean.ids,
        index: clean.index,
        roundAnswers: clean.roundAnswers,
        optionOrders: clean.optionOrders,
        examAnswers: {},
        overlapPct: null
      };
      updatePracticeChrome();
      switchView('practice');
    });
  }

  function resumeActiveExam({ silent = false } = {}) {
    const ex = state.activeExam;
    if (!ex) return;
    stopExamTimer();
    clearTimeout(autoNextTimer);
    lastExamResult = null;
    matrixFilter = 'all';
    syncFilterButtons();
    session = {
      mode: 'exam',
      orderKey: ex.orderKey,
      label: ex.label,
      category: ex.category,
      ids: ex.ids.slice(),
      index: safeInt(ex.index, 0, 0, ex.ids.length - 1),
      roundAnswers: {},
      optionOrders: ex.optionOrders || {},
      examAnswers: { ...(ex.examAnswers || {}) },
      overlapPct: null
    };
    state.studyMode = false;
    syncAllPrefsUI();
    updatePracticeChrome();
    switchView('practice');
    startExamTimerLoop();
    if (!silent) FX.Toast.show('已返回进行中的模拟考试', 'info', 1400);
  }

  /* ---------- Anti-Repeat Session Launcher ---------- */
  function makeShuffledOrder(baseIds, orderKey, forceShuffle = true) {
    if (!forceShuffle || baseIds.length <= 1) return { ids: baseIds.slice(), overlapPct: null };
    const prev = state.lastOrders[orderKey];
    const next = FX.smartShuffle(baseIds, prev);
    const overlapPct = FX.computeOverlapPct(prev, next);
    state.lastOrders[orderKey] = next;
    return { ids: next, overlapPct };
  }

  function startSession(mode, opts = {}) {
    if (!opts.skipExamGuard && state.activeExam && mode !== 'exam-review') {
      guardActiveExam(() => startSession(mode, { ...opts, skipExamGuard: true }));
      return;
    }
    if (!BANK.length) {
      FX.Toast.show('题库尚未加载，请检查 data/questions.js 是否完整。', 'error');
      return;
    }
    clearTimeout(autoNextTimer);
    lastExamResult = null;
    roundSummaryShown = false;
    matrixFilter = 'all';
    syncFilterButtons();

    const shouldShuffleEvery = state.prefs.shuffleEveryRound;
    let baseIds = [];
    let label = '全新乱序';
    let orderKey = mode;
    let useShuffle = shouldShuffleEvery;
    let startIdx = 0;

    if (mode === 'random') {
      baseIds = BANK.map((q) => q.id);
      label = '全新乱序';
      orderKey = 'random';
      useShuffle = true;
    } else if (mode === 'sequential') {
      baseIds = BANK.map((q) => q.id);
      label = '按号顺序';
      orderKey = 'sequential';
      useShuffle = false;
      startIdx = Math.min(state.seqIndex || 0, Math.max(0, baseIds.length - 1));
    } else if (mode === 'single') {
      baseIds = BANK.filter((q) => q.type === 'single').map((q) => q.id);
      label = shouldShuffleEvery ? '单选乱序' : '单选题专项';
      orderKey = 'single';
    } else if (mode === 'judge') {
      baseIds = BANK.filter((q) => q.type === 'judge').map((q) => q.id);
      label = shouldShuffleEvery ? '判断乱序' : '判断题专项';
      orderKey = 'judge';
    } else if (mode === 'bookmark') {
      baseIds = state.favorites.filter((id) => BY_ID.has(id));
      if (!baseIds.length) { FX.Toast.show('收藏夹目前为空，刷题时点右上角书签即可收藏。', 'info'); return; }
      label = shouldShuffleEvery ? '收藏乱序' : '我的收藏';
      orderKey = 'bookmark';
    } else if (mode === 'category') {
      const cat = opts.category;
      baseIds = BANK.filter((q) => q.category === cat).map((q) => q.id);
      if (!baseIds.length) return;
      label = cat;
      orderKey = `cat:${cat}`;
    } else if (mode === 'mistakes') {
      baseIds = Array.isArray(opts.ids)
        ? opts.ids.filter((id) => BY_ID.has(id))
        : Object.keys(state.mistakes).map(Number).filter((id) => BY_ID.has(id));
      if (!baseIds.length) { FX.Toast.show('当前没有待消灭的错题！', 'success'); return; }
      label = opts.label || '错题重刷';
      orderKey = opts.orderKey || 'mistakes';
      useShuffle = opts.forceShuffle !== false;
    } else if (mode === 'single-jump') {
      baseIds = BANK.map((q) => q.id);
      label = '原序检索';
      orderKey = 'sequential';
      useShuffle = false;
      startIdx = Math.max(0, baseIds.indexOf(opts.qid));
      mode = 'sequential';
    } else if (mode === 'exam-review') {
      baseIds = (opts.ids || []).filter((id) => BY_ID.has(id));
      if (!baseIds.length) { FX.Toast.show('本次模考全对，没有错题需要复盘！', 'success'); return; }
      label = '模考错题复盘';
      orderKey = 'exam-review';
      useShuffle = false;
    }

    const { ids, overlapPct } = makeShuffledOrder(baseIds, orderKey, useShuffle);
    const optOrders = buildOptionOrders(ids, state.prefs.shuffleOptions && mode !== 'exam-review');

    session = {
      mode,
      orderKey,
      label,
      category: opts.category || null,
      ids,
      index: startIdx,
      roundAnswers: {},
      optionOrders: optOrders,
      examAnswers: opts.examAnswers || {},
      overlapPct
    };

    if (mode !== 'exam-review') persistActiveRound(); else saveState();
    updatePracticeChrome();
    switchView('practice');

    if (!opts.silent && useShuffle && ids.length >= 2) {
      const msg = overlapPct !== null
        ? `已生成全新顺序 · 与上次重合率 ${overlapPct}%`
        : `已乱序排列 ${ids.length} 道题目`;
      FX.Toast.show(msg, 'info', 2200);
    }
  }

  function reshuffleCurrentSession({ instant = false } = {}) {
    if (session.mode === 'exam' || session.mode === 'exam-review' || !session.ids.length) return;
    if (session.mode === 'sequential') {
      // Never scramble & overwrite `sequential` order key — switch cleanly into `random`
      startSession('random', { skipExamGuard: true });
      return;
    }
    clearTimeout(autoNextTimer);
    roundSummaryShown = false;
    const prev = session.ids.slice();
    const next = FX.smartShuffle(session.ids, prev);
    const overlapPct = FX.computeOverlapPct(prev, next);
    state.lastOrders[session.orderKey] = next;
    session.ids = next;
    session.index = 0;
    session.roundAnswers = {};
    session.optionOrders = buildOptionOrders(next, state.prefs.shuffleOptions);
    session.overlapPct = overlapPct;
    persistActiveRound();
    renderQuestion({ instant, direction: instant ? 0 : 1 });
    renderMatrix();
    const info = overlapPct !== null ? `已换全新顺序（与上轮重合 ${overlapPct}%）` : '已重新洗牌';
    FX.Toast.show(info, 'success', 1900);
  }

  /* ---------- Render Home ---------- */
  function renderHome() {
    syncMistakeBadges();
    syncAllPrefsUI();
    const answeredKeys = Object.keys(state.answers);
    const totalAnswered = answeredKeys.length;
    const totalCorrect = answeredKeys.filter((k) => state.answers[k].correct).length;
    const pct = BANK.length > 0 ? Math.round((totalAnswered / BANK.length) * 100) : 0;
    const acc = totalAnswered > 0 ? `${Math.round((totalCorrect / totalAnswered) * 100)}%` : '--';

    dom.homeProgressPct.textContent = `${pct}%`;
    dom.homeAnswered.textContent = String(totalAnswered);
    dom.homeAccuracy.textContent = acc;
    dom.homeBestStreak.textContent = String(state.bestStreak || 0);
    dom.homeFavCount.textContent = String(state.favorites.length);

    const circumference = 2 * Math.PI * 50;
    dom.homeRingFill.style.strokeDashoffset = String(circumference * (1 - pct / 100));
    if (!dom.homeRingFill.classList.contains('ring-ready')) {
      requestAnimationFrame(() => dom.homeRingFill.classList.add('ring-ready'));
    }

    const r = state.activeRound;
    const doneInRound = r && r.roundAnswers ? Object.keys(r.roundAnswers).length : 0;
    const canResume = r && Array.isArray(r.ids) && r.ids.length > 1 && (r.index > 0 || doneInRound > 0) && doneInRound < r.ids.length;
    dom.btnHeroResume.classList.toggle('hidden', !canResume);
    if (canResume) dom.heroResumeLabel.textContent = `继续「${r.label}」(${Math.min(r.index + 1, r.ids.length)}/${r.ids.length})`;

    const nextNum = Math.min((state.seqIndex || 0) + 1, Math.max(1, BANK.length));
    dom.modeStatSeq.textContent = `#${nextNum}`;
    const singleDone = BANK.filter((q) => q.type === 'single' && state.answers[q.id]).length;
    const judgeDone = BANK.filter((q) => q.type === 'judge' && state.answers[q.id]).length;
    dom.modeStatSingle.textContent = `${singleDone}/260`;
    dom.modeStatJudge.textContent = `${judgeDone}/240`;

    const catStats = getCategoryStats();
    const cards = catStats.map((c) => `
      <button class="chapter-card" data-category="${escapeHtml(c.name)}" type="button">
        <div class="chapter-top">
          <span class="chapter-name" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</span>
          <span class="chapter-cnt tabular">${c.total} 题</span>
        </div>
        <div class="chapter-bar-track">
          <div class="chapter-bar-fill" style="transform: scaleX(${(c.donePct / 100).toFixed(3)})"></div>
        </div>
        <div class="chapter-foot tabular">
          <span>已做 ${c.answered}/${c.total}</span>
          <span>${c.answered > 0 ? `${c.accPct}%` : '未开始'}</span>
        </div>
      </button>
    `);

    const weak = getWeakestCategory(catStats);
    const mistakeCnt = Object.keys(state.mistakes).length;
    if (weak) {
      cards.push(`
        <button class="chapter-card chapter-card-smart" data-category="${escapeHtml(weak.name)}" type="button">
          <div class="chapter-top">
            <span class="chapter-name" title="薄弱推荐 · ${escapeHtml(weak.name)}">薄弱推荐 · ${escapeHtml(weak.name)}</span>
            <span class="chapter-cnt tabular text-danger">${weak.accPct}%</span>
          </div>
          <div class="chapter-bar-track">
            <div class="chapter-bar-fill" style="transform: scaleX(${(weak.accPct / 100).toFixed(3)}); background: var(--danger);"></div>
          </div>
          <div class="chapter-foot"><span>乱序专项强化</span><span>立即突破 →</span></div>
        </button>
      `);
    } else if (mistakeCnt > 0) {
      cards.push(`
        <button class="chapter-card chapter-card-smart" data-open-view="mistakes" type="button">
          <div class="chapter-top">
            <span class="chapter-name">错题消灭直达</span>
            <span class="chapter-cnt tabular text-danger">${mistakeCnt} 题</span>
          </div>
          <div class="chapter-bar-track">
            <div class="chapter-bar-fill" style="transform: scaleX(0.35); background: var(--danger);"></div>
          </div>
          <div class="chapter-foot"><span>防重复随机复盘</span><span>打开错题本 →</span></div>
        </button>
      `);
    } else {
      cards.push(`
        <button class="chapter-card chapter-card-smart" data-open-view="lab" type="button">
          <div class="chapter-top">
            <span class="chapter-name">机械原理图解</span>
            <span class="chapter-cnt tabular">3 台</span>
          </div>
          <div class="chapter-bar-track">
            <div class="chapter-bar-fill" style="transform: scaleX(1); background: var(--accent-border);"></div>
          </div>
          <div class="chapter-foot"><span>渠道 / 保本 / PLC</span><span>打开实验室 →</span></div>
        </button>
      `);
    }
    dom.homeChapterGrid.innerHTML = cards.join('');
  }

  /* ---------- Mock Exam (Persisted Wall-Clock Countdown + Unanswered Check) ---------- */
  function getExamRemainingSec() {
    if (!state.activeExam) return 0;
    return Math.max(0, Math.ceil((state.activeExam.endsAt - Date.now()) / 1000));
  }

  function tickExamTimer() {
    if (!state.activeExam) { stopExamTimer(); syncActiveExamBar(); return; }
    const rem = getExamRemainingSec();
    const formatted = formatTime(rem);
    dom.examTimer.textContent = formatted;
    dom.examTimer.classList.toggle('urgent', rem <= 120);
    if (dom.mobileExamTimer) {
      dom.mobileExamTimer.textContent = formatted;
      dom.mobileExamTimer.classList.toggle('urgent', rem <= 120);
    }
    syncActiveExamBar();
    if (rem <= 0) {
      stopExamTimer();
      FX.Toast.show('考试时间到，系统已自动交卷评分', 'warn', 3000);
      finalizeExamSubmission(null);
    }
  }

  function startExamTimerLoop() {
    stopExamTimer();
    tickExamTimer();
    examTimerInterval = setInterval(tickExamTimer, 500);
  }

  function stopExamTimer() {
    if (examTimerInterval) { clearInterval(examTimerInterval); examTimerInterval = null; }
  }

  function startExam(count, minutes, customIds = null, customLabel = null, { skipExamGuard = false } = {}) {
    if (!skipExamGuard && state.activeExam) {
      guardActiveExam(() => startExam(count, minutes, customIds, customLabel, { skipExamGuard: true }));
      return;
    }
    stopExamTimer();
    clearTimeout(autoNextTimer);
    lastExamResult = null;
    matrixFilter = 'all';
    syncFilterButtons();

    let selected = [];
    let scopeLabel = examScope === 'all' ? '全部章节' : examScope;
    const orderKey = customIds ? 'exam:mistakes' : `exam:${examScope}:${count}`;

    if (Array.isArray(customIds) && customIds.length) {
      const validIds = customIds.filter((id) => BY_ID.has(id));
      const shuffled = FX.smartShuffle(validIds, state.lastOrders[orderKey]);
      state.lastOrders[orderKey] = shuffled;
      selected = shuffled.map((id) => BY_ID.get(id));
      scopeLabel = customLabel || '错题小测';
    } else {
      const pool = examScope === 'all' ? BANK : BANK.filter((q) => q.category === examScope);
      if (!pool.length) return;
      if (examScope === 'all') {
        const singles = FX.cryptoShuffle(pool.filter((q) => q.type === 'single'));
        const judges = FX.cryptoShuffle(pool.filter((q) => q.type === 'judge'));
        const singleTarget = Math.min(singles.length, Math.round(count * 0.52));
        const judgeTarget = Math.min(judges.length, count - singleTarget);
        selected = [...singles.slice(0, singleTarget), ...judges.slice(0, judgeTarget)];
        if (selected.length < count) {
          const used = new Set(selected.map((q) => q.id));
          selected.push(...FX.cryptoShuffle(pool.filter((q) => !used.has(q.id))).slice(0, count - selected.length));
        }
      } else {
        selected = FX.cryptoShuffle(pool).slice(0, Math.min(count, pool.length));
      }
      const sIds = FX.smartShuffle(selected.filter((q) => q.type === 'single').map((q) => q.id), state.lastOrders[`${orderKey}:s`]);
      const jIds = FX.smartShuffle(selected.filter((q) => q.type === 'judge').map((q) => q.id), state.lastOrders[`${orderKey}:j`]);
      state.lastOrders[`${orderKey}:s`] = sIds;
      state.lastOrders[`${orderKey}:j`] = jIds;
      selected = [...sIds, ...jIds].map((id) => BY_ID.get(id));
    }

    const ids = selected.map((q) => q.id);
    const actualMins = Math.max(5, Math.round((minutes * ids.length) / Math.max(1, count)));
    const now = Date.now();
    const durationSec = (customIds ? minutes : actualMins) * 60;
    const optOrders = buildOptionOrders(ids, state.prefs.shuffleOptions);

    state.activeExam = {
      orderKey,
      label: `${scopeLabel} (${ids.length}题)`,
      category: customIds ? null : (examScope === 'all' ? null : examScope),
      ids,
      index: 0,
      examAnswers: {},
      optionOrders: optOrders,
      durationSec,
      startedAt: now,
      endsAt: now + durationSec * 1000
    };
    session = {
      mode: 'exam',
      orderKey,
      label: state.activeExam.label,
      category: state.activeExam.category,
      ids,
      index: 0,
      roundAnswers: {},
      optionOrders: optOrders,
      examAnswers: {},
      overlapPct: null
    };
    state.studyMode = false;
    saveState();
    syncAllPrefsUI();

    updatePracticeChrome();
    switchView('practice');
    FX.Toast.show(`模拟考试开始（${ids.length} 题），限时 ${Math.round(durationSec / 60)} 分钟`, 'info', 2400);
    startExamTimerLoop();
  }

  function requestSubmitExam(originEvent = null) {
    if (!state.activeExam) return;
    if (session.mode !== 'exam') resumeActiveExam({ silent: true });
    const unansweredIdx = session.ids.findIndex((qid) => !session.examAnswers[qid]);
    const unansweredCnt = session.ids.filter((qid) => !session.examAnswers[qid]).length;
    if (unansweredCnt > 0) {
      openConfirm({
        title: `尚有 ${unansweredCnt} 题未作答`,
        desc: '未作答的题目将按答错计分并收录至错题本。你可以立即回去补答，或直接确认交卷。',
        okLabel: '确认交卷',
        cancelLabel: `补答 (${unansweredCnt})`,
        onOk: () => finalizeExamSubmission(originEvent),
        onCancel: () => {
          if (unansweredIdx >= 0) {
            session.index = unansweredIdx;
            renderQuestion({ instant: true });
          }
        }
      });
      return;
    }
    finalizeExamSubmission(originEvent);
  }

  function finalizeExamSubmission(originEvent = null) {
    const ex = state.activeExam;
    if (!ex) return;
    stopExamTimer();
    closeSheet();

    const examIds = ex.ids.slice();
    const answersMap = session.mode === 'exam' ? { ...session.examAnswers } : { ...(ex.examAnswers || {}) };
    const ox = originEvent && originEvent.clientX ? originEvent.clientX : window.innerWidth / 2;
    const oy = originEvent && originEvent.clientY ? originEvent.clientY : window.innerHeight / 2;
    const total = examIds.length;
    let correct = 0;
    const wrongIds = [];
    const now = Date.now();
    const need = state.prefs.masteryThreshold === 2 ? 2 : 1;

    examIds.forEach((qid) => {
      const q = BY_ID.get(qid);
      if (!q) return;
      const picked = answersMap[qid];
      if (picked) {
        const ok = picked === q.answer;
        // Sync actual answered questions back into global history so Home & Reports stay live!
        state.answers[qid] = { choice: picked, correct: ok, ts: now };
        if (ok) {
          correct += 1;
          const mRec = state.mistakes[qid];
          if (mRec) {
            mRec.correctStreak = (mRec.correctStreak || 0) + 1;
            if (mRec.correctStreak >= need) {
              delete state.mistakes[qid];
              state.masteredCount = (state.masteredCount || 0) + 1;
            }
          }
        } else {
          wrongIds.push(qid);
          recordMistake(qid, picked, now, false);
        }
      } else {
        wrongIds.push(qid);
        recordMistake(qid, '未作答', now, false);
      }
    });

    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    const elapsed = Math.max(1, Math.min(ex.durationSec, Math.round((now - ex.startedAt) / 1000)));
    const catSnapshot = getCategoryStats(examIds, answersMap);
    const scopeTitle = ex.label.replace(/\s*\(\d+题\)$/, '');

    lastExamResult = { score, correct, total, elapsed, wrongIds, catSnapshot, ids: examIds, examAnswers: answersMap };
    state.examHistory.unshift({
      date: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
      count: total, score, correct, durationSec: elapsed, scope: scopeTitle
    });
    state.examHistory = state.examHistory.slice(0, 12);
    state.activeExam = null;
    session.mode = 'exam-review';
    session.ids = examIds;
    saveState();
    syncMistakeBadges();
    syncActiveExamBar();

    FX.Feedback.celebrate();
    FX.playDistortionWave(ox, oy, () => {
      switchView('stats', { cancelWave: false });
      dom.reportTitle.textContent = '模拟考试成绩单';
      dom.reportSubtitle.textContent = `${ex.label} · 已同步作答记录，${wrongIds.length} 道错题已归档`;
      dom.examReceipt.classList.remove('hidden');
      dom.receiptScore.textContent = String(score);
      dom.receiptDetails.textContent = `答对 ${correct} / ${total} 题 · 用时 ${formatTime(elapsed)}`;
      dom.receiptGrade.className = 'receipt-pill';
      if (score >= 85) dom.receiptGrade.textContent = '优秀掌握';
      else if (score >= 60) { dom.receiptGrade.textContent = '顺利通过'; dom.receiptGrade.classList.add('mid'); }
      else { dom.receiptGrade.textContent = '仍需巩固'; dom.receiptGrade.classList.add('low'); }
      dom.btnReviewExamWrong.classList.toggle('hidden', wrongIds.length === 0);
      dom.btnReviewExamWrong.textContent = `复盘本次错题 (${wrongIds.length})`;
      renderStats(catSnapshot, lastExamResult);
    });
  }

  /* ---------- Mistake Book Operations ---------- */
  function recordMistake(qid, wrongChoice, ts = Date.now(), manual = false) {
    const prev = state.mistakes[qid];
    if (prev) {
      prev.count = manual ? prev.count : prev.count + 1;
      prev.lastWrongAt = ts;
      if (wrongChoice) prev.lastChoice = wrongChoice;
      prev.correctStreak = 0;
      if (manual) prev.manual = true;
    } else {
      state.mistakes[qid] = { count: 1, lastWrongAt: ts, lastChoice: wrongChoice || '', correctStreak: 0, manual };
    }
  }

  function removeMistakeWithUndo(qid, reasonLabel = '已移出错题本', { skipRender = false } = {}) {
    const backup = state.mistakes[qid] ? { ...state.mistakes[qid] } : null;
    if (!backup) return;
    const genAtRemoval = stateGeneration;
    delete state.mistakes[qid];
    state.masteredCount = (state.masteredCount || 0) + 1;
    saveState();
    syncMistakeBadges();
    if (!skipRender) {
      if (currentView === 'mistakes') renderMistakesView();
      if (currentView === 'practice') renderQuestion({ instant: true });
    }
    FX.Toast.show(reasonLabel, 'success', 3800, {
      action: {
        label: '撤销',
        onClick: () => {
          if (genAtRemoval !== stateGeneration) {
            FX.Toast.show('进度已重置，无法撤销该操作', 'info', 1600);
            return;
          }
          state.mistakes[qid] = backup;
          state.masteredCount = Math.max(0, (state.masteredCount || 0) - 1);
          saveState();
          syncMistakeBadges();
          if (currentView === 'mistakes') renderMistakesView();
          if (currentView === 'practice') renderQuestion({ instant: true });
        }
      }
    });
  }

  function toggleCurrentMistake() {
    if (session.mode === 'exam') return;
    clearTimeout(autoNextTimer);
    const qid = session.ids[session.index];
    if (!qid) return;
    FX.Feedback.tap();
    if (state.mistakes[qid]) removeMistakeWithUndo(qid, `原题 #${qid} 已移出错题本`);
    else {
      const rec = session.roundAnswers[qid] || state.answers[qid];
      recordMistake(qid, (rec && !rec.correct) ? rec.choice : '手动收录', Date.now(), true);
      saveState();
      syncMistakeBadges();
      renderQuestion({ instant: true });
      FX.Toast.show(`已加入错题本（#${qid}）`, 'warn', 1800);
    }
  }

  /* ---------- Practice Rendering & Spring Physics ---------- */
  function updatePracticeChrome() {
    const isExam = session.mode === 'exam';
    const isSeq = session.mode === 'sequential';
    const isRev = session.mode === 'exam-review';
    const hideShuffle = isExam || isRev;
    dom.practiceModeChip.textContent = session.label;
    dom.practiceModeChip.title = session.label;
    if (dom.mobilePracticeTitle) dom.mobilePracticeTitle.textContent = session.label;
    dom.examTimer.classList.toggle('hidden', !isExam);
    if (dom.mobileExamTimer) dom.mobileExamTimer.classList.toggle('hidden', !isExam);
    dom.studyToggleWrap.classList.toggle('hidden', isExam || isRev);
    if (dom.btnMobileStudy) dom.btnMobileStudy.classList.toggle('hidden', isExam || isRev);
    dom.btnQuickShuffle.classList.toggle('hidden', isExam || isSeq || isRev);
    if (dom.btnMobileShuffle) dom.btnMobileShuffle.classList.toggle('hidden', isExam || isSeq || isRev);
    dom.practicePrefs.classList.toggle('hidden', isExam || isRev);
    dom.gooeyCombo.classList.toggle('hidden', isExam || isRev || state.streak < 2);
    if (dom.mobileStreakRow) dom.mobileStreakRow.classList.toggle('hidden', isExam || isRev || state.streak < 2);
    dom.btnSubmitExam.classList.toggle('hidden', !isExam);
    if (dom.btnDockSubmit) dom.btnDockSubmit.classList.toggle('hidden', !isExam);
    dom.btnSidebarSubmit.classList.toggle('hidden', !isExam);
    dom.btnSheetSubmit.classList.toggle('hidden', !isExam);
    dom.btnSidebarShuffle.classList.toggle('hidden', hideShuffle);
    dom.btnSidebarShuffle.textContent = isSeq ? '切换为全新乱序 (R)' : '换一组全新顺序 (R)';
    dom.btnSheetShuffle.classList.toggle('hidden', hideShuffle);
    dom.btnSheetShuffle.textContent = isSeq ? '切换为全新乱序' : '换一组顺序';
    dom.btnSidebarMistakes.classList.toggle('hidden', isExam);
    dom.questionBeamWrap.classList.toggle('beam-active', isExam);
    syncAllPrefsUI();
  }

  function updateSwipePeeks(x, w) {
    if (!dom.swipePeekPrev || !dom.swipePeekNext || FX.isReducedMotion()) return;
    const thr = Math.max(48, w * 0.16);
    const showPrev = x > 14 && session.index > 0;
    const showNext = x < -14 && session.index < session.ids.length - 1;
    const prevP = showPrev ? Math.min(1, (x - 14) / thr) : 0;
    const nextP = showNext ? Math.min(1, (-x - 14) / thr) : 0;
    dom.swipePeekPrev.style.opacity = prevP.toFixed(3);
    dom.swipePeekPrev.style.transform = `translate3d(${(-10 + prevP * 10).toFixed(1)}px, -50%, 0) scale(${(0.92 + prevP * 0.08).toFixed(3)})`;
    dom.swipePeekNext.style.opacity = nextP.toFixed(3);
    dom.swipePeekNext.style.transform = `translate3d(${(10 - nextP * 10).toFixed(1)}px, -50%, 0) scale(${(0.92 + nextP * 0.08).toFixed(3)})`;
  }

  const cardSpring = new FX.SpringValue(0, (x) => {
    dom.questionCard.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) rotate(${(x * 0.011).toFixed(2)}deg)`;
    updateSwipePeeks(x, dom.deckViewport.offsetWidth || 360);
  });

  function renderQuestion({ instant = false, direction = 0 } = {}) {
    if (!session.ids.length) return;
    session.index = Math.max(0, Math.min(session.index, session.ids.length - 1));
    const qid = session.ids[session.index];
    const q = BY_ID.get(qid);
    if (!q) return;

    if (session.mode === 'sequential') { state.seqIndex = session.index; saveState(); }
    else if (session.mode === 'exam') { persistActiveExam(); }
    else if (session.mode !== 'exam-review') { persistActiveRound(); }

    const isExam = session.mode === 'exam';
    const isReview = session.mode === 'exam-review';
    const record = isExam ? null : (isReview
      ? (lastExamResult && lastExamResult.examAnswers[qid]
        ? { choice: lastExamResult.examAnswers[qid], correct: lastExamResult.examAnswers[qid] === q.answer }
        : null)
      : session.roundAnswers[qid]);
    const examPick = isExam ? session.examAnswers[qid] : null;
    const isFav = state.favorites.includes(qid);
    const isFlag = state.flagged.includes(qid);
    const mistakeRec = state.mistakes[qid];
    const opts = getRenderedOptions(q);
    const isOptShuffled = q.type === 'single' && !!session.optionOrders[qid];

    clearTimeout(swapTimer);
    if (!instant && !FX.isReducedMotion()) {
      dom.cardBody.classList.add('swapping');
      swapTimer = setTimeout(() => { dom.cardBody.classList.remove('swapping'); swapTimer = null; }, 115);
    } else dom.cardBody.classList.remove('swapping');

    const total = session.ids.length;
    const pos = session.index + 1;
    dom.questionCounter.textContent = `${pos} / ${total}`;
    dom.sheetTriggerLabel.textContent = `${pos}/${total}`;
    const progress = total > 0 ? pos / total : 0;
    dom.progressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
    if (dom.mobileProgressBar) dom.mobileProgressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
    dom.progressAria.setAttribute('aria-valuenow', String(Math.round(progress * 100)));

    dom.qTypeBadge.textContent = q.type === 'single' ? '单选题' : '判断题';
    dom.qCatBadge.textContent = q.category;
    dom.qIdBadge.textContent = `#${q.id}`;
    dom.qOptShuffledBadge.classList.toggle('hidden', !isOptShuffled);
    dom.btnWrongToggle.classList.toggle('hidden', isExam);
    dom.btnWrongToggle.classList.toggle('active-wrong', !!mistakeRec);
    dom.btnWrongToggle.setAttribute('aria-pressed', String(!!mistakeRec));
    dom.btnWrongToggle.setAttribute('aria-label', mistakeRec ? '移出错题本' : '加入错题本');
    dom.btnFav.classList.toggle('active-fav', isFav);
    dom.btnFav.setAttribute('aria-pressed', String(isFav));
    dom.btnFav.setAttribute('aria-label', isFav ? '取消收藏' : '收藏题目');
    dom.btnFlag.classList.toggle('active-flag', isFlag);
    dom.btnFlag.setAttribute('aria-pressed', String(isFlag));
    dom.btnFlag.setAttribute('aria-label', isFlag ? '取消标疑' : '标疑');

    dom.questionStem.textContent = q.question;
    if (!isExam && !isReview && state.streak >= 2) {
      dom.gooeyCombo.classList.remove('hidden');
      dom.comboText.textContent = `连对 ${state.streak}`;
      if (dom.mobileStreakRow && dom.mobileStreakText) {
        dom.mobileStreakRow.classList.remove('hidden');
        dom.mobileStreakText.textContent = `连对 ${state.streak} 题`;
      }
    } else {
      dom.gooeyCombo.classList.add('hidden');
      if (dom.mobileStreakRow) dom.mobileStreakRow.classList.add('hidden');
    }

    const reveal = !isExam && (state.studyMode || !!record || isReview);
    const okSvg = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const badSvg = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

    dom.optionsList.innerHTML = opts.map((opt) => {
      const cls = ['option-btn'];
      let stateIcon = '';
      if (isExam) { if (examPick === opt.origKey) cls.push('selected'); }
      else if (reveal) {
        cls.push('locked');
        if (opt.origKey === q.answer) { cls.push('correct'); stateIcon = okSvg; }
        else if (record && record.choice === opt.origKey) { cls.push('wrong'); stateIcon = badSvg; }
        else cls.push('dimmed');
      }
      const checked = isExam ? examPick === opt.origKey : !!(record && record.choice === opt.origKey);
      return `<button class="${cls.join(' ')}" type="button" role="radio" aria-checked="${checked}" aria-disabled="${reveal}" data-orig-key="${escapeHtml(opt.origKey)}"><span class="option-key">${escapeHtml(opt.displayKey)}</span><span class="option-text">${escapeHtml(opt.text)}</span><span class="option-state-icon" aria-hidden="true">${stateIcon}</span></button>`;
    }).join('');

    if (reveal) {
      dom.answerPanel.classList.remove('hidden', 'verdict-ok', 'verdict-bad', 'verdict-study');
      const rightOpt = opts.find((o) => o.origKey === q.answer);
      const pickedOpt = record ? opts.find((o) => o.origKey === record.choice) : null;
      if (state.studyMode && !record && !isReview) {
        dom.answerPanel.classList.add('verdict-study');
        dom.answerVerdict.textContent = '背题模式 · 参考答案';
      } else if (record && record.correct) {
        dom.answerPanel.classList.add('verdict-ok');
        dom.answerVerdict.textContent = '回答正确';
      } else {
        dom.answerPanel.classList.add('verdict-bad');
        dom.answerVerdict.textContent = record ? `回答错误（你选了 ${pickedOpt ? pickedOpt.displayKey : record.choice}）` : '未作答 · 参考答案';
      }
      const rightLabel = q.type === 'judge' ? q.answerText : (rightOpt ? rightOpt.displayKey : q.answer);
      dom.answerKeyPill.textContent = `正确答案：${rightLabel}`;
      dom.answerDetail.textContent = q.type === 'judge'
        ? `本题判断结果为「${q.answerText}」。`
        : (isOptShuffled
          ? `正确项为「${q.answerText}」（当前位置 ${rightLabel}，原题库选项 ${q.answer}）。`
          : `正确选项为 ${q.answer}：${q.answerText}`);

      dom.wrongRepeatBadge.classList.toggle('hidden', !mistakeRec);
      if (mistakeRec) dom.wrongRepeatBadge.textContent = `错题本 · 累计错 ${mistakeRec.count} 次`;
      const showMastery = !!mistakeRec && state.prefs.masteryThreshold === 2 && mistakeRec.correctStreak > 0;
      dom.masteryProgressBadge.classList.toggle('hidden', !showMastery);
      if (showMastery) dom.masteryProgressBadge.textContent = `再答对 ${Math.max(1, 2 - mistakeRec.correctStreak)} 次移出`;

      const labMeta = LAB_LINK_MAP[qid];
      dom.btnOpenLabLink.classList.toggle('hidden', !labMeta);
      if (labMeta) {
        dom.btnOpenLabLink.textContent = labMeta.label;
        dom.btnOpenLabLink.dataset.labTarget = labMeta.id;
      }
      dom.btnRelatedTopic.textContent = `乱序练「${q.category}」→`;
    } else dom.answerPanel.classList.add('hidden');

    const atStart = session.index <= 0;
    dom.btnPrev.disabled = atStart;
    if (dom.btnDockPrev) dom.btnDockPrev.disabled = atStart;
    let nextHtml;
    if (isExam && session.index >= total - 1) nextHtml = `<span>检查交卷</span>`;
    else if (!isExam && session.index >= total - 1) nextHtml = `<span>本轮小结</span>`;
    else nextHtml = `<span>下一题</span><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>`;
    dom.btnNext.disabled = false;
    dom.btnNext.innerHTML = nextHtml;
    if (dom.btnDockNext) {
      dom.btnDockNext.disabled = false;
      dom.btnDockNext.innerHTML = nextHtml;
    }

    if (instant || FX.isReducedMotion()) cardSpring.set(0);
    else if (direction !== 0) { cardSpring.set(direction > 0 ? 44 : -44); cardSpring.to(0, { response: 0.28, damping: 1.0 }); }
    else cardSpring.set(0);

    highlightCurrentMatrixCell();
  }

  function selectOptionByOrigKey(origKey, { fromKeyboard = false } = {}) {
    if (!session.ids.length) return;
    const qid = session.ids[session.index];
    const q = BY_ID.get(qid);
    if (!q || !q.options.some((o) => o.key === origKey)) return;

    if (session.mode === 'exam') {
      clearTimeout(autoNextTimer);
      session.examAnswers[qid] = origKey;
      persistActiveExam();
      FX.Feedback.tap();
      renderQuestion({ instant: true });
      updateMatrixCell(qid);
      if (session.index < session.ids.length - 1) {
        autoNextTimer = setTimeout(() => goNext({ instant: fromKeyboard }), fromKeyboard ? 70 : 160);
      }
      return;
    }

    // Strict guard: never allow changing a revealed answer to inflate streaks or drop mistakes
    if (state.studyMode || session.mode === 'exam-review' || session.roundAnswers[qid]) return;

    clearTimeout(autoNextTimer);
    const isCorrect = origKey === q.answer;
    const now = Date.now();
    state.answers[qid] = { choice: origKey, correct: isCorrect, ts: now };
    session.roundAnswers[qid] = { choice: origKey, correct: isCorrect };

    if (isCorrect) {
      state.streak = (state.streak || 0) + 1;
      if (state.streak > (state.bestStreak || 0)) state.bestStreak = state.streak;
      if (state.streak >= 2) {
        dom.gooeyCombo.classList.remove('pulse');
        void dom.gooeyCombo.offsetWidth;
        dom.gooeyCombo.classList.add('pulse');
      }
      if (state.streak === 5 || state.streak === 10 || state.streak === 20 || state.streak % 25 === 0) {
        FX.Feedback.milestone();
        FX.Toast.show(`连对 ${state.streak} 题！`, 'success', 1900);
      } else FX.Feedback.correct(state.streak);

      const mRec = state.mistakes[qid];
      if (mRec) {
        mRec.correctStreak = (mRec.correctStreak || 0) + 1;
        const need = state.prefs.masteryThreshold === 2 ? 2 : 1;
        if (mRec.correctStreak >= need) {
          removeMistakeWithUndo(qid, `已攻克 #${qid}，已自动移出错题本`, { skipRender: true });
        }
      }
    } else {
      state.streak = 0;
      recordMistake(qid, origKey, now, false);
      FX.Feedback.wrong();
    }

    saveState();
    syncMistakeBadges();
    renderQuestion({ instant: true });
    updateMatrixCell(qid);
    if ((!isCorrect || !state.prefs.autoNext) && window.innerWidth < 1024 && dom.answerPanel && dom.views.practice) {
      requestAnimationFrame(() => {
        const panelRect = dom.answerPanel.getBoundingClientRect();
        const scrollerRect = dom.views.practice.getBoundingClientRect();
        if (panelRect.bottom > scrollerRect.bottom - 6) {
          dom.views.practice.scrollBy({
            top: panelRect.bottom - scrollerRect.bottom + 14,
            behavior: FX.isReducedMotion() ? 'auto' : 'smooth'
          });
        }
      });
    }

    const isLast = session.index >= session.ids.length - 1;
    if (isCorrect && state.prefs.autoNext) {
      if (!isLast) autoNextTimer = setTimeout(() => goNext({ instant: fromKeyboard }), fromKeyboard ? 240 : 360);
      else if (!roundSummaryShown) autoNextTimer = setTimeout(() => openRoundCompleteModal(), 340);
    }
  }

  function openRoundCompleteModal() {
    clearTimeout(autoNextTimer);
    rememberFocus();
    roundSummaryShown = true;
    const total = session.ids.length;
    const answered = Object.values(session.roundAnswers);
    const done = answered.length;
    const ok = answered.filter((r) => r.correct).length;
    const acc = done > 0 ? Math.round((ok / done) * 100) : 0;
    const mistakeCnt = Object.keys(state.mistakes).length;
    dom.roundModalTitle.textContent = `「${session.label}」本轮完成`;
    dom.roundAcc.textContent = done > 0 ? `${acc}%` : '--';
    dom.roundDesc.textContent = `本轮作答 ${done} / ${total} 题 · 答对 ${ok} 题 · 当前待消错题 ${mistakeCnt} 题`;
    dom.btnRoundMistakes.classList.toggle('hidden', mistakeCnt === 0);
    dom.roundModal.classList.add('open');
    syncOverlayLock();
  }
  function closeRoundModal() {
    if (!dom.roundModal.classList.contains('open')) return;
    dom.roundModal.classList.remove('open');
    syncOverlayLock();
    restoreFocus();
  }

  function goPrev({ instant = false } = {}) {
    clearTimeout(autoNextTimer);
    if (session.index > 0) {
      session.index -= 1;
      if (dom.views.practice) dom.views.practice.scrollTop = 0;
      renderQuestion({ instant, direction: -1 });
    }
  }
  function goNext({ instant = false } = {}) {
    clearTimeout(autoNextTimer);
    if (session.index >= session.ids.length - 1) {
      if (session.mode === 'exam') requestSubmitExam();
      else openRoundCompleteModal();
      return;
    }
    session.index += 1;
    if (dom.views.practice) dom.views.practice.scrollTop = 0;
    renderQuestion({ instant, direction: 1 });
  }

  function toggleFav() {
    const qid = session.ids[session.index];
    if (!qid) return;
    const idx = state.favorites.indexOf(qid);
    if (idx >= 0) { state.favorites.splice(idx, 1); FX.Toast.show('已取消收藏', 'info', 1300); }
    else { state.favorites.push(qid); FX.Toast.show('已加入收藏夹', 'success', 1300); }
    FX.Feedback.tap();
    saveState();
    renderQuestion({ instant: true });
  }

  function toggleFlag() {
    const qid = session.ids[session.index];
    if (!qid) return;
    const idx = state.flagged.indexOf(qid);
    if (idx >= 0) state.flagged.splice(idx, 1); else state.flagged.push(qid);
    FX.Feedback.tap();
    saveState();
    renderQuestion({ instant: true });
    updateMatrixCell(qid);
  }

  /* ---------- Answer Matrix (inner container scroll only — zero viewport jump) ---------- */
  function getMatrixCellClass(qid, idx) {
    const cls = ['matrix-cell'];
    if (idx === session.index) cls.push('current');
    if (session.mode === 'exam') { if (session.examAnswers[qid]) cls.push('is-answered'); }
    else if (session.mode === 'exam-review') {
      const picked = lastExamResult && lastExamResult.examAnswers[qid];
      const q = BY_ID.get(qid);
      if (picked && q) cls.push(picked === q.answer ? 'is-correct' : 'is-wrong');
    } else {
      const rec = session.roundAnswers[qid];
      if (rec) cls.push(rec.correct ? 'is-correct' : 'is-wrong');
    }
    if (state.flagged.includes(qid)) cls.push('is-flagged');
    return cls.join(' ');
  }

  function matchesMatrixFilter(qid) {
    if (matrixFilter === 'all') return true;
    if (matrixFilter === 'flagged') return state.flagged.includes(qid);
    if (matrixFilter === 'wrong') {
      if (session.mode === 'exam') return !!state.mistakes[qid];
      const rr = session.roundAnswers[qid];
      return (rr && !rr.correct) || !!state.mistakes[qid];
    }
    if (matrixFilter === 'unanswered') return session.mode === 'exam' ? !session.examAnswers[qid] : !session.roundAnswers[qid];
    return true;
  }

  function renderMatrix() {
    const answered = session.mode === 'exam' ? Object.keys(session.examAnswers).length : Object.keys(session.roundAnswers).length;
    const summaryText = `${answered} / ${session.ids.length}`;
    dom.sidebarSummary.textContent = summaryText;
    dom.sheetSummary.textContent = summaryText;
    const rows = [];
    session.ids.forEach((qid, idx) => {
      if (!matchesMatrixFilter(qid)) return;
      rows.push(`<button class="${getMatrixCellClass(qid, idx)}" data-idx="${idx}" data-qid="${qid}" type="button">${idx + 1}</button>`);
    });
    const html = rows.length ? rows.join('') : `<div class="empty-hint" style="grid-column: 1 / -1; text-align:center; padding: 18px 0;">当前筛选下暂无题目</div>`;
    dom.desktopMatrixGrid.innerHTML = html;
    dom.mobileMatrixGrid.innerHTML = html;
  }

  function updateMatrixCell(qid) {
    const answered = session.mode === 'exam' ? Object.keys(session.examAnswers).length : Object.keys(session.roundAnswers).length;
    const summaryText = `${answered} / ${session.ids.length}`;
    dom.sidebarSummary.textContent = summaryText;
    dom.sheetSummary.textContent = summaryText;
    const idx = session.ids.indexOf(qid);
    if (idx < 0) return;
    document.querySelectorAll(`.matrix-cell[data-qid="${qid}"]`).forEach((el) => { el.className = getMatrixCellClass(qid, idx); });
  }

  function highlightCurrentMatrixCell() {
    document.querySelectorAll('.matrix-cell.current').forEach((el) => el.classList.remove('current'));
    [dom.desktopMatrixGrid, dom.mobileMatrixGrid].forEach((container) => {
      if (!container) return;
      const cell = container.querySelector(`.matrix-cell[data-idx="${session.index}"]`);
      if (!cell) return;
      cell.classList.add('current');
      if (container.offsetParent === null) return; // Don't scroll hidden container
      const top = cell.offsetTop;
      const bottom = top + cell.offsetHeight;
      if (top < container.scrollTop) {
        container.scrollTop = Math.max(0, top - 6);
      } else if (bottom > container.scrollTop + container.clientHeight) {
        container.scrollTop = bottom - container.clientHeight + 6;
      }
    });
  }

  function syncFilterButtons() {
    document.querySelectorAll('.mini-filter').forEach((b) => b.classList.toggle('active', b.dataset.filter === matrixFilter));
  }

  /* ---------- Dedicated Mistake Notebook ---------- */
  function getAllMistakeEntries() {
    return Object.entries(state.mistakes).map(([id, rec]) => ({ id: Number(id), q: BY_ID.get(Number(id)), rec })).filter((x) => !!x.q);
  }

  function getFilteredMistakeEntries() {
    const all = getAllMistakeEntries();
    const qStr = mkSearch.trim().toLowerCase();
    let filtered = all.filter(({ id, q, rec }) => {
      if (mkFilter === 'freq' && rec.count < 2) return false;
      if (mkFilter === 'single' && q.type !== 'single') return false;
      if (mkFilter === 'judge' && q.type !== 'judge') return false;
      if (CATEGORIES.includes(mkFilter) && q.category !== mkFilter) return false;
      if (qStr) {
        if (/^\d+$/.test(qStr)) { if (String(id) !== qStr && !String(id).startsWith(qStr)) return false; }
        else {
          const hit = q.question.toLowerCase().includes(qStr) || q.answerText.toLowerCase().includes(qStr) ||
            q.category.toLowerCase().includes(qStr) || q.options.some((o) => o.text.toLowerCase().includes(qStr));
          if (!hit) return false;
        }
      }
      return true;
    });
    if (mkSort === 'count') filtered.sort((a, b) => (b.rec.count - a.rec.count) || (b.rec.lastWrongAt - a.rec.lastWrongAt) || (a.id - b.id));
    else if (mkSort === 'recent') filtered.sort((a, b) => (b.rec.lastWrongAt - a.rec.lastWrongAt) || (b.rec.count - a.rec.count));
    else if (mkSort === 'id') filtered.sort((a, b) => a.id - b.id);
    else if (mkSort === 'random') {
      const rank = new Map(mkRandomOrder.map((id, i) => [id, i]));
      filtered.sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
    }
    return filtered;
  }

  function renderMistakesView() {
    syncMistakeBadges();
    const all = getAllMistakeEntries();
    const freqCnt = all.filter((x) => x.rec.count >= 2).length;
    const singleCnt = all.filter((x) => x.q.type === 'single').length;
    const judgeCnt = all.filter((x) => x.q.type === 'judge').length;

    dom.mkTotal.textContent = String(all.length);
    dom.mkFreq.textContent = String(freqCnt);
    dom.mkMastered.textContent = String(state.masteredCount || 0);
    dom.mkWeakCat.textContent = getMistakeWeakestCategory();
    dom.btnMistakesPracticeAll.disabled = all.length === 0;
    dom.btnMistakesPracticeFreq.disabled = freqCnt === 0;
    dom.btnMistakesExam.disabled = all.length === 0;
    dom.btnExportMistakes.disabled = all.length === 0;

    document.querySelectorAll('.mk-rule-btn[data-mastery]').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.mastery) === state.prefs.masteryThreshold));
    document.querySelectorAll('.mk-sort-chip').forEach((chip) => chip.classList.toggle('active', chip.dataset.sort === mkSort));

    const catCounts = {};
    all.forEach(({ q }) => { catCounts[q.category] = (catCounts[q.category] || 0) + 1; });
    const chips = [
      { key: 'all', label: `全部 (${all.length})` },
      { key: 'freq', label: `高频 (${freqCnt})` },
      { key: 'single', label: `单选 (${singleCnt})` },
      { key: 'judge', label: `判断 (${judgeCnt})` }
    ];
    CATEGORIES.forEach((c) => { if (catCounts[c]) chips.push({ key: c, label: `${c} (${catCounts[c]})` }); });
    dom.mkFilterChips.innerHTML = chips.map((c) =>
      `<button class="mk-filter-chip ${mkFilter === c.key ? 'active' : ''}" data-mk-filter="${escapeHtml(c.key)}" type="button">${escapeHtml(c.label)}</button>`
    ).join('');

    const list = getFilteredMistakeEntries();
    if (!all.length) {
      dom.mkMoreWrap.classList.add('hidden');
      dom.mistakesList.innerHTML = `
        <div class="mk-empty-state">
          <span class="mk-empty-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
          <h3 class="mk-empty-title">错题本目前是空的</h3>
          <p class="mk-empty-desc">刷题或模考中答错的题目会自动收录到这里，也可以在答题时按 W 手动收藏难记题。</p>
          <button class="btn btn-primary" id="btn-mk-empty-start" type="button">开始全新乱序刷题</button>
        </div>
      `;
      const btn = document.getElementById('btn-mk-empty-start');
      if (btn) btn.addEventListener('click', () => startSession('random'));
      return;
    }

    if (!list.length) {
      dom.mkMoreWrap.classList.add('hidden');
      dom.mistakesList.innerHTML = `
        <div class="mk-empty-state">
          <h3 class="mk-empty-title">当前筛选条件下没有错题</h3>
          <p class="mk-empty-desc">试试清空搜索关键词，或切换到「全部」。</p>
          <button class="btn btn-secondary" id="btn-mk-reset-filter" type="button">重置筛选</button>
        </div>
      `;
      const btn = document.getElementById('btn-mk-reset-filter');
      if (btn) btn.addEventListener('click', () => { mkFilter = 'all'; mkSearch = ''; dom.mkSearchInput.value = ''; renderMistakesView(); });
      return;
    }

    const qTrim = mkSearch.trim().slice(0, 60);
    const escRe = qTrim ? new RegExp(`(${qTrim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi') : null;
    const shown = list.slice(0, mkLimit);
    const need2 = state.prefs.masteryThreshold === 2;

    dom.mistakesList.innerHTML = shown.map(({ id, q, rec }) => {
      const sevClass = rec.count >= 3 ? 'sev-critical' : (rec.count >= 2 ? 'sev-high' : '');
      const stemHtml = escRe ? escapeHtml(q.question).replace(escRe, '<mark>$1</mark>') : escapeHtml(q.question);
      const isFav = state.favorites.includes(id);
      const isExpanded = mkExpanded.has(id);
      const isRetest = mkRetestOpen.has(id);
      const retestRes = mkRetestResult[id];

      const wrongText = (() => {
        if (!rec.lastChoice) return '未记录';
        if (rec.lastChoice === '手动收录' || rec.lastChoice === '未作答') return rec.lastChoice;
        const found = q.options.find((o) => o.key === rec.lastChoice);
        return found ? `${rec.lastChoice}（${found.text}）` : rec.lastChoice;
      })();
      const rightText = q.type === 'judge' ? q.answerText : `${q.answer}（${q.answerText}）`;
      const masteryDots = need2
        ? `<span class="mk-mastery-dots" title="连对2次自动移出">掌握 <i class="mk-dot ${rec.correctStreak >= 1 ? 'lit' : ''}"></i><i class="mk-dot ${rec.correctStreak >= 2 ? 'lit' : ''}"></i></span>`
        : '';

      const optsDrawer = q.options.map((o) => {
        const cls = ['mk-opt-line'];
        if (o.key === q.answer) cls.push('is-ok');
        else if (o.key === rec.lastChoice) cls.push('is-last-wrong');
        return `<div class="${cls.join(' ')}"><span class="mk-retest-key">${escapeHtml(o.key)}.</span><span>${escapeHtml(o.text)}</span></div>`;
      }).join('');

      const retestOpts = getRenderedOptions(q, mkRetestOptOrders).map((o) => {
        const cls = ['mk-retest-opt'];
        if (retestRes) {
          cls.push('locked');
          if (o.origKey === q.answer) cls.push('is-ok');
          else if (o.origKey === retestRes.choice) cls.push('is-bad');
        }
        return `<button class="${cls.join(' ')}" data-retest-qid="${id}" data-retest-key="${escapeHtml(o.origKey)}" aria-disabled="${!!retestRes}" type="button"><span class="mk-retest-key">${escapeHtml(o.displayKey)}.</span><span>${escapeHtml(o.text)}</span></button>`;
      }).join('');

      const retestHint = retestRes
        ? (retestRes.correct
          ? `答对了！${need2 ? `已连对 ${rec.correctStreak}/2 次，再对 1 次自动移出。` : '已更新掌握度。'}`
          : '又选错了，建议再读一遍题干后再盲测一次。')
        : (mkRetestOptOrders[id] ? '原地盲测（选项已打乱）：请选择正确答案' : '原地盲测：请重新选择正确答案');

      return `
        <article class="mk-card ${sevClass}" data-mk-id="${id}">
          <div class="mk-card-head">
            <div class="mk-card-tags">
              <span class="mk-sev-badge ${rec.count >= 2 ? 'high' : ''}">错 ${rec.count} 次</span>
              <span class="q-badge q-badge-type">${q.type === 'single' ? '单选' : '判断'}</span>
              <span class="q-badge q-badge-cat">${escapeHtml(q.category)}</span>
              <span class="q-badge q-badge-id">#${id}</span>
              ${masteryDots}
            </div>
            <span class="mk-time">${escapeHtml(formatRelativeTime(rec.lastWrongAt))}</span>
          </div>
          <h3 class="mk-stem">${stemHtml}</h3>
          ${!isRetest ? `
            <div class="mk-diff-strip">
              <span>上次误选：<span class="mk-ans-bad">${escapeHtml(wrongText)}</span></span>
              <span>正确答案：<span class="mk-ans-ok">${escapeHtml(rightText)}</span></span>
            </div>
          ` : `
            <div class="mk-retest-panel open">
              <span class="mk-retest-hint">${retestHint}</span>
              ${retestOpts}
              ${retestRes ? `<button class="text-link-btn" style="align-self:flex-start; margin-top:4px;" data-mk-act="retest-again" data-id="${id}" type="button">再盲测一次 →</button>` : ''}
            </div>
          `}
          <div class="mk-options-drawer ${isExpanded && !isRetest ? 'open' : ''}">${optsDrawer}</div>
          <div class="mk-card-actions">
            <div class="mk-btn-group">
              <button class="mk-action-btn primary" data-mk-act="retest" data-id="${id}" type="button">${isRetest ? '显示答案' : '原地盲测'}</button>
              <button class="mk-action-btn" data-mk-act="toggle-opts" data-id="${id}" type="button">${isExpanded && !isRetest ? '收起选项' : '展开选项'}</button>
              <button class="mk-action-btn" data-mk-act="solo" data-id="${id}" type="button">单题刷题</button>
            </div>
            <div class="mk-btn-group">
              <button class="mk-action-btn ${isFav ? 'fav-on' : ''}" data-mk-act="fav" data-id="${id}" type="button">${isFav ? '已收藏' : '收藏'}</button>
              <button class="mk-action-btn danger" data-mk-act="remove" data-id="${id}" type="button">移出</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    const remaining = list.length - shown.length;
    dom.mkMoreWrap.classList.toggle('hidden', remaining <= 0);
    if (remaining > 0) dom.btnMkLoadMore.textContent = `加载更多错题（剩余 ${remaining} 题）`;
  }

  function exportMistakesMarkdown() {
    const list = getAllMistakeEntries().sort((a, b) => (b.rec.count - a.rec.count) || (a.id - b.id));
    if (!list.length) { FX.Toast.show('当前没有错题可导出', 'info'); return; }
    const lines = [
      `# 市场营销 500 题 · 个人错题本`, ``,
      `- 导出时间：${new Date().toLocaleString('zh-CN')}`,
      `- 待消灭错题数：${list.length}`,
      `- 高频错题（≥2 次）：${list.filter((x) => x.rec.count >= 2).length}`, ``
    ];
    list.forEach(({ id, q, rec }, idx) => {
      lines.push(`## ${idx + 1}. [原题 #${id} · ${q.category} · 错 ${rec.count} 次] ${q.question}`, '');
      q.options.forEach((o) => lines.push(`- ${o.key}. ${o.text}`));
      lines.push('', `**正确答案：${q.type === 'judge' ? q.answerText : `${q.answer}（${q.answerText}）`}**  `);
      if (rec.lastChoice) lines.push(`*上次误选：${rec.lastChoice}*`);
      lines.push('');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marketing-mistakes-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    FX.Toast.show(`已导出 ${list.length} 道错题为 Markdown`, 'success');
  }

  /* ---------- Interruptible Physics Spring Bottom Sheets ---------- */
  let answerSheetCtrl = null;
  let settingsSheetCtrl = null;

  function openSheet() {
    clearTimeout(autoNextTimer);
    if (settingsOpen) closeSettingsSheet();
    rememberFocus();
    renderMatrix();
    if (answerSheetCtrl) answerSheetCtrl.open();
    requestAnimationFrame(() => highlightCurrentMatrixCell());
  }

  function closeSheet() {
    if (answerSheetCtrl) answerSheetCtrl.close();
  }

  function openSettingsSheet() {
    clearTimeout(autoNextTimer);
    if (sheetOpen) closeSheet();
    rememberFocus();
    syncAllPrefsUI();
    if (settingsSheetCtrl) settingsSheetCtrl.open();
  }

  function closeSettingsSheet() {
    if (settingsSheetCtrl) settingsSheetCtrl.close();
  }

  function bindSheetGesture() {
    answerSheetCtrl = new FX.SpringSheet({
      sheet: dom.answerSheet,
      backdrop: dom.sheetBackdrop,
      handleZone: dom.sheetHandleZone,
      scrollEl: dom.mobileMatrixGrid,
      onOpenChange: (isOpen) => {
        sheetOpen = isOpen;
        syncOverlayLock();
        if (!isOpen) restoreFocus();
      }
    });
    settingsSheetCtrl = new FX.SpringSheet({
      sheet: dom.settingsSheet,
      backdrop: dom.settingsBackdrop,
      handleZone: dom.settingsHandleZone,
      scrollEl: dom.settingsSheetBody,
      onOpenChange: (isOpen) => {
        settingsOpen = isOpen;
        syncOverlayLock();
        if (!isOpen) restoreFocus();
      }
    });
  }

  /* ---------- Horizontal 1:1 Card Swipe (Edge-Back-Swipe Protected + Live Peek) ---------- */
  function bindCardSwipe() {
    const viewport = dom.deckViewport;
    let activeId = null, startX = 0, startY = 0, committed = false, aborted = false, history = [];

    viewport.addEventListener('pointerdown', (e) => {
      if (activeId !== null || e.target.closest('button, a, input, label, .answer-detail')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType !== 'mouse' && (e.clientX < 24 || e.clientX > window.innerWidth - 24)) return;
      activeId = e.pointerId; startX = e.clientX; startY = e.clientY;
      committed = false; aborted = false;
      history = [{ x: e.clientX, t: performance.now() }];
    });

    viewport.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId || aborted) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!committed) {
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.15) { aborted = true; return; }
        committed = true;
        try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
        cardSpring.stop();
      }
      const w = viewport.offsetWidth || 360;
      const atEdge = (session.index <= 0 && dx > 0) || (session.index >= session.ids.length - 1 && dx < 0);
      const mapped = atEdge ? FX.rubberband(dx, w, 0.55) : dx;
      cardSpring.value = mapped;
      dom.questionCard.style.transform = `translate3d(${mapped.toFixed(2)}px, 0, 0) rotate(${(mapped * 0.011).toFixed(2)}deg)`;
      updateSwipePeeks(mapped, w);
      history.push({ x: e.clientX, t: performance.now() });
      if (history.length > 6) history.shift();
    });

    function release(e) {
      if (e.pointerId !== activeId) return;
      activeId = null;
      if (!committed) return;
      const w = viewport.offsetWidth || 360;
      let vx = 0;
      if (history.length >= 2) {
        const a = history[0], b = history[history.length - 1];
        vx = (b.x - a.x) / (Math.max(1, b.t - a.t) / 1000);
      }
      const projected = cardSpring.value + FX.projectMomentum(vx, 0.996);
      if ((projected < -w * 0.28 || vx < -490) && session.index < session.ids.length - 1) {
        clearTimeout(autoNextTimer);
        updateSwipePeeks(0, w);
        session.index += 1;
        renderQuestion({ direction: 1 });
      } else if ((projected > w * 0.28 || vx > 490) && session.index > 0) {
        clearTimeout(autoNextTimer);
        updateSwipePeeks(0, w);
        session.index -= 1;
        renderQuestion({ direction: -1 });
      } else {
        cardSpring.to(0, { velocity: vx, response: 0.32, damping: 0.86 });
      }
    }

    viewport.addEventListener('pointerup', release);
    viewport.addEventListener('pointercancel', release);
  }

  /* ---------- VisualViewport Locked App-Shell & Software Keyboard Manager ---------- */
  function bindMobileKeyboard() {
    let baseH = window.innerHeight;
    const isEditable = (el) => el && el.tagName && /^(input|textarea|select)$/i.test(el.tagName);

    function syncViewport() {
      const vv = window.visualViewport;
      const h = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
      document.documentElement.style.setProperty('--vvh', `${Math.round(h)}px`);
      // Guard against iOS Safari visualViewport offset drift when keyboard dismisses
      if (vv && vv.offsetTop > 0 && window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
      const editing = isEditable(document.activeElement);
      if (!editing && h > baseH - 40) baseH = h;
      document.body.classList.toggle('kbd-open', editing && (baseH - h > 110));
    }

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
    }
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('orientationchange', () => setTimeout(syncViewport, 180), { passive: true });
    document.addEventListener('focusin', () => setTimeout(syncViewport, 80));
    document.addEventListener('focusout', () => setTimeout(() => {
      document.body.classList.remove('kbd-open');
      syncViewport();
    }, 100));
    syncViewport();
    // Unlock immediate :active feedback on iOS Safari
    window.addEventListener('touchstart', () => {}, { passive: true });
  }

  /* ---------- Spotlight Hover ---------- */
  function bindCardSpotlight() {
    const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (!dom.cardSpotlight) return;
    let rafPending = false, lastE = null;
    dom.questionCard.addEventListener('pointermove', (e) => {
      if (!fineHover.matches) return;
      lastE = e;
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        if (!lastE) return;
        const r = dom.questionCard.getBoundingClientRect();
        dom.cardSpotlight.style.background = `radial-gradient(360px circle at ${lastE.clientX - r.left}px ${lastE.clientY - r.top}px, var(--spotlight-color), transparent 60%)`;
      });
    });
  }

  /* ---------- Dynamic Exam Setup (honest counts when scope < preset!) ---------- */
  const EXAM_PRESETS = [
    { req: 20, mins: 10, badge: '快速测验', descAll: '适合碎片时间' },
    { req: 50, mins: 25, badge: '推荐标准卷', descAll: '26单选 + 24判断', featured: true },
    { req: 100, mins: 45, badge: '全真综合卷', descAll: '52单选 + 48判断' }
  ];

  function renderExamSetup() {
    const scopeButtons = [`<button class="scope-chip ${examScope === 'all' ? 'active' : ''}" data-scope="all" type="button">全部章节 (${BANK.length})</button>`];
    CATEGORIES.forEach((c) => {
      const cnt = BANK.filter((q) => q.category === c).length;
      scopeButtons.push(`<button class="scope-chip ${examScope === c ? 'active' : ''}" data-scope="${escapeHtml(c)}" type="button">${escapeHtml(c)} (${cnt})</button>`);
    });
    dom.examScopeChips.innerHTML = scopeButtons.join('');

    const poolCnt = examScope === 'all' ? BANK.length : BANK.filter((q) => q.category === examScope).length;
    dom.examPresetGrid.innerHTML = EXAM_PRESETS.map((p) => {
      const actual = Math.min(p.req, poolCnt);
      const capped = actual < p.req;
      const mins = capped ? Math.max(5, Math.round((p.mins * actual) / p.req)) : p.mins;
      const sub = examScope === 'all'
        ? `限时 ${mins} 分钟 · ${p.descAll}`
        : (capped ? `限时 ${mins} 分钟 · 该章共 ${poolCnt} 题（已自动封顶）` : `限时 ${mins} 分钟 · 仅限「${examScope}」`);
      return `
        <button class="preset-card ${p.featured ? 'featured' : ''} ${capped ? 'is-capped' : ''}"
                data-exam-count="${actual}" data-exam-mins="${mins}" type="button">
          <span class="preset-badge">${capped ? `整章全卷` : p.badge}</span>
          <span class="preset-num tabular">${actual} 题</span>
          <span class="preset-time">${escapeHtml(sub)}</span>
        </button>
      `;
    }).join('');

    dom.examHistoryList.innerHTML = state.examHistory.length
      ? state.examHistory.map((h) => `
          <div class="history-row">
            <span title="${escapeHtml(h.scope)} · ${h.count} 题 · ${escapeHtml(h.date)}"><strong>${escapeHtml(h.scope)}</strong> · ${h.count} 题 · ${escapeHtml(h.date)}</span>
            <span class="tabular ${h.score >= 85 ? 'text-success' : (h.score >= 60 ? 'text-warning' : 'text-danger')}" style="font-weight:700; flex-shrink:0;">${h.score} 分 (${h.correct}/${h.count})</span>
          </div>
        `).join('')
      : `<p class="empty-hint">暂无模考记录，完成首次模拟考试后将在此展示。</p>`;
  }

  function renderStats(overrideStats = null, examSnapshot = null) {
    const stats = overrideStats || getCategoryStats();
    FX.drawRadarChart(dom.radarCanvas, stats.map((s) => ({ label: s.name, pct: overrideStats ? s.masteryPct : s.accPct })));

    const targetPool = examSnapshot ? examSnapshot.ids.map((id) => BY_ID.get(id)).filter(Boolean) : BANK;
    const ansLookup = examSnapshot ? examSnapshot.examAnswers : null;
    const calcType = (t) => {
      const qs = targetPool.filter((q) => q.type === t);
      let done = 0, ok = 0;
      qs.forEach((q) => {
        if (ansLookup) { const p = ansLookup[q.id]; if (p) { done += 1; if (p === q.answer) ok += 1; } }
        else { const r = state.answers[q.id]; if (r) { done += 1; if (r.correct) ok += 1; } }
      });
      const pct = done > 0 ? Math.round((ok / done) * 100) : 0;
      return { total: qs.length, done, ok, pct, label: done > 0 ? `${done} / ${qs.length} · ${pct}%` : `0 / ${qs.length} · --` };
    };
    const sp = calcType('single'), jp = calcType('judge');
    dom.splitSingleText.textContent = sp.label;
    dom.splitSingleBar.style.transform = `scaleX(${(sp.pct / 100).toFixed(3)})`;
    dom.splitJudgeText.textContent = jp.label;
    dom.splitJudgeBar.style.transform = `scaleX(${(jp.pct / 100).toFixed(3)})`;

    dom.statsChapterBars.innerHTML = stats.map((s) => {
      const val = overrideStats ? s.masteryPct : s.accPct;
      const barColor = val >= 80 ? 'var(--success)' : (val >= 60 ? 'var(--accent)' : 'var(--danger)');
      return `
        <button class="cbar-row" data-category="${escapeHtml(s.name)}" type="button">
          <div class="cbar-head"><span>${escapeHtml(s.name)}</span><span class="tabular">${overrideStats ? `掌握 ${val}%` : (s.answered > 0 ? `正确率 ${val}%` : '暂无作答')}</span></div>
          <div class="cbar-track"><div class="cbar-fill" style="transform: scaleX(${(val / 100).toFixed(3)}); background: ${s.answered > 0 || overrideStats ? barColor : 'var(--border-strong)'}"></div></div>
          <div class="cbar-sub tabular">已答 ${s.answered} / ${s.total} 题 · 答对 ${s.correct} 题</div>
        </button>
      `;
    }).join('');
  }

  /* ---------- Search Modal ---------- */
  function openSearch() {
    clearTimeout(autoNextTimer);
    rememberFocus();
    dom.searchModal.classList.add('open');
    syncOverlayLock();
    dom.searchInput.focus();
    runSearch(dom.searchInput.value);
  }
  function closeSearch() {
    if (!dom.searchModal.classList.contains('open')) return;
    dom.searchModal.classList.remove('open');
    syncOverlayLock();
    dom.searchInput.blur();
    restoreFocus();
  }
  function runSearch(raw) {
    const q = (raw || '').trim().slice(0, 60);
    if (!q) { dom.searchResults.innerHTML = `<p class="empty-hint">例如搜索「恩格尔」「撇脂」「渠道冲突」或输入「128」直达原题。</p>`; return; }
    let matches = [];
    if (/^\d+$/.test(q)) {
      const num = parseInt(q, 10);
      const exact = BY_ID.get(num);
      if (exact) matches.push(exact);
      matches.push(...BANK.filter((item) => item.id !== num && String(item.id).startsWith(q)).slice(0, 14));
    } else {
      const lower = q.toLowerCase();
      matches = BANK.filter((item) =>
        item.question.toLowerCase().includes(lower) || item.category.toLowerCase().includes(lower) ||
        item.answerText.toLowerCase().includes(lower) || item.options.some((o) => o.text.toLowerCase().includes(lower))
      ).slice(0, 30);
    }
    if (!matches.length) { dom.searchResults.innerHTML = `<p class="empty-hint">未找到与「${escapeHtml(q)}」相关的题目。</p>`; return; }
    const escRe = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    dom.searchResults.innerHTML = matches.map((item) => {
      const stem = escapeHtml(item.question).replace(escRe, '<mark>$1</mark>');
      return `<button class="search-item" data-jump-id="${item.id}" type="button"><span class="search-item-meta tabular">#${item.id} · ${item.type === 'single' ? '单选' : '判断'} · ${escapeHtml(item.category)}${state.mistakes[item.id] ? ' · 错题' : ''}</span><span class="search-item-stem">${stem}</span></button>`;
    }).join('');
  }

  /* ---------- Asymmetric Hold-to-Confirm (Single-Pointer + Keyboard Enter/Space) ---------- */
  function bindHoldButton(btn, onConfirm) {
    if (!btn) return;
    let holdTimer = null;
    let activePtr = null;
    let keyHeld = false;

    const cancel = () => {
      activePtr = null;
      keyHeld = false;
      btn.classList.remove('holding');
      clearTimeout(holdTimer);
      holdTimer = null;
    };
    const startHold = () => {
      if (holdTimer) return;
      btn.classList.add('holding');
      holdTimer = setTimeout(() => {
        cancel();
        onConfirm();
      }, 1500);
    };

    btn.addEventListener('pointerdown', (e) => {
      if (activePtr !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      activePtr = e.pointerId;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      startHold();
    });
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((ev) => btn.addEventListener(ev, cancel));
    btn.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (e.repeat || keyHeld) return;
      keyHeld = true;
      startHold();
    });
    btn.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') cancel();
    });
  }

  /* ---------- Export / Import Progress JSON ---------- */
  function exportProgress() {
    const payload = { version: 7, exportedAt: new Date().toISOString(), state };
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
        const incoming = parsed && parsed.state ? parsed.state : parsed;
        if (!incoming || typeof incoming !== 'object' || !incoming.answers) throw new Error('无效格式');
        stopExamTimer();
        clearTimeout(autoNextTimer);
        stateGeneration += 1;
        state = sanitizeState(incoming);
        saveState();
        syncMistakeBadges();
        syncAllPrefsUI();
        syncActiveExamBar();
        if (state.activeExam && Date.now() >= state.activeExam.endsAt) {
          finalizeExamSubmission(null);
        } else if (currentView === 'home') renderHome();
        else if (currentView === 'mistakes') renderMistakesView();
        else if (currentView === 'exam') renderExamSetup();
        else if (currentView === 'stats') renderStats();
        FX.Toast.show('进度与错题本备份已导入（已完成格式校验）', 'success');
      } catch (_) {
        FX.Toast.show('导入失败：请选择有效的 JSON 备份文件', 'error');
      }
      dom.importFileInput.value = '';
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- Wire Events ---------- */
  function wireEvents() {
    dom.btnHome.addEventListener('click', () => { FX.Feedback.tap(); switchView('home'); });
    dom.btnMobileLab.addEventListener('click', () => { FX.Feedback.tap(); switchView('lab'); });
    if (dom.btnMobileBack) dom.btnMobileBack.addEventListener('click', () => { FX.Feedback.tap(); switchView(previousBrowseView || 'home'); });
    if (dom.btnMobileStudy) dom.btnMobileStudy.addEventListener('click', () => {
      clearTimeout(autoNextTimer);
      state.studyMode = !state.studyMode;
      saveState();
      syncAllPrefsUI();
      renderQuestion({ instant: true });
      FX.Feedback.tap();
      FX.Toast.show(state.studyMode ? '已开启背题模式（直显答案）' : '已切回刷题模式', 'info', 1400);
    });
    if (dom.btnMobileShuffle) dom.btnMobileShuffle.addEventListener('click', () => { FX.Feedback.tap(); reshuffleCurrentSession(); });
    if (dom.btnPracticeSettings) dom.btnPracticeSettings.addEventListener('click', () => { FX.Feedback.tap(); openSettingsSheet(); });
    if (dom.btnDockPrev) dom.btnDockPrev.addEventListener('click', () => { FX.Feedback.tap(); goPrev(); });
    if (dom.btnDockNext) dom.btnDockNext.addEventListener('click', () => { FX.Feedback.tap(); goNext(); });
    if (dom.btnDockSubmit) dom.btnDockSubmit.addEventListener('click', (e) => requestSubmitExam(e));
    dom.segBtns.forEach((b) => b.addEventListener('click', () => { FX.Feedback.tap(); switchView(b.dataset.nav); }));
    dom.tabItems.forEach((t) => t.addEventListener('click', () => { FX.Feedback.tap(); switchView(t.dataset.nav); }));

    dom.btnSearch.addEventListener('click', () => { FX.Feedback.tap(); openSearch(); });
    dom.btnDensity.addEventListener('click', toggleDensity);
    dom.btnSound.addEventListener('click', () => { FX.Feedback.setEnabled(!FX.Feedback.isEnabled()); syncSoundIcons(); if (FX.Feedback.isEnabled()) FX.Feedback.tap(); });
    dom.btnTheme.addEventListener('click', toggleTheme);
    dom.btnShortcuts.addEventListener('click', () => { FX.Feedback.tap(); rememberFocus(); dom.shortcutsModal.classList.add('open'); syncOverlayLock(); });

    // Active exam bar
    dom.btnReturnExam.addEventListener('click', () => { FX.Feedback.tap(); resumeActiveExam(); });
    dom.btnDiscardExam.addEventListener('click', () => {
      guardActiveExam(() => {
        FX.Toast.show('已放弃该场模拟考试', 'info', 1800);
        if (currentView === 'home') renderHome();
        else if (currentView === 'exam') renderExamSetup();
      });
    });

    // Confirm modal
    dom.btnConfirmOk.addEventListener('click', () => {
      const ok = confirmCallback;
      confirmCallback = null;
      confirmCancelCallback = null;
      dom.confirmModal.classList.remove('open');
      syncOverlayLock();
      restoreFocus();
      if (ok) ok();
    });
    dom.btnConfirmCancel.addEventListener('click', () => closeConfirm(true));
    dom.btnCloseConfirm.addEventListener('click', () => closeConfirm(false));
    dom.confirmModal.addEventListener('click', (e) => { if (e.target === dom.confirmModal) closeConfirm(false); });

    // Mobile Settings Sheet
    if (dom.btnMobileSettings) dom.btnMobileSettings.addEventListener('click', () => { FX.Feedback.tap(); openSettingsSheet(); });
    if (dom.btnCloseSettings) dom.btnCloseSettings.addEventListener('click', closeSettingsSheet);
    if (dom.settingsBackdrop) dom.settingsBackdrop.addEventListener('click', closeSettingsSheet);
    if (dom.msThemeLight) dom.msThemeLight.addEventListener('click', () => { setTheme('light', true); FX.Feedback.tap(); });
    if (dom.msThemeDark) dom.msThemeDark.addEventListener('click', () => { setTheme('dark', true); FX.Feedback.tap(); });
    if (dom.msDensComfort) dom.msDensComfort.addEventListener('click', () => setDensity('comfortable'));
    if (dom.msDensCompact) dom.msDensCompact.addEventListener('click', () => setDensity('compact'));
    if (dom.msSound) dom.msSound.addEventListener('change', (e) => { FX.Feedback.setEnabled(!!e.target.checked); syncSoundIcons(); if (FX.Feedback.isEnabled()) FX.Feedback.tap(); });
    if (dom.msShuffleEvery) dom.msShuffleEvery.addEventListener('change', (e) => { state.prefs.shuffleEveryRound = !!e.target.checked; saveState(); syncAllPrefsUI(); });
    if (dom.msShuffleOpts) dom.msShuffleOpts.addEventListener('change', (e) => {
      state.prefs.shuffleOptions = !!e.target.checked; saveState(); syncAllPrefsUI();
      if (currentView === 'practice' && session.mode !== 'exam-review') {
        session.optionOrders = buildOptionOrders(session.ids, state.prefs.shuffleOptions);
        if (session.mode === 'exam') persistActiveExam(); else persistActiveRound();
        renderQuestion({ instant: true });
      }
    });
    if (dom.msAutoNext) dom.msAutoNext.addEventListener('change', (e) => { state.prefs.autoNext = !!e.target.checked; saveState(); syncAllPrefsUI(); });
    if (dom.msStrictMastery) dom.msStrictMastery.addEventListener('change', (e) => {
      state.prefs.masteryThreshold = e.target.checked ? 2 : 1; saveState(); syncAllPrefsUI();
      if (currentView === 'practice') renderQuestion({ instant: true });
      if (currentView === 'mistakes') renderMistakesView();
    });
    if (dom.msExportData) dom.msExportData.addEventListener('click', () => { closeSettingsSheet(); exportProgress(); });
    if (dom.msImportData) dom.msImportData.addEventListener('click', () => { closeSettingsSheet(); dom.importFileInput.click(); });

    // Home
    dom.btnHeroStart.addEventListener('click', () => { FX.Feedback.tap(); startSession('random'); });
    dom.btnHeroResume.addEventListener('click', () => { FX.Feedback.tap(); resumeActiveRound(); });
    dom.btnHeroMistakes.addEventListener('click', () => { FX.Feedback.tap(); switchView('mistakes'); });
    dom.btnHeroLab.addEventListener('click', () => { FX.Feedback.tap(); switchView('lab'); });
    dom.metricJumpMistakes.addEventListener('click', () => { FX.Feedback.tap(); switchView('mistakes'); });
    dom.btnHomeFavQuick.addEventListener('click', () => { FX.Feedback.tap(); startSession('bookmark'); });
    dom.homePrefShuffleEvery.addEventListener('change', (e) => { state.prefs.shuffleEveryRound = !!e.target.checked; saveState(); syncAllPrefsUI(); });
    dom.homePrefShuffleOpts.addEventListener('change', (e) => {
      state.prefs.shuffleOptions = !!e.target.checked; saveState(); syncAllPrefsUI();
      FX.Toast.show(state.prefs.shuffleOptions ? '已开启单选题选项乱序' : '已关闭选项乱序', 'info', 1600);
    });

    document.querySelectorAll('[data-start-mode]').forEach((card) => card.addEventListener('click', () => { FX.Feedback.tap(); startSession(card.dataset.startMode); }));
    document.querySelectorAll('[data-open-view]').forEach((card) => card.addEventListener('click', () => { FX.Feedback.tap(); switchView(card.dataset.openView); }));
    dom.homeChapterGrid.addEventListener('click', (e) => {
      const catCard = e.target.closest('[data-category]');
      if (catCard) { FX.Feedback.tap(); startSession('category', { category: catCard.dataset.category }); return; }
      const navCard = e.target.closest('[data-open-view]');
      if (navCard) { FX.Feedback.tap(); switchView(navCard.dataset.openView); }
    });

    dom.btnExportData.addEventListener('click', exportProgress);
    dom.btnImportData.addEventListener('click', () => dom.importFileInput.click());
    dom.importFileInput.addEventListener('change', (e) => importProgress(e.target.files[0]));
    bindHoldButton(dom.btnHoldReset, () => {
      stopExamTimer();
      clearTimeout(autoNextTimer);
      clearTimeout(swapTimer);
      FX.cancelDistortionWave();
      stateGeneration += 1;
      state = defaultState();
      saveState();
      session.ids = [];
      lastExamResult = null;
      mkExpanded.clear(); mkRetestOpen.clear(); mkRetestResult = {}; mkRetestOptOrders = {};
      syncActiveExamBar();
      FX.Feedback.wrong();
      renderHome();
      FX.Toast.show('已清空全部刷题进度与错题记录', 'warn', 2600);
    });

    // Practice
    dom.practiceModeChip.addEventListener('click', () => { FX.Feedback.tap(); switchView('home'); });
    dom.btnQuickShuffle.addEventListener('click', () => { FX.Feedback.tap(); reshuffleCurrentSession(); });
    dom.toggleStudyMode.addEventListener('change', (e) => {
      clearTimeout(autoNextTimer);
      state.studyMode = !!e.target.checked;
      saveState();
      syncAllPrefsUI();
      renderQuestion({ instant: true });
      FX.Toast.show(state.studyMode ? '已开启背题模式（直显答案）' : '已切回刷题模式', 'info', 1500);
    });
    dom.prefAutoNext.addEventListener('change', (e) => { state.prefs.autoNext = !!e.target.checked; saveState(); syncAllPrefsUI(); });
    dom.prefShuffleOpts.addEventListener('change', (e) => {
      state.prefs.shuffleOptions = !!e.target.checked; saveState(); syncAllPrefsUI();
      if (session.mode !== 'exam-review') {
        session.optionOrders = buildOptionOrders(session.ids, state.prefs.shuffleOptions);
        if (session.mode === 'exam') persistActiveExam(); else persistActiveRound();
        renderQuestion({ instant: true });
      }
      FX.Toast.show(state.prefs.shuffleOptions ? '已打乱单选题选项顺序' : '已恢复原始选项顺序', 'info', 1600);
    });
    dom.prefStrictMastery.addEventListener('change', (e) => {
      state.prefs.masteryThreshold = e.target.checked ? 2 : 1; saveState(); syncAllPrefsUI();
      renderQuestion({ instant: true });
    });

    dom.optionsList.addEventListener('click', (e) => {
      const btn = e.target.closest('.option-btn');
      if (btn) selectOptionByOrigKey(btn.dataset.origKey, { fromKeyboard: false });
    });

    dom.btnWrongToggle.addEventListener('click', toggleCurrentMistake);
    dom.btnFlag.addEventListener('click', toggleFlag);
    dom.btnFav.addEventListener('click', toggleFav);
    dom.btnOpenLabLink.addEventListener('click', () => {
      FX.Feedback.tap();
      switchView('lab', { scrollTargetId: dom.btnOpenLabLink.dataset.labTarget });
    });
    dom.btnRelatedTopic.addEventListener('click', () => {
      const q = BY_ID.get(session.ids[session.index]);
      if (q) startSession('category', { category: q.category });
    });
    dom.btnPrev.addEventListener('click', () => { FX.Feedback.tap(); goPrev(); });
    dom.btnNext.addEventListener('click', () => { FX.Feedback.tap(); goNext(); });
    dom.btnSubmitExam.addEventListener('click', (e) => requestSubmitExam(e));
    dom.btnSidebarSubmit.addEventListener('click', (e) => requestSubmitExam(e));
    dom.btnSheetSubmit.addEventListener('click', (e) => requestSubmitExam(e));
    dom.btnSidebarShuffle.addEventListener('click', () => { FX.Feedback.tap(); reshuffleCurrentSession(); });
    dom.btnSheetShuffle.addEventListener('click', () => { FX.Feedback.tap(); reshuffleCurrentSession(); closeSheet(); });
    dom.btnSidebarMistakes.addEventListener('click', () => { FX.Feedback.tap(); switchView('mistakes'); });

    document.querySelectorAll('.matrix-filter-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        const btn = e.target.closest('.mini-filter');
        if (!btn) return;
        matrixFilter = btn.dataset.filter; syncFilterButtons(); renderMatrix();
      });
    });
    const onMatrixClick = (e) => {
      const cell = e.target.closest('.matrix-cell');
      if (!cell) return;
      clearTimeout(autoNextTimer);
      session.index = Number(cell.dataset.idx);
      if (dom.views.practice) dom.views.practice.scrollTop = 0;
      renderQuestion({ instant: true });
      if (sheetOpen) closeSheet();
    };
    dom.desktopMatrixGrid.addEventListener('click', onMatrixClick);
    dom.mobileMatrixGrid.addEventListener('click', onMatrixClick);

    dom.btnOpenSheet.addEventListener('click', () => { FX.Feedback.tap(); openSheet(); });
    dom.btnCloseSheet.addEventListener('click', closeSheet);
    dom.sheetBackdrop.addEventListener('click', closeSheet);

    // Lab deep links back to questions
    dom.labStack.addEventListener('click', (e) => {
      const qBtn = e.target.closest('[data-jump-q]');
      if (qBtn) { FX.Feedback.tap(); startSession('single-jump', { qid: Number(qBtn.dataset.jumpQ) }); return; }
      const cBtn = e.target.closest('[data-jump-cat]');
      if (cBtn) { FX.Feedback.tap(); startSession('category', { category: cBtn.dataset.jumpCat }); }
    });

    // Mistakes
    dom.btnMistakesPracticeAll.addEventListener('click', () => {
      const list = getFilteredMistakeEntries().map((x) => x.id);
      if (!list.length) return;
      FX.Feedback.tap();
      startSession('mistakes', {
        ids: list,
        label: mkFilter === 'all' ? '错题乱序重刷' : `错题 · ${mkFilter === 'freq' ? '高频' : (mkFilter === 'single' ? '单选' : (mkFilter === 'judge' ? '判断' : mkFilter))}`,
        orderKey: `mistakes:${mkFilter}`,
        forceShuffle: true
      });
    });
    dom.btnMistakesPracticeFreq.addEventListener('click', () => {
      const freqIds = getAllMistakeEntries().filter((x) => x.rec.count >= 2).map((x) => x.id);
      if (!freqIds.length) { FX.Toast.show('目前还没有错误 ≥2 次的高频错题', 'info'); return; }
      FX.Feedback.tap();
      startSession('mistakes', { ids: freqIds, label: '高频错题突破', orderKey: 'mistakes:freq', forceShuffle: true });
    });
    dom.btnMistakesExam.addEventListener('click', () => {
      const ids = getAllMistakeEntries().map((x) => x.id);
      if (!ids.length) return;
      FX.Feedback.tap();
      startExam(ids.length, Math.max(5, Math.min(45, Math.ceil(ids.length * 0.6))), ids.slice(0, 100), '错题小测');
    });
    dom.mkSearchInput.addEventListener('input', (e) => { mkSearch = e.target.value; mkLimit = MK_PAGE_SIZE; renderMistakesView(); });
    document.querySelectorAll('.mk-rule-btn[data-mastery]').forEach((btn) => {
      btn.addEventListener('click', () => { state.prefs.masteryThreshold = Number(btn.dataset.mastery) === 2 ? 2 : 1; saveState(); syncAllPrefsUI(); FX.Feedback.tap(); renderMistakesView(); });
    });
    dom.mkFilterChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.mk-filter-chip');
      if (!chip) return;
      mkFilter = chip.dataset.mkFilter; mkLimit = MK_PAGE_SIZE; renderMistakesView();
    });
    document.querySelectorAll('.mk-sort-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        mkSort = chip.dataset.sort;
        if (mkSort === 'random') mkRandomOrder = FX.smartShuffle(getAllMistakeEntries().map((x) => x.id), mkRandomOrder);
        renderMistakesView();
      });
    });
    dom.btnExportMistakes.addEventListener('click', exportMistakesMarkdown);
    bindHoldButton(dom.btnHoldClearMistakes, () => {
      const backup = JSON.parse(JSON.stringify(state.mistakes));
      const count = Object.keys(backup).length;
      if (!count) return;
      const genAtClear = stateGeneration;
      state.mistakes = {}; saveState(); syncMistakeBadges(); renderMistakesView();
      FX.Toast.show(`已清空 ${count} 道错题`, 'warn', 4200, {
        action: {
          label: '撤销',
          onClick: () => {
            if (genAtClear !== stateGeneration) {
              FX.Toast.show('进度已重置，无法撤销该操作', 'info', 1600);
              return;
            }
            state.mistakes = backup; saveState(); syncMistakeBadges(); renderMistakesView();
          }
        }
      });
    });
    dom.btnMkLoadMore.addEventListener('click', () => { mkLimit += MK_PAGE_SIZE; renderMistakesView(); });

    dom.mistakesList.addEventListener('click', (e) => {
      const optBtn = e.target.closest('.mk-retest-opt');
      if (optBtn) {
        const qid = Number(optBtn.dataset.retestQid), key = optBtn.dataset.retestKey;
        const q = BY_ID.get(qid);
        if (!q || mkRetestResult[qid]) return;
        const isCorrect = key === q.answer;
        mkRetestResult[qid] = { choice: key, correct: isCorrect };
        state.answers[qid] = { choice: key, correct: isCorrect, ts: Date.now() };
        if (isCorrect) {
          FX.Feedback.correct(1);
          const mRec = state.mistakes[qid];
          if (mRec) {
            mRec.correctStreak = (mRec.correctStreak || 0) + 1;
            const need = state.prefs.masteryThreshold === 2 ? 2 : 1;
            if (mRec.correctStreak >= need) {
              mkRetestOpen.delete(qid); delete mkRetestResult[qid]; delete mkRetestOptOrders[qid];
              removeMistakeWithUndo(qid, `盲测答对！#${qid} 已移出错题本`);
              return;
            }
          }
        } else { FX.Feedback.wrong(); recordMistake(qid, key, Date.now(), false); }
        saveState(); renderMistakesView(); return;
      }
      const actBtn = e.target.closest('[data-mk-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.mkAct, id = Number(actBtn.dataset.id);
      if (act === 'retest') {
        if (mkRetestOpen.has(id)) { mkRetestOpen.delete(id); delete mkRetestResult[id]; delete mkRetestOptOrders[id]; }
        else {
          mkExpanded.delete(id); mkRetestOpen.add(id); delete mkRetestResult[id];
          const q = BY_ID.get(id);
          if (q && q.type === 'single' && state.prefs.shuffleOptions) mkRetestOptOrders[id] = FX.cryptoShuffle(q.options.map((o) => o.key));
          else delete mkRetestOptOrders[id];
        }
        renderMistakesView();
      } else if (act === 'retest-again') {
        delete mkRetestResult[id];
        const q = BY_ID.get(id);
        if (q && q.type === 'single' && state.prefs.shuffleOptions) {
          mkRetestOptOrders[id] = FX.smartShuffle(q.options.map((o) => o.key), mkRetestOptOrders[id]);
        }
        renderMistakesView();
      } else if (act === 'toggle-opts') {
        mkRetestOpen.delete(id); delete mkRetestResult[id]; delete mkRetestOptOrders[id];
        if (mkExpanded.has(id)) mkExpanded.delete(id); else mkExpanded.add(id);
        renderMistakesView();
      } else if (act === 'solo') startSession('mistakes', { ids: [id], label: `错题精练 #${id}`, orderKey: `solo:${id}`, forceShuffle: false });
      else if (act === 'fav') {
        const idx = state.favorites.indexOf(id);
        if (idx >= 0) state.favorites.splice(idx, 1); else state.favorites.push(id);
        saveState(); renderMistakesView();
      } else if (act === 'remove') removeMistakeWithUndo(id, `原题 #${id} 已移出错题本`);
    });

    // Exam setup (delegated so dynamically-rendered presets stay clickable!)
    dom.examPresetGrid.addEventListener('click', (e) => {
      const card = e.target.closest('[data-exam-count]');
      if (!card) return;
      FX.Feedback.tap();
      startExam(Number(card.dataset.examCount), Number(card.dataset.examMins));
    });
    dom.examScopeChips.addEventListener('click', (e) => { const chip = e.target.closest('.scope-chip'); if (chip) { examScope = chip.dataset.scope; renderExamSetup(); } });
    dom.btnReportAction.addEventListener('click', () => { FX.Feedback.tap(); startSession('random'); });
    dom.btnReviewExamWrong.addEventListener('click', () => { if (lastExamResult && lastExamResult.wrongIds.length) startSession('exam-review', { ids: lastExamResult.wrongIds }); });
    dom.statsChapterBars.addEventListener('click', (e) => { const row = e.target.closest('.cbar-row'); if (row) startSession('category', { category: row.dataset.category }); });

    // Modals
    dom.btnCloseRound.addEventListener('click', closeRoundModal);
    dom.roundModal.addEventListener('click', (e) => { if (e.target === dom.roundModal) closeRoundModal(); });
    dom.btnRoundReplay.addEventListener('click', () => { closeRoundModal(); reshuffleCurrentSession(); });
    dom.btnRoundMistakes.addEventListener('click', () => { closeRoundModal(); switchView('mistakes'); });
    dom.btnRoundHome.addEventListener('click', () => { closeRoundModal(); switchView('home'); });
    dom.btnCloseSearch.addEventListener('click', closeSearch);
    dom.searchModal.addEventListener('click', (e) => { if (e.target === dom.searchModal) closeSearch(); });
    dom.searchInput.addEventListener('input', (e) => runSearch(e.target.value));
    dom.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = dom.searchResults.querySelector('.search-item');
        if (first) { e.preventDefault(); closeSearch(); startSession('single-jump', { qid: Number(first.dataset.jumpId) }); }
      }
    });
    dom.searchResults.addEventListener('click', (e) => {
      const item = e.target.closest('.search-item');
      if (item) { closeSearch(); startSession('single-jump', { qid: Number(item.dataset.jumpId) }); }
    });
    dom.btnCloseShortcuts.addEventListener('click', () => { dom.shortcutsModal.classList.remove('open'); syncOverlayLock(); restoreFocus(); });
    dom.shortcutsModal.addEventListener('click', (e) => { if (e.target === dom.shortcutsModal) { dom.shortcutsModal.classList.remove('open'); syncOverlayLock(); restoreFocus(); } });

    // Live OS dark/light sync when user hasn't saved a manual theme override
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onOsTheme = (e) => {
        try {
          if (localStorage.getItem('mkt500_theme')) return;
        } catch (_) {}
        setTheme(e.matches ? 'dark' : 'light', false);
      };
      if (mq.addEventListener) mq.addEventListener('change', onOsTheme);
      else if (mq.addListener) mq.addListener(onOsTheme);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.activeExam) tickExamTimer();
    });

    // Global keyboard: focus trap, Escape, zero-animation shortcuts
    document.addEventListener('keydown', (e) => {
      const topOverlay = getTopOverlay();
      if (topOverlay && e.key === 'Tab') { trapFocus(topOverlay, e); return; }

      if (e.key === 'Escape') {
        if (dom.confirmModal.classList.contains('open')) closeConfirm(false);
        else if (dom.searchModal.classList.contains('open')) closeSearch();
        else if (dom.shortcutsModal.classList.contains('open')) { dom.shortcutsModal.classList.remove('open'); syncOverlayLock(); restoreFocus(); }
        else if (dom.roundModal.classList.contains('open')) closeRoundModal();
        else if (sheetOpen) closeSheet();
        else if (settingsOpen) closeSettingsSheet();
        return;
      }

      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || topOverlay) return;

      if (e.key === 's' || e.key === 'S' || (e.key === '/' && !e.ctrlKey && !e.metaKey)) { e.preventDefault(); openSearch(); return; }
      if (e.key === '?') {
        e.preventDefault();
        rememberFocus();
        dom.shortcutsModal.classList.add('open');
        syncOverlayLock();
        return;
      }

      if (currentView !== 'practice') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev({ instant: true }); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goNext({ instant: true }); }
      else if (e.key === 'r' || e.key === 'R') { if (session.mode !== 'exam' && session.mode !== 'exam-review') { e.preventDefault(); reshuffleCurrentSession({ instant: true }); } }
      else if (e.key === 'w' || e.key === 'W') { if (session.mode !== 'exam') { e.preventDefault(); toggleCurrentMistake(); } }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFav(); }
      else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleFlag(); }
      else if ((e.key === 't' || e.key === 'T') && session.mode !== 'exam' && session.mode !== 'exam-review') {
        e.preventDefault(); clearTimeout(autoNextTimer);
        state.studyMode = !state.studyMode; saveState(); syncAllPrefsUI(); renderQuestion({ instant: true });
      } else {
        const keyMap = { '1': 0, '2': 1, '3': 2, '4': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3, 'A': 0, 'B': 1, 'C': 2, 'D': 3 };
        const dispIdx = keyMap[e.key];
        if (dispIdx !== undefined) {
          const btn = dom.optionsList.querySelectorAll('.option-btn')[dispIdx];
          if (btn) { e.preventDefault(); selectOptionByOrigKey(btn.dataset.origKey, { fromKeyboard: true }); }
        }
      }
    });

    bindCardSwipe();
    bindSheetGesture();
    bindCardSpotlight();
    bindMobileKeyboard();
  }

  function init() {
    if (!BANK.length) {
      dom.questionStem.textContent = '题库数据加载失败，请确认 data/questions.js 文件完整后刷新页面。';
      syncThemeIcons();
      syncSoundIcons();
      wireEvents();
      return;
    }
    syncThemeIcons();
    syncSoundIcons();
    syncAllPrefsUI();
    FX.initTooltips();
    FX.initLiquidMetalBadge(document.querySelector('.metal-badge-canvas'));
    FX.initBorderBeams();
    updateSegIndicator('home');
    wireEvents();

    // Check persisted active exam on reload
    if (state.activeExam) {
      if (Date.now() >= state.activeExam.endsAt) {
        FX.Toast.show('上次未提交的模拟考试已到期，已自动结算成绩', 'warn', 3500);
        finalizeExamSubmission(null);
        return;
      }
      startExamTimerLoop();
    }
    syncActiveExamBar();
    renderHome();

    // Register offline PWA Service Worker safely (skipped on file:// protocol)
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
