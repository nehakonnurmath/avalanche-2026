# AVALANCH 2026 — Crowd Management & Schedule Guide

An interactive multi-track festival companion built with plain HTML, CSS, and vanilla ES6 JavaScript modules — styled with a warm museum-plate archival design system (Day & Dusk lighting modes) and zero external frameworks, build steps, or backend APIs.

> **Demo Note:** Authentication, Avalanche IDs, password hashing (Web Crypto `SHA-256`), seat reservations, waitlists, live crowd occupancy, and support inquiries run entirely in browser `localStorage` / `sessionStorage` as a demo database. There is no real server backend.

## How to Run

Serve the project folder with any static HTTP server (required for ES6 modules and Web Crypto `crypto.subtle`):

```bash
# Python 3
python -m http.server 8123

# Or Node.js
npx serve .
```

Then open `http://localhost:8123` in your browser.

## File Structure

- `index.html` — Semantic shell, inline SVG icon sprite, views (`Timeline`, `My Itinerary`, `Venues & Map`, `Profile & Digital ID`, `My Registrations`, `Help & Contact`), auth/registration/conflict modals, and floating `"Need help?"` trigger.
- `styles.css` — Warm sandstone paper (Day) and dark dusk (Dusk) CSS custom properties, museum-plate double rules, mascot/confetti animations (`prefers-reduced-motion` aware), interactive SVG campus map styles, responsive mobile drawer, and `@media print` pass/itinerary export.
- `js/data.js` — Sample **AVALANCH 2026** dataset: 3 festival days (`Mar 14–16`), 8 tracks, 7 campus venues, 30 sessions (with overlapping slots, tight <10 min transfers, midnight-crossing sprints, nearly-full sessions, and two seeded FULL sessions: `av-107` Valorant Campus Cup and `av-203` Bot-Wars), plus clearly marked `[Placeholder]` coordinator/helpdesk contacts and FAQs.
- `js/state.js` — Single source of truth `state` object, `try/catch`-guarded `localStorage` helpers, per-user itinerary & registration hydration, shared session capacity/waitlist state, midnight-safe time parsing, and schedule overlap detection.
- `js/graphics.js` — Custom inline SVG mascot (**Avy**) in 5 poses (`waving`, `celebrating`, `sad`, `thinking`, `helping`), 5 selectable mascot avatars, unique icons & inspector banners for all 8 tracks, and celebration confetti.
- `js/qr.js` — Self-contained pure-JS QR Code encoder (ISO 18004 Byte mode ECC-L) rendering scannable SVG and Canvas QR passes with zero external calls.
- `js/auth.js` — Sign up with full inline validation, `SHA-256` Web Crypto password hashing, unique `AVL26-XXXXXX` Avalanche ID generation, login (email or Avalanche ID + Remember Me), Forgot Password reset (email + USN check), login-prompt gate for guests, and Digital ID Card with PNG Canvas export & print.
- `js/registrations.js` — Capacity-enforced `registerForSession()`, `Seats left: X / Y` meters, `"Slots Full"` + `"Join waitlist"` flow with sad mascot notice, schedule conflict check against confirmed registrations, automatic #1 waitlist promotion on cancellation, and `"My Registrations"` ticket & QR pass list.
- `js/timeline.js` — AND-combined filtering (Day tabs, multi-select Track chips, Time-of-day, Venue, Search), empty state, `"Happening now / Up next"` strip, and sidebar spotlight.
- `js/itinerary.js` — Personal day-wise agenda, bookmark conflict resolution modal, tight-transition (<10 min) alerts, plain-text copy, and print export.
- `js/venues.js` — Illustrated interactive SVG campus map with live crowd-colored glowing buildings, hover occupancy tooltip, zoom/reset controls, animated dashed `"Show route"` & `"Show my day on map"` pathfinding, mini venue list, Help Desk pin, and directory grid.
- `js/help.js` — Coordinator & helpdesk cards (`[Placeholder]`), validated contact form (`localStorage`), FAQ accordion, and `"Show helpdesk on map"` links.
- `js/main.js` — Application controller wiring all views, theme toggle, demo clock/crowd/waitlist controls, inspector drawer, keyboard `Escape` handling, and toast notifications.

## Judge / Demo Controls

Click the sliders icon in the top-right bar to open **Judge / Demo Controls**:
- Change **Simulated Day** and **Simulated Time** (`09:45`, `11:15`, `14:15`, `23:30`) to test `"Happening now"`, `"Up next"`, and `"Registration closed"` transitions.
- Bump a venue's occupancy (`+15%` or `Full 98%`) to trigger live map glows and `"arrive early"` toast alerts.
- Click **Promote waitlist** after joining a waitlist on a `FULL` session to simulate a seat cancellation and watch auto-promotion fire immediately.
