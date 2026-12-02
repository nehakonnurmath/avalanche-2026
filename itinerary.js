/**
 * itinerary.js — "My Itinerary" Builder, Schedule Conflict Modal,
 * Tight Travel Time Warnings, and Text/Print Export.
 */

import {
  state,
  notify,
  saveItinerary,
  isBookmarked,
  getBookmarkedSessions,
  findConflictsForSession,
  analyzeItinerary,
  getTrackById,
  getVenueById,
  getDayMeta,
  parseTimeToMinutes,
  getEffectiveEndMinutes,
} from './state.js';
import { renderCrowdMeterHTML, getVenueOccupancy } from './crowd.js';
import { escapeHTML } from './timeline.js';
import { getMascotSVG } from './graphics.js';
import { requireAuth } from './auth.js';

let pendingConflict = null;
let toastFn = null;

export function setItineraryToastHandler(fn) {
  toastFn = fn;
}

/**
 * Toggle bookmark for a session ID (requires Avalanche ID login).
 * If adding the session creates a time overlap, show the conflict resolution modal.
 */
export function toggleBookmark(sessionId) {
  requireAuth('bookmark sessions to your personal itinerary', () => {
    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) return;

    if (isBookmarked(sessionId)) {
      saveItinerary(state.itineraryIds.filter((id) => id !== sessionId));
      toastFn?.(`Removed "${session.title}" from My Itinerary.`);
      return;
    }

    const conflicts = findConflictsForSession(session);
    if (conflicts.length > 0) {
      openConflictModal(session, conflicts);
      return;
    }

    saveItinerary([...state.itineraryIds, sessionId]);
    const occ = getVenueOccupancy(session.venueId);
    if (occ.level === 'high' || occ.level === 'full') {
      toastFn?.(
        `Saved! Note: ${getVenueById(session.venueId).name} is ${occ.label} (${occ.percent}%) — arrive early.`,
        'warn'
      );
    } else {
      toastFn?.(`Bookmarked "${session.title}".`);
    }
  });
}

/**
 * Display the conflict modal comparing the new session against clashing saved sessions.
 */
function openConflictModal(candidate, conflicts) {
  pendingConflict = { candidate, conflicts };

  const modal = document.getElementById('conflictModal');
  const desc = document.getElementById('conflictModalDesc');
  const compare = document.getElementById('conflictCompare');

  const dayMeta = getDayMeta(candidate.day);
  desc.textContent = `On ${dayMeta.label} (${dayMeta.date}), "${candidate.title}" overlaps with ${conflicts.length} session${conflicts.length > 1 ? 's' : ''} already in your itinerary.`;

  compare.innerHTML = `
    <div class="conflict-box">
      <span>New selection</span>
      <strong>${escapeHTML(candidate.title)}</strong>
      <small>${candidate.startTime}–${candidate.endTime} · ${escapeHTML(getVenueById(candidate.venueId).name)}</small>
    </div>
    ${conflicts
      .map(
        (c) => `
      <div class="conflict-box existing">
        <span>Already bookmarked (clashes)</span>
        <strong>${escapeHTML(c.title)}</strong>
        <small>${c.startTime}–${c.endTime} · ${escapeHTML(getVenueById(c.venueId).name)}</small>
      </div>
    `
      )
      .join('')}
  `;

  modal.hidden = false;
  document.getElementById('conflictReplaceBtn')?.focus();
}

export function closeConflictModal() {
  pendingConflict = null;
  const modal = document.getElementById('conflictModal');
  if (modal) modal.hidden = true;
}

/**
 * Bind click and Escape listeners for the conflict modal buttons once on boot.
 */
export function bindConflictModalControls() {
  document.getElementById('conflictReplaceBtn')?.addEventListener('click', () => {
    if (!pendingConflict) return;
    const { candidate, conflicts } = pendingConflict;
    const conflictIds = new Set(conflicts.map((c) => c.id));
    const nextIds = state.itineraryIds.filter((id) => !conflictIds.has(id));
    nextIds.push(candidate.id);
    closeConflictModal();
    saveItinerary(nextIds);
    toastFn?.(`Replaced clashing session(s) with "${candidate.title}".`);
  });

  document.getElementById('conflictKeepBtn')?.addEventListener('click', () => {
    if (!pendingConflict) return;
    const { candidate } = pendingConflict;
    closeConflictModal();
    saveItinerary([...state.itineraryIds, candidate.id]);
    toastFn?.(`Kept both sessions — conflict flagged in My Itinerary.`, 'warn');
  });

  document.getElementById('conflictCancelBtn')?.addEventListener('click', closeConflictModal);
  document.getElementById('conflictCloseBtn')?.addEventListener('click', closeConflictModal);
}

/**
 * Generate a plain-text summary of the user's itinerary for clipboard copy.
 */
export function buildItineraryText() {
  const saved = getBookmarkedSessions();
  if (saved.length === 0) return 'AVALANCH 2026 — My Itinerary (No sessions saved yet)';

  const lines = ['AVALANCH 2026 — MY PERSONAL ITINERARY', '======================================', ''];
  for (const dayObj of state.days) {
    const dayItems = saved.filter((s) => s.day === dayObj.day);
    if (dayItems.length === 0) continue;
    lines.push(`${dayObj.label} (${dayObj.date} — ${dayObj.subtitle})`);
    dayItems.forEach((s) => {
      const venue = getVenueById(s.venueId);
      const track = getTrackById(s.trackId);
      lines.push(`  • ${s.startTime}–${s.endTime} | ${s.title} [${track.name}] @ ${venue.name}`);
    });
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Render the My Itinerary view: stats, day tabs, agenda cards, conflict flags,
 * and tight transition warnings.
 */
export function renderItinerary({ onSelectSession, onExploreTimeline }) {
  const statsEl = document.getElementById('itinStats');
  const dayTabsEl = document.getElementById('itinDayTabs');
  const listEl = document.getElementById('itinList');

  const saved = getBookmarkedSessions();
  const { clashingSessionIds, conflictPairs, tightTransitions } = analyzeItinerary();

  const conflictCount = conflictPairs.length;
  const tightCount = tightTransitions.length;

  statsEl.innerHTML = `
    <span class="stat-pill">${saved.length} session${saved.length === 1 ? '' : 's'} saved</span>
    <span class="stat-pill ${conflictCount > 0 ? 'conflict-pill' : ''}">
      ${conflictCount} conflict${conflictCount === 1 ? '' : 's'}
    </span>
    ${
      tightCount > 0
        ? `<span class="stat-pill tight-pill">${tightCount} tight travel gap${tightCount === 1 ? '' : 's'}</span>`
        : ''
    }
  `;

  // Day filter tabs inside My Itinerary
  const tabDefs = [
    { value: 'all', title: 'All Saved', count: saved.length },
    ...state.days.map((d) => ({
      value: String(d.day),
      title: d.label,
      count: saved.filter((s) => s.day === d.day).length,
    })),
  ];

  dayTabsEl.innerHTML = tabDefs
    .map(
      (t) => `
      <button
        type="button"
        class="tab"
        role="tab"
        data-itin-day="${t.value}"
        aria-selected="${String(state.itineraryDay) === t.value}"
      >
        <b>${t.title}</b>
        <i>${t.count} session${t.count === 1 ? '' : 's'}</i>
      </button>
    `
    )
    .join('');

  dayTabsEl.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.itinDay;
      state.itineraryDay = val === 'all' ? 'all' : Number(val);
      notify();
    });
  });

  if (saved.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state mascot-empty">
        ${getMascotSVG('sad', { size: 84 })}
        <h3>Your itinerary is empty</h3>
        <p>Bookmark sessions from the Event Timeline or Venue Directory to build your personal AVALANCH 2026 agenda.</p>
        <button type="button" class="btn-primary" id="itinExploreBtn">Browse Event Timeline</button>
      </div>
    `;
    document.getElementById('itinExploreBtn')?.addEventListener('click', onExploreTimeline);
    return;
  }

  const visibleDays =
    state.itineraryDay === 'all'
      ? state.days.filter((d) => saved.some((s) => s.day === d.day))
      : state.days.filter((d) => d.day === Number(state.itineraryDay));

  if (visibleDays.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <h3>No sessions saved for Day ${state.itineraryDay}</h3>
        <p>Switch to "All Saved" or add sessions from this day in the Timeline.</p>
        <button type="button" class="btn-outline" id="itinShowAllBtn">Show all saved days</button>
      </div>
    `;
    document.getElementById('itinShowAllBtn')?.addEventListener('click', () => {
      state.itineraryDay = 'all';
      notify();
    });
    return;
  }

  let html = '';

  for (const dayObj of visibleDays) {
    const dayItems = saved
      .filter((s) => s.day === dayObj.day)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

    html += `
      <section class="day-section">
        <div class="day-section-head">
          <h3>${dayObj.label} · ${dayObj.date}</h3>
          <span>${dayItems.length} session${dayItems.length === 1 ? '' : 's'}</span>
        </div>
        <div style="display:grid;gap:8px;">
    `;

    dayItems.forEach((session, idx) => {
      const track = getTrackById(session.trackId);
      const venue = getVenueById(session.venueId);
      const isConflict = clashingSessionIds.has(session.id);
      const crossesMidnight = getEffectiveEndMinutes(session.startTime, session.endTime) >= 1440;

      // Find names of clashing partner sessions for helpful explanation
      const clashPartners = conflictPairs
        .filter(([a, b]) => a.id === session.id || b.id === session.id)
        .map(([a, b]) => (a.id === session.id ? b.title : a.title));

      html += `
        <article class="itin-item ${isConflict ? 'conflict-card' : ''}" data-itin-session="${session.id}" tabindex="0" role="button">
          <div class="itin-time">
            <strong>${session.startTime}–${session.endTime}${crossesMidnight ? ' (+1d)' : ''}</strong>
            <small>${escapeHTML(track.name)}</small>
          </div>
          <div class="itin-body">
            <h4>${escapeHTML(session.title)}</h4>
            <div class="itin-body-meta">
              <span>${escapeHTML(venue.name)}</span>
              ${isConflict ? `<span class="crowd-badge crowd-full">Conflict with: ${escapeHTML(clashPartners[0])}</span>` : ''}
            </div>
            <div style="margin-top:6px;max-width:260px;">
              ${renderCrowdMeterHTML(session.venueId, { compact: true })}
            </div>
          </div>
          <button
            type="button"
            class="btn-outline"
            data-remove-id="${session.id}"
            aria-label="Remove ${escapeHTML(session.title)} from itinerary"
          >
            Remove
          </button>
        </article>
      `;

      // Check tight transition warning to the next session on the same day
      const next = dayItems[idx + 1];
      if (next) {
        const tight = tightTransitions.find((t) => t.from.id === session.id && t.to.id === next.id);
        if (tight) {
          const nextVenue = getVenueById(next.venueId);
          html += `
            <div class="warning-banner" role="status">
              <svg class="ico ico-sm" aria-hidden="true"><use href="#i-alert" /></svg>
              <span>
                Tight travel time: <strong>${tight.gapMinutes} min</strong> between ${escapeHTML(venue.name)} and ${escapeHTML(nextVenue.name)} before "${escapeHTML(next.title)}".
              </span>
            </div>
          `;
        }
      }
    });

    html += `</div></section>`;
  }

  listEl.innerHTML = html;

  listEl.querySelectorAll('.itin-item').forEach((item) => {
    const id = item.dataset.itinSession;
    item.addEventListener('click', (e) => {
      if (e.target.closest('[data-remove-id]')) return;
      onSelectSession(id);
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('[data-remove-id]')) return;
        e.preventDefault();
        onSelectSession(id);
      }
    });
  });

  listEl.querySelectorAll('[data-remove-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.removeId;
      saveItinerary(state.itineraryIds.filter((x) => x !== id));
      toastFn?.('Removed session from My Itinerary.');
    });
  });
}
