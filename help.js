/**
 * help.js — Contact & Help Page, Placeholder Coordinator Directory,
 * Validated Support Form (saved to localStorage), FAQ Accordion, and Map Links.
 */

import { HELP_CONTACTS, HELP_DESKS, HELP_FAQS } from './data.js';
import { state, STORAGE_KEYS, safeReadStorage, safeWriteStorage, notify } from './state.js';
import { getMascotSVG } from './graphics.js';
import { focusHelpdeskOnMap } from './venues.js';
import { escapeHTML } from './timeline.js';

let toastFn = null;

export function setHelpToastHandler(fn) {
  toastFn = fn;
}

/**
 * Render the Help & Contact section (#view-help).
 */
export function renderHelpView() {
  const root = document.getElementById('helpViewContent');
  if (!root) return;

  const user = state.currentUser;
  const savedMsgs = safeReadStorage(STORAGE_KEYS.HELP_MESSAGES, []);

  root.innerHTML = `
    <div class="help-hero">
      <div class="help-mascot-wrap">${getMascotSVG('helping', { size: 92 })}</div>
      <div>
        <span class="eyebrow">Festival Support &amp; Desk</span>
        <h2>Help &amp; Contact</h2>
        <p style="font-size:13px;color:var(--muted);margin-top:4px;line-height:1.5;">
          Need directions, help with your Avalanche ID, or schedule assistance? Reach our student team or visit a physical help desk on campus.
        </p>
      </div>
    </div>

    <!-- Coordinator & Helpdesk Contact Cards (clearly marked placeholder data) -->
    <section aria-label="Festival contacts" style="margin-top:16px;">
      <span class="eyebrow">Student Coordinators &amp; Helpdesk</span>
      <div class="help-contacts-grid">
        ${HELP_CONTACTS.map(
          (c) => `
          <article class="help-contact-card">
            <span class="eyebrow">${escapeHTML(c.role)}</span>
            <h4>${escapeHTML(c.name)}</h4>
            <p>${escapeHTML(c.phone)}</p>
            <p>${escapeHTML(c.email)}</p>
            <small>${escapeHTML(c.hours)}</small>
          </article>
        `
        ).join('')}
      </div>
    </section>

    <!-- Help Desk Campus Locations linked to Interactive Map -->
    <section aria-label="Help desk locations" style="margin-top:18px;">
      <span class="eyebrow">Physical Help Desk Locations</span>
      <div class="help-desks-grid">
        ${HELP_DESKS.map(
          (d) => `
          <article class="help-contact-card">
            <h4>${escapeHTML(d.name)}</h4>
            <p><strong>Location:</strong> ${escapeHTML(d.location)}</p>
            <p>${escapeHTML(d.services)}</p>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;">
              <small>${escapeHTML(d.hours)}</small>
              <button type="button" class="btn-outline" data-show-helpdesk-map="${d.id}">
                Show helpdesk on map
              </button>
            </div>
          </article>
        `
        ).join('')}
      </div>
    </section>

    <div class="help-two-col">
      <!-- Contact Form -->
      <section class="help-panel-box" aria-label="Send us a message">
        <span class="eyebrow">Direct Inquiry</span>
        <h3 style="font-family:var(--serif);font-size:20px;font-weight:400;margin-top:4px;">Contact Support</h3>
        <form id="helpContactForm" class="auth-form" novalidate style="margin-top:10px;">
          <div class="field-group">
            <label for="helpName">Your Name</label>
            <input id="helpName" type="text" value="${escapeHTML(user?.name || '')}" placeholder="Full name" required />
            <span class="field-error" id="helpNameErr"></span>
          </div>
          <div class="field-group">
            <label for="helpEmail">Email Address</label>
            <input id="helpEmail" type="email" value="${escapeHTML(user?.email || '')}" placeholder="you@college.edu" required />
            <span class="field-error" id="helpEmailErr"></span>
          </div>
          <div class="field-group">
            <label for="helpCategory">Category</label>
            <select id="helpCategory">
              <option value="Registration issue">Registration issue</option>
              <option value="Venue help">Venue help</option>
              <option value="Schedule">Schedule</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div class="field-group">
            <label for="helpMessage">Message</label>
            <textarea id="helpMessage" rows="3" placeholder="Describe your question or issue…" required></textarea>
            <span class="field-error" id="helpMessageErr"></span>
          </div>
          <button type="submit" class="btn-primary">Send message</button>
          <p id="helpFormSuccess" class="help-form-success" hidden role="status"></p>
        </form>
        ${
          savedMsgs.length > 0
            ? `<p style="margin-top:10px;font-family:var(--mono);font-size:10px;color:var(--muted);">Submitted messages saved locally: ${savedMsgs.length}</p>`
            : ''
        }
      </section>

      <!-- FAQ Accordion -->
      <section class="help-panel-box" aria-label="Frequently asked questions">
        <span class="eyebrow">Quick Answers</span>
        <h3 style="font-family:var(--serif);font-size:20px;font-weight:400;margin-top:4px;">Frequently Asked Questions</h3>
        <div class="faq-list">
          ${HELP_FAQS.map(
            (item, idx) => `
            <details class="faq-item" ${idx === 0 ? 'open' : ''}>
              <summary>${escapeHTML(item.q)}</summary>
              <p>${escapeHTML(item.a)}</p>
            </details>
          `
          ).join('')}
        </div>
      </section>
    </div>
  `;

  root.querySelectorAll('[data-show-helpdesk-map]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeView = 'venues';
      focusHelpdeskOnMap();
      notify();
      toastFn?.('Highlighted Central Help Desk on the Campus Map.');
    });
  });

  const form = document.getElementById('helpContactForm');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nameEl = document.getElementById('helpName');
    const emailEl = document.getElementById('helpEmail');
    const msgEl = document.getElementById('helpMessage');
    const catEl = document.getElementById('helpCategory');

    document.getElementById('helpNameErr').textContent = '';
    document.getElementById('helpEmailErr').textContent = '';
    document.getElementById('helpMessageErr').textContent = '';

    const name = nameEl.value.trim();
    const email = emailEl.value.trim();
    const message = msgEl.value.trim();
    let valid = true;

    if (name.length < 2) {
      document.getElementById('helpNameErr').textContent = 'Please enter your name.';
      valid = false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      document.getElementById('helpEmailErr').textContent = 'Please enter a valid email address.';
      valid = false;
    }
    if (message.length < 6) {
      document.getElementById('helpMessageErr').textContent = 'Please enter a message (at least 6 characters).';
      valid = false;
    }
    if (!valid) return;

    const current = safeReadStorage(STORAGE_KEYS.HELP_MESSAGES, []);
    current.push({
      id: `MSG-${Date.now()}`,
      name,
      email,
      category: catEl.value,
      message,
      avalancheId: state.currentUser?.avalancheId || null,
      submittedAt: new Date().toISOString(),
    });
    safeWriteStorage(STORAGE_KEYS.HELP_MESSAGES, current);

    msgEl.value = '';
    const successEl = document.getElementById('helpFormSuccess');
    if (successEl) {
      successEl.textContent = 'Message saved! Our helpdesk team will respond shortly (demo mode).';
      successEl.hidden = false;
    }
    toastFn?.('Support message submitted.');
  });
}
