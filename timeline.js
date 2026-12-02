/**
 * timeline.js — Filterable Event Timeline, "Happening Now / Up Next" Strip,
 * and Sidebar Live Spotlight Card.
 */

import {
  state,
  notify,
  getTrackById,
  getVenueById,
  getDayMeta,
  parseTimeToMinutes,
  getEffectiveEndMinutes,
  getSessionLiveStatus,
  isBookmarked,
  analyzeItinerary,
  getSessionSeatInfo,
  isSessionRegistrationClosed,
} from './state.js';
import { renderCrowdMeterHTML } from './crowd.js';
import { getMascotSVG, getTrackIconSVG } from './graphics.js';
import { renderSeatMeterHTML } from './registrations.js';

/**
 * Escape HTML special characters before injecting text into templates.
 */
export function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Apply all active timeline filters using AND logic.
 */
export function getFilteredSessions() {
  const { day, tracks, timeSlot, venueId, query } = state.filters;
  const q = query.trim().toLowerCase();

  return state.sessions
    .filter((s) => {
      // 1. Day filter
      if (day !== 'all' && s.day !== Number(day)) return false;

      // 2. Multi-select track filter (empty array = all tracks)
      if (tracks.length > 0 && !tracks.includes(s.trackId)) return false;

      // 3. Time-of-day filter
      const startMin = parseTimeToMinutes(s.startTime);
      if (timeSlot === 'morning' && startMin >= 12 * 60) return false;
      if (timeSlot === 'afternoon' && (startMin < 12 * 60 || startMin >= 17 * 60)) return false;
      if (timeSlot === 'evening' && startMin < 17 * 60) return false;

      // 4. Venue dropdown filter
      if (venueId !== 'all' && s.venueId !== venueId) return false;

      // 5. Text search across title, speaker, description, track, venue
      if (q) {
        const track = getTrackById(s.trackId);
        const venue = getVenueById(s.venueId);
        const haystack = [
          s.title,
          s.speaker,
          s.description,
          track.name,
          venue.name,
          venue.building,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (a.day !== b.day) return a.day - b.day;
      return parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
    });
}

/**
 * Clear all active timeline filters.
 */
export function clearTimelineFilters() {
  state.filters.day = 'all';
  state.filters.tracks = [];
  state.filters.timeSlot = 'all';
  state.filters.venueId = 'all';
  state.filters.query = '';

  const searchInput = document.getElementById('searchInput');
  const clearBtn = document.getElementById('searchClearBtn');
  if (searchInput) searchInput.value = '';
  if (clearBtn) clearBtn.hidden = true;

  notify();
}

/**
 * Render Day tabs, Track chips, Venue select options, and Timeline groups.
 */
export function renderTimeline({ onSelectSession, onToggleBookmark, onRegisterSession }) {
  const dayTabsEl = document.getElementById('dayFilterTabs');
  const trackChipsEl = document.getElementById('trackChips');
  const timeSlotSelect = document.getElementById('timeSlotFilter');
  const venueSelect = document.getElementById('venueFilter');
  const summaryEl = document.getElementById('timelineSummary');
  const groupsEl = document.getElementById('timelineGroups');

  // 1. Render Day filter tabs
  const dayOptions = [
    { value: 'all', title: 'All Days', sub: 'Mar 14–16' },
    ...state.days.map((d) => ({ value: String(d.day), title: d.label, sub: d.date })),
  ];

  dayTabsEl.innerHTML = dayOptions
    .map(
      (opt) => `
      <button
        type="button"
        class="tab"
        role="tab"
        data-day="${opt.value}"
        aria-selected="${String(state.filters.day) === opt.value}"
      >
        <b>${opt.title}</b>
        <i>${opt.sub}</i>
      </button>
    `
    )
    .join('');

  dayTabsEl.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.day;
      state.filters.day = val === 'all' ? 'all' : Number(val);
      notify();
    });
  });

  // 2. Render multi-select Track chips
  trackChipsEl.innerHTML = state.tracks
    .map((track) => {
      const active = state.filters.tracks.includes(track.id);
      return `
        <button
          type="button"
          class="track-chip"
          data-track="${track.id}"
          aria-pressed="${active}"
        >
          <span class="track-dot" style="background:${track.color}"></span>
          <span style="color:${track.color};display:inline-flex;">${getTrackIconSVG(track.id)}</span>
          <span>${escapeHTML(track.name)}</span>
        </button>
      `;
    })
    .join('');

  trackChipsEl.querySelectorAll('.track-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const id = chip.dataset.track;
      const idx = state.filters.tracks.indexOf(id);
      if (idx >= 0) {
        state.filters.tracks.splice(idx, 1);
      } else {
        state.filters.tracks.push(id);
      }
      notify();
    });
  });

  // 3. Populate Venue dropdown once and sync values
  if (venueSelect.options.length <= 1) {
    state.venues.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.name;
      venueSelect.appendChild(opt);
    });
  }
  venueSelect.value = state.filters.venueId;
  timeSlotSelect.value = state.filters.timeSlot;

  // 4. Filter sessions and update summary
  const filtered = getFilteredSessions();
  summaryEl.textContent = `Showing ${filtered.length} of ${state.sessions.length} sessions`;

  if (filtered.length === 0) {
    groupsEl.innerHTML = `
      <div class="empty-state mascot-empty">
        ${getMascotSVG('sad', { size: 84 })}
        <h3>No sessions match your filters</h3>
        <p>Try widening your track chips, time of day, venue, or search phrase.</p>
        <button type="button" class="btn-primary" id="emptyClearFiltersBtn">Clear filters</button>
      </div>
    `;
    document.getElementById('emptyClearFiltersBtn')?.addEventListener('click', clearTimelineFilters);
    return;
  }

  // Group filtered sessions by Day, then by Start Time
  const { clashingSessionIds } = analyzeItinerary();
  const byDay = new Map();
  for (const session of filtered) {
    if (!byDay.has(session.day)) byDay.set(session.day, []);
    byDay.get(session.day).push(session);
  }

  let cardIndex = 0;
  let html = '';

  for (const [dayNum, daySessions] of byDay.entries()) {
    const dayMeta = getDayMeta(dayNum);
    html += `
      <section class="day-section" aria-label="${dayMeta.label}">
        <div class="day-section-head">
          <h3>${dayMeta.label} · ${dayMeta.date}</h3>
          <span>${dayMeta.subtitle} · ${daySessions.length} session${daySessions.length === 1 ? '' : 's'}</span>
        </div>
    `;

    // Sub-group by startTime
    const byTime = new Map();
    for (const s of daySessions) {
      if (!byTime.has(s.startTime)) byTime.set(s.startTime, []);
      byTime.get(s.startTime).push(s);
    }

    for (const [startTime, slotSessions] of byTime.entries()) {
      html += `
        <div class="time-slot-row">
          <div class="time-rail">${startTime}</div>
          <div class="slot-cards">
            ${slotSessions
              .map((s) => {
                const track = getTrackById(s.trackId);
                const venue = getVenueById(s.venueId);
                const saved = isBookmarked(s.id);
                const clashing = saved && clashingSessionIds.has(s.id);
                const liveStatus = getSessionLiveStatus(s);
                const selected = state.inspectorMode === 'session' && state.selectedSessionId === s.id;
                const crossesMidnight = getEffectiveEndMinutes(s.startTime, s.endTime) >= 1440;
                const seatInfo = getSessionSeatInfo(s.id);
                const reg = state.userRegistrations[s.id];
                const regClosed = isSessionRegistrationClosed(s);
                const i = cardIndex++;

                let regActionMarkup = '';
                if (reg?.status === 'confirmed') {
                  regActionMarkup = `<button type="button" class="reg-action-btn is-confirmed" data-reg-id="${s.id}">Confirmed ✓</button>`;
                } else if (reg?.status === 'waitlisted') {
                  regActionMarkup = `<button type="button" class="reg-action-btn is-waitlist" data-reg-id="${s.id}">Waitlisted · Leave</button>`;
                } else if (regClosed) {
                  regActionMarkup = `<button type="button" class="reg-action-btn is-full-disabled" disabled>Registration closed</button>`;
                } else if (seatInfo.isFull) {
                  regActionMarkup = `
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button type="button" class="reg-action-btn is-full-disabled" disabled>Slots Full</button>
                      <button type="button" class="btn-outline" data-reg-id="${s.id}" style="padding:4px 8px;font-size:11px;">Join waitlist</button>
                    </div>
                  `;
                } else {
                  regActionMarkup = `<button type="button" class="reg-action-btn" data-reg-id="${s.id}">Register</button>`;
                }

                return `
                  <article
                    class="session-card ${selected ? 'selected' : ''} ${clashing ? 'has-conflict' : ''}"
                    style="--i:${Math.min(i, 12)}"
                    data-session-id="${s.id}"
                    tabindex="0"
                    role="button"
                    aria-label="${escapeHTML(s.title)}, ${s.startTime} to ${s.endTime} at ${escapeHTML(venue.name)}"
                  >
                    <div class="session-card-top">
                      <span class="track-badge">
                        <span class="track-dot" style="background:${track.color}"></span>
                        <span style="color:${track.color};display:inline-flex;">${getTrackIconSVG(track.id)}</span>
                        ${escapeHTML(track.name)}
                      </span>
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;justify-content:flex-end;">
                        ${liveStatus === 'now' ? '<span class="live-tag">Live</span>' : ''}
                        ${liveStatus === 'next' ? '<span class="live-tag">Up next</span>' : ''}
                        ${seatInfo.isFull ? '<span class="crowd-badge crowd-full">FULL</span>' : ''}
                        ${clashing ? '<span class="crowd-badge crowd-full">Conflict</span>' : ''}
                        <button
                          type="button"
                          class="bookmark-btn"
                          data-bookmark-id="${s.id}"
                          aria-pressed="${saved}"
                          aria-label="${saved ? 'Remove from itinerary' : 'Bookmark session'}"
                          title="${saved ? 'Remove from itinerary' : 'Add to itinerary'}"
                        >
                          <svg class="ico ico-sm" aria-hidden="true"><use href="#i-bookmark" /></svg>
                        </button>
                      </div>
                    </div>

                    <h4 class="session-title">${escapeHTML(s.title)}</h4>

                    <div class="session-meta">
                      <span>${s.startTime}–${s.endTime}${crossesMidnight ? ' (+1d)' : ''}</span>
                      <span>·</span>
                      <span>${escapeHTML(venue.name)}</span>
                    </div>

                    <div class="session-speaker">${escapeHTML(s.speaker)}</div>

                    <div class="session-card-meters">
                      ${renderCrowdMeterHTML(s.venueId, { compact: true })}
                      ${renderSeatMeterHTML(s.id, { compact: true })}
                    </div>

                    <div class="session-card-actions">
                      ${regActionMarkup}
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    html += `</section>`;
  }

  groupsEl.innerHTML = html;

  // Bind card selection + bookmark toggle + register/waitlist
  groupsEl.querySelectorAll('.session-card').forEach((card) => {
    const id = card.dataset.sessionId;
    card.addEventListener('click', (e) => {
      if (e.target.closest('.bookmark-btn') || e.target.closest('[data-reg-id]')) return;
      onSelectSession(id);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('.bookmark-btn') || e.target.closest('[data-reg-id]')) return;
        e.preventDefault();
        onSelectSession(id);
      }
    });
  });

  groupsEl.querySelectorAll('.bookmark-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleBookmark(btn.dataset.bookmarkId);
    });
  });

  groupsEl.querySelectorAll('[data-reg-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onRegisterSession?.(btn.dataset.regId);
    });
  });
}

/**
 * Render the "Happening now" and "Up next" live strip + sidebar spotlight card.
 */
export function renderLiveNowStrip({ onSelectSession }) {
  const stripEl = document.getElementById('nowStrip');
  const spotTitle = document.getElementById('spotTitle');
  const spotText = document.getElementById('spotText');
  const spotCrowd = document.getElementById('spotCrowd');
  const spotJumpBtn = document.getElementById('spotJumpBtn');

  const daySessions = state.sessions
    .filter((s) => s.day === state.simClock.day)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const happeningNow = daySessions.filter((s) => getSessionLiveStatus(s) === 'now');
  const upNext = daySessions.filter((s) => getSessionLiveStatus(s) === 'next');

  const spotlight = happeningNow[0] || upNext[0] || daySessions[0] || state.sessions[0];

  if (spotlight) {
    const venue = getVenueById(spotlight.venueId);
    const status = getSessionLiveStatus(spotlight);
    spotTitle.textContent = spotlight.title;
    spotText.textContent = `${status === 'now' ? 'Happening now' : 'Next up'} · ${spotlight.startTime} at ${venue.name}`;
    spotCrowd.innerHTML = renderCrowdMeterHTML(spotlight.venueId);
    spotJumpBtn.onclick = () => onSelectSession(spotlight.id);
  }

  const pills = [];
  happeningNow.slice(0, 2).forEach((s) => pills.push({ kind: 'Happening now', session: s }));
  upNext.slice(0, 2).forEach((s) => pills.push({ kind: 'Up next', session: s }));

  if (pills.length === 0) {
    stripEl.innerHTML = `
      <div class="now-pill">
        <div>
          <span class="now-pill-tag">Day ${state.simClock.day} Schedule</span>
          <span class="now-pill-title">No sessions active at this clock time</span>
        </div>
        <span class="now-pill-meta">Adjust time in Demo Controls</span>
      </div>
    `;
    return;
  }

  stripEl.innerHTML = pills
    .map(({ kind, session }) => {
      const venue = getVenueById(session.venueId);
      return `
        <button type="button" class="now-pill" data-jump-session="${session.id}">
          <div>
            <span class="now-pill-tag">${kind}</span>
            <span class="now-pill-title">${escapeHTML(session.title)}</span>
          </div>
          <span class="now-pill-meta">${session.startTime} · ${escapeHTML(venue.name)}</span>
        </button>
      `;
    })
    .join('');

  stripEl.querySelectorAll('.now-pill').forEach((btn) => {
    btn.addEventListener('click', () => onSelectSession(btn.dataset.jumpSession));
  });
}
