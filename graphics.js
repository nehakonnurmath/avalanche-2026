/**
 * graphics.js — Custom inline SVG festival mascot ("Avy" the Alpine Tech-Bot),
 * mascot avatar variants, track-specific icons & inspector banners, and confetti.
 * Uses CSS variables from the active theme so everything adapts to Day & Dusk modes.
 */

export const MASCOT_AVATARS = [
  { id: 'classic', label: 'Avy Classic' },
  { id: 'visor', label: 'Amber Visor' },
  { id: 'antenna', label: 'Signal Bot' },
  { id: 'scarf', label: 'Summit Scarf' },
  { id: 'star', label: 'Star Scout' },
];

/**
 * Render Avy the Avalanche Tech-Snowman Mascot in a given pose:
 * 'waving' | 'celebrating' | 'sad' | 'thinking' | 'helping'
 */
export function getMascotSVG(pose = 'waving', { size = 88, className = '' } = {}) {
  const animClass = pose === 'thinking' ? 'mascot-float' : 'mascot-bob';

  // Facial expressions inside the helmet visor
  let eyes = `
    <circle class="mascot-eye" cx="50" cy="46" r="3.2" fill="var(--panel)" />
    <circle class="mascot-eye" cx="70" cy="46" r="3.2" fill="var(--panel)" />
    <path d="M55 53 Q60 57 65 53" fill="none" stroke="var(--panel)" stroke-width="2.2" stroke-linecap="round" />
  `;
  if (pose === 'celebrating') {
    eyes = `
      <path d="M46 46 Q50 41 54 46" fill="none" stroke="var(--panel)" stroke-width="2.5" stroke-linecap="round" />
      <path d="M66 46 Q70 41 74 46" fill="none" stroke="var(--panel)" stroke-width="2.5" stroke-linecap="round" />
      <path d="M53 52 Q60 59 67 52" fill="none" stroke="var(--panel)" stroke-width="2.4" stroke-linecap="round" />
    `;
  } else if (pose === 'sad') {
    eyes = `
      <path d="M46 44 L53 47 M67 47 L74 44" stroke="var(--panel)" stroke-width="2" stroke-linecap="round" />
      <circle cx="50" cy="49" r="2.6" fill="var(--panel)" />
      <circle cx="70" cy="49" r="2.6" fill="var(--panel)" />
      <path d="M54 56 Q60 51 66 56" fill="none" stroke="var(--panel)" stroke-width="2.2" stroke-linecap="round" />
    `;
  } else if (pose === 'thinking') {
    eyes = `
      <circle class="mascot-eye" cx="50" cy="45" r="2.8" fill="var(--panel)" />
      <path d="M66 45 H73" stroke="var(--panel)" stroke-width="2.4" stroke-linecap="round" />
      <circle cx="60" cy="54" r="2.2" fill="var(--panel)" />
    `;
  } else if (pose === 'helping') {
    eyes = `
      <circle class="mascot-eye" cx="50" cy="46" r="3" fill="var(--panel)" />
      <circle class="mascot-eye" cx="70" cy="46" r="3" fill="var(--panel)" />
      <path d="M54 53 Q60 56.5 66 53" fill="none" stroke="var(--panel)" stroke-width="2.2" stroke-linecap="round" />
    `;
  }

  // Arms & props per pose
  let armsAndProps = `
    <!-- Waving left & right arms -->
    <path d="M35 76 Q22 65 20 52" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
    <circle cx="20" cy="50" r="4.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6" />
    <path d="M85 76 Q95 84 93 95" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
    <circle cx="93" cy="96" r="4.5" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.6" />
  `;

  if (pose === 'celebrating') {
    armsAndProps = `
      <path d="M35 75 Q21 58 23 42" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <circle cx="23" cy="40" r="4.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6" />
      <path d="M85 75 Q99 58 97 42" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <circle cx="97" cy="40" r="4.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6" />
      <path d="M16 26 L19 32 L25 34 L19 36 L16 42 L13 36 L7 34 L13 32 Z" fill="var(--accent)" opacity="0.85" />
      <path d="M102 22 L104 27 L109 29 L104 31 L102 36 L100 31 L95 29 L100 27 Z" fill="var(--crowd-mod)" opacity="0.9" />
    `;
  } else if (pose === 'sad') {
    armsAndProps = `
      <path d="M35 78 Q26 89 29 98" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <path d="M85 78 Q94 89 91 98" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <path d="M89 24 Q96 18 103 24 Q108 25 106 31 Q98 33 88 31 Q85 27 89 24 Z" fill="var(--chip)" stroke="var(--muted)" stroke-width="1.3" />
    `;
  } else if (pose === 'thinking') {
    armsAndProps = `
      <path d="M35 78 Q26 88 32 97" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <path d="M85 76 Q92 66 76 62" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <circle cx="96" cy="24" r="3" fill="var(--accent)" opacity="0.7" />
      <circle cx="104" cy="17" r="4.2" fill="var(--accent)" opacity="0.5" />
    `;
  } else if (pose === 'helping') {
    armsAndProps = `
      <path d="M35 76 Q23 82 26 94" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <path d="M85 76 Q97 70 98 60" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" />
      <!-- Help clipboard -->
      <rect x="90" y="44" width="16" height="20" rx="2" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.6" />
      <path d="M94 50 H102 M94 54 H102 M94 58 H99" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round" />
    `;
  }

  return `
    <svg
      class="mascot-svg ${animClass} ${className}"
      width="${size}"
      height="${size}"
      viewBox="0 0 120 120"
      role="img"
      aria-label="Avy the AVALANCH mascot (${pose})"
    >
      <!-- Soft shadow -->
      <ellipse cx="60" cy="111" rx="28" ry="5" fill="var(--chip)" />

      <!-- Antenna with snowflake tip -->
      <line x1="60" y1="22" x2="60" y2="11" stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" />
      <circle cx="60" cy="9" r="4" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.5" />

      <!-- Arms & props -->
      ${armsAndProps}

      <!-- Torso (Snowman-Bot lower shell) -->
      <rect x="33" y="68" width="54" height="39" rx="18" fill="var(--panel)" stroke="var(--ink)" stroke-width="2.2" />
      <!-- Chest badge -->
      <rect x="46" y="79" width="28" height="15" rx="3" fill="var(--accent-tint)" stroke="var(--accent)" stroke-width="1.5" />
      <path d="M52 89 L57 83 L61 88 L64 85 L68 89" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />

      <!-- Scarf collar -->
      <rect x="38" y="64" width="44" height="9" rx="4.5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.8" />
      <path d="M68 71 L74 86 L65 86 L62 72 Z" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round" />

      <!-- Head / Astronaut Helmet -->
      <rect x="31" y="22" width="58" height="44" rx="20" fill="var(--panel)" stroke="var(--ink)" stroke-width="2.2" />
      <!-- Ear pods -->
      <rect x="26" y="38" width="6" height="14" rx="3" fill="var(--chip)" stroke="var(--ink)" stroke-width="1.8" />
      <rect x="88" y="38" width="6" height="14" rx="3" fill="var(--chip)" stroke="var(--ink)" stroke-width="1.8" />
      <!-- Dark visor -->
      <rect x="39" y="32" width="42" height="28" rx="12" fill="var(--ink)" />
      <!-- Visor glare -->
      <path d="M44 37 Q49 34 55 35" fill="none" stroke="var(--panel)" stroke-width="1.6" stroke-linecap="round" opacity="0.45" />
      ${eyes}
    </svg>
  `;
}

/**
 * Compact circular mascot avatar badge for user profile & header switcher.
 */
export function getMascotAvatarSVG(avatarId = 'classic', size = 32) {
  const accentMap = {
    classic: '#b4532a',
    visor: '#a16207',
    antenna: '#2b6cb0',
    scarf: '#2f6f44',
    star: '#6b4c9a',
  };
  const tint = accentMap[avatarId] || accentMap.classic;

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18.5" fill="var(--panel)" stroke="${tint}" stroke-width="2" />
      <line x1="20" y1="8" x2="20" y2="4" stroke="var(--ink)" stroke-width="1.6" stroke-linecap="round" />
      <circle cx="20" cy="4" r="2" fill="${tint}" />
      <rect x="9" y="9" width="22" height="18" rx="8" fill="var(--bg)" stroke="var(--ink)" stroke-width="1.6" />
      <rect x="12" y="13" width="16" height="10" rx="4.5" fill="var(--ink)" />
      <circle cx="16.5" cy="17.5" r="1.4" fill="var(--panel)" />
      <circle cx="23.5" cy="17.5" r="1.4" fill="var(--panel)" />
      <path d="M17.5 20.5 Q20 22 22.5 20.5" fill="none" stroke="var(--panel)" stroke-width="1.2" stroke-linecap="round" />
      <rect x="12" y="28" width="16" height="5" rx="2.5" fill="${tint}" />
    </svg>
  `;
}

/**
 * Unique crisp 16px SVG icon for each of the 8 festival tracks.
 */
export function getTrackIconSVG(trackId) {
  const icons = {
    hackathon: `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1.5 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-1.5.5-2.5 1.5-3.5 0 1.5.7 2.3 1.5 2.5C10.5 8 11 5.5 12 3z"/><path d="M6 19h12"/></svg>`,
    'ai-ml': `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/><circle cx="12" cy="12" r="1.5"/></svg>`,
    cyber: `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 19 6.5v5c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9v-5z"/><circle cx="12" cy="11.5" r="2"/><path d="M12 13.5v2.5"/></svg>`,
    'web-dev': `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-4.5 4L8 16M16 8l4.5 4-4.5 4M13.5 5.5l-3 13"/></svg>`,
    robotics: `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16.5h6"/></svg>`,
    gaming: `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 8.5h11a4 4 0 0 1 3.8 5.1l-1 3.4a2 2 0 0 1-3.4.8l-2-2H9.1l-2 2a2 2 0 0 1-3.4-.8l-1-3.4a4 4 0 0 1 3.8-5.1z"/><path d="M8.5 11.5v3M7 13h3M15.5 12h.01M17.5 14h.01"/></svg>`,
    cultural: `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/></svg>`,
    workshops: `<svg class="ico ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6.5 3 3L7 20l-3-3z"/><path d="m13 8 3-3.5a3.5 3.5 0 0 1 4 4L16.5 12"/></svg>`,
  };
  return icons[trackId] || icons.workshops;
}

/**
 * Illustrated plate banner for the Inspector panel header based on the track.
 */
export function getTrackBannerSVG(track) {
  const color = track?.color || 'var(--accent)';
  const motifs = {
    hackathon: `
      <rect x="24" y="14" width="66" height="40" rx="3" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.5" />
      <path d="M33 28 L41 34 L33 40 M46 40 H58" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="136" cy="34" r="16" fill="var(--panel)" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 2" />
      <path d="M136 24c2 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 .8-3.5 2-5 .2 1.8 1 2.5 2 2.7-.5-2.7 0-5.2 1-7.7z" fill="${color}" opacity="0.85" />
    `,
    'ai-ml': `
      <circle cx="42" cy="24" r="5" fill="${color}" /><circle cx="42" cy="44" r="5" fill="${color}" />
      <circle cx="84" cy="34" r="7" fill="var(--panel)" stroke="${color}" stroke-width="2" />
      <circle cx="126" cy="24" r="5" fill="${color}" /><circle cx="126" cy="44" r="5" fill="${color}" />
      <path d="M47 24 L77 34 M47 44 L77 34 M91 34 L121 24 M91 34 L121 44" stroke="var(--ink)" stroke-width="1.4" opacity="0.65" />
    `,
    cyber: `
      <path d="M84 12 L106 20 v14 c0 12-9 20-22 24 -13-4-22-12-22-24 V20 Z" fill="var(--panel)" stroke="${color}" stroke-width="1.8" />
      <rect x="76" y="30" width="16" height="12" rx="2" fill="${color}" opacity="0.2" stroke="${color}" stroke-width="1.4" />
      <path d="M80 30 v-3 a4 4 0 0 1 8 0 v3" fill="none" stroke="var(--ink)" stroke-width="1.5" />
      <path d="M26 34 H52 M116 34 H142" stroke="var(--line)" stroke-width="1.5" stroke-dasharray="4 3" />
    `,
    'web-dev': `
      <rect x="30" y="13" width="108" height="42" rx="3" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.5" />
      <line x1="30" y1="22" x2="138" y2="22" stroke="var(--line)" stroke-width="1.2" />
      <path d="M62 32 L52 38 L62 44 M106 32 L116 38 L106 44 M89 30 L79 46" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    `,
    robotics: `
      <rect x="58" y="18" width="52" height="34" rx="6" fill="var(--panel)" stroke="${color}" stroke-width="1.8" />
      <circle cx="74" cy="33" r="4" fill="${color}" /><circle cx="94" cy="33" r="4" fill="${color}" />
      <path d="M84 18 V10 M74 44 H94 M34 35 H58 M110 35 H134" stroke="var(--ink)" stroke-width="1.6" stroke-linecap="round" />
    `,
    gaming: `
      <rect x="44" y="18" width="80" height="34" rx="16" fill="var(--panel)" stroke="${color}" stroke-width="1.8" />
      <path d="M64 29 V41 M58 35 H70" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="100" cy="32" r="3" fill="${color}" /><circle cx="108" cy="38" r="3" fill="${color}" />
    `,
    cultural: `
      <path d="M24 44 Q54 16 84 34 T144 26" fill="none" stroke="${color}" stroke-width="2" />
      <circle cx="70" cy="36" r="6" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.5" />
      <path d="M76 36 V16 L96 12 V30" fill="none" stroke="var(--ink)" stroke-width="1.6" />
      <circle cx="91" cy="32" r="5" fill="${color}" />
    `,
    workshops: `
      <rect x="34" y="16" width="100" height="36" rx="3" fill="var(--panel)" stroke="var(--line)" stroke-width="1.4" stroke-dasharray="3 3" />
      <path d="M60 44 L94 18 L102 26 L68 48 Z" fill="${color}" opacity="0.25" stroke="${color}" stroke-width="1.6" />
      <circle cx="116" cy="34" r="9" fill="none" stroke="var(--ink)" stroke-width="1.6" />
      <circle cx="116" cy="34" r="3" fill="${color}" />
    `,
  };

  return `
    <div class="track-banner" style="--track-accent:${color}">
      <svg viewBox="0 0 168 68" class="track-banner-svg" aria-hidden="true">
        <rect x="1" y="1" width="166" height="66" rx="2" fill="var(--bg)" stroke="var(--line)" stroke-width="1" />
        ${motifs[track?.id] || motifs.workshops}
      </svg>
    </div>
  `;
}

/**
 * Lightweight confetti burst inside a target modal/container (respects reduced motion).
 */
export function launchConfetti(containerEl) {
  if (!containerEl) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  layer.setAttribute('aria-hidden', 'true');

  const colors = ['var(--accent)', 'var(--crowd-low)', 'var(--crowd-mod)', 'var(--ink)'];
  for (let i = 0; i < 24; i += 1) {
    const piece = document.createElement('i');
    piece.className = 'confetti-piece';
    piece.style.left = `${8 + Math.random() * 84}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${(Math.random() * 0.28).toFixed(2)}s`;
    piece.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 120)}px`);
    piece.style.setProperty('--rot', `${Math.round(Math.random() * 360)}deg`);
    layer.appendChild(piece);
  }

  containerEl.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1700);
}
