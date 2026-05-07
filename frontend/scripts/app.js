/**
 * DevPulse — état applicatif et UI.
 * Clés persistence et champs données : anglais (.activities, STORAGE_KEY…).
 */
const STORAGE_KEY = "stitch.devpulse.state.v1";
/** Filtre sessions (récentes) uniquement ; ne remplace pas l'état applicatif principal. */
const UI_PREFS_KEY = "stitch.devpulse.ui.v1";

const MIN_SESSION_MINUTES = 1;
const MAX_SESSION_MINUTES = 240;
const MAX_PROJECT_LEN = 60;
const MAX_TEMPLATE_NAME_LEN = 32;

const DEFAULT_TEMPLATES = [
  { id: "focus-25", name: "Focus 25", minutes: 25, project: "General" },
  { id: "deep-45", name: "Focus profond 45", minutes: 45, project: "General" },
  { id: "quick-15", name: "Session rapide 15", minutes: 15, project: "General" },
];

/* ---------- DOM ---------- */
const timerDisplays = document.querySelectorAll("#timer-display, #timer-display-page");
const startButtons = document.querySelectorAll("#start-btn, #start-btn-page, #start-sprint-btn");
const pauseButtons = document.querySelectorAll("#pause-btn, #pause-btn-page");
const resetButtons = document.querySelectorAll("#reset-btn, #reset-btn-page");
const menuItems = document.querySelectorAll(".menu-item[data-route]");
const views = document.querySelectorAll(".view");
const weeklyBars = document.querySelectorAll("#weekly-bars .bar[data-day]");
const insightsBars = document.querySelectorAll("#insights-bars .insights-bar[data-insights-slot]");
const activityList = document.querySelector("#activity-list");
const activityEmpty = document.querySelector("#activity-empty");
const historyList = document.querySelector("#history-list");
const historyEmpty = document.querySelector("#history-empty");
const streakCountEl = document.querySelector("#streak-count");
const streakBarItems = document.querySelectorAll(".streak-bars span");
const timerTaskDisplays = document.querySelectorAll("#timer-task, #timer-task-page");
const toastContainer = document.querySelector("#toast-container");
const openSettingsBtn = document.querySelector("#open-settings-btn");

const settingDurationInput = document.querySelector("#setting-duration");
const settingProjectInput = document.querySelector("#setting-project");
const settingAnimationsInput = document.querySelector("#setting-animations");
const saveSettingsBtn = document.querySelector("#save-settings-btn");
const resetAllBtn = document.querySelector("#reset-all-btn");
const templateQuickList = document.querySelector("#template-quick-list");
const templateSettingsList = document.querySelector("#template-settings-list");
const templateNameInput = document.querySelector("#template-name-input");
const templateMinutesInput = document.querySelector("#template-minutes-input");
const templateProjectInput = document.querySelector("#template-project-input");
const addTemplateBtn = document.querySelector("#add-template-btn");

const statDevTime = document.querySelector("#stat-dev-time");
const statFocusScore = document.querySelector("#stat-focus-score");
const statActiveProjects = document.querySelector("#stat-active-projects");
const statBadges = document.querySelectorAll(
  '.view[data-view="dashboard"] .metrics-complement-grid .stat-card .badge'
);
const projectsSessionCountEl = document.querySelector("#projects-session-count");
const projectsTotalTimeEl = document.querySelector("#projects-total-time");
const projectsPipelineSpan = document.querySelector("#projects-pipeline-span");
const projectsActiveLabel = document.querySelector("#projects-active-label");
const projectsActiveCountEl = document.querySelector("#projects-active-count");

const dashboardSearchInput = document.querySelector("#dashboard-search-input");
const weeklyMetricToggle = document.querySelector("#weekly-metric-toggle");
const dashboardGotoHistoryBtn = document.querySelector("#dashboard-goto-history-btn");
const exportHistoryBtn = document.querySelector("#export-history-btn");
const deleteSelectedSessionsBtn = document.querySelector("#delete-selected-sessions-btn");
const historySelectAllBtn = document.querySelector("#history-select-all-btn");
const historySelectionHint = document.querySelector("#history-selection-hint");
const fabNewSprintBtn = document.querySelector("#fab-new-sprint-btn");
const apiStatusDot = document.querySelector("#api-status-dot");
const apiStatusText = document.querySelector("#api-status-text");
const weeklyRangeLabel = document.querySelector("#weekly-range-label");

/**
 * API Python locale (FastAPI). Surchargable : window.DEVPULSE_API = "http://…"
 * @see README.md à la racine du dépôt pour lancer l’API.
 */
const API_BASE = (typeof window !== "undefined" && window.DEVPULSE_API) || "http://127.0.0.1:8765";
let apiOnline = false;
/** Paquet JSON renvoyé par GET /api/dashboard (null si backend indisponible). */
let lastDashboard = null;
let serverMappedEntries = [];

let uiPrefs = loadUiPrefsFromStorage();

let intervalId = null;
let lastSerializedState = "";
let externalSyncTimer = null;
let state = loadState();

/* ---------- Modèle ---------- */
function buildEmptyState() {
  return {
    totalDevSeconds: 0,
    focusScore: 0,
    activeProjects: 0,
    dailyStreak: 0,
    sessionsCompleted: 0,
    activities: [],
    timerSeconds: 0,
    timerRunning: false,
    lastActiveDate: null,
    settings: {
      sessionTargetMinutes: 25,
      currentProject: "General",
      animationsEnabled: true,
      templates: [...DEFAULT_TEMPLATES],
      weeklyChartMetric: "duration",
    },
    targetReachedNotified: false,
  };
}

function loadState() {
  const emptyState = buildEmptyState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState;
    const parsed = JSON.parse(raw);
    const merged = {
      ...emptyState,
      ...parsed,
      settings: {
        ...emptyState.settings,
        ...(parsed.settings || {}),
        weeklyChartMetric:
          parsed.settings?.weeklyChartMetric === "sessions" ? "sessions" : "duration",
        templates:
          Array.isArray(parsed.settings?.templates) && parsed.settings.templates.length > 0
            ? parsed.settings.templates
            : [...DEFAULT_TEMPLATES],
      },
    };
    const norm = normalizeActivitiesWithIds(merged.activities);
    merged.activities = norm.activities;
    if (norm.changed) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {
        /* quota */
      }
    }
    return merged;
  } catch {
    return emptyState;
  }
}

function loadUiPrefsFromStorage() {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return { query: "", selectedSessionIds: [] };
    const p = JSON.parse(raw);
    const sel = Array.isArray(p.selectedSessionIds)
      ? p.selectedSessionIds.filter((id) => typeof id === "string")
      : [];
    return {
      query: typeof p.query === "string" ? p.query : "",
      selectedSessionIds: sel,
    };
  } catch {
    return { query: "", selectedSessionIds: [] };
  }
}

function saveUiPrefs() {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs));
  } catch {
    /* quota */
  }
}

function saveState() {
  const serialized = JSON.stringify(state);
  localStorage.setItem(STORAGE_KEY, serialized);
  lastSerializedState = serialized;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text == null ? "" : String(text);
  return div.innerHTML;
}

function escapeAttr(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function generateSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function normalizeActivitiesWithIds(activities) {
  let changed = false;
  const next = (activities || []).map((entry) => {
    if (!entry || typeof entry !== "object") {
      changed = true;
      return {
        id: generateSessionId(),
        title: "Session terminée",
        project: "General",
        durationSeconds: 0,
        points: 0,
        createdAt: new Date().toISOString(),
      };
    }
    if (entry.id) return entry;
    changed = true;
    return { ...entry, id: generateSessionId() };
  });
  return { activities: next, changed };
}

function notify(message, type = "success") {
  if (!toastContainer) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-6px)";
  }, 2200);
  window.setTimeout(() => toast.remove(), 2600);
}

function formatTime(seconds) {
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function formatHours(seconds) {
  if (seconds <= 0) return "0h";
  const hours = (seconds / 3600).toFixed(1);
  return `${hours}h`;
}

function parseSessionMinutes(value) {
  const n = Math.round(Number(String(value).replace(",", ".")));
  if (!Number.isFinite(n)) return { ok: false, message: "Indiquez une durée entre 1 et 240 minutes." };
  if (n < MIN_SESSION_MINUTES || n > MAX_SESSION_MINUTES) {
    return {
      ok: false,
      message: "La durée doit être comprise entre 1 et 240 minutes.",
    };
  }
  return { ok: true, value: n };
}

function sanitizeProject(raw) {
  const t = String(raw ?? "").trim();
  if (!t) return "General";
  return t.slice(0, MAX_PROJECT_LEN);
}

function templateFingerprint(name, minutes, project) {
  return `${String(name).trim().toLowerCase()}|${minutes}|${sanitizeProject(project).toLowerCase()}`;
}

function isDuplicateTemplate(name, minutes, project, excludeId) {
  const fp = templateFingerprint(name, minutes, project);
  return state.settings.templates.some(
    (t) => t.id !== excludeId && templateFingerprint(t.name, t.minutes, t.project) === fp
  );
}

function stopTimerIntervalOnly() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function navigateTo(route) {
  window.location.hash = route;
}

function clampExistingSessionMinutes(n) {
  const rounded = Math.round(Number(n));
  if (!Number.isFinite(rounded)) return 25;
  return Math.min(MAX_SESSION_MINUTES, Math.max(MIN_SESSION_MINUTES, rounded));
}

/* ---------- API backend (suivi Windows + SQLite) ---------- */

function categoryLabelFr(cat) {
  const m = {
    code: "Code",
    web: "Web",
    communication: "Communication",
    idle: "Inactivité",
    other: "Autre",
  };
  return m[cat] || cat || "—";
}

function mapServerSession(s) {
  const cat = s.category || "other";
  const proc = s.process_name || "";
  const detail = (s.detail || "").trim();
  const primary = detail ? `${detail} · ${proc}` : proc;
  return {
    id: s.id,
    title: primary,
    subtitle: categoryLabelFr(cat),
    categoryKey: cat,
    project: s.category,
    durationSeconds: s.duration_seconds,
    points: Math.max(5, Math.round(s.duration_seconds / 30)),
    createdAt: s.ended_at,
    _source: "server",
  };
}

/** Historique affiché : serveur si connecté, sinon sessions locales (minuteur). */
function getUnifiedHistoryEntries() {
  if (apiOnline && lastDashboard) {
    return [...serverMappedEntries].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
  }
  return activitiesSortedDesc();
}

function updateSyncStatus(connected) {
  if (apiStatusDot) apiStatusDot.classList.toggle("is-connected", connected);
  if (apiStatusText) {
    apiStatusText.textContent = connected
      ? "Suivi Windows actif"
      : "Backend hors ligne — données locales";
  }
}

function updateWeeklyRangeLabelFromApi() {
  if (!weeklyRangeLabel || !lastDashboard?.weekly_days?.length) return;
  const days = lastDashboard.weekly_days;
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const a = new Date(`${first}T12:00:00`);
  const b = new Date(`${last}T12:00:00`);
  weeklyRangeLabel.textContent = `${a.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
  })} — ${b.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

/** Temps Code / Web / Communication / Inactivité (cartes du haut). */
function renderCategoryKpis() {
  const ids = {
    code: "#cat-time-code",
    web: "#cat-time-web",
    communication: "#cat-time-comm",
    idle: "#cat-time-idle",
  };
  const badges = document.querySelectorAll(".cat-kpi-badge");

  if (!apiOnline || !lastDashboard?.today?.by_category) {
    Object.values(ids).forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) el.textContent = "—";
    });
    badges.forEach((b) => {
      b.textContent = "—";
    });
    return;
  }

  const bc = lastDashboard.today.by_category;
  Object.entries(ids).forEach(([key, sel]) => {
    const el = document.querySelector(sel);
    if (!el) return;
    const sec = bc[key] ?? 0;
    el.textContent = formatHours(sec);
  });

  badges.forEach((b, i) => {
    const keys = ["code", "web", "communication", "idle"];
    const sec = bc[keys[i]] ?? 0;
    b.textContent = sec > 0 ? "Suivi" : "—";
  });
}

/** Barres horizontales : part du temps par catégorie (jour). */
function renderCategoryProgressBars() {
  const wrap = document.querySelector("#category-progress-rows");
  if (!wrap) return;

  if (!apiOnline || !lastDashboard?.today?.by_category) {
    wrap.innerHTML =
      '<p class="category-bar-empty">Données disponibles lorsque le backend est connecté.</p>';
    return;
  }

  const bc = lastDashboard.today.by_category;
  const order = [
    ["code", "Code"],
    ["web", "Web"],
    ["communication", "Communication"],
    ["other", "Autre"],
    ["idle", "Inactivité"],
  ];
  const total = order.reduce((s, [k]) => s + (bc[k] ?? 0), 0);
  wrap.innerHTML = "";

  if (total <= 0) {
    wrap.innerHTML =
      '<p class="category-bar-empty">Pas encore de données aujourd\'hui.</p>';
    return;
  }

  order.forEach(([key, label]) => {
    const sec = bc[key] ?? 0;
    const pctRaw = (sec / total) * 100;
    const pct = Math.round(pctRaw * 10) / 10;
    const row = document.createElement("div");
    row.className = "cat-progress-row";
    row.innerHTML =
      `<div class="cat-progress-meta">` +
      `<span class="cat-progress-label">${label}</span>` +
      `<span class="cat-progress-time">${formatHours(sec)} (${pct}%)</span>` +
      `</div>` +
      `<div class="cat-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">` +
      `<div class="cat-progress-fill cat-progress-fill--${key}" style="width:${pctRaw}%"></div>` +
      `</div>`;
    wrap.appendChild(row);
  });
}

/** Barre empilée proportionnelle (répartition du jour). */
function renderCategoryDayBar() {
  const wrap = document.querySelector("#category-day-bar");
  if (!wrap) return;

  if (!apiOnline || !lastDashboard?.today?.by_category) {
    wrap.innerHTML = "";
    wrap.classList.add("is-empty");
    const empty = document.createElement("span");
    empty.className = "category-bar-empty";
    empty.textContent = "Données disponibles lorsque le backend est connecté.";
    wrap.appendChild(empty);
    return;
  }

  wrap.classList.remove("is-empty");
  const bc = lastDashboard.today.by_category;
  const order = ["code", "web", "communication", "other", "idle"];
  let total = order.reduce((s, k) => s + (bc[k] ?? 0), 0);
  wrap.innerHTML = "";

  if (total <= 0) {
    const empty = document.createElement("span");
    empty.className = "category-bar-empty";
    empty.textContent = "Pas encore de données aujourd'hui.";
    wrap.appendChild(empty);
    return;
  }

  order.forEach((k) => {
    const sec = bc[k] ?? 0;
    if (sec <= 0) return;
    const pct = (sec / total) * 100;
    const seg = document.createElement("span");
    seg.className = `category-seg category-seg--${k}`;
    seg.style.width = `${pct}%`;
    seg.title = `${categoryLabelFr(k)} : ${formatHours(sec)} (${pct.toFixed(0)}%)`;
    wrap.appendChild(seg);
  });
}

/** Carte activité live + seuils idle (GetLastInputInfo côté serveur). */
function renderLiveContext() {
  const hint = document.querySelector("#idle-threshold-hint");
  const hero = document.querySelector("#hero-status-span");
  const idleSub = document.querySelector("#idle-live-sub");
  const idlePill = document.querySelector("#live-idle-pill");
  const chip = document.querySelector("#live-category-chip");
  const primary = document.querySelector("#live-activity-primary");
  const wtitle = document.querySelector("#live-window-title");

  if (!apiOnline || !lastDashboard?.live) {
    if (hint) hint.textContent = "Seuil inactivité : —";
    if (idleSub) idleSub.textContent = "Dernière activité clavier/souris : —";
    if (idlePill) {
      idlePill.textContent = "—";
      idlePill.classList.remove("is-idle");
    }
    if (chip) {
      chip.textContent = "—";
      chip.className = "live-category-chip";
    }
    if (primary) primary.textContent = "—";
    if (wtitle) {
      wtitle.textContent = "";
      wtitle.hidden = true;
    }
    if (hero) hero.textContent = "Performance optimale";
    return;
  }

  const live = lastDashboard.live;
  const thr = live.idle_threshold_seconds ?? 90;
  const idleSec = typeof live.idle_seconds === "number" ? live.idle_seconds : null;

  if (hint) {
    hint.textContent = `Seuil inactivité : ${thr}s sans entrée clavier/souris (mesure système)`;
  }
  if (idleSub) {
    idleSub.textContent =
      idleSec != null
        ? `Dernière frappe / souris : il y a ${idleSec}s`
        : "Dernière activité clavier/souris : —";
  }
  if (idlePill) {
    const isIdleState = live.category === "idle";
    idlePill.textContent = isIdleState ? "Inactif" : "Actif";
    idlePill.classList.toggle("is-idle", isIdleState);
  }
  if (chip) {
    const cat = live.category || "other";
    chip.textContent = categoryLabelFr(cat);
    chip.className = `live-category-chip live-category-chip--${cat}`;
  }
  if (primary) {
    primary.textContent =
      live.activity_label || live.process || "—";
  }
  if (wtitle) {
    const t = live.window_title || "";
    if (t) {
      const short = t.length > 96 ? `${t.slice(0, 96)}…` : t;
      wtitle.textContent = `« ${short} »`;
      wtitle.title = t;
      wtitle.hidden = false;
    } else {
      wtitle.textContent = "";
      wtitle.hidden = true;
    }
  }
  if (hero) {
    hero.textContent =
      live.category === "idle"
        ? `Inactivité · seuil ${thr}s atteint`
        : "Suivi fenêtre active en direct";
  }
}

async function refreshDashboard() {
  try {
    const res = await fetch(`${API_BASE}/api/dashboard`, {
      method: "GET",
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    lastDashboard = await res.json();
    apiOnline = true;
    serverMappedEntries = (lastDashboard.sessions || []).map(mapServerSession);
    updateSyncStatus(true);
    updateWeeklyRangeLabelFromApi();
    renderStats();
    renderCategoryKpis();
    renderCategoryDayBar();
    renderCategoryProgressBars();
    renderLiveContext();
    renderBars();
    renderInsightsBars();
    renderActivityLists();
  } catch {
    apiOnline = false;
    lastDashboard = null;
    serverMappedEntries = [];
    updateSyncStatus(false);
    renderStats();
    renderCategoryKpis();
    renderCategoryDayBar();
    renderCategoryProgressBars();
    renderLiveContext();
    renderBars();
    renderInsightsBars();
    renderActivityLists();
  }
}

function startApiPolling() {
  refreshDashboard().catch(() => {});
  window.setInterval(() => {
    refreshDashboard().catch(() => {});
  }, 2500);
}

/* ---------- Agrégats ---------- */
function updateStreak(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  if (!state.lastActiveDate) {
    state.dailyStreak = 1;
    state.lastActiveDate = today;
    return;
  }
  if (state.lastActiveDate === today) return;
  const last = new Date(state.lastActiveDate);
  const diffDays = Math.floor((new Date(today) - last) / 86400000);
  state.dailyStreak = diffDays === 1 ? state.dailyStreak + 1 : 1;
  state.lastActiveDate = today;
}

function updateFocusScore() {
  if (state.totalDevSeconds <= 0) {
    state.focusScore = 0;
    return;
  }
  const score = Math.round(
    (state.totalDevSeconds / 3600) * 12 +
      state.sessionsCompleted * 9 +
      state.dailyStreak * 8
  );
  state.focusScore = Math.max(0, Math.min(100, score));
}

function recomputeProjects() {
  const projects = new Set(state.activities.map((entry) => entry.project));
  state.activeProjects = projects.size;
}

function activitiesSortedDesc() {
  return [...state.activities].sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

function matchesDashboardFilter(entry) {
  const q = uiPrefs.query.trim().toLowerCase();
  if (!q) return true;
  const sub = entry.subtitle || "";
  return `${entry.title} ${entry.project} ${sub}`.toLowerCase().includes(q);
}

function startOfWeekMonday(ref) {
  const d = new Date(ref);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return d;
}

function addDays(d, days) {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

/* ---------- Rendu ---------- */
function renderTimer() {
  const text = formatTime(state.timerSeconds);
  timerDisplays.forEach((el) => {
    if (el) el.textContent = text;
  });
  const project = state.settings?.currentProject || "General";
  timerTaskDisplays.forEach((el) => {
    if (el) el.textContent = `Projet en cours · ${project}`;
  });
}

function renderStatBadges() {
  const hasData = apiOnline && lastDashboard
    ? lastDashboard.total_productive_seconds > 0
    : state.totalDevSeconds > 0 ||
      state.focusScore > 0 ||
      state.activities.length > 0;
  statBadges.forEach((badge) => {
    if (badge) badge.textContent = hasData ? "Données live" : "Aucune donnée";
  });
}

function renderStats() {
  if (apiOnline && lastDashboard) {
    if (statDevTime)
      statDevTime.textContent = formatHours(lastDashboard.total_productive_seconds);
    if (statFocusScore)
      statFocusScore.textContent = String(lastDashboard.today.focus_score ?? 0);
    if (statActiveProjects)
      statActiveProjects.textContent = String(lastDashboard.distinct_apps_week ?? 0);

    const segWeek =
      lastDashboard.weekly_days?.reduce((s, d) => s + (d.session_count || 0), 0) ?? 0;
    if (projectsSessionCountEl) projectsSessionCountEl.textContent = String(segWeek);
    if (projectsTotalTimeEl)
      projectsTotalTimeEl.textContent = formatHours(lastDashboard.total_productive_seconds);

    if (projectsActiveLabel && projectsActiveCountEl && projectsPipelineSpan) {
      const count = lastDashboard.distinct_apps_week ?? 0;
      projectsActiveCountEl.textContent = String(count);
      if (count === 0) {
        projectsActiveLabel.textContent = "Aucune appli suivie cette semaine";
        projectsPipelineSpan.textContent = "Aucune application détectée";
      } else if (count === 1) {
        projectsActiveLabel.textContent = "Application suivie cette semaine";
        projectsPipelineSpan.textContent = "1 application active";
      } else {
        projectsActiveLabel.textContent = "Applications suivies cette semaine";
        projectsPipelineSpan.textContent = `${count} applications actives`;
      }
    }
  } else {
    if (statDevTime) statDevTime.textContent = formatHours(state.totalDevSeconds);
    if (statFocusScore) statFocusScore.textContent = String(state.focusScore);
    if (statActiveProjects) statActiveProjects.textContent = String(state.activeProjects);

    if (projectsSessionCountEl)
      projectsSessionCountEl.textContent = String(state.sessionsCompleted);
    if (projectsTotalTimeEl)
      projectsTotalTimeEl.textContent = formatHours(state.totalDevSeconds);

    if (projectsActiveLabel && projectsActiveCountEl && projectsPipelineSpan) {
      const count = state.activeProjects;
      projectsActiveCountEl.textContent = String(count);
      if (count === 0) {
        projectsActiveLabel.textContent = "Aucun projet pour le moment";
        projectsPipelineSpan.textContent = "Aucun projet actif";
      } else if (count === 1) {
        projectsActiveLabel.textContent = "Projet suivi dans vos sessions";
        projectsPipelineSpan.textContent = "1 projet actif";
      } else {
        projectsActiveLabel.textContent = "Projets suivis dans vos sessions";
        projectsPipelineSpan.textContent = `${count} projets actifs`;
      }
    }
  }

  renderStatBadges();

  if (streakCountEl) streakCountEl.textContent = String(state.dailyStreak);
  streakBarItems.forEach((item, index) => {
    if (!item) return;
    item.classList.toggle("on", index < Math.min(state.dailyStreak, 7));
  });
}

function renderBars() {
  if (!weeklyBars.length) return;
  const metric = state.settings?.weeklyChartMetric === "sessions" ? "sessions" : "duration";
  const dayTotals = Array.from({ length: 7 }, () => 0);

  if (apiOnline && lastDashboard?.weekly_days?.length) {
    lastDashboard.weekly_days.forEach((d) => {
      const js = Number(d.js_weekday);
      if (metric === "sessions") dayTotals[js] = d.session_count || 0;
      else dayTotals[js] = d.productive_seconds || 0;
    });
  } else {
    state.activities.forEach((entry) => {
      const day = new Date(entry.createdAt).getDay();
      if (metric === "sessions") dayTotals[day] += 1;
      else dayTotals[day] += entry.durationSeconds;
    });
  }

  const max = Math.max(...dayTotals, 1);
  const peak = Math.max(...dayTotals);
  let chosenMaxDay = -1;
  weeklyBars.forEach((bar) => {
    const day = Number(bar.dataset.day);
    const value = dayTotals[day] || 0;
    const height = Math.round((value / max) * 90);
    bar.style.setProperty("--h", `${height}%`);
    bar.classList.remove("active");
    if (value > 0 && value === peak) chosenMaxDay = day;
  });

  const targetBar =
    chosenMaxDay >= 0
      ? [...weeklyBars].find((bar) => Number(bar.dataset.day) === chosenMaxDay)
      : null;
  targetBar?.classList.add("active");
}

function renderInsightsBars() {
  if (!insightsBars.length) return;

  let totals = [];
  if (apiOnline && lastDashboard?.insight_weeks?.length === 7) {
    totals = lastDashboard.insight_weeks.map((w) => w.productive_seconds || 0);
  } else {
    const now = new Date();
    const currentWeekStart = startOfWeekMonday(now);
    const weekStarts = [];
    for (let i = 0; i < 7; i++) {
      const ws = new Date(currentWeekStart);
      ws.setDate(ws.getDate() - (6 - i) * 7);
      weekStarts.push(ws);
    }

    totals = Array(7).fill(0);
    state.activities.forEach((entry) => {
      const created = new Date(entry.createdAt);
      for (let i = 0; i < 7; i++) {
        const start = weekStarts[i];
        const end = addDays(start, 7);
        if (created >= start && created < end) {
          totals[i] += entry.durationSeconds;
          break;
        }
      }
    });
  }

  const max = Math.max(...totals, 1);
  insightsBars.forEach((bar) => {
    const slot = Number(bar.dataset.insightsSlot);
    const value = totals[slot] || 0;
    const height = Math.round((value / max) * 90);
    bar.style.setProperty("--h", `${height}%`);
  });
}

function renderDashboardActivityLi(entry) {
  const createdAt = new Date(entry.createdAt);
  const when = createdAt.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  if (entry._source === "server") {
    const cat = escapeAttr(entry.categoryKey || "other");
    const chip = entry.subtitle
      ? `<span class="session-chip session-chip--${cat}">${escapeHtml(entry.subtitle)}</span>`
      : "";
    const safePrimary = escapeHtml(entry.title);
    return `<li class="activity-row activity-row--server">${chip}<div class="activity-row-main"><span class="activity-row-primary">${safePrimary}</span><span class="activity-row-meta">${formatTime(
      entry.durationSeconds
    )} · ${when}</span></div><strong class="activity-row-score">+${entry.points} pts</strong></li>`;
  }
  const safeTitle = escapeHtml(entry.title);
  const safeProject = escapeHtml(entry.project);
  return `<li><span>${safeTitle}<br /><em>Projet · ${safeProject} · ${formatTime(
    entry.durationSeconds
  )}</em></span><strong>+${entry.points} pts<br /><em>${when}</em></strong></li>`;
}

function renderHistoryActivityLi(entry) {
  const sid = entry.id || generateSessionId();
  const createdAt = new Date(entry.createdAt);
  const when = createdAt.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const safeTitle = escapeHtml(entry.title);
  const safeProject = escapeHtml(entry.project);
  const idAttr = escapeAttr(sid);
  const selected = uiPrefs.selectedSessionIds.includes(sid);
  const chip =
    entry._source === "server" && entry.subtitle
      ? `<span class="session-chip session-chip--${escapeAttr(entry.categoryKey || "other")}">${escapeHtml(entry.subtitle)}</span>`
      : "";
  const meta =
    entry._source === "server"
      ? `<span class="activity-row-meta">${formatTime(entry.durationSeconds)} · ${when}</span>`
      : `<em>Projet · ${safeProject} · ${formatTime(entry.durationSeconds)} · ${when}</em>`;
  const mainClass =
    entry._source === "server" ? "history-session-main history-session-main--rich" : "history-session-main";
  const footerPts =
    entry._source === "server"
      ? `<strong class="history-points">+${entry.points} pts</strong>`
      : `<strong>+${entry.points} pts<br /><em>${when}</em></strong>`;
  return `<li class="history-session-row${selected ? " is-selected" : ""}" data-session-id="${idAttr}">
    <button type="button" class="session-select-btn" role="checkbox" aria-checked="${selected}" aria-label="Sélectionner cette session" data-session-id="${idAttr}">
      <span class="session-select-box" aria-hidden="true"></span>
    </button>
    <div class="${mainClass}">${chip}<span class="history-primary">${safeTitle}</span><br />${meta}</div>
    ${footerPts}
  </li>`;
}

function pruneStaleSelectionIds() {
  const valid = new Set(
    getUnifiedHistoryEntries()
      .map((a) => a.id)
      .filter((id) => typeof id === "string" && id.length > 0)
  );
  const next = uiPrefs.selectedSessionIds.filter((id) => valid.has(id));
  if (next.length !== uiPrefs.selectedSessionIds.length) {
    uiPrefs.selectedSessionIds = next;
    saveUiPrefs();
  }
}

function updateHistoryToolbarUi(sortedLength) {
  const n = uiPrefs.selectedSessionIds.length;
  if (historySelectionHint) {
    historySelectionHint.textContent =
      n > 0 ? `${n} sélectionnée${n > 1 ? "s" : ""}` : "";
  }
  if (deleteSelectedSessionsBtn) {
    deleteSelectedSessionsBtn.disabled = n === 0 || sortedLength === 0;
  }
  if (historySelectAllBtn) {
    historySelectAllBtn.disabled = sortedLength === 0;
    const allIds = getUnifiedHistoryEntries()
      .map((a) => a.id)
      .filter((id) => typeof id === "string");
    const allSelected =
      allIds.length > 0 && allIds.every((id) => uiPrefs.selectedSessionIds.includes(id));
    historySelectAllBtn.textContent = allSelected ? "Tout désélectionner" : "Tout sélectionner";
  }
}

function toggleSessionSelection(sessionId) {
  if (!sessionId) return;
  const idx = uiPrefs.selectedSessionIds.indexOf(sessionId);
  if (idx >= 0) uiPrefs.selectedSessionIds.splice(idx, 1);
  else uiPrefs.selectedSessionIds.push(sessionId);
  saveUiPrefs();
  renderActivityLists();
}

function toggleSelectAllHistorySessions() {
  const sorted = getUnifiedHistoryEntries();
  const allIds = sorted.map((a) => a.id).filter((id) => typeof id === "string");
  const allSelected =
    allIds.length > 0 && allIds.every((id) => uiPrefs.selectedSessionIds.includes(id));
  if (allSelected) uiPrefs.selectedSessionIds = [];
  else uiPrefs.selectedSessionIds = [...allIds];
  saveUiPrefs();
  renderActivityLists();
}

function renderActivityLists() {
  if (!activityList || !historyList || !activityEmpty || !historyEmpty) return;

  pruneStaleSelectionIds();

  const sorted = getUnifiedHistoryEntries();
  const dashItems = sorted.filter(matchesDashboardFilter).slice(0, 8);

  activityList.innerHTML = "";
  historyList.innerHTML = "";

  if (sorted.length === 0) {
    activityEmpty.style.display = "block";
    historyEmpty.style.display = "block";
    updateHistoryToolbarUi(0);
    return;
  }

  historyEmpty.style.display = "none";
  activityEmpty.style.display = dashItems.length === 0 ? "block" : "none";

  dashItems.forEach((entry) => {
    activityList.insertAdjacentHTML("beforeend", renderDashboardActivityLi(entry));
  });

  sorted.forEach((entry) => {
    historyList.insertAdjacentHTML("beforeend", renderHistoryActivityLi(entry));
  });

  updateHistoryToolbarUi(sorted.length);
}

function renderTemplates() {
  if (!templateQuickList || !templateSettingsList) return;
  templateQuickList.innerHTML = "";
  templateSettingsList.innerHTML = "";

  const templates = state.settings.templates || [];

  templates.forEach((template) => {
    const sid = escapeAttr(template.id);
    const safeName = escapeHtml(template.name);
    const safeProject = escapeHtml(template.project);
    const nameAttr = escapeAttr(template.name);
    const projectAttr = escapeAttr(template.project);

    const quickRow =
      `<div class="template-item">` +
      `<div class="template-display"><div class="template-meta"><strong>${safeName}</strong>` +
      `<span>${template.minutes} min • ${safeProject}</span></div></div>` +
      `<div class="template-actions">` +
      `<button type="button" class="mini-btn" data-template-action="apply" data-template-id="${sid}">Utiliser</button>` +
      `</div></div>`;

    const settingsRow =
      `<div class="template-item">` +
      `<div class="template-display"><div class="template-meta"><strong>${safeName}</strong>` +
      `<span>${template.minutes} min • ${safeProject}</span></div></div>` +
      `<form class="template-edit-form" data-template-id="${sid}">` +
      `<input name="name" type="text" maxlength="${MAX_TEMPLATE_NAME_LEN}" value="${nameAttr}" />` +
      `<input name="minutes" type="number" min="${MIN_SESSION_MINUTES}" max="${MAX_SESSION_MINUTES}" value="${template.minutes}" />` +
      `<input name="project" type="text" maxlength="${MAX_PROJECT_LEN}" value="${projectAttr}" />` +
      `<button class="mini-btn" type="submit">Sauver</button>` +
      `</form>` +
      `<div class="template-actions">` +
      `<button type="button" class="mini-btn" data-template-action="apply" data-template-id="${sid}">Utiliser</button>` +
      `<button type="button" class="mini-btn" data-template-action="edit" data-template-id="${sid}">Éditer</button>` +
      `<button type="button" class="mini-btn danger" data-template-action="delete" data-template-id="${sid}">Supprimer</button>` +
      `</div></div>`;

    templateQuickList.insertAdjacentHTML("beforeend", quickRow);
    templateSettingsList.insertAdjacentHTML("beforeend", settingsRow);
  });
}

function syncWeeklyMetricToggleUi() {
  if (!weeklyMetricToggle) return;
  const metric = state.settings?.weeklyChartMetric === "sessions" ? "sessions" : "duration";
  weeklyMetricToggle.querySelectorAll("[data-weekly-metric]").forEach((btn) => {
    const m = btn.getAttribute("data-weekly-metric");
    btn.classList.toggle("is-active", m === metric);
  });
}

function syncSearchInput() {
  if (dashboardSearchInput && dashboardSearchInput.value !== uiPrefs.query) {
    dashboardSearchInput.value = uiPrefs.query;
  }
}

function renderAll() {
  state.settings.sessionTargetMinutes = clampExistingSessionMinutes(
    state.settings.sessionTargetMinutes
  );

  document.body.classList.toggle(
    "animations-disabled",
    !state.settings?.animationsEnabled
  );

  if (settingDurationInput) settingDurationInput.value = String(state.settings.sessionTargetMinutes);
  if (settingProjectInput) settingProjectInput.value = state.settings.currentProject || "General";
  if (settingAnimationsInput) settingAnimationsInput.checked = !!state.settings.animationsEnabled;

  syncWeeklyMetricToggleUi();
  syncSearchInput();

  renderTimer();
  renderStats();
  renderCategoryKpis();
  renderCategoryDayBar();
  renderCategoryProgressBars();
  renderLiveContext();
  renderBars();
  renderInsightsBars();
  renderActivityLists();
  renderTemplates();
}

/* ---------- Minuteur ---------- */
function startTimer() {
  if (intervalId) return;
  state.timerRunning = true;
  intervalId = setInterval(() => {
    state.timerSeconds += 1;
    state.totalDevSeconds += 1;
    if (
      !state.targetReachedNotified &&
      state.timerSeconds >= state.settings.sessionTargetMinutes * 60
    ) {
      state.targetReachedNotified = true;
      notify("Durée cible atteinte — beau rythme.", "success");
    }
    updateFocusScore();
    renderTimer();
    renderStats();
    saveState();
  }, 1000);
  saveState();
}

function pauseTimer() {
  state.timerRunning = false;
  stopTimerIntervalOnly();
  saveState();
}

function addActivityFromSession() {
  if (state.timerSeconds <= 0) return false;

  updateStreak();
  state.sessionsCompleted += 1;
  const points = Math.max(20, Math.round(state.timerSeconds / 30));
  state.activities.push({
    id: generateSessionId(),
    title: "Session terminée",
    project: state.settings.currentProject || "General",
    durationSeconds: state.timerSeconds,
    points,
    createdAt: new Date().toISOString(),
  });
  recomputeProjects();
  updateFocusScore();
  return true;
}

function resetTimer() {
  pauseTimer();

  if (state.timerSeconds <= 0) {
    notify("Aucune durée à enregistrer — lancez d'abord votre sprint.", "warn");
    renderAll();
    return;
  }

  addActivityFromSession();
  state.timerSeconds = 0;
  state.targetReachedNotified = false;
  saveState();
  notify("Session enregistrée — vos stats sont à jour.", "success");
  renderAll();
}

/* ---------- Templates ---------- */
function applyTemplate(templateId) {
  const template = state.settings.templates.find((item) => item.id === templateId);
  if (!template) {
    notify("Ce modèle n'existe plus — synchronisation effectuée.", "warn");
    renderAll();
    return;
  }
  state.settings.currentProject = sanitizeProject(template.project);
  state.settings.sessionTargetMinutes = clampExistingSessionMinutes(template.minutes);
  state.targetReachedNotified = false;
  state.timerSeconds = 0;
  pauseTimer();
  saveState();
  renderAll();
  notify(`Modèle « ${template.name} » activé — objectif synchronisé.`);
}

function handleTemplateAction(event) {
  const btn = event.target instanceof Element ? event.target.closest("button") : null;
  if (!(btn instanceof HTMLButtonElement)) return;
  const action = btn.dataset.templateAction;
  const templateId = btn.dataset.templateId;
  if (!action || !templateId) return;

  if (action === "apply") {
    event.preventDefault();
    applyTemplate(templateId);
    return;
  }

  if (action === "edit") {
    event.preventDefault();
    const templateItem = btn.closest(".template-item");
    if (!templateItem) return;
    templateItem.classList.toggle("is-editing");
    if (templateItem.classList.contains("is-editing")) {
      const input = templateItem.querySelector("input[name='name']");
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.select();
      }
    }
    return;
  }

  if (action === "delete") {
    event.preventDefault();
    const template = state.settings.templates.find((t) => t.id === templateId);
    const label = template ? ` « ${template.name} »` : "";
    const ok = window.confirm(`Supprimer le modèle${label} ? Cette action est irréversible.`);
    if (!ok) return;

    const nextTemplates = state.settings.templates.filter((t) => t.id !== templateId);
    if (nextTemplates.length === 0) {
      notify("Gardez au moins un modèle pour structurer vos sessions.", "warn");
      return;
    }
    state.settings.templates = nextTemplates;
    saveState();
    renderAll();
    notify("Modèle retiré de la liste.", "warn");
  }
}

/**
 * @returns {{ ok: boolean, changed: boolean }}
 */
function saveTemplateForm(form, withToast = true) {
  const templateId = form.dataset.templateId;
  if (!templateId) return { ok: false, changed: false };

  const nameInput = form.querySelector("input[name='name']");
  const minutesInput = form.querySelector("input[name='minutes']");
  const projectInput = form.querySelector("input[name='project']");
  if (
    !(nameInput instanceof HTMLInputElement) ||
    !(minutesInput instanceof HTMLInputElement) ||
    !(projectInput instanceof HTMLInputElement)
  ) {
    return { ok: false, changed: false };
  }

  const name = nameInput.value.trim();
  const parsed = parseSessionMinutes(minutesInput.value);
  const project = sanitizeProject(projectInput.value);

  if (!name) {
    notify("Le nom du modèle ne peut pas être vide.", "warn");
    return { ok: false, changed: false };
  }
  if (name.length > MAX_TEMPLATE_NAME_LEN) {
    notify(`Le nom est limité à ${MAX_TEMPLATE_NAME_LEN} caractères.`, "warn");
    return { ok: false, changed: false };
  }
  if (!parsed.ok) {
    notify(parsed.message, "warn");
    return { ok: false, changed: false };
  }

  const existing = state.settings.templates.find((t) => t.id === templateId);
  if (
    existing &&
    existing.name === name &&
    existing.minutes === parsed.value &&
    sanitizeProject(existing.project) === project
  ) {
    return { ok: true, changed: false };
  }

  if (isDuplicateTemplate(name, parsed.value, project, templateId)) {
    notify("Un modèle identique existe déjà (nom, durée et projet).", "warn");
    return { ok: false, changed: false };
  }

  state.settings.templates = state.settings.templates.map((template) =>
    template.id === templateId
      ? { ...template, name, minutes: parsed.value, project }
      : template
  );
  saveState();
  renderAll();
  if (withToast) notify("Modèle mis à jour.");
  return { ok: true, changed: true };
}

function addTemplateFromBuilder() {
  const name = templateNameInput?.value.trim() ?? "";
  const parsed = parseSessionMinutes(templateMinutesInput?.value ?? "");
  const project = sanitizeProject(templateProjectInput?.value ?? "");

  if (!name) {
    notify("Donnez un nom à votre modèle.", "warn");
    return;
  }
  if (name.length > MAX_TEMPLATE_NAME_LEN) {
    notify(`Le nom est limité à ${MAX_TEMPLATE_NAME_LEN} caractères.`, "warn");
    return;
  }
  if (!parsed.ok) {
    notify(parsed.message, "warn");
    return;
  }
  if (isDuplicateTemplate(name, parsed.value, project, null)) {
    notify("Un modèle identique existe déjà (nom, durée et projet).", "warn");
    return;
  }

  state.settings.templates.push({
    id: `tpl-${Date.now()}`,
    name,
    minutes: parsed.value,
    project,
  });
  saveState();
  renderAll();
  if (templateNameInput) templateNameInput.value = "";
  if (templateMinutesInput) templateMinutesInput.value = "";
  if (templateProjectInput) templateProjectInput.value = "";
  notify("Nouveau modèle prêt pour vos prochains sprints.");
}

function saveSettingsFromForm() {
  const parsed = parseSessionMinutes(settingDurationInput?.value ?? "");
  if (!parsed.ok) {
    notify(parsed.message, "warn");
    return;
  }

  state.settings.sessionTargetMinutes = parsed.value;
  state.settings.currentProject = sanitizeProject(settingProjectInput?.value ?? "");
  state.settings.animationsEnabled = !!settingAnimationsInput?.checked;

  saveState();
  renderAll();
  notify("Paramètres enregistrés.");
}

async function exportHistoryJson() {
  pruneStaleSelectionIds();

  if (apiOnline && uiPrefs.selectedSessionIds.length === 0) {
    try {
      const res = await fetch(`${API_BASE}/api/export/json`);
      if (res.ok) {
        const data = await res.json();
        const blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const stamp = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `devpulse-backend-export-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        notify("Export serveur (SQLite + agrégats) téléchargé.");
        return;
      }
    } catch {
      notify("Export serveur indisponible — export navigateur utilisé.", "warn");
    }
  }

  const sorted = getUnifiedHistoryEntries();
  if (sorted.length === 0) {
    notify("Aucune session à exporter pour le moment.", "warn");
    return;
  }
  const selectedSet = new Set(uiPrefs.selectedSessionIds);
  const selectedSessions = sorted.filter((s) => s.id && selectedSet.has(s.id));
  const exportList =
    selectedSessions.length > 0 ? selectedSessions : sorted;
  const payload = {
    exportedAt: new Date().toISOString(),
    app: "DevPulse",
    exportScope: selectedSessions.length > 0 ? "selection" : "all",
    sessions: exportList,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  const suffix = selectedSessions.length > 0 ? "selection" : "complet";
  a.download = `devpulse-sessions-${suffix}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  notify(
    selectedSessions.length > 0
      ? `Export de ${selectedSessions.length} session(s) sélectionnée(s).`
      : "Export complet téléchargé."
  );
}

async function deleteSelectedSessions() {
  pruneStaleSelectionIds();
  const ids = uiPrefs.selectedSessionIds.filter(Boolean);
  if (ids.length === 0) {
    notify("Sélectionnez au moins une session à supprimer.", "warn");
    return;
  }
  const idSet = new Set(ids);
  const unified = getUnifiedHistoryEntries();
  const toRemove = unified.filter((e) => e.id && idSet.has(e.id));
  if (toRemove.length === 0) {
    notify("Aucune session correspondante.", "warn");
    uiPrefs.selectedSessionIds = [];
    saveUiPrefs();
    renderActivityLists();
    return;
  }
  const confirmed = window.confirm(
    `Supprimer ${toRemove.length} entrée(s) de l'historique ?`
  );
  if (!confirmed) return;

  let removedServer = 0;
  let durationRemovedLocal = 0;
  let removedLocal = 0;

  for (const e of toRemove) {
    if (e._source === "server" && apiOnline) {
      try {
        const r = await fetch(
          `${API_BASE}/api/sessions/${encodeURIComponent(e.id)}`,
          { method: "DELETE" }
        );
        if (r.ok) removedServer++;
      } catch {
        /* réessai au prochain refresh */
      }
    } else {
      durationRemovedLocal += Number(e.durationSeconds) || 0;
      removedLocal++;
      state.activities = state.activities.filter((a) => a.id !== e.id);
    }
  }

  if (removedLocal > 0) {
    state.totalDevSeconds = Math.max(0, state.totalDevSeconds - durationRemovedLocal);
    state.sessionsCompleted = Math.max(0, state.sessionsCompleted - removedLocal);
    recomputeProjects();
    updateFocusScore();
    saveState();
  }

  uiPrefs.selectedSessionIds = [];
  saveUiPrefs();
  notify(`${removedServer + removedLocal} entrée(s) retirée(s).`, "success");
  await refreshDashboard();
  renderAll();
}

/* ---------- Sync externe ---------- */
function reloadStateFromStorage() {
  const raw = localStorage.getItem(STORAGE_KEY) || "";
  if (raw === lastSerializedState) return;

  stopTimerIntervalOnly();
  state = loadState();
  lastSerializedState = raw;
  renderAll();
  if (state.timerRunning) startTimer();
}

function scheduleExternalSync() {
  window.clearTimeout(externalSyncTimer);
  externalSyncTimer = window.setTimeout(() => {
    reloadStateFromStorage();
    externalSyncTimer = null;
  }, 150);
}

/* ---------- Navigation ---------- */
function showView(route) {
  views.forEach((view) => {
    if (view) view.classList.toggle("is-active", view.dataset.view === route);
  });
  menuItems.forEach((item) => {
    if (item) item.classList.toggle("is-active", item.dataset.route === route);
  });
}

function getValidRoute() {
  const route = window.location.hash.replace("#", "");
  return Array.from(views).some((view) => view?.dataset.view === route) ? route : "dashboard";
}

/* ---------- Événements ---------- */
startButtons.forEach((btn) => btn?.addEventListener("click", () => startTimer()));
pauseButtons.forEach((btn) => btn?.addEventListener("click", () => pauseTimer()));
resetButtons.forEach((btn) => btn?.addEventListener("click", () => resetTimer()));

menuItems.forEach((item) => {
  item?.addEventListener("click", () => navigateTo(item.dataset.route || "dashboard"));
});

window.addEventListener("hashchange", () => {
  showView(getValidRoute());
});

openSettingsBtn?.addEventListener("click", () => navigateTo("settings"));
saveSettingsBtn?.addEventListener("click", () => saveSettingsFromForm());
addTemplateBtn?.addEventListener("click", () => addTemplateFromBuilder());

templateQuickList?.addEventListener("click", handleTemplateAction);
templateSettingsList?.addEventListener("click", handleTemplateAction);

templateSettingsList?.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  saveTemplateForm(form, true);
});

templateSettingsList?.addEventListener(
  "blur",
  (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const form = target.closest(".template-edit-form");
    const item = target.closest(".template-item");
    if (!(form instanceof HTMLFormElement) || !(item instanceof HTMLElement)) return;

    item.classList.add("is-saving");
    const result = saveTemplateForm(form, false);
    window.setTimeout(() => item.classList.remove("is-saving"), 260);
    if (result.ok && result.changed) notify("C'est noté.", "success");
  },
  true
);

templateSettingsList?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const form = target.closest(".template-edit-form");
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  saveTemplateForm(form, true);
});

resetAllBtn?.addEventListener("click", () => {
  const confirmed = window.confirm(
    "Réinitialiser toutes les données sur cet appareil ? Cette action est définitive."
  );
  if (!confirmed) return;

  stopTimerIntervalOnly();
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(UI_PREFS_KEY);
  uiPrefs = loadUiPrefsFromStorage();
  state = loadState();
  lastSerializedState = localStorage.getItem(STORAGE_KEY) || JSON.stringify(state);
  renderAll();
  showView("dashboard");
  window.location.hash = "dashboard";
  notify("Espace remis à zéro — repartez léger.", "warn");
});

dashboardGotoHistoryBtn?.addEventListener("click", () => navigateTo("history"));
exportHistoryBtn?.addEventListener("click", () => {
  exportHistoryJson().catch(() => notify("Export impossible.", "warn"));
});
deleteSelectedSessionsBtn?.addEventListener("click", () => {
  deleteSelectedSessions().catch(() => notify("Suppression impossible.", "warn"));
});
historySelectAllBtn?.addEventListener("click", () => toggleSelectAllHistorySessions());

historyList?.addEventListener("click", (event) => {
  const btn =
    event.target instanceof Element ? event.target.closest(".session-select-btn") : null;
  if (!(btn instanceof HTMLButtonElement)) return;
  event.preventDefault();
  event.stopPropagation();
  const sessionId = btn.dataset.sessionId;
  if (!sessionId) return;
  toggleSessionSelection(sessionId);
});

fabNewSprintBtn?.addEventListener("click", () => navigateTo("timer"));

dashboardSearchInput?.addEventListener("input", () => {
  uiPrefs.query = dashboardSearchInput.value;
  saveUiPrefs();
  renderActivityLists();
});

weeklyMetricToggle?.addEventListener("click", (e) => {
  const t = e.target;
  const btn = t instanceof Element ? t.closest("[data-weekly-metric]") : null;
  if (!(btn instanceof HTMLElement)) return;
  const m = btn.dataset.weeklyMetric;
  if (m !== "duration" && m !== "sessions") return;
  state.settings.weeklyChartMetric = m;
  saveState();
  renderBars();
  syncWeeklyMetricToggleUi();
});

document.querySelectorAll("[data-app-action]").forEach((el) => {
  el.addEventListener("click", () => {
    const action = el.getAttribute("data-app-action");
    if (action === "support") {
      notify("Support : utilisez vos canaux internes ou consultez la doc produit.", "success");
    } else if (action === "account") {
      notify("Espace compte : fonctionnalités avancées en préparation.", "success");
    } else if (action === "notifications") {
      notify("Aucune alerte — vos sprints suivent leur cours.", "success");
    }
  });
});

window.addEventListener("storage", (e) => {
  if (e.key !== STORAGE_KEY) return;
  scheduleExternalSync();
});

window.addEventListener("focus", () => scheduleExternalSync());

/* ---------- Init ---------- */
lastSerializedState = localStorage.getItem(STORAGE_KEY) || "";

if (!lastSerializedState) {
  saveState();
  lastSerializedState = JSON.stringify(state);
}

if (state.timerRunning) {
  startTimer();
}

showView(getValidRoute());
renderAll();
startApiPolling();
