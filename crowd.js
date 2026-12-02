/**
 * crowd.js — Live Venue Crowd Simulator & Occupancy API Boundary.
 *
 * Notice how every UI module reads occupancy exclusively through getVenueOccupancy(venueId).
 * To connect a real sensor/ticketing backend later, replace the computation inside
 * refreshCrowdData() with a fetch() call and keep getVenueOccupancy() unchanged.
 */

import {
  state,
  notify,
  getVenueById,
  parseTimeToMinutes,
  getEffectiveEndMinutes,
  getBookmarkedSessions,
} from './state.js';

// Internal per-venue smooth drift offset (-0.04 to +0.04 of capacity)
const driftByVenue = {};
// Track last alerted severity per venue so we don't spam identical toasts every 7s
const lastAlertTier = {};

let toastCallback = null;
let intervalHandle = null;

/**
 * Register a callback (from main.js) used to display toast alerts.
 */
export function setCrowdToastHandler(fn) {
  toastCallback = fn;
}

/**
 * Classify a percentage (0–100) into Low / Moderate / Crowded / Full.
 */
export function classifyCrowdLevel(percent) {
  if (percent >= 95) {
    return { level: 'full', label: 'Full', badgeClass: 'crowd-full', fillClass: 'fill-full' };
  }
  if (percent >= 80) {
    return { level: 'high', label: 'Crowded', badgeClass: 'crowd-high', fillClass: 'fill-high' };
  }
  if (percent >= 50) {
    return { level: 'mod', label: 'Moderate', badgeClass: 'crowd-mod', fillClass: 'fill-mod' };
  }
  return { level: 'low', label: 'Low', badgeClass: 'crowd-low', fillClass: 'fill-low' };
}

/**
 * Public API boundary: return current occupancy details for a single venue.
 * Returns: { occupied, capacity, percent, level, label, badgeClass, fillClass }
 */
export function getVenueOccupancy(venueId) {
  if (state.crowdData[venueId]) {
    return state.crowdData[venueId];
  }
  // Fallback calculation if queried before first tick
  return computeSimulatedVenueOccupancy(venueId, false);
}

/**
 * Compute simulated occupancy for a venue using active/upcoming sessions + drift + manual bump.
 */
function computeSimulatedVenueOccupancy(venueId, applyRandomDrift = true) {
  const venue = getVenueById(venueId);
  const { day, minutes } = state.simClock;

  // Find sessions scheduled in this venue on the simulated day
  const venueSessions = state.sessions.filter((s) => s.venueId === venueId && s.day === day);

  let baseOccupied = Math.round(venue.capacity * 0.16); // baseline ambient visitors

  for (const s of venueSessions) {
    const start = parseTimeToMinutes(s.startTime);
    const end = getEffectiveEndMinutes(s.startTime, s.endTime);

    if (minutes >= start && minutes < end) {
      // Session in progress: occupancy tracks expected attendance (~90-100%)
      baseOccupied = Math.max(baseOccupied, Math.round(s.expectedAttendance * 0.96));
    } else if (start > minutes && start - minutes <= 35) {
      // Arriving crowd ramping up before start
      const ramp = 1 - (start - minutes) / 35;
      baseOccupied = Math.max(baseOccupied, Math.round(s.expectedAttendance * (0.45 + 0.38 * ramp)));
    }
  }

  // Smooth random drift every tick
  if (driftByVenue[venueId] === undefined) {
    driftByVenue[venueId] = (Math.random() - 0.5) * 0.06;
  } else if (applyRandomDrift) {
    const step = (Math.random() - 0.5) * 0.04;
    driftByVenue[venueId] = Math.max(-0.05, Math.min(0.05, driftByVenue[venueId] + step));
  }

  const driftPeople = Math.round(venue.capacity * driftByVenue[venueId]);
  const manualBoostPeople = Math.round(venue.capacity * ((state.manualCrowdBoost[venueId] || 0) / 100));

  const occupied = Math.max(0, Math.min(venue.capacity, baseOccupied + driftPeople + manualBoostPeople));
  const percent = Math.min(100, Math.round((occupied / venue.capacity) * 100));
  const meta = classifyCrowdLevel(percent);

  return {
    venueId,
    occupied,
    capacity: venue.capacity,
    percent,
    ...meta,
  };
}

/**
 * Recompute occupancy for all venues, update timestamp, and emit "arrive early"
 * alerts if a bookmarked session's venue crosses into Crowded or Full.
 */
export function refreshCrowdData({ applyDrift = true, checkAlerts = true } = {}) {
  for (const venue of state.venues) {
    state.crowdData[venue.id] = computeSimulatedVenueOccupancy(venue.id, applyDrift);
  }
  state.lastUpdated = new Date();

  if (checkAlerts) {
    checkBookmarkedCrowdAlerts();
  }
  notify();
}

/**
 * Notify the attendee if any of their bookmarked sessions (on the active/current day)
 * is in a venue that just hit Crowded (80%+) or Full (95%+).
 */
export function checkBookmarkedCrowdAlerts() {
  if (!toastCallback) return;
  const bookmarked = getBookmarkedSessions();

  for (const session of bookmarked) {
    // Alert for sessions on the simulated current day that haven't finished yet
    if (session.day !== state.simClock.day) continue;
    const end = getEffectiveEndMinutes(session.startTime, session.endTime);
    if (state.simClock.minutes >= end) continue;

    const occ = getVenueOccupancy(session.venueId);
    const prevTier = lastAlertTier[session.venueId];

    if ((occ.level === 'high' || occ.level === 'full') && prevTier !== occ.level) {
      lastAlertTier[session.venueId] = occ.level;
      const venue = getVenueById(session.venueId);
      toastCallback(
        `${venue.name} is ${occ.label} (${occ.percent}%) — arrive early for "${session.title}".`,
        'warn'
      );
    } else if (occ.level === 'low' || occ.level === 'mod') {
      lastAlertTier[session.venueId] = occ.level;
    }
  }
}

/**
 * Judge demo control: manually add percentage points to a venue's crowd level.
 */
export function bumpVenueCrowd(venueId, deltaPercent) {
  const current = state.manualCrowdBoost[venueId] || 0;
  state.manualCrowdBoost[venueId] = Math.max(-50, Math.min(100, current + deltaPercent));
  refreshCrowdData({ applyDrift: false, checkAlerts: true });
}

/**
 * Judge demo control: force a venue near 98% Full immediately.
 */
export function setVenueFull(venueId) {
  state.manualCrowdBoost[venueId] = 0;
  const baseline = computeSimulatedVenueOccupancy(venueId, false);
  const needed = Math.max(0, 98 - baseline.percent);
  state.manualCrowdBoost[venueId] = needed;
  refreshCrowdData({ applyDrift: false, checkAlerts: true });
}

/**
 * Reset all manual crowd overrides.
 */
export function resetCrowdOverrides() {
  state.manualCrowdBoost = {};
  Object.keys(lastAlertTier).forEach((k) => delete lastAlertTier[k]);
  refreshCrowdData({ applyDrift: false, checkAlerts: false });
}

/**
 * Start the live 7-second crowd simulator interval.
 */
export function startCrowdSimulation() {
  refreshCrowdData({ applyDrift: false, checkAlerts: false });
  if (intervalHandle) clearInterval(intervalHandle);
  intervalHandle = window.setInterval(() => {
    refreshCrowdData({ applyDrift: true, checkAlerts: true });
  }, 7000);
}

/**
 * Reusable HTML builder for the color-coded crowd badge + animated progress bar.
 */
export function renderCrowdMeterHTML(venueId, { compact = false } = {}) {
  const occ = getVenueOccupancy(venueId);
  return `
    <div class="crowd-meter" aria-label="Crowd level ${occ.label} at ${occ.percent}%">
      <div class="crowd-meter-head">
        <span class="crowd-badge ${occ.badgeClass}">${occ.label} · ${occ.percent}%</span>
        ${compact ? '' : `<span>${occ.occupied}/${occ.capacity}</span>`}
      </div>
      <div class="crowd-track" role="progressbar" aria-valuenow="${occ.percent}" aria-valuemin="0" aria-valuemax="100">
        <div class="crowd-fill ${occ.fillClass}" style="width:${occ.percent}%"></div>
      </div>
    </div>
  `;
}
