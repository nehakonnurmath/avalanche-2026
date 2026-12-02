/**
 * registrations.js — Seat-Limited Event Registration, Waitlist Auto-Promotion,
 * Registration Conflict Detection, Confirm/Success Modals, and "My Registrations" View.
 */

import {
  state,
  notify,
  STORAGE_KEYS,
  safeReadStorage,
  safeWriteStorage,
  getTrackById,
  getVenueById,
  getDayMeta,
  getSessionSeatInfo,
  saveSessionSeats,
  persistCurrentUserRecords,
  sessionsOverlap,
  isSessionRegistrationClosed,
} from './state.js';
import { requireAuth } from './auth.js';
import { classifyCrowdLevel } from './crowd.js';
import { getMascotSVG, launchConfetti } from './graphics.js';
import { renderQRToSVG } from './qr.js';
import { escapeHTML } from './timeline.js';

let toastFn = null;
let pendingRegSessionId = null;
let pendingRegConflict = null; // { sessionId, clashingIds }

export function setRegistrationToastHandler(fn) {
  toastFn = fn;
}

function generateRegistrationId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `REG-AVL26-${code}`;
}

/**
 * Reusable Seats Left progress bar HTML for cards & inspector.
 */
export function renderSeatMeterHTML(sessionId, { compact = false } = {}) {
  const info = getSessionSeatInfo(sessionId);
  const meta = classifyCrowdLevel(info.percent);
  const label = info.isFull
    ? 'Slots Full'
    : `Seats left: ${info.seatsLeft} / ${info.capacity}`;

  return `
    <div class="crowd-meter" aria-label="${label}">
      <div class="crowd-meter-head">
        <span class="crowd-badge ${meta.badgeClass}">${label}</span>
        ${compact ? '' : `<span>${info.registeredCount}/${info.capacity} booked</span>`}
      </div>
      <div class="crowd-track" role="progressbar" aria-valuenow="${info.percent}" aria-valuemin="0" aria-valuemax="100">
        <div class="crowd-fill ${meta.fillClass}" style="width:${info.percent}%"></div>
      </div>
    </div>
  `;
}

/**
 * Entry point when clicking Register / Join waitlist / Cancel on any session.
 */
export function handleRegistrationAction(sessionId) {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return;

  if (isSessionRegistrationClosed(session)) {
    toastFn?.(`Registration is closed because "${session.title}" has already started.`, 'warn');
    return;
  }

  requireAuth('register for sessions', () => {
    const existing = state.userRegistrations[sessionId];
    if (existing?.status === 'confirmed') {
      cancelRegistration(sessionId);
      return;
    }
    if (existing?.status === 'waitlisted') {
      leaveWaitlist(sessionId);
      return;
    }

    const seatInfo = getSessionSeatInfo(sessionId);
    if (seatInfo.isFull) {
      joinWaitlist(sessionId);
      return;
    }

    // Check overlap against user's CONFIRMED registered sessions
    const confirmedConflicts = getRegisteredConflictsFor(session);
    if (confirmedConflicts.length > 0) {
      openRegConflictModal(session, confirmedConflicts);
      return;
    }

    openRegConfirmModal(session);
  });
}

function getRegisteredConflictsFor(candidateSession) {
  return Object.entries(state.userRegistrations)
    .filter(([, reg]) => reg.status === 'confirmed')
    .map(([id]) => state.sessions.find((s) => s.id === id))
    .filter((s) => s && sessionsOverlap(s, candidateSession));
}

function openRegConfirmModal(session) {
  pendingRegSessionId = session.id;
  const modal = document.getElementById('regConfirmModal');
  const summary = document.getElementById('regConfirmSummary');
  const mascot = document.getElementById('regConfirmMascot');
  const venue = getVenueById(session.venueId);
  const dayMeta = getDayMeta(session.day);
  const seats = getSessionSeatInfo(session.id);

  if (mascot) mascot.innerHTML = getMascotSVG('waving', { size: 68 });
  if (summary) {
    summary.innerHTML = `
      <div class="conflict-box">
        <span>${escapeHTML(dayMeta.label)} · ${session.startTime}–${session.endTime}</span>
        <strong>${escapeHTML(session.title)}</strong>
        <small>${escapeHTML(venue.name)} · Seats left: ${seats.seatsLeft} / ${seats.capacity}</small>
      </div>
      <div class="conflict-box" style="border-left-color:var(--ink);">
        <span>Attendee Pass</span>
        <strong>${escapeHTML(state.currentUser.name)} (${escapeHTML(state.currentUser.avalancheId)})</strong>
        <small>Will also be added to your personal "My Itinerary" agenda.</small>
      </div>
    `;
  }
  if (modal) modal.hidden = false;
  document.getElementById('regConfirmSubmitBtn')?.focus();
}

function openRegConflictModal(candidate, conflicts) {
  pendingRegConflict = { sessionId: candidate.id, clashingIds: conflicts.map((c) => c.id) };
  const modal = document.getElementById('regConflictModal');
  const desc = document.getElementById('regConflictDesc');
  const compare = document.getElementById('regConflictCompare');

  if (desc) {
    desc.textContent = `"${candidate.title}" overlaps with ${conflicts.length} session${conflicts.length > 1 ? 's' : ''} you already hold a confirmed seat for.`;
  }
  if (compare) {
    compare.innerHTML = `
      <div class="conflict-box">
        <span>New Registration</span>
        <strong>${escapeHTML(candidate.title)}</strong>
        <small>${candidate.startTime}–${candidate.endTime} · ${escapeHTML(getVenueById(candidate.venueId).name)}</small>
      </div>
      ${conflicts
        .map(
          (c) => `
        <div class="conflict-box existing">
          <span>Already Registered (Clashes)</span>
          <strong>${escapeHTML(c.title)}</strong>
          <small>${c.startTime}–${c.endTime} · ${escapeHTML(getVenueById(c.venueId).name)}</small>
        </div>
      `
        )
        .join('')}
    `;
  }
  if (modal) modal.hidden = false;
  document.getElementById('regConflictReplaceBtn')?.focus();
}

/**
 * Core capacity-enforced registration function.
 * Re-validates capacity, closed state, duplicates, and conflicts right before saving.
 */
export function registerForSession(sessionId, { replaceConflictIds = [] } = {}) {
  if (!state.currentUser) return { ok: false, reason: 'auth' };
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return { ok: false, reason: 'missing' };

  if (isSessionRegistrationClosed(session)) {
    toastFn?.('Registration closed: session already started.', 'warn');
    return { ok: false, reason: 'closed' };
  }

  // Prevent duplicate registration
  if (state.userRegistrations[sessionId]?.status === 'confirmed') {
    toastFn?.('You already have a confirmed seat for this session.', 'warn');
    return { ok: false, reason: 'duplicate' };
  }

  // Re-check live capacity inside logic function so disabled-button bypasses cannot overbook
  const seatEntry = state.sessionSeats[sessionId];
  if (!seatEntry || seatEntry.registeredCount >= seatEntry.capacity) {
    toastFn?.('Slots are full! You can join the waitlist instead.', 'warn');
    notify();
    return { ok: false, reason: 'full' };
  }

  // Optionally replace conflicting confirmed registrations first
  for (const oldId of replaceConflictIds) {
    if (state.userRegistrations[oldId]?.status === 'confirmed') {
      cancelRegistration(oldId, { silent: true });
    }
  }

  // Final overlap guard
  const remainingConflicts = getRegisteredConflictsFor(session);
  if (remainingConflicts.length > 0) {
    openRegConflictModal(session, remainingConflicts);
    return { ok: false, reason: 'conflict' };
  }

  // Reserve seat atomically in state
  seatEntry.registeredCount += 1;
  seatEntry.waitlist = seatEntry.waitlist.filter(
    (w) => w.avalancheId !== state.currentUser.avalancheId
  );
  saveSessionSeats();

  const regId = generateRegistrationId();
  state.userRegistrations[sessionId] = {
    regId,
    status: 'confirmed',
    registeredAt: new Date().toISOString(),
  };

  // Automatically add to My Itinerary
  if (!state.itineraryIds.includes(sessionId)) {
    state.itineraryIds = [...state.itineraryIds, sessionId];
  }
  persistCurrentUserRecords();
  notify();

  showRegSuccessModal(session, regId);
  return { ok: true, regId };
}

function showRegSuccessModal(session, regId) {
  const modal = document.getElementById('regSuccessModal');
  const card = document.getElementById('regSuccessCard');
  const mascot = document.getElementById('regSuccessMascot');
  const titleEl = document.getElementById('regSuccessSession');
  const codeEl = document.getElementById('regSuccessCode');
  const qrEl = document.getElementById('regSuccessQR');

  if (mascot) mascot.innerHTML = getMascotSVG('celebrating', { size: 90 });
  if (titleEl) {
    titleEl.textContent = `${session.title} · ${session.startTime} (${getVenueById(session.venueId).name})`;
  }
  if (codeEl) codeEl.textContent = regId;
  if (qrEl) {
    qrEl.innerHTML = renderQRToSVG(`${regId}|${state.currentUser.avalancheId}|${session.id}`, 104);
  }
  if (modal) modal.hidden = false;
  launchConfetti(card);
}

/**
 * Join the waitlist for a full session.
 */
export function joinWaitlist(sessionId) {
  if (!state.currentUser) return;
  const session = state.sessions.find((s) => s.id === sessionId);
  const seatEntry = state.sessionSeats[sessionId];
  if (!session || !seatEntry) return;

  if (state.userRegistrations[sessionId]) {
    toastFn?.('You are already registered or on the waitlist for this session.');
    return;
  }

  seatEntry.waitlist.push({
    avalancheId: state.currentUser.avalancheId,
    name: state.currentUser.name,
    joinedAt: new Date().toISOString(),
  });
  saveSessionSeats();

  const pos = seatEntry.waitlist.length;
  state.userRegistrations[sessionId] = {
    regId: `WL-${generateRegistrationId()}`,
    status: 'waitlisted',
    registeredAt: new Date().toISOString(),
  };
  persistCurrentUserRecords();
  notify();
  toastFn?.(`Joined waitlist (#${pos}) for "${session.title}". You’ll be promoted automatically if a seat opens.`);
}

export function leaveWaitlist(sessionId) {
  if (!state.currentUser) return;
  const seatEntry = state.sessionSeats[sessionId];
  if (seatEntry) {
    seatEntry.waitlist = seatEntry.waitlist.filter(
      (w) => w.avalancheId !== state.currentUser.avalancheId
    );
    saveSessionSeats();
  }
  delete state.userRegistrations[sessionId];
  persistCurrentUserRecords();
  notify();
  toastFn?.('Removed from session waitlist.');
}

/**
 * Cancel a confirmed registration, freeing the seat immediately and promoting
 * the first waitlisted user if any exist.
 */
export function cancelRegistration(sessionId, { silent = false } = {}) {
  const session = state.sessions.find((s) => s.id === sessionId);
  const seatEntry = state.sessionSeats[sessionId];
  if (!session || !seatEntry) return;

  if (state.currentUser && state.userRegistrations[sessionId]?.status === 'confirmed') {
    delete state.userRegistrations[sessionId];
    seatEntry.registeredCount = Math.max(0, seatEntry.registeredCount - 1);
    persistCurrentUserRecords();
  }

  // Promote first waitlisted attendee into the freed seat
  promoteNextFromWaitlist(sessionId, { silent });
  saveSessionSeats();
  notify();

  if (!silent) {
    toastFn?.(`Cancelled registration for "${session.title}". Seat released.`);
  }
}

/**
 * Promote the first attendee in a session's waitlist when a seat becomes available.
 * Exported so Judge Demo Controls can also simulate a cancellation on a full session.
 */
export function promoteNextFromWaitlist(sessionId, { freeOneSeatFirst = false, silent = false } = {}) {
  const session = state.sessions.find((s) => s.id === sessionId);
  const seatEntry = state.sessionSeats[sessionId];
  if (!session || !seatEntry) return null;

  if (freeOneSeatFirst && seatEntry.registeredCount > 0) {
    seatEntry.registeredCount -= 1;
  }

  if (seatEntry.waitlist.length > 0 && seatEntry.registeredCount < seatEntry.capacity) {
    const promoted = seatEntry.waitlist.shift();
    seatEntry.registeredCount += 1;
    const newRegId = generateRegistrationId();

    // Update promoted user record in localStorage DB
    const users = safeReadStorage(STORAGE_KEYS.USERS, []);
    const idx = users.findIndex((u) => u.avalancheId === promoted.avalancheId);
    if (idx >= 0) {
      users[idx].registrations = users[idx].registrations || {};
      users[idx].registrations[sessionId] = {
        regId: newRegId,
        status: 'confirmed',
        promoted: true,
        registeredAt: new Date().toISOString(),
      };
      users[idx].itineraryIds = Array.from(new Set([...(users[idx].itineraryIds || []), sessionId]));
      safeWriteStorage(STORAGE_KEYS.USERS, users);
    }

    // If the promoted person is the currently logged-in user, sync live state immediately
    if (state.currentUser && promoted.avalancheId === state.currentUser.avalancheId) {
      state.userRegistrations[sessionId] = {
        regId: newRegId,
        status: 'confirmed',
        promoted: true,
        registeredAt: new Date().toISOString(),
      };
      if (!state.itineraryIds.includes(sessionId)) {
        state.itineraryIds = [...state.itineraryIds, sessionId];
      }
      persistCurrentUserRecords();
      if (!silent) {
        toastFn?.(`Promoted from waitlist! Confirmed seat (${newRegId}) for "${session.title}".`);
      }
    } else if (!silent) {
      toastFn?.(`Seat opened in "${session.title}" — ${promoted.name} (${promoted.avalancheId}) promoted from waitlist.`);
    }
    saveSessionSeats();
    notify();
    return promoted;
  }

  saveSessionSeats();
  notify();
  return null;
}

/**
 * Bind modal controls for registration confirm, conflict, and success modals.
 */
export function bindRegistrationModalControls() {
  document.getElementById('regConfirmCancelBtn')?.addEventListener('click', () => {
    pendingRegSessionId = null;
    document.getElementById('regConfirmModal').hidden = true;
  });
  document.getElementById('regConfirmCloseBtn')?.addEventListener('click', () => {
    pendingRegSessionId = null;
    document.getElementById('regConfirmModal').hidden = true;
  });
  document.getElementById('regConfirmSubmitBtn')?.addEventListener('click', () => {
    const id = pendingRegSessionId;
    pendingRegSessionId = null;
    document.getElementById('regConfirmModal').hidden = true;
    if (id) registerForSession(id);
  });

  document.getElementById('regConflictCancelBtn')?.addEventListener('click', () => {
    pendingRegConflict = null;
    document.getElementById('regConflictModal').hidden = true;
  });
  document.getElementById('regConflictCloseBtn')?.addEventListener('click', () => {
    pendingRegConflict = null;
    document.getElementById('regConflictModal').hidden = true;
  });
  document.getElementById('regConflictReplaceBtn')?.addEventListener('click', () => {
    const data = pendingRegConflict;
    pendingRegConflict = null;
    document.getElementById('regConflictModal').hidden = true;
    if (data) {
      registerForSession(data.sessionId, { replaceConflictIds: data.clashingIds });
    }
  });

  document.getElementById('regSuccessCloseBtn')?.addEventListener('click', () => {
    document.getElementById('regSuccessModal').hidden = true;
  });
  document.getElementById('regSuccessViewRegsBtn')?.addEventListener('click', () => {
    document.getElementById('regSuccessModal').hidden = true;
    state.activeView = 'registrations';
    notify();
  });
}

/**
 * Render the "My Registrations" view (#view-registrations).
 */
export function renderMyRegistrationsView({ onSelectSession, onBrowseTimeline }) {
  const root = document.getElementById('registrationsViewContent');
  if (!root) return;

  if (!state.currentUser) {
    root.innerHTML = `
      <div class="empty-state mascot-empty">
        ${getMascotSVG('waving', { size: 88 })}
        <h3>Sign in to view your registered seats</h3>
        <p>Your confirmed tickets, QR entry codes, and waitlist positions are tied to your Avalanche ID.</p>
        <button type="button" class="btn-primary" id="regsPromptLoginBtn">Sign In / Get Avalanche ID</button>
      </div>
    `;
    document.getElementById('regsPromptLoginBtn')?.addEventListener('click', () => {
      requireAuth('view your registrations', () => notify());
    });
    return;
  }

  const entries = Object.entries(state.userRegistrations)
    .map(([sessionId, reg]) => ({
      session: state.sessions.find((s) => s.id === sessionId),
      reg,
    }))
    .filter((item) => item.session);

  if (entries.length === 0) {
    root.innerHTML = `
      <div class="empty-state mascot-empty">
        ${getMascotSVG('sad', { size: 88 })}
        <h3>No seat registrations yet</h3>
        <p>Pick a workshop or talk from the Event Timeline and click Register to reserve your seat.</p>
        <button type="button" class="btn-primary" id="regsBrowseBtn">Browse Event Timeline</button>
      </div>
    `;
    document.getElementById('regsBrowseBtn')?.addEventListener('click', onBrowseTimeline);
    return;
  }

  const confirmed = entries.filter((e) => e.reg.status === 'confirmed');
  const waitlisted = entries.filter((e) => e.reg.status === 'waitlisted');

  const renderGroup = (title, items) => {
    if (items.length === 0) return '';
    return `
      <section class="day-section" style="margin-bottom:18px;">
        <div class="day-section-head">
          <h3>${title}</h3>
          <span>${items.length} session${items.length === 1 ? '' : 's'}</span>
        </div>
        <div style="display:grid;gap:10px;">
          ${items
            .map(({ session, reg }) => {
              const track = getTrackById(session.trackId);
              const venue = getVenueById(session.venueId);
              const dayMeta = getDayMeta(session.day);
              const isConfirmed = reg.status === 'confirmed';
              const seatInfo = getSessionSeatInfo(session.id);
              const wlPos =
                seatInfo.waitlist.findIndex((w) => w.avalancheId === state.currentUser.avalancheId) + 1;

              return `
                <article class="reg-ticket-card">
                  <div class="reg-ticket-main">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <span class="crowd-badge ${isConfirmed ? 'crowd-low' : 'crowd-mod'}">
                        ${isConfirmed ? 'Confirmed' : `Waitlisted #${wlPos || 1}`}
                      </span>
                      <span class="eyebrow">${escapeHTML(reg.regId)}</span>
                    </div>
                    <h4 data-reg-inspect="${session.id}" style="cursor:pointer;">${escapeHTML(session.title)}</h4>
                    <div class="session-meta">
                      <span>${dayMeta.label} (${dayMeta.date})</span>
                      <span>·</span>
                      <span>${session.startTime}–${session.endTime}</span>
                      <span>·</span>
                      <span>${escapeHTML(venue.name)}</span>
                      <span>·</span>
                      <span>${escapeHTML(track.name)}</span>
                    </div>
                    <div style="margin-top:8px;">
                      <button
                        type="button"
                        class="btn-outline danger-text"
                        data-reg-cancel="${session.id}"
                      >
                        ${isConfirmed ? 'Cancel registration' : 'Leave waitlist'}
                      </button>
                    </div>
                  </div>
                  <div class="reg-ticket-qr">
                    ${renderQRToSVG(`${reg.regId}|${state.currentUser.avalancheId}|${session.id}`, 86)}
                    <small>${isConfirmed ? 'Entry QR' : 'Waitlist ID'}</small>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  };

  root.innerHTML = `
    <div class="itin-header" style="margin-bottom:14px;">
      <div class="itin-title-block">
        <span class="eyebrow">${escapeHTML(state.currentUser.avalancheId)} · Seat Passes</span>
        <h2>My Registrations</h2>
      </div>
    </div>
    ${renderGroup('Confirmed Seats', confirmed)}
    ${renderGroup('Waitlisted Sessions', waitlisted)}
  `;

  root.querySelectorAll('[data-reg-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.regCancel;
      if (state.userRegistrations[sid]?.status === 'waitlisted') {
        leaveWaitlist(sid);
      } else {
        cancelRegistration(sid);
      }
    });
  });

  root.querySelectorAll('[data-reg-inspect]').forEach((el) => {
    el.addEventListener('click', () => onSelectSession(el.dataset.regInspect));
  });
}
