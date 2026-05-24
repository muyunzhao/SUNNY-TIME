(function () {
  'use strict';

  const STORAGE_KEY = 'pomodoroStudyRecords';
  const TIMER_STATE_KEY = 'pomodoroTimerState';
  const EXERCISE_KEY = 'pomodoroExerciseRecords';
  const STORAGE_META_KEY = 'pomodoroAppMeta';
  const APP_VERSION = '2.1.0';
  const CIRCLE_LENGTH = 2 * Math.PI * 88;
  const WEEKDAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  let elapsedSeconds = 0;
  let isRunning = false;
  let intervalId = null;
  let lastTick = null;

  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();
  let selectedDateKey = null;

  const $timer = document.getElementById('timer');
  const $todayTotal = document.getElementById('today-total');
  const $btnStart = document.getElementById('btn-start');
  const $btnPause = document.getElementById('btn-pause');
  const $btnReset = document.getElementById('btn-reset');
  const $progress = document.querySelector('.timer-progress');
  const $calendarTitle = document.getElementById('calendar-title');
  const $calendarGrid = document.getElementById('calendar-grid');
  const $prevMonth = document.getElementById('prev-month');
  const $nextMonth = document.getElementById('next-month');
  const $dayDetail = document.getElementById('day-detail');
  const $dayDetailClose = document.getElementById('day-detail-close');
  const $dayDetailDate = document.getElementById('day-detail-date');
  const $dayDetailTotal = document.getElementById('day-detail-total');
  const $dayDetailSessions = document.getElementById('day-detail-sessions');
  const $dayDetailExercise = document.getElementById('day-detail-exercise');
  const $kiwiFxLayer = document.getElementById('kiwi-fx-layer');
  const $climbFxLayer = document.getElementById('climb-fx-layer');
  const $exerciseBadge = document.getElementById('exercise-badge');
  const $btnExercise = document.getElementById('btn-exercise');
  const $exerciseStatus = document.getElementById('exercise-status');
  const $studyChart = document.getElementById('study-chart');
  const $exerciseChartStats = document.getElementById('exercise-chart-stats');
  const $exerciseWeekChart = document.getElementById('exercise-week-chart');
  const $statTotalHours = document.getElementById('stat-total-hours');
  const $statActiveDays = document.getElementById('stat-active-days');
  const $statAvgMin = document.getElementById('stat-avg-min');
  const $views = {
    home: document.getElementById('view-home'),
    stats: document.getElementById('view-stats'),
    exercise: document.getElementById('view-exercise'),
  };
  const $tabBtns = document.querySelectorAll('.tab-btn');

  let currentView = 'home';

  function compareVersion(a, b) {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i += 1) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  function loadMeta() {
    try {
      const raw = localStorage.getItem(STORAGE_META_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveMeta(meta) {
    localStorage.setItem(STORAGE_META_KEY, JSON.stringify(meta));
  }

  function migrateStorage() {
    const meta = loadMeta();
    const storedVersion = meta.version || '1.0.0';

    if (!meta.backupCreated) {
      const recordsRaw = localStorage.getItem(STORAGE_KEY);
      const timerRaw = localStorage.getItem(TIMER_STATE_KEY);
      const exerciseRaw = localStorage.getItem(EXERCISE_KEY);
      if (recordsRaw) {
        localStorage.setItem(`${STORAGE_KEY}_backup`, recordsRaw);
      }
      if (timerRaw) {
        localStorage.setItem(`${TIMER_STATE_KEY}_backup`, timerRaw);
      }
      if (exerciseRaw) {
        localStorage.setItem(`${EXERCISE_KEY}_backup`, exerciseRaw);
      }
      meta.backupCreated = true;
    }

    if (compareVersion(storedVersion, APP_VERSION) < 0) {
      const records = loadRecords();
      const migrated = {};
      let changed = false;

      Object.keys(records).forEach((key) => {
        const normalized = normalizeDayRecord(records[key]);
        migrated[key] = normalized;
        if (JSON.stringify(records[key]) !== JSON.stringify(normalized)) {
          changed = true;
        }
      });

      if (changed || Object.keys(migrated).length > 0) {
        saveRecords(migrated);
      }
    }

    meta.version = APP_VERSION;
    meta.lastMigration = new Date().toISOString();
    saveMeta(meta);
  }

  function spawnKiwiEffect(type, originEl) {
    if (!$kiwiFxLayer) return;

    const isCheckin = type === 'checkin';
    const count = isCheckin ? 10 : 6;
    const rect = originEl
      ? originEl.getBoundingClientRect()
      : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    for (let i = 0; i < count; i += 1) {
      const el = document.createElement('span');
      el.className = 'kiwi-particle';
      if (isCheckin) {
        el.classList.add('kiwi-particle--checkin');
      } else if (i > 3) {
        el.classList.add('kiwi-particle--mini');
      }
      el.textContent = '🥝';

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const dist = isCheckin ? 100 + Math.random() * 100 : 70 + Math.random() * 90;

      el.style.setProperty('--x', `${cx}px`);
      el.style.setProperty('--y', `${cy}px`);
      el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      el.style.setProperty('--dy', `${Math.sin(angle) * dist - (isCheckin ? 80 : 50)}px`);
      el.style.setProperty('--rot', `${Math.floor(Math.random() * 720 - 360)}deg`);
      el.style.animationDelay = `${Math.random() * 0.12}s`;

      $kiwiFxLayer.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
    }
  }

  function showKiwiToast(message) {
    const toast = document.createElement('div');
    toast.className = 'kiwi-toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    toast.addEventListener('animationend', () => toast.remove());
  }

  function spawnClimbEffect(originEl) {
    if (!$climbFxLayer) return;

    const count = 8;
    const rect = originEl
      ? originEl.getBoundingClientRect()
      : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    for (let i = 0; i < count; i += 1) {
      const el = document.createElement('span');
      el.className = 'climb-particle';
      el.textContent = '🧗';

      const spread = (i - count / 2) * 28;
      el.style.setProperty('--x', `${cx}px`);
      el.style.setProperty('--y', `${cy}px`);
      el.style.setProperty('--dx', `${spread + (Math.random() - 0.5) * 20}px`);
      el.style.setProperty('--dy', `${-120 - Math.random() * 80}px`);
      el.style.animationDelay = `${Math.random() * 0.15}s`;

      $climbFxLayer.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
    }
  }

  function loadExerciseRecords() {
    try {
      const raw = localStorage.getItem(EXERCISE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveExerciseRecords(records) {
    localStorage.setItem(EXERCISE_KEY, JSON.stringify(records));
  }

  function hasExerciseOnDay(key) {
    return Boolean(loadExerciseRecords()[key]);
  }

  function hasExerciseToday() {
    return hasExerciseOnDay(getTodayKey());
  }

  function checkInExercise() {
    if (hasExerciseToday()) return;

    const records = loadExerciseRecords();
    const key = getTodayKey();
    const now = new Date();
    records[key] = {
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    };
    saveExerciseRecords(records);

    spawnClimbEffect($btnExercise);
    showKiwiToast('🧗 运动打卡成功！');
    updateExerciseUI();
    if (selectedDateKey === getTodayKey()) {
      renderDayDetail(selectedDateKey);
    }
    if (currentView === 'stats') renderStats();
  }

  function updateExerciseUI() {
    const done = hasExerciseToday();
    if ($exerciseBadge) $exerciseBadge.hidden = !done;
    if ($btnExercise) {
      $btnExercise.disabled = done;
      $btnExercise.innerHTML = done
        ? '<span class="btn-icon">✓</span> 今日已打卡'
        : '<span class="btn-icon">🧗</span> 今日运动打卡';
    }
    if ($exerciseStatus) {
      $exerciseStatus.textContent = done ? '太棒了，今天已经运动过了！' : '';
    }
    renderExerciseWeekChart();
  }

  function getLast7Days() {
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push({
        key: formatDateKey(d),
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        weekday: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()],
      });
    }
    return days;
  }

  function renderBarChart(container, days, getValue, options = {}) {
    if (!container) return;
    const max = Math.max(...days.map((d) => getValue(d.key)), 1);
    container.innerHTML = '';

    days.forEach((day) => {
      const value = getValue(day.key);
      const item = document.createElement('div');
      item.className = 'bar-item';

      const valEl = document.createElement('span');
      valEl.className = 'bar-value';
      valEl.textContent = options.formatValue ? options.formatValue(value) : value;

      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      if (options.isExercise) {
        if (value) fill.classList.add('is-done');
        fill.style.height = value ? '100%' : '0';
      } else {
        fill.style.height = `${Math.max(4, (value / max) * 100)}%`;
      }

      const label = document.createElement('span');
      label.className = 'bar-label';
      label.textContent = options.showWeekday ? day.weekday : day.label;

      item.appendChild(valEl);
      item.appendChild(fill);
      item.appendChild(label);
      container.appendChild(item);
    });
  }

  function renderExerciseWeekChart() {
    if (!$exerciseWeekChart) return;
    const days = getLast7Days();
    const todayKey = getTodayKey();
    $exerciseWeekChart.innerHTML = '';

    days.forEach((day) => {
      const done = hasExerciseOnDay(day.key);
      const item = document.createElement('div');
      item.className = 'week-dot-item';

      const dot = document.createElement('div');
      dot.className = 'week-dot';
      if (done) dot.classList.add('is-done');
      if (day.key === todayKey) dot.classList.add('is-today');
      dot.textContent = done ? '🧗' : '·';

      const label = document.createElement('span');
      label.className = 'week-dot-label';
      label.textContent = day.weekday;

      item.appendChild(dot);
      item.appendChild(label);
      $exerciseWeekChart.appendChild(item);
    });
  }

  function renderStats() {
    const records = loadRecords();
    const todayKey = getTodayKey();
    let totalSeconds = 0;
    const activeSet = new Set();

    Object.keys(records).forEach((key) => {
      const total = getDayTotalSeconds(records, key);
      if (total > 0) {
        totalSeconds += total;
        activeSet.add(key);
      }
    });

    const displayTotal = totalSeconds + elapsedSeconds;
    if (getDayTotalSeconds(records, todayKey) > 0 || elapsedSeconds > 0) {
      activeSet.add(todayKey);
    }

    const effectiveDays = activeSet.size;

    if ($statTotalHours) $statTotalHours.textContent = (displayTotal / 3600).toFixed(1);
    if ($statActiveDays) $statActiveDays.textContent = String(effectiveDays);
    if ($statAvgMin) {
      $statAvgMin.textContent = String(Math.round(displayTotal / 60 / Math.max(effectiveDays, 1)));
    }

    const days = getLast7Days();
    renderBarChart($studyChart, days, (key) => {
      let sec = getDayTotalSeconds(records, key);
      if (key === todayKey) sec += elapsedSeconds;
      return Math.floor(sec / 60);
    }, { formatValue: (v) => (v > 0 ? `${v}m` : '') });

    renderBarChart($exerciseChartStats, days, (key) => (hasExerciseOnDay(key) ? 1 : 0), {
      isExercise: true,
      formatValue: (v) => (v ? '🧗' : ''),
      showWeekday: true,
    });
  }

  function switchView(view) {
    currentView = view;
    document.body.classList.remove('theme-home', 'theme-stats', 'theme-exercise');
    document.body.classList.add(`theme-${view}`);

    Object.entries($views).forEach(([name, el]) => {
      if (!el) return;
      const active = name === view;
      el.hidden = !active;
      el.classList.toggle('view--active', active);
    });
    $tabBtns.forEach((btn) => {
      btn.classList.toggle('tab-btn--active', btn.dataset.view === view);
    });
    if (view === 'stats') renderStats();
    if (view === 'exercise') updateExerciseUI();
  }

  function loadRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveRecords(records) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }

  function saveTimerState() {
    localStorage.setItem(TIMER_STATE_KEY, JSON.stringify({
      elapsedSeconds,
      isRunning,
      lastTick,
    }));
  }

  function clearTimerState() {
    localStorage.removeItem(TIMER_STATE_KEY);
  }

  function restoreTimerState() {
    try {
      const raw = localStorage.getItem(TIMER_STATE_KEY);
      if (!raw) return;

      const state = JSON.parse(raw);
      elapsedSeconds = Number(state.elapsedSeconds) || 0;

      if (state.isRunning && state.lastTick) {
        const now = Date.now();
        const delta = Math.floor((now - state.lastTick) / 1000);
        if (delta > 0) {
          elapsedSeconds += delta;
        }
        isRunning = true;
        lastTick = now;
        intervalId = setInterval(tick, 250);
        $btnStart.disabled = true;
        $btnPause.disabled = false;
      } else if (elapsedSeconds > 0) {
        isRunning = false;
        lastTick = null;
        $btnStart.disabled = false;
        $btnStart.innerHTML = '<span class="btn-icon">▶</span> 继续';
        $btnPause.disabled = true;
      }
    } catch {
      clearTimerState();
    }
  }

  function normalizeDayRecord(value) {
    if (typeof value === 'number') {
      return { total: value, sessions: [] };
    }
    if (value && typeof value === 'object') {
      return {
        total: value.total || 0,
        sessions: Array.isArray(value.sessions) ? value.sessions : [],
      };
    }
    return { total: 0, sessions: [] };
  }

  function getDayRecord(records, key) {
    return normalizeDayRecord(records[key]);
  }

  function getDayTotalSeconds(records, key) {
    return getDayRecord(records, key).total;
  }

  function formatDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDuration(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  }

  function formatMinutes(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    if (minutes < 60) {
      return `${minutes} 分钟`;
    }
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
  }

  function formatDetailedTime(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    const parts = [];
    if (h > 0) parts.push(`${h} 小时`);
    if (m > 0) parts.push(`${m} 分钟`);
    if (s > 0 || parts.length === 0) parts.push(`${s} 秒`);
    return parts.join(' ');
  }

  function formatShortTime(totalSeconds) {
    if (totalSeconds === 0) return '';
    const minutes = Math.floor(totalSeconds / 60);
    if (minutes >= 60) {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return m > 0 ? `${h}h${m}m` : `${h}h`;
    }
    return `${minutes}m`;
  }

  function formatDisplayDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return `${y} 年 ${m} 月 ${d} 日 ${WEEKDAY_NAMES[date.getDay()]}`;
  }

  function getTodayKey() {
    return formatDateKey(new Date());
  }

  function getTodayTotalSeconds() {
    return getDayTotalSeconds(loadRecords(), getTodayKey());
  }

  function addToToday(seconds) {
    if (seconds <= 0) return;
    const records = loadRecords();
    const key = getTodayKey();
    const day = getDayRecord(records, key);
    const now = new Date();

    day.sessions.push({
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      duration: seconds,
    });
    day.total += seconds;
    records[key] = day;
    saveRecords(records);
    spawnKiwiEffect('checkin', $btnReset);
    showKiwiToast(`🥝 打卡成功 · ${formatMinutes(seconds)}`);
  }

  function getDisplaySecondsForDay(records, key) {
    let total = getDayTotalSeconds(records, key);
    if (key === getTodayKey() && elapsedSeconds > 0) {
      total += elapsedSeconds;
    }
    return total;
  }

  function updateTimerDisplay() {
    $timer.textContent = formatDuration(elapsedSeconds);
    const progress = (elapsedSeconds % 3600) / 3600;
    $progress.style.strokeDasharray = String(CIRCLE_LENGTH);
    $progress.style.strokeDashoffset = String(CIRCLE_LENGTH * (1 - progress));
  }

  function updateTodaySummary() {
    const total = getTodayTotalSeconds() + elapsedSeconds;
    $todayTotal.textContent = formatMinutes(total);
  }

  function tick() {
    if (lastTick === null) return;

    const now = Date.now();
    const delta = Math.floor((now - lastTick) / 1000);
    if (delta <= 0) return;

    elapsedSeconds += delta;
    lastTick += delta * 1000;

    updateTimerDisplay();
    updateTodaySummary();
    updateCalendarCells();
    if (selectedDateKey === getTodayKey()) {
      renderDayDetail(selectedDateKey);
    }
    saveTimerState();
  }

  function startTimer() {
    if (isRunning) return;
    isRunning = true;
    lastTick = Date.now();
    intervalId = setInterval(tick, 250);
    $btnStart.disabled = true;
    $btnPause.disabled = false;
    updateTimerDisplay();
    saveTimerState();
    spawnKiwiEffect('start', $btnStart);
  }

  function pauseTimer() {
    if (!isRunning) return;
    tick();
    isRunning = false;
    clearInterval(intervalId);
    intervalId = null;
    lastTick = null;

    $btnStart.disabled = false;
    $btnStart.innerHTML = '<span class="btn-icon">▶</span> 继续';
    $btnPause.disabled = true;
    updateTodaySummary();
    updateCalendarCells();
    saveTimerState();
  }

  function resetTimer() {
    if (isRunning) {
      tick();
      clearInterval(intervalId);
      intervalId = null;
      isRunning = false;
      lastTick = null;
    }

    if (elapsedSeconds > 0) {
      addToToday(elapsedSeconds);
    }

    elapsedSeconds = 0;
    updateTimerDisplay();
    $btnStart.disabled = false;
    $btnStart.innerHTML = '<span class="btn-icon">▶</span> 开始';
    $btnPause.disabled = true;
    updateTodaySummary();
    renderCalendar();
    if (selectedDateKey) {
      renderDayDetail(selectedDateKey);
    }
    clearTimerState();
  }

  function getLevel(seconds) {
    const minutes = seconds / 60;
    if (minutes === 0) return 'none';
    if (minutes < 30) return 'low';
    if (minutes <= 90) return 'mid';
    return 'high';
  }

  function updateCalendarCells() {
    const records = loadRecords();
    const todayKey = getTodayKey();

    $calendarGrid.querySelectorAll('.day-cell[data-date]').forEach((cell) => {
      const key = cell.dataset.date;
      const displaySeconds = getDisplaySecondsForDay(records, key);

      cell.classList.remove('has-time', 'level-low', 'level-mid', 'level-high', 'selected');
      const level = getLevel(displaySeconds);
      if (level !== 'none') {
        cell.classList.add('has-time', `level-${level}`);
      }
      if (key === selectedDateKey) {
        cell.classList.add('selected');
      }

      const dayTime = cell.querySelector('.day-time');
      if (dayTime) {
        dayTime.textContent = formatShortTime(displaySeconds);
      }
    });
  }

  function renderDayDetail(key) {
    if (!key) {
      $dayDetail.classList.remove('is-open');
      return;
    }

    const records = loadRecords();
    const day = getDayRecord(records, key);
    const displaySeconds = getDisplaySecondsForDay(records, key);
    const isToday = key === getTodayKey();

    $dayDetailDate.textContent = formatDisplayDate(key);
    $dayDetailTotal.textContent = formatDetailedTime(displaySeconds);

    if ($dayDetailExercise) {
      const exercised = hasExerciseOnDay(key);
      const exerciseInfo = loadExerciseRecords()[key];
      $dayDetailExercise.textContent = exercised
        ? `🧗 已运动${exerciseInfo?.time ? ` · ${exerciseInfo.time}` : ''}`
        : '暂未运动';
      $dayDetailExercise.classList.toggle('is-done', exercised);
      $dayDetailExercise.classList.toggle('is-none', !exercised);
    }

    $dayDetailSessions.innerHTML = '';

    if (day.sessions.length === 0 && !(isToday && elapsedSeconds > 0)) {
      const empty = document.createElement('p');
      empty.className = 'day-detail-empty';
      empty.textContent = '这一天还没有学习记录';
      $dayDetailSessions.appendChild(empty);
    } else {
      day.sessions.forEach((session, index) => {
        const item = document.createElement('div');
        item.className = 'session-item';
        item.innerHTML = `
          <span class="session-index">第 ${index + 1} 次</span>
          <span class="session-time">${session.time}</span>
          <span class="session-duration">${formatDetailedTime(session.duration)}</span>
        `;
        $dayDetailSessions.appendChild(item);
      });

      if (isToday && elapsedSeconds > 0) {
        const item = document.createElement('div');
        item.className = 'session-item session-item-active';
        item.innerHTML = `
          <span class="session-index">进行中</span>
          <span class="session-time">本次</span>
          <span class="session-duration">${formatDetailedTime(elapsedSeconds)}</span>
        `;
        $dayDetailSessions.appendChild(item);
      }
    }

    requestAnimationFrame(() => {
      $dayDetail.classList.add('is-open');
    });
  }

  function selectDay(key) {
    if (selectedDateKey === key) {
      selectedDateKey = null;
      $dayDetail.classList.remove('is-open');
    } else {
      selectedDateKey = key;
      renderDayDetail(key);
    }
    updateCalendarCells();
  }

  function renderCalendar() {
    const records = loadRecords();
    const todayKey = getTodayKey();
    const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月',
      '七月', '八月', '九月', '十月', '十一月', '十二月'];

    $calendarTitle.textContent = `${viewYear} 年 ${monthNames[viewMonth]}`;

    const firstDay = new Date(viewYear, viewMonth, 1);
    const lastDay = new Date(viewYear, viewMonth + 1, 0);
    const startWeekday = firstDay.getDay();
    const daysInMonth = lastDay.getDate();

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    $calendarGrid.innerHTML = '';

    for (let i = 0; i < startWeekday; i++) {
      const empty = document.createElement('div');
      empty.className = 'day-cell empty';
      $calendarGrid.appendChild(empty);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const cellDate = new Date(viewYear, viewMonth, day);
      const key = formatDateKey(cellDate);
      const displaySeconds = getDisplaySecondsForDay(records, key);

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'day-cell';
      cell.dataset.date = key;

      const isFuture = cellDate > now;
      if (isFuture) {
        cell.classList.add('future');
        cell.disabled = true;
      }
      if (key === todayKey) cell.classList.add('today');
      if (key === selectedDateKey) cell.classList.add('selected');

      const level = getLevel(displaySeconds);
      if (level !== 'none') {
        cell.classList.add('has-time', `level-${level}`);
      }

      const dayNum = document.createElement('span');
      dayNum.className = 'day-number';
      dayNum.textContent = day;

      const dayTime = document.createElement('span');
      dayTime.className = 'day-time';
      dayTime.textContent = formatShortTime(displaySeconds);

      cell.appendChild(dayNum);
      cell.appendChild(dayTime);

      if (!isFuture) {
        cell.addEventListener('click', () => selectDay(key));
      }

      $calendarGrid.appendChild(cell);
    }
  }

  $btnStart.addEventListener('click', startTimer);
  $btnPause.addEventListener('click', pauseTimer);
  $btnReset.addEventListener('click', resetTimer);

  $prevMonth.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    selectedDateKey = null;
    $dayDetail.classList.remove('is-open');
    renderCalendar();
  });

  $nextMonth.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    selectedDateKey = null;
    $dayDetail.classList.remove('is-open');
    renderCalendar();
  });

  $dayDetailClose.addEventListener('click', () => {
    selectedDateKey = null;
    $dayDetail.classList.remove('is-open');
    updateCalendarCells();
  });

  $tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  if ($btnExercise) {
    $btnExercise.addEventListener('click', checkInExercise);
  }

  document.addEventListener('visibilitychange', () => {
    if (!isRunning) return;
    if (document.hidden) {
      tick();
    } else {
      tick();
      lastTick = Date.now();
      saveTimerState();
    }
  });

  window.addEventListener('pagehide', saveTimerState);

  migrateStorage();
  restoreTimerState();
  document.body.classList.add('theme-home');
  updateTimerDisplay();
  updateTodaySummary();
  renderCalendar();
  updateExerciseUI();
})();
