// Gerador mínimo de QR Code (bytes, versões 1 a 5, correção L, um só bloco): basta para um endereço de LAN.
const DATA = [0, 19, 34, 55, 80, 108], ECC = [0, 7, 10, 15, 20, 26];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const g = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, EXP[i]); });
    gen = g;
  }
  const rem = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const k = rem[i]; if (k) gen.forEach((c, j) => { rem[i + j] ^= mul(c, k); }); }
  return rem.slice(data.length);
}

const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = [1, 2, 3, 4, 5].find((i) => bytes.length + 2 <= DATA[i]);
  if (!v) return null;
  const bits = [];
  const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, DATA[v] * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0; data.length < DATA[v]; p++) data.push(p % 2 ? 17 : 236);
  const all = [...data, ...ecc(data, ECC[v])];
  const n = 17 + v * 4;
  const m = Array.from({ length: n }, () => new Array(n).fill(0));
  const fix = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = x ? 1 : 0; fix[r][c] = true; } };
  const finder = (r, c) => { for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) { const e = Math.max(Math.abs(i - 3), Math.abs(j - 3)); set(r + i, c + j, e !== 2 && e < 4); } };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  if (v > 1) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) set(n - 7 + i, n - 7 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  const format = (mask) => {
    const d = (1 << 3) | mask; let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const f = ((d << 10) | r) ^ 0x5412, b = (i) => (f >> i) & 1;
    for (let i = 0; i < 6; i++) set(i, 8, b(i));
    set(7, 8, b(6)); set(8, 8, b(7)); set(8, 7, b(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, b(i));
    for (let i = 0; i < 8; i++) set(8, n - 1 - i, b(i));
    for (let i = 8; i < 15; i++) set(n - 15 + i, 8, b(i));
    set(n - 8, 8, 1);
  };
  format(0);
  let k = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      const c = right - j, up = ((right + 1) & 2) === 0, r = up ? n - 1 - i : i;
      if (!fix[r][c]) { m[r][c] = k < all.length * 8 ? (all[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++; }
    }
  }
  const flip = (q) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!fix[r][c] && MASKS[q](r, c)) m[r][c] ^= 1; };
  const penalty = () => {
    let p = 0, dark = 0;
    for (let a = 0; a < 2; a++) for (let r = 0; r < n; r++) {
      let run = 1; const at = (c) => (a ? m[c][r] : m[r][c]);
      for (let c = 1; c <= n; c++) { if (c < n && at(c) === at(c - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } }
      const line = Array.from({ length: n }, (_, c) => at(c)).join('');
      for (const pat of ['10111010000', '00001011101']) for (let i = line.indexOf(pat); i >= 0; i = line.indexOf(pat, i + 1)) p += 40;
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3; }
    return p + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
  };
  let best = 0, low = Infinity;
  for (let q = 0; q < 8; q++) { flip(q); format(q); const p = penalty(); if (p < low) { low = p; best = q; } flip(q); }
  flip(best); format(best);
  return m;
}

export function qrSvg(text) {
  const m = qrMatrix(text);
  if (!m) return '';
  let d = '';
  m.forEach((row, r) => row.forEach((x, c) => { if (x) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${m.length + 8} ${m.length + 8}" role="img" aria-label="Código QR do endereço" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#10201f" d="${d}"/></svg>`;
}
