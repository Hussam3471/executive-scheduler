/**
 * Executive Manager Schedule Application
 * Client-side Controller & View Engine
 */

// Application State
const state = {
  currentDate: new Date(), // Selected active date
  currentView: 'day', // 'day' | 'week' | 'month' | 'table'
  appointments: [],
  stats: null,
  filters: {
    status: 'all',
    priority: 'all',
    search: ''
  },
  editingId: null,
  conflictTimeout: null
};

// Arabic day and month names
const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ARABIC_MONTHS = [
  'يناير / كانون الثاني', 'فبراير / شباط', 'مارس / آذار', 'أبريل / نيسان',
  'مايو / أيار', 'يونيو / حزيران', 'يوليو / تموز', 'أغسطس / آب',
  'سبتمبر / أيلول', 'أكتوبر / تشرين الأول', 'نوفمبر / تشرين الثاني', 'ديسمبر / كانون الأول'
];

// Helper: Format Date to YYYY-MM-DD
function toISODateString(d) {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Helper: Parse a Date or a 'YYYY-MM-DD' string as a *local* date
// (new Date('YYYY-MM-DD') is parsed as UTC and can shift the day in some time zones)
function parseLocalDate(d) {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day);
  }
  return new Date(d);
}

// Helper: Start (Saturday) of the week containing the given date
function getWeekStart(d) {
  const start = new Date(d);
  start.setDate(start.getDate() - ((start.getDay() + 1) % 7));
  return start;
}

// Helper: Format Date for Display
function formatArabicDate(d) {
  const date = parseLocalDate(d);
  const dayName = ARABIC_DAYS[date.getDay()];
  const day = date.getDate();
  const monthName = ARABIC_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${dayName}، ${day} ${monthName} ${year}`;
}

// Helper: Format 24-hour time to Arabic display (e.g., 09:30 ص, 02:15 م)
function formatArabicTime(time24) {
  if (!time24) return '';
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const m = mStr;
  const period = h >= 12 ? 'م' : 'ص';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${String(h).padStart(2, '0')}:${m} ${period}`;
}

// Helper: End time calculator
function calculateEndTime(startTime, durationMinutes) {
  if (!startTime) return '--:--';
  const [h, m] = startTime.split(':').map(Number);
  const totalMinutes = h * 60 + m + parseInt(durationMinutes || 30, 10);
  const capped = Math.min(totalMinutes, 23 * 60 + 59); // never wrap past midnight (matches server)
  const endH = Math.floor(capped / 60);
  const endM = capped % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initClock();
  initEventListeners();
  loadConfig();
  syncDateInputs();
  const hashView = location.hash.replace('#', '');
  if (['day', 'week', 'month', 'table'].includes(hashView)) {
    switchView(hashView); // deep link, e.g. /#week (also calls loadData)
  } else {
    loadData();
  }
});

// Load office name from the server (configurable via OFFICE_NAME env var)
async function loadConfig() {
  try {
    const res = await fetch('/api/config');
    const data = await res.json();
    if (data.success && data.officeName) {
      document.querySelectorAll('[data-office-name]').forEach(el => { el.textContent = data.officeName; });
    }
  } catch (_) { /* keep default */ }
}

// Theme Management (Dark / Light)
function initTheme() {
  const saved = localStorage.getItem('theme');
  if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }

  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  });
}

// Live Clock
function initClock() {
  const update = () => {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const clockEl = document.getElementById('liveClock');
    const dateEl = document.getElementById('liveDate');

    if (clockEl) clockEl.textContent = `${hours}:${minutes}:${seconds}`;
    if (dateEl) dateEl.textContent = formatArabicDate(now);
  };
  update();
  setInterval(update, 1000);
}

// Setup Event Listeners
function initEventListeners() {
  // View Switcher
  document.querySelectorAll('.view-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      const view = e.currentTarget.dataset.view;
      switchView(view);
    });
  });

  // Date Navigation
  document.getElementById('btnPrevDate').addEventListener('click', () => changeDate(-1));
  document.getElementById('btnNextDate').addEventListener('click', () => changeDate(1));
  document.getElementById('btnToday').addEventListener('click', () => {
    state.currentDate = new Date();
    syncDateInputs();
    loadData();
  });

  document.getElementById('selectedDateInput').addEventListener('change', (e) => {
    if (e.target.value) {
      const [y, m, d] = e.target.value.split('-').map(Number);
      state.currentDate = new Date(y, m - 1, d);
      syncDateInputs();
      loadData();
    }
  });

  // Filters
  document.getElementById('filterStatus').addEventListener('change', (e) => {
    state.filters.status = e.target.value;
    loadData();
  });

  document.getElementById('filterPriority').addEventListener('change', (e) => {
    state.filters.priority = e.target.value;
    loadData();
  });

  let searchTimeout = null;
  document.getElementById('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      state.filters.search = e.target.value;
      loadData();
    }, 300);
  });

  // Print & Export
  document.getElementById('btnPrint').addEventListener('click', handlePrint);
  document.getElementById('btnExport').addEventListener('click', handleExport);

  // Modal Open & Close
  document.getElementById('btnNewAppointment').addEventListener('click', () => openAppointmentModal());
  document.getElementById('btnCloseModal').addEventListener('click', closeAppointmentModal);
  document.getElementById('btnCancelModal').addEventListener('click', closeAppointmentModal);
  document.getElementById('btnCloseDetails').addEventListener('click', closeDetailsModal);
  document.getElementById('btnLanInfo').addEventListener('click', openLanModal);
  document.getElementById('btnCloseLanModal').addEventListener('click', closeLanModal);
  document.getElementById('btnCopyLanUrl').addEventListener('click', copyLanUrl);

  // Form Interactions
  const startTimeInput = document.getElementById('formStartTime');
  const durationSelect = document.getElementById('formDuration');
  const dateInput = document.getElementById('formDate');

  const updateEndTimePreview = () => {
    const preview = calculateEndTime(startTimeInput.value, durationSelect.value);
    document.getElementById('formEndTimePreview').textContent = preview;
    checkConflictLive();
  };

  startTimeInput.addEventListener('input', updateEndTimePreview);
  durationSelect.addEventListener('change', updateEndTimePreview);
  dateInput.addEventListener('change', checkConflictLive);

  // Form Submission
  document.getElementById('appointmentForm').addEventListener('submit', handleFormSubmit);

  // Close modals with Escape or by clicking the backdrop
  const modalClosers = { appointmentModal: closeAppointmentModal, detailsModal: closeDetailsModal, lanModal: closeLanModal };
  Object.entries(modalClosers).forEach(([id, close]) => {
    document.getElementById(id).addEventListener('click', (e) => { if (e.target.id === id) close(); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    Object.entries(modalClosers).forEach(([id, close]) => {
      if (!document.getElementById(id).classList.contains('hidden')) close();
    });
  });

  // Details Modal Action Buttons
  document.getElementById('btnEditFromDetails').addEventListener('click', () => {
    const id = state.activeDetailId;
    const appt = state.activeAppointment || state.appointments.find(a => Number(a.id) === Number(id));
    closeDetailsModal();
    if (appt) {
      openAppointmentModal(appt);
    } else if (id) {
      editAppointmentFromTable(id);
    }
  });

  document.getElementById('btnDeleteFromDetails').addEventListener('click', () => {
    const id = state.activeDetailId;
    if (id) deleteAppointment(id);
  });

  // Quick Status Buttons in Details
  document.querySelectorAll('#detailsQuickStatus .status-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const status = e.currentTarget.dataset.status;
      if (state.activeDetailId) {
        await updateAppointmentStatus(state.activeDetailId, status);
        openDetailsModal(state.activeDetailId); // Refresh details view
      }
    });
  });
}

// Synchronize Date Inputs & Header Labels
function syncDateInputs() {
  const iso = toISODateString(state.currentDate);
  document.getElementById('selectedDateInput').value = iso;
  document.getElementById('currentDateDisplay').textContent = formatArabicDate(state.currentDate);
  document.getElementById('dayViewDateHeading').textContent = formatArabicDate(state.currentDate);
}

// Date Step
function changeDate(delta) {
  if (state.currentView === 'month') {
    state.currentDate.setMonth(state.currentDate.getMonth() + delta);
  } else if (state.currentView === 'week') {
    state.currentDate.setDate(state.currentDate.getDate() + (delta * 7));
  } else {
    state.currentDate.setDate(state.currentDate.getDate() + delta);
  }
  syncDateInputs();
  loadData();
}

// Switch Active View
function switchView(viewName) {
  state.currentView = viewName;
  history.replaceState(null, '', `#${viewName}`);

  document.querySelectorAll('.view-tab').forEach(tab => {
    if (tab.dataset.view === viewName) {
      tab.classList.add('active');
      tab.classList.remove('text-slate-600', 'dark:text-slate-400');
    } else {
      tab.classList.remove('active');
      tab.classList.add('text-slate-600', 'dark:text-slate-400');
    }
  });

  document.querySelectorAll('.view-panel').forEach(panel => {
    panel.classList.add('hidden');
    panel.classList.remove('block');
  });

  const activePanel = document.getElementById(`${viewName}View`);
  if (activePanel) {
    activePanel.classList.remove('hidden');
    activePanel.classList.add('block');
  }

  loadData();
}

// Load Appointments & Stats from API
async function loadData() {
  try {
    const isoDate = toISODateString(state.currentDate);
    const params = new URLSearchParams();

    if (state.filters.status !== 'all') params.append('status', state.filters.status);
    if (state.filters.priority !== 'all') params.append('priority', state.filters.priority);
    if (state.filters.search) params.append('search', state.filters.search);

    if (state.currentView === 'day') {
      params.append('date', isoDate);
    } else if (state.currentView === 'month') {
      params.append('month', state.currentDate.getMonth() + 1);
      params.append('year', state.currentDate.getFullYear());
    } else if (state.currentView === 'week') {
      // Fetch exactly the visible Saturday-Friday range (works across month/year boundaries)
      const start = getWeekStart(state.currentDate);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      params.append('from', toISODateString(start));
      params.append('to', toISODateString(end));
    }

    // Parallel fetch for list & stats
    const [resAppts, resStats] = await Promise.all([
      fetch(`/api/appointments?${params.toString()}`),
      fetch(`/api/stats?date=${isoDate}`)
    ]);

    const dataAppts = await resAppts.json();
    const dataStats = await resStats.json();

    if (dataAppts.success) {
      state.appointments = dataAppts.data;
      renderCurrentView();
    }

    if (dataStats.success) {
      state.stats = dataStats.data;
      renderStats();
    }
  } catch (err) {
    console.error('Error loading data:', err);
    showToast('فشل في تحميل البيانات من الخادم', 'error');
  }
}

// Render Dashboard Summary Stats
function renderStats() {
  if (!state.stats) return;
  const { today } = state.stats;
  document.getElementById('statTotal').textContent = today.total;
  document.getElementById('statConfirmed').textContent = today.confirmed;
  document.getElementById('statPending').textContent = today.pending;
  document.getElementById('statCompleted').textContent = today.completed;
}

// Render the Active View
function renderCurrentView() {
  switch (state.currentView) {
    case 'day':
      renderDayView();
      break;
    case 'week':
      renderWeekView();
      break;
    case 'month':
      renderMonthView();
      break;
    case 'table':
      renderTableView();
      break;
  }
}

// ----------------------------------------------------
// 1. Day View Renderer (Detailed timeline from 08:00 to 20:00)
// ----------------------------------------------------
function renderDayView() {
  const container = document.getElementById('dayTimelineGrid');
  container.innerHTML = '';

  const activeIso = toISODateString(state.currentDate);
  const isToday = activeIso === toISODateString(new Date());

  // Working hours 08:00-20:00, extended automatically to include any
  // appointment booked earlier or later so nothing is hidden from the timeline.
  const dayAppts = state.appointments.filter(a => a.date === activeIso);
  const apptHours = dayAppts.map(a => parseInt(a.start_time.split(':')[0], 10));
  const firstHour = Math.min(8, ...apptHours);
  const lastHour = Math.max(20, ...apptHours);
  const hours = [];
  for (let h = firstHour; h <= lastHour; h++) hours.push(h);

  const now = new Date();
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();

  hours.forEach(hour => {
    const hourPrefix = String(hour).padStart(2, '0');
    const timeLabel = formatArabicTime(`${hourPrefix}:00`);

    // Find appointments that fall in or start in this hour
    const matchingAppts = dayAppts.filter(a => {
      const startH = parseInt(a.start_time.split(':')[0], 10);
      return startH === hour;
    });

    const row = document.createElement('div');
    row.className = 'timeline-hour-row flex flex-col sm:flex-row items-stretch sm:items-center gap-3 py-3 px-2 sm:px-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 rounded-xl relative group';

    // Show current time line if looking at today and within this hour
    if (isToday && currentHour === hour) {
      const percentage = (currentMinute / 60) * 100;
      const marker = document.createElement('div');
      marker.className = 'current-time-marker';
      marker.style.top = `${percentage}%`;
      marker.title = `الوقت الحالي: ${formatArabicTime(`${currentHour}:${currentMinute}`)}`;
      row.appendChild(marker);
    }

    // Hour Label Column
    const hourCol = document.createElement('div');
    hourCol.className = 'w-24 shrink-0 flex items-center justify-between sm:justify-start gap-2';
    hourCol.innerHTML = `
      <span class="text-sm font-extrabold text-slate-700 dark:text-slate-300 font-mono">${timeLabel}</span>
      <button class="timeline-slot-book-btn sm:hidden p-1 rounded-md text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 text-xs font-bold" title="حجز في هذه الساعة" onclick="quickBookSlot('${activeIso}', '${hourPrefix}:00')">
        <i class="fa-solid fa-plus"></i>
      </button>
    `;

    // Appointments Container Column
    const apptsCol = document.createElement('div');
    apptsCol.className = 'flex-1 flex flex-wrap gap-3 items-center min-h-[50px]';

    if (matchingAppts.length === 0) {
      // Empty slot placeholder
      apptsCol.innerHTML = `
        <div class="flex items-center justify-between w-full">
          <span class="text-xs text-slate-300 dark:text-slate-600 font-medium">متاح للاجتماعات</span>
          <button class="timeline-slot-book-btn hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/80 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200/80 dark:border-indigo-800 text-xs font-bold transition transform active:scale-95" onclick="quickBookSlot('${activeIso}', '${hourPrefix}:00')">
            <i class="fa-solid fa-plus text-[10px]"></i>
            <span>حجز موعد في ${timeLabel}</span>
          </button>
        </div>
      `;
    } else {
      matchingAppts.forEach(appt => {
        const card = createAppointmentTimelineCard(appt);
        apptsCol.appendChild(card);
      });
    }

    row.appendChild(hourCol);
    row.appendChild(apptsCol);
    container.appendChild(row);
  });
}

// Generate Timeline Card Element
function createAppointmentTimelineCard(appt) {
  const card = document.createElement('div');
  const statusCfg = getStatusConfig(appt.status);
  const priorityCfg = getPriorityConfig(appt.priority);
  const typeCfg = getTypeConfig(appt.type);

  card.className = `appointment-card flex-1 min-w-[280px] p-3.5 rounded-xl border bg-white dark:bg-slate-800 shadow-sm cursor-pointer border-r-4 ${statusCfg.borderColor} ${statusCfg.cardBg}`;

  card.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <span class="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1 font-mono">
            <i class="fa-regular fa-clock text-indigo-600 dark:text-indigo-400 text-[11px]"></i>
            ${appt.start_time} - ${appt.end_time}
          </span>
          <span class="text-[10px] px-1.5 py-0.5 rounded font-bold ${statusCfg.badgeClass}">${statusCfg.label}</span>
          ${priorityCfg.urgent ? `<span class="text-[10px] px-1.5 py-0.5 rounded font-bold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">عاجل</span>` : ''}
        </div>
        <h4 class="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">${escapeHtml(appt.title)}</h4>
        <div class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span class="font-semibold text-slate-800 dark:text-slate-200"><i class="fa-solid fa-user-tie text-[11px] ml-1 text-slate-400"></i>${escapeHtml(appt.visitor_name)}</span>
          ${appt.visitor_company ? `<span class="text-slate-400">|</span><span class="truncate">${escapeHtml(appt.visitor_company)}</span>` : ''}
        </div>
      </div>
      <div class="shrink-0 flex items-center gap-1">
        <span class="w-8 h-8 rounded-lg flex items-center justify-center text-xs ${typeCfg.bg} ${typeCfg.text}" title="${typeCfg.label}">
          <i class="${typeCfg.icon}"></i>
        </span>
      </div>
    </div>
  `;

  card.addEventListener('click', () => openDetailsModal(appt.id));
  return card;
}

// ----------------------------------------------------
// 2. Week View Renderer
// ----------------------------------------------------
function renderWeekView() {
  const grid = document.getElementById('weekGrid');
  grid.innerHTML = '';

  // Week starts on Saturday (common in the Middle East)
  const saturday = getWeekStart(state.currentDate);

  const todayIso = toISODateString(new Date());

  const endDay = new Date(saturday);
  endDay.setDate(saturday.getDate() + 6);
  document.getElementById('weekViewRangeHeading').textContent = `جدول الأسبوع من ${saturday.getDate()} ${ARABIC_MONTHS[saturday.getMonth()].split('/')[0]} إلى ${endDay.getDate()} ${ARABIC_MONTHS[endDay.getMonth()].split('/')[0]}`;

  for (let i = 0; i < 7; i++) {
    const loopDate = new Date(saturday);
    loopDate.setDate(saturday.getDate() + i);
    const loopIso = toISODateString(loopDate);
    const isToday = loopIso === todayIso;

    // Filter appointments for this specific day
    const dayAppts = state.appointments.filter(a => a.date === loopIso);

    const col = document.createElement('div');
    col.className = `rounded-2xl border p-3 flex flex-col min-h-[380px] transition ${
      isToday
        ? 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-400 dark:border-indigo-600 shadow-sm'
        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
    }`;

    col.innerHTML = `
      <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
        <div>
          <span class="text-xs font-bold ${isToday ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'}">${ARABIC_DAYS[loopDate.getDay()]}</span>
          <div class="text-base font-black ${isToday ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-900 dark:text-white'}">${loopDate.getDate()}</div>
        </div>
        <div class="flex items-center gap-1">
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${dayAppts.length > 0 ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}">
            ${dayAppts.length}
          </span>
          <button class="w-6 h-6 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-indigo-600 text-xs" title="إضافة موعد بهذا اليوم" onclick="quickBookSlot('${loopIso}', '10:00')">
            <i class="fa-solid fa-plus"></i>
          </button>
        </div>
      </div>
      <div class="flex-1 space-y-2 overflow-y-auto max-h-[450px]">
        ${dayAppts.length === 0 ? `
          <div class="h-28 flex flex-col items-center justify-center text-center p-2 text-slate-300 dark:text-slate-600 text-xs">
            <i class="fa-regular fa-calendar-xmark text-lg mb-1"></i>
            <span>لا توجد مواعيد</span>
          </div>
        ` : dayAppts.map(a => `
          <div onclick="openDetailsModal(${a.id})" class="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:shadow-md cursor-pointer transition text-xs space-y-1 border-r-2 ${getStatusConfig(a.status).borderColor}">
            <div class="flex items-center justify-between font-mono font-bold text-slate-700 dark:text-slate-300 text-[11px]">
              <span>${a.start_time}</span>
              <span class="text-[9px] px-1 rounded ${getStatusConfig(a.status).badgeClass}">${getStatusConfig(a.status).label}</span>
            </div>
            <p class="font-bold text-slate-900 dark:text-white line-clamp-1">${escapeHtml(a.title)}</p>
            <p class="text-slate-500 text-[11px] truncate">${escapeHtml(a.visitor_name)}</p>
          </div>
        `).join('')}
      </div>
    `;

    grid.appendChild(col);
  }
}

// ----------------------------------------------------
// 3. Month View Renderer
// ----------------------------------------------------
function renderMonthView() {
  const grid = document.getElementById('monthGrid');
  grid.innerHTML = '';

  const year = state.currentDate.getFullYear();
  const month = state.currentDate.getMonth();

  document.getElementById('monthViewHeading').textContent = `${ARABIC_MONTHS[month]} ${year}`;

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);

  // Month starts on Saturday in our grid
  const firstDayOfWeek = firstDay.getDay(); // 0 is Sunday, 6 is Saturday
  const startOffset = (firstDayOfWeek + 1) % 7;

  const totalDays = lastDay.getDate();
  const todayIso = toISODateString(new Date());

  // Empty leading days from previous month
  const prevMonthLastDay = new Date(year, month, 0).getDate();
  for (let i = startOffset - 1; i >= 0; i--) {
    const prevDateNum = prevMonthLastDay - i;
    const cell = document.createElement('div');
    cell.className = 'month-day-cell p-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/40 text-slate-300 dark:text-slate-700 opacity-60';
    cell.innerHTML = `<span class="text-xs font-semibold">${prevDateNum}</span>`;
    grid.appendChild(cell);
  }

  // Current Month Days
  for (let d = 1; d <= totalDays; d++) {
    const loopDate = new Date(year, month, d);
    const loopIso = toISODateString(loopDate);
    const isToday = loopIso === todayIso;

    const dayAppts = state.appointments.filter(a => a.date === loopIso);

    const cell = document.createElement('div');
    cell.className = `month-day-cell p-2 rounded-xl border flex flex-col justify-between cursor-pointer transition ${
      isToday
        ? 'bg-indigo-50/60 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-600 shadow-sm'
        : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-800 hover:border-indigo-300'
    }`;

    cell.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-black ${isToday ? 'w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center' : 'text-slate-800 dark:text-slate-200'}">${d}</span>
        ${dayAppts.length > 0 ? `
          <span class="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300">
            ${dayAppts.length}
          </span>
        ` : ''}
      </div>
      <div class="space-y-1 mt-1 overflow-hidden">
        ${dayAppts.slice(0, 2).map(a => `
          <div class="text-[10px] px-1.5 py-0.5 rounded truncate font-medium ${getStatusConfig(a.status).badgeClass}" title="${escapeHtml(a.title)} (${a.start_time})">
            ${a.start_time} ${escapeHtml(a.title)}
          </div>
        `).join('')}
        ${dayAppts.length > 2 ? `
          <div class="text-[9px] text-slate-400 font-bold text-center">+ ${dayAppts.length - 2} المزيد</div>
        ` : ''}
      </div>
    `;

    // Clicking day switches to Day view for that date
    cell.addEventListener('click', () => {
      state.currentDate = loopDate;
      syncDateInputs();
      switchView('day');
    });

    grid.appendChild(cell);
  }
}

// ----------------------------------------------------
// 4. Table / List View Renderer
// ----------------------------------------------------
function renderTableView() {
  const tbody = document.getElementById('appointmentsTableBody');
  tbody.innerHTML = '';

  document.getElementById('tableRecordCount').textContent = `${state.appointments.length} موعد`;

  if (state.appointments.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="py-12 text-center text-slate-400">
          <i class="fa-regular fa-folder-open text-3xl mb-2"></i>
          <p class="text-sm font-semibold">لا توجد مواعيد مسجلة تطابق خيارات البحث والفلترة.</p>
        </td>
      </tr>
    `;
    return;
  }

  state.appointments.forEach(appt => {
    const statusCfg = getStatusConfig(appt.status);
    const priorityCfg = getPriorityConfig(appt.priority);
    const typeCfg = getTypeConfig(appt.type);

    const cleanPhone = (appt.visitor_phone || '').replace(/[^0-9+]/g, '');
    const waPhone = cleanPhone.replace(/\D/g, ''); // wa.me expects digits only

    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group';

    tr.innerHTML = `
      <td class="py-3 px-4 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
        <div class="text-xs font-semibold text-slate-500">${appt.date}</div>
        <div class="text-sm text-indigo-600 dark:text-indigo-400">${appt.start_time} - ${appt.end_time}</div>
      </td>
      <td class="py-3 px-4">
        <div class="font-bold text-slate-900 dark:text-white line-clamp-1">${escapeHtml(appt.title)}</div>
        ${appt.notes ? `<div class="text-xs text-slate-400 line-clamp-1 mt-0.5">${escapeHtml(appt.notes)}</div>` : ''}
      </td>
      <td class="py-3 px-4">
        <div class="font-bold text-slate-800 dark:text-slate-200">${escapeHtml(appt.visitor_name)}</div>
        <div class="text-xs text-slate-500">${escapeHtml(appt.visitor_company || 'جهة خاصة')}</div>
      </td>
      <td class="py-3 px-4">
        <div class="flex items-center gap-1.5">
          ${cleanPhone ? `
            <a href="https://wa.me/${waPhone}?text=${encodeURIComponent('السلام عليكم ' + appt.visitor_name + '، بخصوص موعدكم مع المدير التنفيذي.')}" target="_blank" rel="noopener" class="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 flex items-center justify-center text-sm transition" title="مراسلة عبر واتساب">
              <i class="fa-brands fa-whatsapp"></i>
            </a>
            <a href="tel:${cleanPhone}" class="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 hover:bg-blue-100 flex items-center justify-center text-sm transition" title="اتصال هاتفي">
              <i class="fa-solid fa-phone"></i>
            </a>
          ` : '<span class="text-xs text-slate-400">لا يوجد رقم</span>'}
        </div>
      </td>
      <td class="py-3 px-4">
        <div class="flex items-center gap-1.5">
          <i class="${typeCfg.icon} text-slate-400 text-xs"></i>
          <span class="text-xs font-medium text-slate-700 dark:text-slate-300">${typeCfg.label}</span>
        </div>
        ${appt.location ? `<div class="text-[11px] text-slate-400 truncate max-w-[150px]">${escapeHtml(appt.location)}</div>` : ''}
      </td>
      <td class="py-3 px-4">
        <span class="text-xs font-bold whitespace-nowrap ${priorityCfg.color}">${priorityCfg.label}</span>
      </td>
      <td class="py-3 px-4">
        <span class="text-xs font-bold px-2 py-1 rounded-full whitespace-nowrap ${statusCfg.badgeClass}">${statusCfg.label}</span>
      </td>
      <td class="py-3 px-4 text-center">
        <div class="flex items-center justify-center gap-1">
          <button class="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-xs" title="عرض التفاصيل" onclick="openDetailsModal(${appt.id})">
            <i class="fa-solid fa-eye"></i>
          </button>
          <button class="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-xs" title="تعديل" onclick="editAppointmentFromTable(${appt.id})">
            <i class="fa-solid fa-pen"></i>
          </button>
          <button class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-xs" title="حذف" onclick="deleteAppointment(${appt.id})">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </td>
    `;

    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------
// Form, Modals & CRUD Operations
// ----------------------------------------------------

// Open Add or Edit Modal
function openAppointmentModal(existingData = null) {
  const modal = document.getElementById('appointmentModal');
  const form = document.getElementById('appointmentForm');
  form.reset();

  document.getElementById('conflictAlert').classList.add('hidden');

  if (existingData) {
    state.editingId = existingData.id;
    document.getElementById('modalTitle').textContent = 'تعديل بيانات الموعد';
    document.getElementById('btnSaveText').textContent = 'حفظ التعديلات';
    document.getElementById('modalIconBg').className = 'w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center text-lg';

    document.getElementById('formAppointmentId').value = existingData.id;
    document.getElementById('formTitle').value = existingData.title;
    document.getElementById('formVisitorName').value = existingData.visitor_name;
    document.getElementById('formVisitorCompany').value = existingData.visitor_company || '';
    document.getElementById('formVisitorPhone').value = existingData.visitor_phone || '';
    document.getElementById('formVisitorEmail').value = existingData.visitor_email || '';
    document.getElementById('formDate').value = existingData.date;
    document.getElementById('formStartTime').value = existingData.start_time;
    document.getElementById('formDuration').value = existingData.duration_minutes || 30;
    document.getElementById('formType').value = existingData.type || 'office';
    document.getElementById('formLocation').value = existingData.location || '';
    document.getElementById('formPriority').value = existingData.priority || 'normal';
    document.getElementById('formStatus').value = existingData.status || 'confirmed';
    document.getElementById('formNotes').value = existingData.notes || '';
    document.getElementById('formEndTimePreview').textContent = existingData.end_time;
    checkConflictLive();
  } else {
    state.editingId = null;
    document.getElementById('modalTitle').textContent = 'حجز موعد جديد للمدير';
    document.getElementById('btnSaveText').textContent = 'تأكيد وحفظ الموعد';
    document.getElementById('modalIconBg').className = 'w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-lg';

    document.getElementById('formAppointmentId').value = '';
    document.getElementById('formDate').value = toISODateString(state.currentDate);
    document.getElementById('formStartTime').value = '10:00';
    document.getElementById('formDuration').value = '30';
    document.getElementById('formEndTimePreview').textContent = calculateEndTime('10:00', 30);
  }

  modal.classList.remove('hidden');
}

function closeAppointmentModal() {
  document.getElementById('appointmentModal').classList.add('hidden');
  state.editingId = null;
}

// Quick Slot Booking Helper
window.quickBookSlot = function(dateIso, time) {
  openAppointmentModal();
  document.getElementById('formDate').value = dateIso;
  document.getElementById('formStartTime').value = time;
  document.getElementById('formEndTimePreview').textContent = calculateEndTime(time, 30);
  checkConflictLive();
};

window.editAppointmentFromTable = async function(id) {
  try {
    const res = await fetch(`/api/appointments/${id}`);
    const resData = await res.json();
    if (resData.success) {
      state.activeAppointment = resData.data;
      openAppointmentModal(resData.data);
      return;
    }
  } catch (_) {}
  const appt = state.appointments.find(a => Number(a.id) === Number(id));
  if (appt) openAppointmentModal(appt);
};

// Real-Time Conflict Detection
async function checkConflictLive() {
  clearTimeout(state.conflictTimeout);
  state.conflictTimeout = setTimeout(async () => {
    const date = document.getElementById('formDate').value;
    const startTime = document.getElementById('formStartTime').value;
    const duration = document.getElementById('formDuration').value;
    const excludeId = state.editingId;

    if (!date || !startTime) return;

    try {
      const url = `/api/check-conflict?date=${date}&start_time=${startTime}&duration_minutes=${duration}${excludeId ? '&exclude_id=' + excludeId : ''}`;
      const res = await fetch(url);
      const data = await res.json();

      const alertEl = document.getElementById('conflictAlert');
      const detailsEl = document.getElementById('conflictDetails');

      if (data.hasConflict && data.conflicts.length > 0) {
        const c = data.conflicts[0];
        detailsEl.textContent = `يتعارض هذا الوقت مع "${c.title}" للأستاذ/ة ${c.visitor_name} (من ${c.start_time} إلى ${c.end_time}). يمكنك المتابعة إن كان ذلك مقصوداً.`;
        alertEl.classList.remove('hidden');
      } else {
        alertEl.classList.add('hidden');
      }
    } catch (e) {
      console.warn('Conflict check error:', e);
    }
  }, 250);
}

// Form Submit (Create or Update)
async function handleFormSubmit(e) {
  e.preventDefault();

  const payload = {
    title: document.getElementById('formTitle').value.trim(),
    visitor_name: document.getElementById('formVisitorName').value.trim(),
    visitor_company: document.getElementById('formVisitorCompany').value.trim(),
    visitor_phone: document.getElementById('formVisitorPhone').value.trim(),
    visitor_email: document.getElementById('formVisitorEmail').value.trim(),
    date: document.getElementById('formDate').value,
    start_time: document.getElementById('formStartTime').value,
    duration_minutes: parseInt(document.getElementById('formDuration').value, 10),
    type: document.getElementById('formType').value,
    location: document.getElementById('formLocation').value.trim(),
    priority: document.getElementById('formPriority').value,
    status: document.getElementById('formStatus').value,
    notes: document.getElementById('formNotes').value.trim()
  };

  const id = state.editingId;
  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/appointments/${id}` : '/api/appointments';

  try {
    const submitBtn = document.getElementById('btnSaveAppointment');
    submitBtn.disabled = true;

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    submitBtn.disabled = false;

    if (data.success) {
      showToast(id ? 'تم حفظ التعديلات بنجاح' : 'تم حفظ الموعد في قاعدة البيانات بنجاح', 'success');
      if (data.hasConflict) showToast('تنبيه: الموعد يتعارض مع موعد آخر في نفس الوقت', 'warning');
      closeAppointmentModal();

      // Automatically move view to the updated/created date so user sees the change immediately
      if (payload.date) {
        const [y, m, d] = payload.date.split('-').map(Number);
        state.currentDate = new Date(y, m - 1, d);
        syncDateInputs();
      }

      await loadData();
    } else {
      showToast(data.error || 'حدث خطأ أثناء حفظ الموعد', 'error');
    }
  } catch (err) {
    console.error('Form submit error:', err);
    document.getElementById('btnSaveAppointment').disabled = false;
    showToast('فشل الاتصال بالخادم', 'error');
  }
}

// Open Details View Modal
window.openDetailsModal = async function(id) {
  state.activeDetailId = id;
  try {
    const res = await fetch(`/api/appointments/${id}`);
    const resData = await res.json();
    if (!resData.success) {
      showToast('الموعد غير موجود', 'error');
      return;
    }

    const appt = resData.data;
    state.activeAppointment = appt;
    const modal = document.getElementById('detailsModal');

    const statusCfg = getStatusConfig(appt.status);
    const priorityCfg = getPriorityConfig(appt.priority);
    const typeCfg = getTypeConfig(appt.type);

    document.getElementById('detailsTitle').textContent = appt.title;
    document.getElementById('detailsVisitorName').textContent = appt.visitor_name;
    document.getElementById('detailsVisitorCompany').textContent = appt.visitor_company || 'جهة خاصة / بدون شركة';
    document.getElementById('detailsDate').textContent = formatArabicDate(appt.date);
    document.getElementById('detailsTime').textContent = `${appt.start_time} - ${appt.end_time} (${appt.duration_minutes} دقيقة)`;
    document.getElementById('detailsLocation').textContent = appt.location || typeCfg.label;
    document.getElementById('detailsNotes').textContent = appt.notes || 'لا توجد ملاحظات مسجلة للمدير.';

    // Badges
    document.getElementById('detailsBadges').innerHTML = `
      <span class="text-xs font-bold px-2.5 py-1 rounded-full ${statusCfg.badgeClass}">${statusCfg.label}</span>
      <span class="text-xs font-bold px-2 py-0.5 rounded-full ${priorityCfg.bg} ${priorityCfg.color}">${priorityCfg.label}</span>
      <span class="text-xs font-semibold px-2 py-0.5 rounded-full ${typeCfg.bg} ${typeCfg.text}"><i class="${typeCfg.icon} ml-1"></i>${typeCfg.label}</span>
    `;

    // Contact Actions
    const cleanPhone = (appt.visitor_phone || '').replace(/[^0-9+]/g, '');
    const waPhone = cleanPhone.replace(/\D/g, ''); // wa.me expects digits only
    let contactHtml = '';
    if (cleanPhone) {
      contactHtml += `
        <a href="https://wa.me/${waPhone}?text=${encodeURIComponent('السلام عليكم ' + appt.visitor_name + '، بخصوص موعدكم مع المدير التنفيذي.')}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 flex items-center gap-1.5 text-xs font-bold transition">
          <i class="fa-brands fa-whatsapp text-sm"></i>
          <span>واتساب</span>
        </a>
        <a href="tel:${cleanPhone}" class="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 hover:bg-blue-100 flex items-center gap-1.5 text-xs font-bold transition">
          <i class="fa-solid fa-phone text-xs"></i>
          <span>اتصال</span>
        </a>
      `;
    }
    if (appt.visitor_email) {
      contactHtml += `
        <a href="mailto:${encodeURIComponent(appt.visitor_email)}" class="p-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 text-xs transition" title="إرسال بريد">
          <i class="fa-solid fa-envelope"></i>
        </a>
      `;
    }
    document.getElementById('detailsContactActions').innerHTML = contactHtml;

    modal.classList.remove('hidden');
  } catch (err) {
    showToast('فشل في جلب بيانات الموعد', 'error');
  }
};

function closeDetailsModal() {
  document.getElementById('detailsModal').classList.add('hidden');
  state.activeDetailId = null;
}

// Update Appointment Status
async function updateAppointmentStatus(id, newStatus) {
  try {
    const res = await fetch(`/api/appointments/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (data.success) {
      showToast('تم تحديث حالة الموعد', 'success');
      loadData();
    } else {
      showToast('فشل تحديث الحالة', 'error');
    }
  } catch (err) {
    showToast('خطأ في الاتصال بالخادم', 'error');
  }
}

// Delete Appointment
window.deleteAppointment = async function(id) {
  if (!confirm('هل أنت متأكد من حذف هذا الموعد نهائياً من قاعدة البيانات؟')) return;

  try {
    const res = await fetch(`/api/appointments/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('تم حذف الموعد نهائياً', 'success');
      closeDetailsModal();
      loadData();
    } else {
      showToast('فشل حذف الموعد', 'error');
    }
  } catch (err) {
    showToast('خطأ في الاتصال بالخادم', 'error');
  }
};

// ----------------------------------------------------
// Print & Export Handlers
// ----------------------------------------------------
async function handlePrint() {
  const printDateStr = formatArabicDate(state.currentDate);
  document.getElementById('printDate').textContent = printDateStr;
  document.getElementById('printGeneratedTime').textContent = new Date().toLocaleString('ar-EG'); // Gregorian calendar (ar-SA defaults to Hijri)

  const printTbody = document.getElementById('printTableBody');
  printTbody.innerHTML = '';

  // Always print the full agenda of the selected day, independent of the active view/filters
  const activeIso = toISODateString(state.currentDate);
  let dayAppts = [];
  try {
    const res = await fetch(`/api/appointments?date=${activeIso}`);
    const data = await res.json();
    dayAppts = (data.success ? data.data : []).filter(a => a.status !== 'cancelled');
  } catch (_) {
    dayAppts = state.appointments.filter(a => a.date === activeIso);
  }

  if (dayAppts.length === 0) {
    printTbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center p-4">لا توجد مواعيد مسجلة لهذا اليوم.</td>
      </tr>
    `;
  } else {
    dayAppts.forEach(a => {
      const statusCfg = getStatusConfig(a.status);
      const row = document.createElement('tr');
      row.innerHTML = `
        <td class="p-2 border border-slate-400 text-center font-bold font-mono">${a.start_time} - ${a.end_time}</td>
        <td class="p-2 border border-slate-400 font-bold">${escapeHtml(a.title)}</td>
        <td class="p-2 border border-slate-400">${escapeHtml(a.visitor_name)} ${a.visitor_company ? '(' + escapeHtml(a.visitor_company) + ')' : ''}</td>
        <td class="p-2 border border-slate-400">${escapeHtml(a.visitor_phone || '-')}</td>
        <td class="p-2 border border-slate-400">${escapeHtml(a.location || 'مكتب المدير')}</td>
        <td class="p-2 border border-slate-400 text-center">${statusCfg.label}</td>
        <td class="p-2 border border-slate-400 text-xs">${escapeHtml(a.notes || '')}</td>
      `;
      printTbody.appendChild(row);
    });
  }

  window.print();
}

function handleExport() {
  const iso = toISODateString(state.currentDate);
  const status = state.filters.status;
  const search = state.filters.search;
  const priority = state.filters.priority;
  const url = `/api/export/csv?date=${state.currentView === 'day' ? iso : ''}&status=${status}&priority=${priority}&search=${encodeURIComponent(search)}`;
  window.location.href = url;
}

// ----------------------------------------------------
// UI Helpers & Config Maps
// ----------------------------------------------------
function getStatusConfig(status) {
  switch (status) {
    case 'confirmed':
      return {
        label: 'مؤكد',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        borderColor: 'border-r-emerald-500',
        cardBg: 'hover:border-emerald-300'
      };
    case 'pending':
      return {
        label: 'قيد الانتظار',
        badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
        borderColor: 'border-r-amber-500',
        cardBg: 'hover:border-amber-300'
      };
    case 'completed':
      return {
        label: 'مكتمل',
        badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
        borderColor: 'border-r-blue-500',
        cardBg: 'hover:border-blue-300'
      };
    case 'cancelled':
      return {
        label: 'ملغي',
        badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
        borderColor: 'border-r-rose-500',
        cardBg: 'hover:border-rose-300'
      };
    default:
      return {
        label: status,
        badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
        borderColor: 'border-r-slate-400',
        cardBg: ''
      };
  }
}

function getPriorityConfig(priority) {
  switch (priority) {
    case 'urgent':
      return { label: 'عاجل ومهم 🔥', color: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-950/60', urgent: true };
    case 'normal':
      return { label: 'عادي ⚡', color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-950/60', urgent: false };
    case 'low':
      return { label: 'منخفض ☕', color: 'text-slate-500', bg: 'bg-slate-100 dark:bg-slate-800', urgent: false };
    default:
      return { label: priority, color: 'text-slate-600', bg: 'bg-slate-100', urgent: false };
  }
}

function getTypeConfig(type) {
  switch (type) {
    case 'office':
      return { label: 'حضوري بالمكتب', icon: 'fa-solid fa-briefcase', bg: 'bg-indigo-50 dark:bg-indigo-950', text: 'text-indigo-600 dark:text-indigo-400' };
    case 'online':
      return { label: 'اجتماع أونلاين', icon: 'fa-solid fa-video', bg: 'bg-purple-50 dark:bg-purple-950', text: 'text-purple-600 dark:text-purple-400' };
    case 'phone':
      return { label: 'مكالمة هاتفية', icon: 'fa-solid fa-phone-volume', bg: 'bg-emerald-50 dark:bg-emerald-950', text: 'text-emerald-600 dark:text-emerald-400' };
    case 'external':
      return { label: 'لقاء خارجي', icon: 'fa-solid fa-car', bg: 'bg-amber-50 dark:bg-amber-950', text: 'text-amber-600 dark:text-amber-400' };
    default:
      return { label: 'أخرى', icon: 'fa-solid fa-calendar', bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-600 dark:text-slate-400' };
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');

  const bgColors = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    info: 'bg-indigo-600 text-white',
    warning: 'bg-amber-600 text-white'
  };

  const icons = {
    success: 'fa-solid fa-circle-check',
    error: 'fa-solid fa-circle-exclamation',
    info: 'fa-solid fa-circle-info',
    warning: 'fa-solid fa-triangle-exclamation'
  };

  toast.className = `flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl text-sm font-bold pointer-events-auto transform transition duration-300 translate-y-2 ${bgColors[type] || bgColors.info}`;
  toast.innerHTML = `<i class="${icons[type] || icons.info}"></i> <span>${escapeHtml(message)}</span>`;

  container.appendChild(toast);
  setTimeout(() => toast.classList.remove('translate-y-2'), 10);

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// LAN Access Modal Logic
async function openLanModal() {
  const modal = document.getElementById('lanModal');
  try {
    const res = await fetch('/api/network-info');
    const data = await res.json();
    if (data.success) {
      document.getElementById('lanQrImage').src = data.qrDataUrl;
      document.getElementById('lanUrlInput').value = data.primaryUrl;
      modal.classList.remove('hidden');
    } else {
      showToast('فشل في جلب معلومات الشبكة', 'error');
    }
  } catch (err) {
    showToast('تعذر الاتصال بالخادم', 'error');
  }
}

function closeLanModal() {
  document.getElementById('lanModal').classList.add('hidden');
}

function copyLanUrl() {
  const input = document.getElementById('lanUrlInput');
  input.select();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(input.value).then(() => {
      showToast('تم نسخ الرابط بنجاح!', 'success');
    }).catch(() => {
      fallbackCopy(input.value);
    });
  } else {
    fallbackCopy(input.value);
  }
}

function fallbackCopy(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
  showToast('تم نسخ الرابط بنجاح!', 'success');
}
