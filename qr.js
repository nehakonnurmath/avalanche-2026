/**
 * qr.js — Self-contained pure-JS QR Code Generator (Byte mode, ECC-L, Version 1–4).
 * Zero external libraries or network calls. Produces scannable SVG and Canvas QR codes.
 */

// GF(256) log/exp tables for Reed-Solomon (primitive polynomial 0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    EXP[i + 255] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeECC(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version parameters for ECC Level L (single block up to Version 4):
// [size, dataBytes, ecBytes, alignmentCenters]
const VERSIONS = {
  1: { size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  2: { size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  3: { size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  4: { size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
};

function selectVersion(byteLen) {
  // Byte mode overhead: 4 bits mode + 8 bits length + 4 bits terminator = 2 bytes
  for (let v = 1; v <= 4; v += 1) {
    if (byteLen + 2 <= VERSIONS[v].dataBytes) return v;
  }
  return 4;
}

function buildDataCodewords(bytes, dataBytesCap) {
  const maxBytes = Math.min(bytes.length, dataBytesCap - 2);
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode indicator 0100 (Byte), 8-bit character count
  pushBits(0b0100, 4);
  pushBits(maxBytes, 8);
  for (let i = 0; i < maxBytes; i += 1) {
    pushBits(bytes[i], 8);
  }
  // Terminator up to 4 zeros
  const targetBits = dataBytesCap * 8;
  const termLen = Math.min(4, targetBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }

  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < dataBytesCap) {
    codewords.push(pads[padIdx % 2]);
    padIdx += 1;
  }
  return new Uint8Array(codewords);
}

// 15-bit BCH format info for ECC-L (01) and mask 0..7
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

function placeFinder(grid, reserved, row, col) {
  const size = grid.length;
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
      reserved[rr][cc] = true;
      const inOuter = r === 0 || r === 6 || c === 0 || c === 6;
      const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const onBorder = r === -1 || r === 7 || c === -1 || c === 7;
      grid[rr][cc] = !onBorder && (inOuter || inInner) ? 1 : 0;
    }
  }
}

function placeAlignment(grid, reserved, cr, cc) {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const rr = cr + r;
      const cc2 = cc + c;
      if (reserved[rr][cc2]) return;
    }
  }
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const rr = cr + r;
      const cc2 = cc + c;
      reserved[rr][cc2] = true;
      const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      grid[rr][cc2] = dark ? 1 : 0;
    }
  }
}

function placeFormatInfo(grid, maskId) {
  const size = grid.length;
  const info = FORMAT_BITS_L[maskId];
  for (let i = 0; i < 15; i += 1) {
    const bit = (info >> i) & 1;
    // Vertical copy (top-left & bottom-left)
    if (i < 6) grid[i][8] = bit;
    else if (i < 8) grid[i + 1][8] = bit;
    else grid[size - 15 + i][8] = bit;

    // Horizontal copy (top-right & top-left)
    if (i < 8) grid[8][size - 1 - i] = bit;
    else if (i === 8) grid[8][7] = bit;
    else grid[8][14 - i] = bit;
  }
}

function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;
  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < n; r += 1) {
    let runR = 1;
    let runC = 1;
    for (let c = 1; c < n; c += 1) {
      if (grid[r][c] === grid[r][c - 1]) runR += 1;
      else {
        if (runR >= 5) score += runR - 2;
        runR = 1;
      }
      if (grid[c][r] === grid[c - 1][r]) runC += 1;
      else {
        if (runC >= 5) score += runC - 2;
        runC = 1;
      }
    }
    if (runR >= 5) score += runR - 2;
    if (runC >= 5) score += runC - 2;
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }
  return score;
}

/**
 * Generate a 2D boolean/0-1 QR matrix for any short UTF-8 text.
 */
export function encodeQRMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  const version = selectVersion(bytes.length);
  const spec = VERSIONS[version];
  const size = spec.size;

  const data = buildDataCodewords(bytes, spec.dataBytes);
  const ecc = rsComputeECC(data, spec.ecBytes);
  const stream = new Uint8Array(data.length + ecc.length);
  stream.set(data);
  stream.set(ecc, data.length);

  // Build base template with function patterns
  const base = Array.from({ length: size }, () => new Uint8Array(size));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  placeFinder(base, reserved, 0, 0);
  placeFinder(base, reserved, 0, size - 7);
  placeFinder(base, reserved, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const bit = i % 2 === 0 ? 1 : 0;
    base[6][i] = bit;
    base[i][6] = bit;
    reserved[6][i] = true;
    reserved[i][6] = true;
  }

  // Alignment patterns
  if (spec.align.length > 0) {
    for (const r of spec.align) {
      for (const c of spec.align) {
        placeAlignment(base, reserved, r, c);
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i < 9; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }
  base[size - 8][8] = 1;
  reserved[size - 8][8] = true;

  // Place data bits in zig-zag columns
  const bitList = [];
  for (const byte of stream) {
    for (let b = 7; b >= 0; b -= 1) bitList.push((byte >> b) & 1);
  }

  let bitIdx = 0;
  let goingUp = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = goingUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!reserved[r][c]) {
          base[r][c] = bitIdx < bitList.length ? bitList[bitIdx++] : 0;
        }
      }
    }
    goingUp = !goingUp;
  }

  // Evaluate masks 0..7 and pick lowest penalty
  const maskFns = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  let bestGrid = null;
  let bestScore = Infinity;

  for (let m = 0; m < 8; m += 1) {
    const candidate = base.map((row) => new Uint8Array(row));
    const fn = maskFns[m];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!reserved[r][c] && fn(r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    placeFormatInfo(candidate, m);
    const sc = penaltyScore(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

/**
 * Render a QR code SVG string using crisp crisp-edges rects.
 */
export function renderQRToSVG(text, pxSize = 128) {
  const matrix = encodeQRMatrix(text);
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;
  let rects = '';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) {
        rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" />`;
      }
    }
  }
  return `
    <svg
      width="${pxSize}"
      height="${pxSize}"
      viewBox="0 0 ${total} ${total}"
      shape-rendering="crispEdges"
      role="img"
      aria-label="QR code encoding ${String(text).replace(/"/g, '&quot;')}"
      class="qr-svg"
    >
      <rect width="${total}" height="${total}" fill="#ffffff" />
      <g fill="#241c14">${rects}</g>
    </svg>
  `;
}

/**
 * Draw a QR code directly onto a 2D canvas context (used for PNG ID card download).
 */
export function drawQRToCanvas(ctx, text, x, y, pxSize) {
  const matrix = encodeQRMatrix(text);
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const cell = pxSize / total;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, pxSize, pxSize);
  ctx.fillStyle = '#241c14';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) {
        ctx.fillRect(
          Math.floor(x + (c + quiet) * cell),
          Math.floor(y + (r + quiet) * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }
  ctx.restore();
}
