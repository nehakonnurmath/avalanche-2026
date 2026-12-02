/**
 * venues.js — Illustrated Interactive SVG Campus Map, Route & My-Day Pathfinding,
 * Hover Occupancy Tooltips, Zoom Controls, Venue Mini-List, and Directory Grid.
 */

import {
  state,
  getTrackById,
  getDayMeta,
  getVenueById,
  parseTimeToMinutes,
  getSessionLiveStatus,
  isBookmarked,
  getBookmarkedSessions,
} from './state.js';
import { getVenueOccupancy, renderCrowdMeterHTML } from './crowd.js';
import { escapeHTML } from './timeline.js';

// Map interaction state (kept local to map controls)
let mapZoom = 1; // 1.0 = 100%
let showRoute = false;
let showMyDay = false;
let highlightHelpdesk = false;
let controlsBound = false;

/**
 * Architectural placement + road junction anchor for each venue on the 900x540 campus map.
 */
const VENUE_MAP_LAYOUT = {
  'main-audi': { x: 356, y: 46, w: 188, h: 78, anchor: [450, 124], short: 'Block A · Main Audi' },
  'cyber-bunker': { x: 76, y: 74, w: 174, h: 76, anchor: [163, 150], short: 'Security Annexe' },
  'turing-hall': { x: 650, y: 74, w: 174, h: 76, anchor: [737, 150], short: 'CS & AI Wing' },
  'seminar-studio': { x: 144, y: 228, w: 170, h: 74, anchor: [229, 265], short: 'Library Pavilion' },
  amphitheatre: { x: 586, y: 220, w: 184, h: 86, anchor: [678, 263], short: 'Central Lawn' },
  makerspace: { x: 76, y: 356, w: 174, h: 76, anchor: [163, 356], short: 'Engg. Workshop' },
  'arena-dome': { x: 650, y: 356, w: 174, h: 76, anchor: [737, 356], short: 'Activity Centre' },
};

// Campus road waypoints for clean walking routes
const LANDMARKS = {
  entrance: [450, 500],
  southHub: [450, 396],
  courtyard: [450, 268],
  northHub: [450, 168],
  helpdesk: [450, 396],
};

/**
 * Compute a clean campus walkway polyline between two venue/landmark anchors.
 */
function computeCampusPathPoints(fromPoint, toPoint) {
  const pts = [fromPoint];
  // Route via central avenue spine (x = 450) for realistic walkway turns
  if (Math.abs(fromPoint[0] - 450) > 10) {
    const fromSpineY = fromPoint[1] < 210 ? 168 : fromPoint[1] < 320 ? 268 : 396;
    pts.push([fromPoint[0], fromSpineY], [450, fromSpineY]);
  }
  const toSpineY = toPoint[1] < 210 ? 168 : toPoint[1] < 320 ? 268 : 396;
  pts.push([450, toSpineY]);
  if (Math.abs(toPoint[0] - 450) > 10) {
    pts.push([toPoint[0], toSpineY]);
  }
  pts.push(toPoint);
  return pts.map((p) => p.join(',')).join(' ');
}

function getCrowdCSSColor(level) {
  if (level === 'full') return 'var(--crowd-full)';
  if (level === 'high') return 'var(--crowd-high)';
  if (level === 'mod') return 'var(--crowd-mod)';
  return 'var(--crowd-low)';
}

/**
 * Highlight the Help Desk kiosk on the map (used by Step 5 Help & Contact section).
 */
export function focusHelpdeskOnMap() {
  highlightHelpdesk = true;
  showRoute = true;
  state.inspectorMode = 'venue';
  state.selectedVenueId = 'seminar-studio'; // nearest main hall for context
}

/**
 * Toggle route display from outside (e.g. from Venue Detail panel).
 */
export function showRouteToVenue(venueId) {
  state.selectedVenueId = venueId;
  state.inspectorMode = 'venue';
  highlightHelpdesk = false;
  showRoute = true;
}

/**
 * Bind zoom, route, and "Show my day on map" toolbar controls once.
 */
function bindMapToolbarControls(onReRender) {
  if (controlsBound) return;
  controlsBound = true;

  const zoomResetBtn = document.getElementById('mapZoomResetBtn');
  const routeBtn = document.getElementById('mapRouteBtn');
  const myDayBtn = document.getElementById('mapMyDayBtn');

  document.getElementById('mapZoomInBtn')?.addEventListener('click', () => {
    mapZoom = Math.min(1.9, Number((mapZoom + 0.2).toFixed(2)));
    applyMapZoom(zoomResetBtn);
  });

  document.getElementById('mapZoomOutBtn')?.addEventListener('click', () => {
    mapZoom = Math.max(0.85, Number((mapZoom - 0.2).toFixed(2)));
    applyMapZoom(zoomResetBtn);
  });

  zoomResetBtn?.addEventListener('click', () => {
    mapZoom = 1;
    applyMapZoom(zoomResetBtn);
  });

  routeBtn?.addEventListener('click', () => {
    showRoute = !showRoute;
    highlightHelpdesk = false;
    onReRender();
  });

  myDayBtn?.addEventListener('click', () => {
    showMyDay = !showMyDay;
    onReRender();
  });
}

function applyMapZoom(zoomResetBtn) {
  const canvas = document.getElementById('campusMapCanvas');
  if (canvas) {
    canvas.style.width = `${Math.round(mapZoom * 100)}%`;
  }
  if (zoomResetBtn) {
    zoomResetBtn.textContent = `${Math.round(mapZoom * 100)}%`;
  }
}

/**
 * Show hover tooltip for a venue with live crowd mini-bar & current session.
 */
function showMapTooltip(venue) {
  const tip = document.getElementById('mapTooltip');
  if (!tip) return;
  const occ = getVenueOccupancy(venue.id);
  const daySessions = state.sessions
    .filter((s) => s.venueId === venue.id && s.day === state.simClock.day)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  const nowSession = daySessions.find((s) => getSessionLiveStatus(s) === 'now');
  const nextSession = daySessions.find((s) => getSessionLiveStatus(s) === 'next');

  tip.innerHTML = `
    <h4>${escapeHTML(venue.name)}</h4>
    <p>Capacity ${venue.capacity} · ${occ.occupied} inside (${occ.percent}% ${occ.label})</p>
    <div style="margin:6px 0;">${renderCrowdMeterHTML(venue.id, { compact: true })}</div>
    <p><strong>${nowSession ? 'Now:' : nextSession ? 'Up next:' : 'Schedule:'}</strong> ${
      nowSession
        ? escapeHTML(nowSession.title)
        : nextSession
          ? `${escapeHTML(nextSession.title)} (${nextSession.startTime})`
          : `${daySessions.length} session(s) on Day ${state.simClock.day}`
    }</p>
  `;
  tip.hidden = false;
}

function hideMapTooltip() {
  const tip = document.getElementById('mapTooltip');
  if (tip) tip.hidden = true;
}

/**
 * Render the Illustrated Interactive SVG Campus Map, Mini-List, and Directory Cards.
 */
export function renderVenues({ onSelectVenue, onViewVenueSessions }) {
  bindMapToolbarControls(() => renderVenues({ onSelectVenue, onViewVenueSessions }));

  const svgEl = document.getElementById('campusSvgMap');
  const miniListEl = document.getElementById('venueMiniList');
  const gridEl = document.getElementById('venueGrid');
  const routeBtn = document.getElementById('mapRouteBtn');
  const myDayBtn = document.getElementById('mapMyDayBtn');

  const bookmarked = getBookmarkedSessions();
  const hasSaved = bookmarked.length > 0;
  if (!hasSaved) showMyDay = false;

  if (routeBtn) routeBtn.setAttribute('aria-pressed', String(showRoute));
  if (myDayBtn) {
    myDayBtn.disabled = !hasSaved;
    myDayBtn.title = hasSaved ? 'Highlight your itinerary stops in order' : 'Bookmark sessions first to map your day';
    myDayBtn.setAttribute('aria-pressed', String(showMyDay && hasSaved));
  }

  // Determine ordered itinerary venues for "Show my day on map"
  const daySchedule = bookmarked.filter((s) => s.day === state.simClock.day);
  const myDayStops = (daySchedule.length > 0 ? daySchedule : bookmarked).map((s, idx) => ({
    order: idx + 1,
    session: s,
    venue: getVenueById(s.venueId),
  }));

  // Build route polyline if "Show route" is active
  let routeMarkup = '';
  if (showRoute) {
    const activeNow = bookmarked.find((s) => getSessionLiveStatus(s) === 'now');
    const origin = activeNow ? VENUE_MAP_LAYOUT[activeNow.venueId]?.anchor || LANDMARKS.entrance : LANDMARKS.entrance;
    const target = highlightHelpdesk
      ? LANDMARKS.helpdesk
      : VENUE_MAP_LAYOUT[state.selectedVenueId]?.anchor || VENUE_MAP_LAYOUT['main-audi'].anchor;
    const pts = computeCampusPathPoints(origin, target);
    routeMarkup = `
      <polyline points="${pts}" class="map-route-path" />
      <circle cx="${target[0]}" cy="${target[1]}" r="6" fill="var(--accent)" stroke="var(--panel)" stroke-width="2" />
    `;
  }

  // Build "Show my day on map" polyline + numbered badges
  let myDayMarkup = '';
  if (showMyDay && myDayStops.length > 0) {
    const stopsCoords = myDayStops
      .map((stop) => VENUE_MAP_LAYOUT[stop.venue.id]?.anchor)
      .filter(Boolean);
    if (stopsCoords.length > 1) {
      let combinedPts = [];
      for (let i = 0; i < stopsCoords.length - 1; i += 1) {
        const seg = computeCampusPathPoints(stopsCoords[i], stopsCoords[i + 1]).split(' ');
        combinedPts = combinedPts.concat(seg);
      }
      myDayMarkup += `<polyline points="${combinedPts.join(' ')}" class="map-day-path" />`;
    }

    // Track per-venue order badges (handle multiple stops at same venue cleanly)
    const badgesByVenue = {};
    myDayStops.forEach((stop) => {
      if (!badgesByVenue[stop.venue.id]) badgesByVenue[stop.venue.id] = [];
      badgesByVenue[stop.venue.id].push(stop.order);
    });

    Object.entries(badgesByVenue).forEach(([venueId, orders]) => {
      const box = VENUE_MAP_LAYOUT[venueId];
      if (!box) return;
      const label = orders.join(',');
      myDayMarkup += `
        <g transform="translate(${box.x + box.w - 6}, ${box.y + 4})" aria-hidden="true">
          <circle cx="0" cy="0" r="12" fill="var(--ink)" stroke="var(--panel)" stroke-width="2" />
          <text x="0" y="4" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="var(--panel)">${label}</text>
        </g>
      `;
    });
  }

  // Build Venue SVG Buildings
  const buildingsMarkup = state.venues
    .map((venue) => {
      const box = VENUE_MAP_LAYOUT[venue.id];
      if (!box) return '';
      const occ = getVenueOccupancy(venue.id);
      const glowColor = getCrowdCSSColor(occ.level);
      const isSelected = state.inspectorMode === 'venue' && state.selectedVenueId === venue.id;

      // Special amphitheatre concentric steps detail
      const extraDetail =
        venue.id === 'amphitheatre'
          ? `<path d="M ${box.x + 26} ${box.y + 52} A 62 34 0 0 1 ${box.x + box.w - 26} ${box.y + 52}" fill="none" stroke="var(--line)" stroke-width="1.4" />
             <path d="M ${box.x + 42} ${box.y + 58} A 46 24 0 0 1 ${box.x + box.w - 42} ${box.y + 58}" fill="none" stroke="var(--line)" stroke-width="1.4" />`
          : `<line x1="${box.x + 12}" y1="${box.y + 24}" x2="${box.x + box.w - 12}" y2="${box.y + 24}" stroke="var(--line)" stroke-width="1" stroke-dasharray="3 2" />`;

      return `
        <g
          class="venue-building ${isSelected ? 'selected' : ''}"
          data-svg-venue="${venue.id}"
          tabindex="0"
          role="button"
          aria-label="${escapeHTML(venue.name)}, ${occ.label} at ${occ.percent}% occupancy"
        >
          <!-- Live crowd glow halo -->
          <rect
            class="bldg-glow"
            x="${box.x - 5}"
            y="${box.y - 5}"
            width="${box.w + 10}"
            height="${box.h + 10}"
            rx="12"
            fill="none"
            stroke="${glowColor}"
            stroke-width="3.5"
          />
          <!-- Main rounded architectural block -->
          <rect
            class="bldg-box"
            x="${box.x}"
            y="${box.y}"
            width="${box.w}"
            height="${box.h}"
            rx="8"
            fill="var(--panel)"
            stroke="${glowColor}"
            stroke-width="2"
          />
          ${extraDetail}
          <text x="${box.x + 12}" y="${box.y + 18}" font-family="JetBrains Mono, monospace" font-size="8.5" fill="var(--muted)" letter-spacing="0.8">${escapeHTML(box.short.toUpperCase())}</text>
          <text x="${box.x + 12}" y="${box.y + 42}" font-family="Fraunces, Georgia, serif" font-size="14" fill="var(--ink)">${escapeHTML(venue.name)}</text>
          <!-- Live crowd pill inside building -->
          <rect x="${box.x + 12}" y="${box.y + 52}" width="84" height="16" rx="2" fill="var(--bg)" stroke="${glowColor}" stroke-width="1" />
          <circle cx="${box.x + 21}" cy="${box.y + 60}" r="3.5" fill="${glowColor}" />
          <text x="${box.x + 29}" y="${box.y + 63.5}" font-family="JetBrains Mono, monospace" font-size="9" fill="var(--ink)">${occ.percent}% · ${occ.label}</text>
        </g>
      `;
    })
    .join('');

  svgEl.innerHTML = `
    <!-- Campus Grounds & Grass Lawns -->
    <rect x="0" y="0" width="900" height="540" fill="var(--bg)" />
    <rect x="28" y="24" width="844" height="492" rx="14" fill="var(--panel)" fill-opacity="0.32" stroke="var(--line)" stroke-dasharray="5 5" />

    <!-- Stylized Grass Beds -->
    <rect x="285" y="196" width="270" height="146" rx="26" fill="var(--crowd-low-bg)" stroke="var(--line)" stroke-width="1" />
    <rect x="44" y="176" width="78" height="156" rx="16" fill="var(--crowd-low-bg)" />
    <rect x="786" y="176" width="68" height="156" rx="16" fill="var(--crowd-low-bg)" />

    <!-- Campus Roads & Walkways -->
    <g stroke="var(--chip)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <line x1="450" y1="504" x2="450" y2="128" />
      <line x1="163" y1="168" x2="737" y2="168" />
      <line x1="229" y1="268" x2="678" y2="268" />
      <line x1="163" y1="396" x2="737" y2="396" />
      <line x1="163" y1="150" x2="163" y2="356" />
      <line x1="737" y1="150" x2="737" y2="356" />
    </g>
    <g stroke="var(--line)" stroke-width="1" stroke-dasharray="4 4" fill="none">
      <line x1="450" y1="504" x2="450" y2="128" />
      <line x1="163" y1="168" x2="737" y2="168" />
      <line x1="229" y1="268" x2="678" y2="268" />
      <line x1="163" y1="396" x2="737" y2="396" />
    </g>

    <!-- Stylized Campus Trees -->
    <g fill="var(--crowd-low)" opacity="0.28" stroke="var(--crowd-low)" stroke-width="1">
      <circle cx="315" cy="146" r="11" /><circle cx="332" cy="152" r="8" />
      <circle cx="582" cy="148" r="10" /><circle cx="566" cy="154" r="7" />
      <circle cx="344" cy="322" r="10" /><circle cx="556" cy="322" r="11" />
      <circle cx="90" cy="240" r="12" /><circle cx="84" cy="264" r="9" />
      <circle cx="822" cy="240" r="12" /><circle cx="816" cy="264" r="9" />
    </g>

    <!-- Central Fountain Courtyard -->
    <g transform="translate(450, 268)">
      <circle cx="0" cy="0" r="34" fill="var(--panel)" stroke="var(--line)" stroke-width="1.5" />
      <circle cx="0" cy="0" r="18" fill="var(--accent-tint)" stroke="var(--accent)" stroke-width="1.4" />
      <circle cx="0" cy="0" r="6" fill="var(--accent)" opacity="0.7" />
      <text x="0" y="48" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" fill="var(--muted)" letter-spacing="1.2">FOUNTAIN COURTYARD</text>
    </g>

    <!-- Non-Venue Landmarks: Parking & Food Court -->
    <g transform="translate(46, 200)">
      <rect x="0" y="0" width="76" height="44" rx="5" fill="var(--panel)" stroke="var(--line)" stroke-dasharray="3 2" />
      <text x="38" y="20" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="var(--muted)">P</text>
      <text x="38" y="34" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" fill="var(--muted)">PARKING</text>
    </g>

    <g transform="translate(274, 358)">
      <rect x="0" y="0" width="118" height="46" rx="6" fill="var(--panel)" stroke="var(--line)" />
      <text x="59" y="20" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="12" fill="var(--ink)">Food Court</text>
      <text x="59" y="34" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" fill="var(--muted)">CAFÉS &amp; STALLS</text>
    </g>

    <!-- Help Desk Kiosk Pin -->
    <g id="mapHelpdeskPin" transform="translate(450, 396)" class="${highlightHelpdesk ? 'venue-building selected' : ''}">
      <rect x="-56" y="-17" width="112" height="34" rx="17" fill="${highlightHelpdesk ? 'var(--accent)' : 'var(--panel)'}" stroke="var(--ink)" stroke-width="1.6" />
      <text x="0" y="4" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="600" fill="${highlightHelpdesk ? 'var(--accent-ink)' : 'var(--ink)'}">HELP DESK</text>
    </g>

    <!-- Main Entrance Gate ("You are here") -->
    <g transform="translate(450, 502)">
      <rect x="-82" y="-16" width="164" height="30" rx="4" fill="var(--ink)" />
      <circle cx="-64" cy="-1" r="5" fill="var(--accent)" stroke="var(--panel)" stroke-width="1.5" />
      <text x="8" y="3" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" fill="var(--panel)" letter-spacing="0.8">YOU ARE HERE · GATE</text>
    </g>

    <!-- Venue Buildings -->
    ${buildingsMarkup}

    <!-- Dynamic Paths (Route & My Day) -->
    ${myDayMarkup}
    ${routeMarkup}
  `;

  // Bind click, keyboard, and hover tooltip on SVG buildings
  svgEl.querySelectorAll('[data-svg-venue]').forEach((el) => {
    const id = el.dataset.svgVenue;
    const venue = getVenueById(id);

    el.addEventListener('click', () => {
      highlightHelpdesk = false;
      onSelectVenue(id);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        highlightHelpdesk = false;
        onSelectVenue(id);
      }
    });
    el.addEventListener('mouseenter', () => showMapTooltip(venue));
    el.addEventListener('mouseleave', hideMapTooltip);
    el.addEventListener('focus', () => showMapTooltip(venue));
    el.addEventListener('blur', hideMapTooltip);
  });

  // Render Mini-List beside the map
  miniListEl.innerHTML = state.venues
    .map((venue) => {
      const occ = getVenueOccupancy(venue.id);
      const active = state.inspectorMode === 'venue' && state.selectedVenueId === venue.id;
      return `
        <button type="button" class="minilist-btn ${active ? 'active' : ''}" data-mini-venue="${venue.id}">
          <strong>${escapeHTML(venue.name)}</strong>
          <small>${occ.percent}% ${occ.label} · Cap ${venue.capacity}</small>
        </button>
      `;
    })
    .join('');

  miniListEl.querySelectorAll('[data-mini-venue]').forEach((btn) => {
    btn.addEventListener('click', () => {
      highlightHelpdesk = false;
      onSelectVenue(btn.dataset.miniVenue);
    });
  });

  // Render Venue Directory Grid Cards
  gridEl.innerHTML = state.venues
    .map((venue) => {
      const active = state.inspectorMode === 'venue' && state.selectedVenueId === venue.id;
      const daySessions = state.sessions
        .filter((s) => s.venueId === venue.id && s.day === state.simClock.day)
        .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

      const liveSession =
        daySessions.find((s) => getSessionLiveStatus(s) === 'now') ||
        daySessions.find((s) => getSessionLiveStatus(s) === 'next');

      return `
        <article class="venue-card ${active ? 'active' : ''}" data-venue-card="${venue.id}" tabindex="0" role="button">
          <div>
            <h3>${escapeHTML(venue.name)}</h3>
            <div class="venue-card-loc">${escapeHTML(venue.building)}</div>
          </div>

          ${renderCrowdMeterHTML(venue.id)}

          <p style="font-size:12.5px;color:var(--muted);line-height:1.45;">
            ${
              liveSession
                ? `<strong>${getSessionLiveStatus(liveSession) === 'now' ? 'Live now:' : 'Up next:'}</strong> ${escapeHTML(liveSession.title)} (${liveSession.startTime})`
                : `${daySessions.length} session${daySessions.length === 1 ? '' : 's'} scheduled on Day ${state.simClock.day}.`
            }
          </p>

          <div class="venue-card-foot">
            <span class="eyebrow">Cap. ${venue.capacity}</span>
            <button type="button" class="btn-outline" data-view-venue-sessions="${venue.id}">
              View sessions
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  gridEl.querySelectorAll('.venue-card').forEach((card) => {
    const id = card.dataset.venueCard;
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-view-venue-sessions]')) return;
      highlightHelpdesk = false;
      onSelectVenue(id);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('[data-view-venue-sessions]')) return;
        e.preventDefault();
        highlightHelpdesk = false;
        onSelectVenue(id);
      }
    });
  });

  gridEl.querySelectorAll('[data-view-venue-sessions]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onViewVenueSessions(btn.dataset.viewVenueSessions);
    });
  });
}

/**
 * Render the Venue Detail view inside the right museum-plate inspector panel.
 */
export function renderVenueDetailHTML(venue) {
  const occ = getVenueOccupancy(venue.id);
  const simDayMeta = getDayMeta(state.simClock.day);
  const todaySessions = state.sessions
    .filter((s) => s.venueId === venue.id && s.day === state.simClock.day)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  return `
    <span class="eyebrow" style="--i:0">Venue Plate · ${escapeHTML(simDayMeta.label)}</span>
    <h1 style="--i:1">${escapeHTML(venue.name)}<em>${escapeHTML(venue.building)}</em></h1>

    <div class="tags" style="--i:2">
      <span>Capacity: ${venue.capacity}</span>
      <span>${occ.label} (${occ.percent}%)</span>
      <span>Simulated live data</span>
    </div>

    <p class="lede" style="--i:3">${escapeHTML(venue.description)}</p>

    <div style="--i:4;margin-top:14px;">
      ${renderCrowdMeterHTML(venue.id)}
    </div>

    <h2 style="--i:5">Today’s Schedule Here (${simDayMeta.label})</h2>
    <div class="venue-sessions-mini" style="--i:6">
      ${
        todaySessions.length === 0
          ? `<p style="font-size:12.5px;color:var(--muted);">No sessions scheduled here on ${simDayMeta.label}.</p>`
          : todaySessions
              .map((s) => {
                const status = getSessionLiveStatus(s);
                const saved = isBookmarked(s.id);
                const track = getTrackById(s.trackId);
                return `
                  <div class="mini-session-row">
                    <div>
                      <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
                        <small>${s.startTime}–${s.endTime} · ${escapeHTML(track.name)}</small>
                        ${status === 'now' ? '<span class="live-tag">Happening now</span>' : ''}
                        ${status === 'next' ? '<span class="live-tag">Up next</span>' : ''}
                      </div>
                      <strong data-jump-session="${s.id}" style="cursor:pointer;text-decoration:underline;text-underline-offset:2px;">
                        ${escapeHTML(s.title)}
                      </strong>
                    </div>
                    <button
                      type="button"
                      class="bookmark-btn"
                      data-inspector-bookmark="${s.id}"
                      aria-pressed="${saved}"
                      aria-label="${saved ? 'Remove bookmark' : 'Bookmark session'}"
                    >
                      <svg class="ico ico-sm" aria-hidden="true"><use href="#i-bookmark" /></svg>
                    </button>
                  </div>
                `;
              })
              .join('')
      }
    </div>

    <div class="detail-actions" style="--i:7">
      <button type="button" class="btn-primary" data-filter-this-venue="${venue.id}">
        View all sessions here
      </button>
      <button type="button" class="btn-outline" data-route-this-venue="${venue.id}">
        Show walking route on map
      </button>
    </div>
  `;
}
