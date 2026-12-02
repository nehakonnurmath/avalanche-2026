/**
 * state.js — Single source of truth for AVALANCH 2026.
 * Holds application state, per-user localStorage persistence (with try/catch),
 * shared session seat/waitlist state, midnight-safe time parsing,
 * and conflict / tight-transition detectors.
 */

import { SESSIONS, TRACKS, VENUES, FESTIVAL_DAYS } from './data.js';

export const STORAGE_KEYS = {
  THEME: 'avalanche_2026_theme',
  USERS: 'avalanche_2026_users',
  ACTIVE_SESSION: 'avalanche_2026_auth_session',
  SESSION_SEATS: 'avalanche_2026_session_seats',
  HELP_MESSAGES: 'avalanche_2026_help_messages',
};

/**
 * Safely read JSON from localStorage (or sessionStorage) with try/catch.
 */
export function safeReadStorage(key, fallback, storage = window.localStorage) {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn('Storage read failed, using fallback:', err);
    return fallback;
  }
}

/**
 * Safely write JSON to localStorage (or sessionStorage) with try/catch.
 */
export function safeWriteStorage(key, value, storage = window.localStorage) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Storage write failed:', err);
  }
}

/**
 * Safely remove key from storage.
 */
export function safeRemoveStorage(key, storage = window.localStorage) {
  try {
    storage.removeItem(key);
  } catch (err) {
    console.warn('Storage remove failed:', err);
  }
}

/**
 * Convert "HH:MM" into minutes since 00:00.
 */
export function parseTimeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Format minutes since 00:00 back to "HH:MM".
 */
export function formatMinutesToHHMM(totalMinutes) {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const h = String(Math.floor(norm / 60)).padStart(2, '0');
  const m = String(norm % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Return effective end time in minutes, adding 1440 if the session crosses midnight.
 */
export function getEffectiveEndMinutes(startTime, endTime) {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  return end <= start ? end + 1440 : end;
}

/**
 * Check whether two sessions overlap on the schedule.
 * Exact back-to-back boundaries (endA === startB) are NOT conflicts.
 */
export function sessionsOverlap(sessionA, sessionB) {
  if (!sessionA || !sessionB) return false;
  if (sessionA.id === sessionB.id) return false;
  if (sessionA.day !== sessionB.day) return false;

  const startA = parseTimeToMinutes(sessionA.startTime);
  const endA = getEffectiveEndMinutes(sessionA.startTime, sessionA.endTime);
  const startB = parseTimeToMinutes(sessionB.startTime);
  const endB = getEffectiveEndMinutes(sessionB.startTime, sessionB.endTime);

  return startA < endB && startB < endA;
}

export function getTrackById(trackId) {
  return TRACKS.find((t) => t.id === trackId) || TRACKS[0];
}

export function getVenueById(venueId) {
  return VENUES.find((v) => v.id === venueId) || VENUES[0];
}

export function getDayMeta(dayNum) {
  return FESTIVAL_DAYS.find((d) => d.day === Number(dayNum)) || FESTIVAL_DAYS[0];
}

/**
 * Load or initialize shared session seat counts & waitlists from localStorage.
 */
function loadInitialSessionSeats() {
  const saved = safeReadStorage(STORAGE_KEYS.SESSION_SEATS, null);
  const seats = {};
  for (const s of SESSIONS) {
    const existing = saved && saved[s.id];
    seats[s.id] = {
      capacity: s.seatCapacity,
      registeredCount:
        existing && typeof existing.registeredCount === 'number'
          ? Math.max(0, Math.min(s.seatCapacity, existing.registeredCount))
          : s.initialRegistered,
      waitlist: existing && Array.isArray(existing.waitlist) ? existing.waitlist : [],
    };
  }
  return seats;
}

const initialTheme = safeReadStorage(STORAGE_KEYS.THEME, 'day');

/**
 * Single Source of Truth State Object
 */
export const state = {
  sessions: SESSIONS,
  tracks: TRACKS,
  venues: VENUES,
  days: FESTIVAL_DAYS,

  // 'timeline' | 'itinerary' | 'venues' | 'profile' | 'registrations' | 'help'
  activeView: 'timeline',
  theme: initialTheme === 'dusk' ? 'dusk' : 'day',

  // Authenticated user (null when browsing as guest)
  currentUser: null,

  filters: {
    day: 'all',
    tracks: [],
    timeSlot: 'all',
    venueId: 'all',
    query: '',
  },

  // Per-user itinerary & registrations (empty when logged out)
  itineraryIds: [],
  itineraryDay: 'all',
  userRegistrations: {}, // sessionId -> { regId, status: 'confirmed'|'waitlisted', registeredAt }

  // Shared session capacity & waitlist state
  sessionSeats: loadInitialSessionSeats(),

  selectedSessionId: SESSIONS[0].id,
  selectedVenueId: VENUES[0].id,
  inspectorMode: 'session', // 'session' | 'venue'
  drawerOpen: false,

  simClock: {
    day: 1,
    minutes: parseTimeToMinutes('10:15'),
  },

  crowdData: {},
  manualCrowdBoost: {},
  lastUpdated: new Date(),
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  listeners.forEach((fn) => fn(state));
}

/**
 * Persist shared session seats & waitlists cleanly.
 */
export function saveSessionSeats() {
  safeWriteStorage(STORAGE_KEYS.SESSION_SEATS, state.sessionSeats);
}

/**
 * Return live seat stats for a session from the shared state.
 */
export function getSessionSeatInfo(sessionId) {
  const session = SESSIONS.find((s) => s.id === sessionId);
  const cap = session ? session.seatCapacity : 80;
  const entry = state.sessionSeats[sessionId] || {
    capacity: cap,
    registeredCount: session ? session.initialRegistered : 40,
    waitlist: [],
  };
  const seatsLeft = Math.max(0, entry.capacity - entry.registeredCount);
  const percent = Math.min(100, Math.round((entry.registeredCount / entry.capacity) * 100));
  return {
    capacity: entry.capacity,
    registeredCount: entry.registeredCount,
    seatsLeft,
    percent,
    isFull: entry.registeredCount >= entry.capacity,
    waitlist: entry.waitlist,
  };
}

/**
 * Sync the current user's itineraryIds and userRegistrations back into their
 * account record in localStorage.
 */
export function persistCurrentUserRecords() {
  if (!state.currentUser) return;
  const users = safeReadStorage(STORAGE_KEYS.USERS, []);
  const idx = users.findIndex((u) => u.avalancheId === state.currentUser.avalancheId);
  if (idx >= 0) {
    users[idx].itineraryIds = Array.from(new Set(state.itineraryIds));
    users[idx].registrations = { ...state.userRegistrations };
    users[idx].avatarId = state.currentUser.avatarId || 'classic';
    safeWriteStorage(STORAGE_KEYS.USERS, users);
  }
}

/**
 * Load a logged-in user's per-account itinerary and registrations into state.
 */
export function hydrateUserAccountIntoState(userRecord) {
  const validIds = new Set(SESSIONS.map((s) => s.id));
  state.currentUser = {
    avalancheId: userRecord.avalancheId,
    name: userRecord.name,
    email: userRecord.email,
    phone: userRecord.phone,
    usn: userRecord.usn,
    college: userRecord.college,
    branch: userRecord.branch,
    year: userRecord.year,
    avatarId: userRecord.avatarId || 'classic',
    createdAt: userRecord.createdAt,
  };

  state.itineraryIds = Array.isArray(userRecord.itineraryIds)
    ? Array.from(new Set(userRecord.itineraryIds.filter((id) => validIds.has(id))))
    : [];

  state.userRegistrations =
    userRecord.registrations && typeof userRecord.registrations === 'object'
      ? { ...userRecord.registrations }
      : {};

  // Check if user was promoted from a waitlist while logged out / by another user
  for (const [sessionId, reg] of Object.entries(state.userRegistrations)) {
    const seatEntry = state.sessionSeats[sessionId];
    if (
      reg.status === 'waitlisted' &&
      seatEntry &&
      !seatEntry.waitlist.some((w) => w.avalancheId === userRecord.avalancheId) &&
      reg.promoted === true
    ) {
      reg.status = 'confirmed';
    }
  }
}

export function clearUserAccountFromState() {
  state.currentUser = null;
  state.itineraryIds = [];
  state.userRegistrations = {};
  if (state.activeView === 'profile' || state.activeView === 'registrations') {
    state.activeView = 'timeline';
  }
}

export function saveItinerary(nextIds) {
  state.itineraryIds = Array.from(new Set(nextIds));
  persistCurrentUserRecords();
  notify();
}

export function saveTheme(theme) {
  state.theme = theme === 'dusk' ? 'dusk' : 'day';
  safeWriteStorage(STORAGE_KEYS.THEME, state.theme);
  notify();
}

export function isBookmarked(sessionId) {
  return state.itineraryIds.includes(sessionId);
}

export function getBookmarkedSessions() {
  const idSet = new Set(state.itineraryIds);
  return state.sessions
    .filter((s) => idSet.has(s.id))
    .sort((a, b) => {
      if (a.day !== b.day) return a.day - b.day;
      return parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
    });
}

export function findConflictsForSession(candidateSession) {
  return getBookmarkedSessions().filter((saved) => sessionsOverlap(saved, candidateSession));
}

export function analyzeItinerary() {
  const saved = getBookmarkedSessions();
  const clashingSessionIds = new Set();
  const conflictPairs = [];
  const tightTransitions = [];

  for (let i = 0; i < saved.length; i += 1) {
    for (let j = i + 1; j < saved.length; j += 1) {
      if (sessionsOverlap(saved[i], saved[j])) {
        clashingSessionIds.add(saved[i].id);
        clashingSessionIds.add(saved[j].id);
        conflictPairs.push([saved[i], saved[j]]);
      }
    }
  }

  for (const dayObj of state.days) {
    const daySessions = saved
      .filter((s) => s.day === dayObj.day)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

    for (let i = 0; i < daySessions.length - 1; i += 1) {
      const current = daySessions[i];
      const next = daySessions[i + 1];
      if (sessionsOverlap(current, next)) continue;

      const currentEnd = getEffectiveEndMinutes(current.startTime, current.endTime);
      const nextStart = parseTimeToMinutes(next.startTime);
      const gap = nextStart - currentEnd;

      if (gap >= 0 && gap < 10 && current.venueId !== next.venueId) {
        tightTransitions.push({
          from: current,
          to: next,
          gapMinutes: gap,
        });
      }
    }
  }

  return {
    clashingSessionIds,
    conflictPairs,
    tightTransitions,
  };
}

export function getSessionLiveStatus(session) {
  if (session.day !== state.simClock.day) return null;
  const now = state.simClock.minutes;
  const start = parseTimeToMinutes(session.startTime);
  const end = getEffectiveEndMinutes(session.startTime, session.endTime);

  if (now >= start && now < end) {
    return 'now';
  }
  if (start > now && start - now <= 90) {
    return 'next';
  }
  return null;
}

/**
 * Determine whether registration is closed because the session has started or ended
 * on (or before) the simulated festival clock.
 */
export function isSessionRegistrationClosed(session) {
  if (session.day < state.simClock.day) return true;
  if (session.day > state.simClock.day) return false;
  const startMin = parseTimeToMinutes(session.startTime);
  return state.simClock.minutes >= startMin;
}
