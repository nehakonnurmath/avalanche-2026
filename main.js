/**
 * main.js — Application Entry Point & Controller for AVALANCH 2026.
 * Connects state, timeline, itinerary, venues, crowd simulator, theme toggle,
 * demo controls, inspector drawer, and toast notifications.
 */

import {
  state,
  subscribe,
  notify,
  saveItinerary,
  saveTheme,
  getTrackById,
  getVenueById,
  getDayMeta,
  isBookmarked,
  analyzeItinerary,
  parseTimeToMinutes,
  formatMinutesToHHMM,
  getEffectiveEndMinutes,
  getSessionLiveStatus,
  getSessionSeatInfo,
  isSessionRegistrationClosed,
} from './state.js';
import {
  setCrowdToastHandler,
  startCrowdSimulation,
  refreshCrowdData,
  bumpVenueCrowd,
  setVenueFull,
  resetCrowdOverrides,
  renderCrowdMeterHTML,
  getVenueOccupancy,
} from './crowd.js';
import {
  renderTimeline,
  renderLiveNowStrip,
  clearTimelineFilters,
  escapeHTML,
} from './timeline.js';
import {
  setItineraryToastHandler,
  toggleBookmark,
  bindConflictModalControls,
  closeConflictModal,
  buildItineraryText,
  renderItinerary,
} from './itinerary.js';
import { renderVenues, renderVenueDetailHTML, showRouteToVenue } from './venues.js';
import { getMascotSVG, getTrackBannerSVG, getTrackIconSVG } from './graphics.js';
import {
  setAuthToastHandler,
  restoreAuthSession,
  bindAuthControls,
  closeAuthModal,
  closeLoginPromptModal,
  renderAuthHeader,
  renderProfileView,
} from './auth.js';
import {
  setRegistrationToastHandler,
  handleRegistrationAction,
  bindRegistrationModalControls,
  promoteNextFromWaitlist,
  renderSeatMeterHTML,
  renderMyRegistrationsView,
} from './registrations.js';
import { setHelpToastHandler, renderHelpView } from './help.js';

let lastInspectorKey = '';
let inspectorSwapTimer = null;

/**
 * Show a temporary toast notification in the bottom-right stack.
 */
function showToast(message, variant = 'info') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;

  const toast = document.createElement('div');
  toast.className = `toast ${variant === 'warn' ? 'toast-warn' : ''}`;
  toast.setAttribute('role', 'status');
  toast.innerHTML = `
    <span>${escapeHTML(message)}</span>
    <button type="button" class="search-clear" aria-label="Dismiss notification">
      <svg class="ico ico-xs" aria-hidden="true"><use href="#i-close" /></svg>
    </button>
  `;

  toast.querySelector('button')?.addEventListener('click', () => toast.remove());
  stack.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 5500);
}

/**
 * Switch primary view ('timeline' | 'itinerary' | 'venues').
 */
function switchView(viewName) {
  state.activeView = viewName;
  notify();
}

/**
 * Select a session to display in the right museum-plate inspector.
 */
function selectSession(sessionId, { openMobileDrawer = true } = {}) {
  state.selectedSessionId = sessionId;
  state.inspectorMode = 'session';
  if (openMobileDrawer) state.drawerOpen = true;
  notify();
}

/**
 * Select a venue to display in the right museum-plate inspector.
 */
function selectVenue(venueId, { openMobileDrawer = true } = {}) {
  state.selectedVenueId = venueId;
  state.inspectorMode = 'venue';
  if (openMobileDrawer) state.drawerOpen = true;
  notify();
}

/**
 * Jump from a venue panel directly into Timeline filtered to that venue.
 */
function viewAllSessionsForVenue(venueId) {
  state.filters.venueId = venueId;
  state.activeView = 'timeline';
  state.drawerOpen = false;
  notify();
}

/**
 * Build HTML for a Session Detail inside the right inspector plate.
 */
function renderSessionDetailHTML(session) {
  const track = getTrackById(session.trackId);
  const venue = getVenueById(session.venueId);
  const dayMeta = getDayMeta(session.day);
  const occ = getVenueOccupancy(session.venueId);
  const saved = isBookmarked(session.id);
  const { clashingSessionIds } = analyzeItinerary();
  const isConflict = saved && clashingSessionIds.has(session.id);
  const liveStatus = getSessionLiveStatus(session);

  // Calculate marker position on the 3-day festival bar (0% to 100%)
  const startMin = parseTimeToMinutes(session.startTime);
  const endMin = getEffectiveEndMinutes(session.startTime, session.endTime);
  const dayStartPct = ((session.day - 1) / 3) * 100 + (startMin / 1440) * (100 / 3);
  const widthPct = Math.max(1.5, ((endMin - startMin) / 1440) * (100 / 3));

  const seatInfo = getSessionSeatInfo(session.id);
  const reg = state.userRegistrations[session.id];
  const regClosed = isSessionRegistrationClosed(session);

  let detailRegButtons = '';
  if (reg?.status === 'confirmed') {
    detailRegButtons = `
      <button type="button" class="btn-outline danger-text" data-detail-register="${session.id}">
        Cancel Confirmed Seat (${escapeHTML(reg.regId)})
      </button>
    `;
  } else if (reg?.status === 'waitlisted') {
    detailRegButtons = `
      <button type="button" class="btn-outline" data-detail-register="${session.id}">
        Leave Waitlist
      </button>
    `;
  } else if (regClosed) {
    detailRegButtons = `
      <button type="button" class="reg-action-btn is-full-disabled" disabled style="padding:8px 14px;">
        Registration closed
      </button>
    `;
  } else if (seatInfo.isFull) {
    detailRegButtons = `
      <div class="full-sad-banner">
        ${getMascotSVG('sad', { size: 42 })}
        <span>All ${seatInfo.capacity} seats are filled. Join the waitlist to get auto-promoted if a spot opens.</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="reg-action-btn is-full-disabled" disabled style="flex:1;padding:8px 14px;">Slots Full</button>
        <button type="button" class="btn-primary" data-detail-register="${session.id}" style="flex:1;">Join waitlist</button>
      </div>
    `;
  } else {
    detailRegButtons = `
      <button type="button" class="btn-primary" data-detail-register="${session.id}">
        Register Seat (${seatInfo.seatsLeft} left)
      </button>
    `;
  }

  return `
    <span class="eyebrow" style="--i:0">
      <span class="track-dot" style="background:${track.color}"></span>
      <span style="color:${track.color};display:inline-flex;">${getTrackIconSVG(track.id)}</span>
      ${escapeHTML(track.name)} · ${escapeHTML(dayMeta.label)}
    </span>

    <div style="--i:1">${getTrackBannerSVG(track)}</div>

    <h1 style="--i:1">
      ${escapeHTML(session.title)}
      <em>${escapeHTML(session.speaker)}</em>
    </h1>

    <div class="tags" style="--i:2">
      <span>${session.startTime}–${session.endTime}</span>
      <span>${escapeHTML(venue.name)}</span>
      <span>~${session.expectedAttendance} expected</span>
      ${seatInfo.isFull ? '<span class="crowd-badge crowd-full">FULL</span>' : ''}
      ${liveStatus === 'now' ? '<span class="live-tag">Happening now</span>' : ''}
      ${isConflict ? '<span class="crowd-badge crowd-full">Conflict flagged</span>' : ''}
    </div>

    <p class="lede" style="--i:3">${escapeHTML(session.description)}</p>

    <div class="era" style="--i:4" aria-label="Festival schedule position">
      <div class="bar">
        <b></b><b></b><b></b>
        <u style="left:${dayStartPct.toFixed(1)}%;width:${Math.min(widthPct, 100 - dayStartPct).toFixed(1)}%"></u>
      </div>
      <div class="lab">
        <span>Day 1</span>
        <span>Day 2</span>
        <span>Day 3</span>
      </div>
    </div>

    <h2 style="--i:5">Field notes</h2>
    <dl class="traits" style="--i:6">
      <div class="traits-row"><dt>Track</dt><dd>${escapeHTML(track.name)}</dd></div>
      <div class="traits-row"><dt>Venue</dt><dd>${escapeHTML(venue.name)}</dd></div>
      <div class="traits-row"><dt>Location</dt><dd>${escapeHTML(venue.building)}</dd></div>
      <div class="traits-row"><dt>Schedule</dt><dd>${dayMeta.date} · ${session.startTime}–${session.endTime}</dd></div>
      <div class="traits-row"><dt>Live crowd</dt><dd>${occ.label} (${occ.percent}%)</dd></div>
    </dl>

    <div style="--i:7;margin-top:12px;display:grid;gap:8px;">
      ${renderCrowdMeterHTML(session.venueId)}
      ${renderSeatMeterHTML(session.id)}
    </div>

    <div class="detail-actions" style="--i:8">
      ${detailRegButtons}
      <button type="button" class="btn-outline" data-detail-bookmark="${session.id}">
        <svg class="ico ico-sm" aria-hidden="true"><use href="#i-bookmark" /></svg>
        ${saved ? 'Remove from My Itinerary' : 'Bookmark to My Itinerary'}
      </button>
      <button type="button" class="btn-outline" data-inspect-venue="${venue.id}">
        <svg class="ico ico-sm" aria-hidden="true"><use href="#i-map" /></svg>
        View ${escapeHTML(venue.name)} on Campus Map
      </button>
    </div>
  `;
}

/**
 * Render the right museum-plate inspector panel.
 * Animates a Myth-Atlas staggered rise when switching to a different session/venue,
 * and updates in-place on live crowd ticks.
 */
function renderInspector() {
  const panel = document.getElementById('detailPanel');
  const key =
    state.inspectorMode === 'venue'
      ? `venue:${state.selectedVenueId}`
      : `session:${state.selectedSessionId}`;

  const paint = () => {
    if (state.inspectorMode === 'venue') {
      const venue = getVenueById(state.selectedVenueId);
      panel.innerHTML = renderVenueDetailHTML(venue);
    } else {
      const session =
        state.sessions.find((s) => s.id === state.selectedSessionId) || state.sessions[0];
      panel.innerHTML = renderSessionDetailHTML(session);
    }

    // Bind inspector action buttons
    panel.querySelectorAll('[data-detail-bookmark], [data-inspector-bookmark]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.detailBookmark || btn.dataset.inspectorBookmark;
        toggleBookmark(id);
      });
    });

    panel.querySelectorAll('[data-detail-register]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleRegistrationAction(btn.dataset.detailRegister);
      });
    });

    panel.querySelector('[data-inspect-venue]')?.addEventListener('click', (e) => {
      const venueId = e.currentTarget.dataset.inspectVenue;
      state.activeView = 'venues';
      selectVenue(venueId, { openMobileDrawer: true });
    });

    panel.querySelector('[data-filter-this-venue]')?.addEventListener('click', (e) => {
      viewAllSessionsForVenue(e.currentTarget.dataset.filterThisVenue);
    });

    panel.querySelector('[data-route-this-venue]')?.addEventListener('click', (e) => {
      const venueId = e.currentTarget.dataset.routeThisVenue;
      state.activeView = 'venues';
      state.drawerOpen = false;
      showRouteToVenue(venueId);
      notify();
    });

    panel.querySelectorAll('[data-jump-session]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.jumpSession;
        state.activeView = 'timeline';
        selectSession(id, { openMobileDrawer: true });
      });
    });
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (lastInspectorKey && lastInspectorKey !== key && !reducedMotion) {
    lastInspectorKey = key;
    if (inspectorSwapTimer) clearTimeout(inspectorSwapTimer);
    panel.classList.add('leaving');
    inspectorSwapTimer = window.setTimeout(() => {
      panel.classList.remove('leaving');
      paint();
    }, 180);
  } else {
    lastInspectorKey = key;
    paint();
  }
}

/**
 * Sync shell theme, active navigation view, badge counters, and clock labels.
 */
function renderShellChrome() {
  const shell = document.getElementById('appShell');
  shell.dataset.light = state.theme;
  shell.classList.toggle('drawer-open', state.drawerOpen);

  // Day/Dusk button state
  const lightBtn = document.getElementById('lightToggleBtn');
  const isDusk = state.theme === 'dusk';
  lightBtn.classList.toggle('on', isDusk);
  lightBtn.setAttribute('aria-pressed', String(isDusk));
  lightBtn.setAttribute('aria-label', isDusk ? 'Switch to daylight' : 'Switch to dusk lighting');
  lightBtn.setAttribute('title', isDusk ? 'Switch to daylight' : 'Switch to dusk lighting');
  lightBtn.innerHTML = `<svg class="ico ico-sm" aria-hidden="true"><use href="#${isDusk ? 'i-moon' : 'i-sun'}" /></svg>`;

  // Sync active view panels
  document.getElementById('view-timeline').hidden = state.activeView !== 'timeline';
  document.getElementById('view-itinerary').hidden = state.activeView !== 'itinerary';
  document.getElementById('view-venues').hidden = state.activeView !== 'venues';
  document.getElementById('view-profile').hidden = state.activeView !== 'profile';
  document.getElementById('view-registrations').hidden = state.activeView !== 'registrations';
  document.getElementById('view-help').hidden = state.activeView !== 'help';

  // Sync sidebar and mobile nav active buttons
  document.querySelectorAll('[data-view]').forEach((btn) => {
    const isCurrent = btn.dataset.view === state.activeView;
    btn.setAttribute('aria-current', isCurrent ? 'page' : 'false');
  });

  // Update counts & timestamps
  const { conflictPairs } = analyzeItinerary();
  const savedCount = state.itineraryIds.length;
  const regCount = Object.keys(state.userRegistrations).length;
  const conflictLabel = conflictPairs.length > 0 ? ` · ${conflictPairs.length} clash` : '';
  document.getElementById('navItineraryCount').textContent = `${savedCount} saved${conflictLabel}`;
  document.getElementById('mobileItinBadge').textContent = String(savedCount);
  document.getElementById('navTimelineCount').textContent = `${state.sessions.length} sessions`;
  document.getElementById('navVenueCount').textContent = `${state.venues.length} halls`;
  document.getElementById('navRegsCount').textContent = `${regCount} seat${regCount === 1 ? '' : 's'}`;

  renderAuthHeader();

  document.getElementById('mobileClockLabel').textContent = `Day ${state.simClock.day} · ${formatMinutesToHHMM(state.simClock.minutes)}`;
  document.getElementById('lastUpdatedText').textContent = `Updated ${state.lastUpdated.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`;
}

/**
 * Main render function triggered whenever state changes.
 */
function renderAll() {
  renderShellChrome();
  renderLiveNowStrip({
    onSelectSession: (id) => selectSession(id),
  });

  if (state.activeView === 'timeline') {
    renderTimeline({
      onSelectSession: (id) => selectSession(id),
      onToggleBookmark: (id) => toggleBookmark(id),
      onRegisterSession: (id) => handleRegistrationAction(id),
    });
  } else if (state.activeView === 'itinerary') {
    renderItinerary({
      onSelectSession: (id) => selectSession(id),
      onExploreTimeline: () => switchView('timeline'),
    });
  } else if (state.activeView === 'venues') {
    renderVenues({
      onSelectVenue: (id) => selectVenue(id),
      onViewVenueSessions: (id) => viewAllSessionsForVenue(id),
    });
  } else if (state.activeView === 'profile') {
    renderProfileView();
  } else if (state.activeView === 'registrations') {
    renderMyRegistrationsView({
      onSelectSession: (id) => selectSession(id),
      onBrowseTimeline: () => switchView('timeline'),
    });
  } else if (state.activeView === 'help') {
    renderHelpView();
  }

  renderInspector();
}

/**
 * Wire static DOM controls once on page load.
 */
function bindControls() {
  // Primary navigation (sidebar + mobile tabs)
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.drawerOpen = false;
      switchView(btn.dataset.view);
    });
  });

  // Search box
  const searchInput = document.getElementById('searchInput');
  const searchClearBtn = document.getElementById('searchClearBtn');
  searchInput.addEventListener('input', () => {
    state.filters.query = searchInput.value;
    searchClearBtn.hidden = searchInput.value.length === 0;
    if (state.activeView !== 'timeline') {
      state.activeView = 'timeline';
    }
    notify();
  });

  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchClearBtn.hidden = true;
    state.filters.query = '';
    notify();
    searchInput.focus();
  });

  // Timeline dropdowns & clear button
  document.getElementById('timeSlotFilter').addEventListener('change', (e) => {
    state.filters.timeSlot = e.target.value;
    notify();
  });

  document.getElementById('venueFilter').addEventListener('change', (e) => {
    state.filters.venueId = e.target.value;
    notify();
  });

  document.getElementById('clearFiltersBtn').addEventListener('click', clearTimelineFilters);

  // Day / Dusk theme toggle
  document.getElementById('lightToggleBtn').addEventListener('click', () => {
    saveTheme(state.theme === 'day' ? 'dusk' : 'day');
  });

  // Mobile detail drawer close
  document.getElementById('drawerCloseBtn').addEventListener('click', () => {
    state.drawerOpen = false;
    notify();
  });

  // My Itinerary actions: Copy, Print, Clear all
  document.getElementById('copyItinBtn').addEventListener('click', async () => {
    const text = buildItineraryText();
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied itinerary to clipboard.');
    } catch {
      showToast('Clipboard blocked — use Print / Export instead.', 'warn');
    }
  });

  document.getElementById('printItinBtn').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('clearItinBtn').addEventListener('click', () => {
    if (state.itineraryIds.length === 0) return;
    saveItinerary([]);
    showToast('Cleared all sessions from My Itinerary.');
  });

  // Judge Demo Controls Bar
  const demoToggleBtn = document.getElementById('demoToggleBtn');
  const demoBar = document.getElementById('demoBar');
  const demoDaySelect = document.getElementById('demoDaySelect');
  const demoTimeInput = document.getElementById('demoTimeInput');
  const demoVenueSelect = document.getElementById('demoVenueSelect');

  state.venues.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.id;
    opt.textContent = v.name;
    demoVenueSelect.appendChild(opt);
  });

  demoToggleBtn.addEventListener('click', () => {
    const nextOpen = demoBar.hidden;
    demoBar.hidden = !nextOpen;
    demoToggleBtn.classList.toggle('on', nextOpen);
    demoToggleBtn.setAttribute('aria-expanded', String(nextOpen));
  });

  demoDaySelect.addEventListener('change', () => {
    state.simClock.day = Number(demoDaySelect.value);
    refreshCrowdData({ applyDrift: false, checkAlerts: true });
  });

  demoTimeInput.addEventListener('change', () => {
    if (!demoTimeInput.value) return;
    state.simClock.minutes = parseTimeToMinutes(demoTimeInput.value);
    refreshCrowdData({ applyDrift: false, checkAlerts: true });
  });

  document.querySelectorAll('[data-preset-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.presetTime;
      demoTimeInput.value = t;
      state.simClock.minutes = parseTimeToMinutes(t);
      refreshCrowdData({ applyDrift: false, checkAlerts: true });
    });
  });

  document.getElementById('demoBumpBtn').addEventListener('click', () => {
    bumpVenueCrowd(demoVenueSelect.value, 15);
    const v = getVenueById(demoVenueSelect.value);
    const occ = getVenueOccupancy(v.id);
    showToast(`Demo: ${v.name} bumped to ${occ.percent}% (${occ.label}).`);
  });

  document.getElementById('demoFullBtn').addEventListener('click', () => {
    setVenueFull(demoVenueSelect.value);
  });

  document.getElementById('demoFreeSeatBtn')?.addEventListener('click', () => {
    const waitingSession = state.sessions.find((s) => (state.sessionSeats[s.id]?.waitlist?.length || 0) > 0);
    if (!waitingSession) {
      showToast('Join a waitlist on a FULL session first to demonstrate promotion.', 'warn');
      return;
    }
    promoteNextFromWaitlist(waitingSession.id, { freeOneSeatFirst: true });
  });

  document.getElementById('floatingHelpBtn')?.addEventListener('click', () => {
    state.drawerOpen = false;
    switchView('help');
  });

  document.getElementById('demoResetBtn').addEventListener('click', () => {
    state.simClock.day = 1;
    state.simClock.minutes = parseTimeToMinutes('10:15');
    demoDaySelect.value = '1';
    demoTimeInput.value = '10:15';
    resetCrowdOverrides();
    showToast('Simulation clock and crowd levels reset.');
  });

  // Global keyboard Escape closes open modals or mobile drawer
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const conflictModal = document.getElementById('conflictModal');
      if (conflictModal && !conflictModal.hidden) {
        closeConflictModal();
        return;
      }
      const authModal = document.getElementById('authModal');
      if (authModal && !authModal.hidden) {
        closeAuthModal();
        return;
      }
      const loginPrompt = document.getElementById('loginPromptModal');
      if (loginPrompt && !loginPrompt.hidden) {
        closeLoginPromptModal();
        return;
      }
      ['idSuccessModal', 'regConfirmModal', 'regConflictModal', 'regSuccessModal'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.hidden) el.hidden = true;
      });
      if (state.drawerOpen) {
        state.drawerOpen = false;
        notify();
      }
    }
  });
}

// Boot Sequence
const sidebarMascotEl = document.getElementById('sidebarMascot');
if (sidebarMascotEl) {
  sidebarMascotEl.innerHTML = getMascotSVG('waving', { size: 38 });
}
setCrowdToastHandler(showToast);
setItineraryToastHandler(showToast);
setAuthToastHandler(showToast);
setRegistrationToastHandler(showToast);
setHelpToastHandler(showToast);
restoreAuthSession();
subscribe(renderAll);
bindConflictModalControls();
bindAuthControls();
bindRegistrationModalControls();
bindControls();
startCrowdSimulation();
renderAll();
