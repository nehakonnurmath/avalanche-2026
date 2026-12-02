/**
 * auth.js — Demo Authentication, Avalanche ID Generation, Profile & Digital ID Pass.
 *
 * Uses localStorage as a demo database structured cleanly behind helper functions
 * so a real backend API can replace it later. Passwords are always hashed with the
 * Web Crypto API (SHA-256) before storage — never stored in plain text.
 */

import {
  state,
  notify,
  STORAGE_KEYS,
  safeReadStorage,
  safeWriteStorage,
  safeRemoveStorage,
  hydrateUserAccountIntoState,
  clearUserAccountFromState,
  persistCurrentUserRecords,
} from './state.js';
import { MASCOT_AVATARS, getMascotSVG, getMascotAvatarSVG, launchConfetti } from './graphics.js';
import { renderQRToSVG, drawQRToCanvas } from './qr.js';
import { escapeHTML } from './timeline.js';

let toastFn = null;
let pendingAuthAction = null;

export function setAuthToastHandler(fn) {
  toastFn = fn;
}

/**
 * Hash a password using Web Crypto API SHA-256 (returns 64-char hex string).
 */
export async function hashPassword(password) {
  const data = new TextEncoder().encode(String(password));
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generate a unique Avalanche ID in the format AVL26-XXXXXX.
 */
function generateUniqueAvalancheId(existingUsers) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const taken = new Set(existingUsers.map((u) => u.avalancheId));
  let candidate = '';
  do {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    candidate = `AVL26-${code}`;
  } while (taken.has(candidate));
  return candidate;
}

/**
 * Restore active logged-in session on boot (checks localStorage then sessionStorage).
 */
export function restoreAuthSession() {
  const remembered = safeReadStorage(STORAGE_KEYS.ACTIVE_SESSION, null, window.localStorage);
  const transient = safeReadStorage(STORAGE_KEYS.ACTIVE_SESSION, null, window.sessionStorage);
  const session = remembered || transient;
  if (!session || !session.avalancheId) return;

  const users = safeReadStorage(STORAGE_KEYS.USERS, []);
  const userRecord = users.find((u) => u.avalancheId === session.avalancheId);
  if (userRecord) {
    hydrateUserAccountIntoState(userRecord);
  }
}

function persistSessionPointer(avalancheId, rememberMe) {
  const payload = { avalancheId, loggedInAt: Date.now() };
  if (rememberMe) {
    safeWriteStorage(STORAGE_KEYS.ACTIVE_SESSION, payload, window.localStorage);
    safeRemoveStorage(STORAGE_KEYS.ACTIVE_SESSION, window.sessionStorage);
  } else {
    safeWriteStorage(STORAGE_KEYS.ACTIVE_SESSION, payload, window.sessionStorage);
    safeRemoveStorage(STORAGE_KEYS.ACTIVE_SESSION, window.localStorage);
  }
}

/**
 * Gate protected actions (bookmarking, registering). If logged out, show login prompt modal.
 */
export function requireAuth(actionLabel, onAuthorized) {
  if (state.currentUser) {
    onAuthorized();
    return true;
  }
  pendingAuthAction = onAuthorized;
  openLoginPromptModal(actionLabel);
  return false;
}

function openLoginPromptModal(actionLabel) {
  const modal = document.getElementById('loginPromptModal');
  const mascot = document.getElementById('loginPromptMascot');
  const msg = document.getElementById('loginPromptText');
  if (mascot) mascot.innerHTML = getMascotSVG('waving', { size: 78 });
  if (msg) {
    msg.textContent = `Sign in with your Avalanche ID (or create one in 20 seconds) to ${actionLabel}.`;
  }
  if (modal) modal.hidden = false;
  document.getElementById('loginPromptGoBtn')?.focus();
}

export function closeLoginPromptModal() {
  const modal = document.getElementById('loginPromptModal');
  if (modal) modal.hidden = true;
}

export function openAuthModal(tab = 'login') {
  const modal = document.getElementById('authModal');
  if (!modal) return;
  switchAuthTab(tab);
  clearAuthErrors();
  modal.hidden = false;
  if (tab === 'signup') {
    document.getElementById('suName')?.focus();
  } else if (tab === 'forgot') {
    document.getElementById('fpEmail')?.focus();
  } else {
    document.getElementById('liIdentifier')?.focus();
  }
}

export function closeAuthModal() {
  const modal = document.getElementById('authModal');
  if (modal) modal.hidden = true;
}

function switchAuthTab(tab) {
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.authTab === tab));
  });
  document.getElementById('authLoginPane').hidden = tab !== 'login';
  document.getElementById('authSignupPane').hidden = tab !== 'signup';
  document.getElementById('authForgotPane').hidden = tab !== 'forgot';

  const mascot = document.getElementById('authModalMascot');
  if (mascot) {
    mascot.innerHTML = getMascotSVG(tab === 'forgot' ? 'thinking' : 'waving', { size: 64 });
  }
}

function clearAuthErrors() {
  document.querySelectorAll('#authModal .field-error').forEach((el) => {
    el.textContent = '';
  });
  document.querySelectorAll('#authModal .is-invalid').forEach((el) => {
    el.classList.remove('is-invalid');
  });
}

function setFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId);
  const err = document.getElementById(errorId);
  if (input) input.classList.add('is-invalid');
  if (err) err.textContent = message;
}

/**
 * Validate and execute user sign up.
 */
async function handleSignupSubmit(e) {
  e.preventDefault();
  clearAuthErrors();

  const name = document.getElementById('suName').value.trim();
  const email = document.getElementById('suEmail').value.trim().toLowerCase();
  const phoneRaw = document.getElementById('suPhone').value.replace(/[\s-]/g, '').trim();
  const usn = document.getElementById('suUsn').value.trim().toUpperCase();
  const college = document.getElementById('suCollege').value.trim();
  const branch = document.getElementById('suBranch').value.trim();
  const year = document.getElementById('suYear').value;
  const password = document.getElementById('suPassword').value;
  const confirm = document.getElementById('suConfirm').value;

  let valid = true;
  if (name.length < 2) {
    setFieldError('suName', 'suNameErr', 'Enter your full name (at least 2 characters).');
    valid = false;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFieldError('suEmail', 'suEmailErr', 'Enter a valid college email address.');
    valid = false;
  }
  if (!/^\d{10}$/.test(phoneRaw)) {
    setFieldError('suPhone', 'suPhoneErr', 'Enter a valid 10-digit phone number.');
    valid = false;
  }
  if (usn.length < 3) {
    setFieldError('suUsn', 'suUsnErr', 'Enter your USN / college ID.');
    valid = false;
  }
  if (college.length < 2) {
    setFieldError('suCollege', 'suCollegeErr', 'Enter your college name.');
    valid = false;
  }
  if (branch.length < 2) {
    setFieldError('suBranch', 'suBranchErr', 'Enter your branch or department.');
    valid = false;
  }
  if (!year) {
    setFieldError('suYear', 'suYearErr', 'Select your year of study.');
    valid = false;
  }
  if (password.length < 8) {
    setFieldError('suPassword', 'suPasswordErr', 'Password must be at least 8 characters.');
    valid = false;
  }
  if (confirm !== password) {
    setFieldError('suConfirm', 'suConfirmErr', 'Passwords do not match.');
    valid = false;
  }

  const users = safeReadStorage(STORAGE_KEYS.USERS, []);
  if (users.some((u) => u.email === email)) {
    setFieldError('suEmail', 'suEmailErr', 'An account with this email already exists.');
    valid = false;
  }
  if (users.some((u) => u.usn === usn)) {
    setFieldError('suUsn', 'suUsnErr', 'This USN / college ID is already registered.');
    valid = false;
  }

  if (!valid) return;

  const passwordHash = await hashPassword(password);
  const avalancheId = generateUniqueAvalancheId(users);
  const newUser = {
    avalancheId,
    name,
    email,
    phone: phoneRaw,
    usn,
    college,
    branch,
    year,
    avatarId: 'classic',
    passwordHash,
    itineraryIds: [],
    registrations: {},
    createdAt: new Date().toISOString(),
  };

  users.push(newUser);
  safeWriteStorage(STORAGE_KEYS.USERS, users);
  persistSessionPointer(avalancheId, true);
  hydrateUserAccountIntoState(newUser);
  closeAuthModal();
  notify();

  // Show celebratory Avalanche ID modal
  showAvalancheIdSuccessModal(newUser);
}

function showAvalancheIdSuccessModal(user) {
  const modal = document.getElementById('idSuccessModal');
  const card = document.getElementById('idSuccessCard');
  const mascot = document.getElementById('idSuccessMascot');
  const codeEl = document.getElementById('idSuccessCode');
  const qrEl = document.getElementById('idSuccessQR');

  if (mascot) mascot.innerHTML = getMascotSVG('celebrating', { size: 96 });
  if (codeEl) codeEl.textContent = user.avalancheId;
  if (qrEl) qrEl.innerHTML = renderQRToSVG(`AVALANCH26|${user.avalancheId}|${user.usn}`, 96);
  if (modal) modal.hidden = false;
  launchConfetti(card);
}

/**
 * Validate and execute user login (email OR Avalanche ID + password).
 */
async function handleLoginSubmit(e) {
  e.preventDefault();
  clearAuthErrors();

  const identifier = document.getElementById('liIdentifier').value.trim();
  const password = document.getElementById('liPassword').value;
  const remember = document.getElementById('liRemember').checked;

  if (!identifier) {
    setFieldError('liIdentifier', 'liIdentifierErr', 'Enter your email or Avalanche ID.');
    return;
  }
  if (!password) {
    setFieldError('liPassword', 'liPasswordErr', 'Enter your password.');
    return;
  }

  const users = safeReadStorage(STORAGE_KEYS.USERS, []);
  const normLower = identifier.toLowerCase();
  const normUpper = identifier.toUpperCase();
  const user = users.find((u) => u.email === normLower || u.avalancheId === normUpper);

  if (!user) {
    setFieldError('liIdentifier', 'liIdentifierErr', 'No account found with that email or Avalanche ID.');
    return;
  }

  const passwordHash = await hashPassword(password);
  if (passwordHash !== user.passwordHash) {
    setFieldError('liPassword', 'liPasswordErr', 'Incorrect password.');
    return;
  }

  persistSessionPointer(user.avalancheId, remember);
  hydrateUserAccountIntoState(user);
  closeAuthModal();
  notify();
  toastFn?.(`Welcome back, ${user.name} (${user.avalancheId})!`);

  if (pendingAuthAction) {
    const fn = pendingAuthAction;
    pendingAuthAction = null;
    fn();
  }
}

/**
 * Demo Forgot Password reset via Email + USN verification.
 */
async function handleForgotSubmit(e) {
  e.preventDefault();
  clearAuthErrors();

  const email = document.getElementById('fpEmail').value.trim().toLowerCase();
  const usn = document.getElementById('fpUsn').value.trim().toUpperCase();
  const newPass = document.getElementById('fpNewPassword').value;

  let valid = true;
  if (!email) {
    setFieldError('fpEmail', 'fpEmailErr', 'Enter your registered email.');
    valid = false;
  }
  if (!usn) {
    setFieldError('fpUsn', 'fpUsnErr', 'Enter your USN / college ID.');
    valid = false;
  }
  if (newPass.length < 8) {
    setFieldError('fpNewPassword', 'fpNewPasswordErr', 'New password must be at least 8 characters.');
    valid = false;
  }
  if (!valid) return;

  const users = safeReadStorage(STORAGE_KEYS.USERS, []);
  const idx = users.findIndex((u) => u.email === email && u.usn === usn);
  if (idx < 0) {
    setFieldError('fpUsn', 'fpUsnErr', 'Email and USN combination did not match any account.');
    return;
  }

  users[idx].passwordHash = await hashPassword(newPass);
  safeWriteStorage(STORAGE_KEYS.USERS, users);
  toastFn?.('Password reset! Sign in with your new password.');
  switchAuthTab('login');
  document.getElementById('liIdentifier').value = users[idx].avalancheId;
}

export function logoutUser() {
  safeRemoveStorage(STORAGE_KEYS.ACTIVE_SESSION, window.localStorage);
  safeRemoveStorage(STORAGE_KEYS.ACTIVE_SESSION, window.sessionStorage);
  clearUserAccountFromState();
  notify();
  toastFn?.('Logged out cleanly.');
}

/**
 * Bind all Auth modal & header dropdown events once on boot.
 */
export function bindAuthControls() {
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearAuthErrors();
      switchAuthTab(btn.dataset.authTab);
    });
  });

  document.getElementById('authCloseBtn')?.addEventListener('click', closeAuthModal);
  document.getElementById('authSignupForm')?.addEventListener('submit', handleSignupSubmit);
  document.getElementById('authLoginForm')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('authForgotForm')?.addEventListener('submit', handleForgotSubmit);

  document.getElementById('goForgotBtn')?.addEventListener('click', () => {
    clearAuthErrors();
    switchAuthTab('forgot');
  });
  document.getElementById('backToLoginBtn')?.addEventListener('click', () => {
    clearAuthErrors();
    switchAuthTab('login');
  });

  // Login prompt modal controls
  document.getElementById('loginPromptCloseBtn')?.addEventListener('click', () => {
    pendingAuthAction = null;
    closeLoginPromptModal();
  });
  document.getElementById('loginPromptCancelBtn')?.addEventListener('click', () => {
    pendingAuthAction = null;
    closeLoginPromptModal();
  });
  document.getElementById('loginPromptGoBtn')?.addEventListener('click', () => {
    closeLoginPromptModal();
    openAuthModal('login');
  });

  // Avalanche ID celebration modal controls
  document.getElementById('idSuccessCloseBtn')?.addEventListener('click', () => {
    document.getElementById('idSuccessModal').hidden = true;
    if (pendingAuthAction) {
      const fn = pendingAuthAction;
      pendingAuthAction = null;
      fn();
    }
  });
  document.getElementById('idSuccessViewPassBtn')?.addEventListener('click', () => {
    document.getElementById('idSuccessModal').hidden = true;
    pendingAuthAction = null;
    state.activeView = 'profile';
    notify();
  });

  // Top bar Sign In button & User menu dropdown
  document.getElementById('headerSignInBtn')?.addEventListener('click', () => openAuthModal('login'));

  const menuBtn = document.getElementById('userMenuBtn');
  const dropdown = document.getElementById('userDropdown');
  menuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !dropdown.hidden;
    dropdown.hidden = isOpen;
    menuBtn.setAttribute('aria-expanded', String(!isOpen));
  });

  document.addEventListener('click', (e) => {
    if (dropdown && !dropdown.hidden && !e.target.closest('.user-menu-wrap')) {
      dropdown.hidden = true;
      menuBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  document.getElementById('menuProfileBtn')?.addEventListener('click', () => {
    dropdown.hidden = true;
    menuBtn?.setAttribute('aria-expanded', 'false');
    state.activeView = 'profile';
    notify();
  });

  document.getElementById('menuRegsBtn')?.addEventListener('click', () => {
    dropdown.hidden = true;
    menuBtn?.setAttribute('aria-expanded', 'false');
    state.activeView = 'registrations';
    notify();
  });

  document.getElementById('menuLogoutBtn')?.addEventListener('click', () => {
    dropdown.hidden = true;
    menuBtn?.setAttribute('aria-expanded', 'false');
    logoutUser();
  });
}

/**
 * Render the Top Bar / Sidebar logged-in user badge or Sign In button.
 */
export function renderAuthHeader() {
  const signInBtn = document.getElementById('headerSignInBtn');
  const userWrap = document.getElementById('userMenuWrap');
  const userAvatarEl = document.getElementById('userBadgeAvatar');
  const userNameEl = document.getElementById('userBadgeName');
  const userIdEl = document.getElementById('userBadgeId');
  const regCountEl = document.getElementById('menuRegsCount');

  if (!state.currentUser) {
    if (signInBtn) signInBtn.hidden = false;
    if (userWrap) userWrap.hidden = true;
    return;
  }

  if (signInBtn) signInBtn.hidden = true;
  if (userWrap) userWrap.hidden = false;
  if (userAvatarEl) userAvatarEl.innerHTML = getMascotAvatarSVG(state.currentUser.avatarId, 26);
  if (userNameEl) userNameEl.textContent = state.currentUser.name.split(' ')[0];
  if (userIdEl) userIdEl.textContent = state.currentUser.avalancheId;
  if (regCountEl) regCountEl.textContent = String(Object.keys(state.userRegistrations).length);
}

/**
 * Render the Digital ID Card / Profile view (#view-profile).
 */
export function renderProfileView() {
  const root = document.getElementById('profileViewContent');
  if (!root) return;

  const user = state.currentUser;
  if (!user) {
    root.innerHTML = `
      <div class="empty-state mascot-empty">
        ${getMascotSVG('waving', { size: 92 })}
        <h3>Get Your AVALANCH ’26 Digital Pass</h3>
        <p>Create an account or sign in to generate your unique Avalanche ID, scannable QR pass, and personalized schedule.</p>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
          <button type="button" class="btn-primary" id="profileOpenSignupBtn">Create Avalanche ID</button>
          <button type="button" class="btn-outline" id="profileOpenLoginBtn">Sign In</button>
        </div>
      </div>
    `;
    document.getElementById('profileOpenSignupBtn')?.addEventListener('click', () => openAuthModal('signup'));
    document.getElementById('profileOpenLoginBtn')?.addEventListener('click', () => openAuthModal('login'));
    return;
  }

  const qrPayload = `AVALANCH26|${user.avalancheId}|${user.name}|${user.usn}`;
  const regCount = Object.values(state.userRegistrations).filter((r) => r.status === 'confirmed').length;

  root.innerHTML = `
    <div class="profile-grid">
      <!-- Styled Festival Pass -->
      <section class="id-card-pass" aria-label="Digital Festival Pass">
        <div class="id-card-header">
          <div>
            <span class="eyebrow">Official Delegate Pass · Mar 14–16</span>
            <h3>AVALANCH ’26</h3>
          </div>
          <div class="id-card-avatar">${getMascotAvatarSVG(user.avatarId, 52)}</div>
        </div>

        <div class="id-card-body">
          <div class="id-card-info">
            <div class="id-code-pill">${escapeHTML(user.avalancheId)}</div>
            <h4 class="id-holder-name">${escapeHTML(user.name)}</h4>
            <p class="id-holder-meta">${escapeHTML(user.college)}</p>
            <dl class="traits" style="margin-top:12px;">
              <div class="traits-row"><dt>USN / ID</dt><dd>${escapeHTML(user.usn)}</dd></div>
              <div class="traits-row"><dt>Branch · Year</dt><dd>${escapeHTML(user.branch)} · ${escapeHTML(user.year)}</dd></div>
              <div class="traits-row"><dt>Email</dt><dd>${escapeHTML(user.email)}</dd></div>
              <div class="traits-row"><dt>Phone</dt><dd>${escapeHTML(user.phone)}</dd></div>
              <div class="traits-row"><dt>Confirmed seats</dt><dd>${regCount}</dd></div>
            </dl>
          </div>
          <div class="id-card-qr">
            ${renderQRToSVG(qrPayload, 136)}
            <small>Scan at venue entry</small>
          </div>
        </div>

        <div class="id-card-actions">
          <button type="button" class="btn-primary" id="downloadIdCardBtn">Download ID card (PNG)</button>
          <button type="button" class="btn-outline" id="printIdCardBtn">Print ID card</button>
        </div>
      </section>

      <!-- Mascot Avatar Picker -->
      <section class="avatar-picker-card" aria-label="Choose mascot avatar">
        <span class="eyebrow">Personalize pass</span>
        <h3>Mascot Avatar</h3>
        <p style="font-size:12.5px;color:var(--muted);margin-top:4px;">Pick your Avy badge style for your pass and header chip.</p>
        <div class="avatar-grid">
          ${MASCOT_AVATARS.map(
            (av) => `
            <button
              type="button"
              class="avatar-choice ${user.avatarId === av.id ? 'active' : ''}"
              data-avatar-choice="${av.id}"
              aria-pressed="${user.avatarId === av.id}"
            >
              ${getMascotAvatarSVG(av.id, 44)}
              <span>${escapeHTML(av.label)}</span>
            </button>
          `
          ).join('')}
        </div>
      </section>
    </div>
  `;

  root.querySelectorAll('[data-avatar-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.currentUser.avatarId = btn.dataset.avatarChoice;
      persistCurrentUserRecords();
      notify();
      toastFn?.('Updated mascot avatar.');
    });
  });

  document.getElementById('printIdCardBtn')?.addEventListener('click', () => window.print());
  document.getElementById('downloadIdCardBtn')?.addEventListener('click', () => downloadIdCardPNG(user, qrPayload));
}

/**
 * Render the festival ID pass directly onto an HTML5 Canvas and save as PNG.
 */
function downloadIdCardPNG(user, qrPayload) {
  const canvas = document.createElement('canvas');
  canvas.width = 920;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  // Warm sandstone museum-plate card background
  ctx.fillStyle = '#f8f2e6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Double hairline border
  ctx.strokeStyle = '#d6c9ae';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
  ctx.strokeStyle = '#241c14';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

  // Header accent stripe
  ctx.fillStyle = '#b4532a';
  ctx.fillRect(28, 28, 12, canvas.height - 56);

  // Title & Metadata
  ctx.fillStyle = '#7a6b58';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText('OFFICIAL DELEGATE PASS · MARCH 14–16, 2026', 64, 74);

  ctx.fillStyle = '#241c14';
  ctx.font = '400 46px Fraunces, Georgia, serif';
  ctx.fillText('AVALANCH ’26', 64, 128);

  // Avalanche ID Pill
  ctx.fillStyle = '#f3dfcd';
  ctx.fillRect(64, 152, 260, 44);
  ctx.strokeStyle = '#b4532a';
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 152, 260, 44);
  ctx.fillStyle = '#b4532a';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(user.avalancheId, 84, 182);

  // Holder Details
  ctx.fillStyle = '#241c14';
  ctx.font = '500 34px Fraunces, Georgia, serif';
  ctx.fillText(user.name, 64, 250);

  ctx.fillStyle = '#7a6b58';
  ctx.font = '400 20px "Instrument Sans", sans-serif';
  ctx.fillText(user.college, 64, 286);

  ctx.fillStyle = '#241c14';
  ctx.font = '400 18px "JetBrains Mono", monospace';
  ctx.fillText(`USN:    ${user.usn}`, 64, 344);
  ctx.fillText(`BRANCH: ${user.branch} (${user.year})`, 64, 378);
  ctx.fillText(`EMAIL:  ${user.email}`, 64, 412);
  ctx.fillText(`PHONE:  ${user.phone}`, 64, 446);

  // QR Code Box
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(634, 118, 224, 224);
  ctx.strokeStyle = '#d6c9ae';
  ctx.lineWidth = 2;
  ctx.strokeRect(634, 118, 224, 224);
  drawQRToCanvas(ctx, qrPayload, 646, 130, 200);

  ctx.fillStyle = '#7a6b58';
  ctx.font = '400 14px "JetBrains Mono", monospace';
  ctx.fillText('SCAN AT VENUE ENTRY', 660, 370);

  // Trigger download
  const link = document.createElement('a');
  link.download = `AVALANCH26-ID-${user.avalancheId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  toastFn?.(`Downloaded ${link.download}`);
}
