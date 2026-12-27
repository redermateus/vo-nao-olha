// Desenhos próprios em SVG: retratos, ícones, letreiro e a vó.
const eye = (x, y, r = 3.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#17324d"/><circle cx="${x + 1}" cy="${y - 1.2}" r="${r * 0.32}" fill="#fff"/>`;
// nome, cor do peão, fundo, desenho
const AV = [
  ['Gata', '#d9480f', '#ffd9b0', `<path fill="#f0812b" d="M13 27 11 7l14 9h14l14-9-2 20c5 17-6 29-19 29S8 44 13 27z"/><path fill="#ffe9d2" d="M32 37c8 0 13 5 11 11-2 5-6 8-11 8s-9-3-11-8c-2-6 3-11 11-11z"/><path stroke="#b4530a" stroke-width="3" stroke-linecap="round" d="M32 16v8M25 18v5M39 18v5"/>${eye(23, 33)}${eye(41, 33)}<path fill="#17324d" d="m29 40h6l-3 4z"/><path stroke="#17324d" stroke-width="1.6" stroke-linecap="round" d="M20 45 9 43M20 48l-10 3M44 45l11-2M44 48l10 3"/>`],
  ['Cachorro', '#1c6fc4', '#cfe8fb', `<path fill="#fff" d="M32 11c14 0 21 10 20 24-1 13-9 21-20 21s-19-8-20-21c-1-14 6-24 20-24z"/><path fill="#7a4a24" d="M33 11c13 0 20 9 19 24-6 6-16 3-18-6z"/><path fill="#5d3517" d="M17 13C7 13 3 25 6 39c5 4 10-1 11-9zM47 13c10 0 14 12 11 26-5 4-10-1-11-9z"/>${eye(24, 31)}<circle cx="41" cy="31" r="3.400" fill="#fff"/><circle cx="41" cy="31" r="2.200" fill="#17324d"/><ellipse cx="32" cy="40" rx="6" ry="4.300" fill="#17324d"/><path fill="#e8637c" d="M28 47h8v5a4 4 0 0 1-8 0z"/>`],
  ['Galinha', '#c2255c', '#ffd6df', `<path fill="#e03131" d="M22 16c-3-9 6-11 8-5 1-8 11-7 9 1 7-4 11 4 4 8z"/><path fill="#fff" d="M32 14c12 0 18 9 18 22S43 57 32 57 14 49 14 36s6-22 18-22z"/><path fill="#f7a823" d="m32 33 9 6-9 7-9-7z"/><path fill="#d98508" d="m23 39 9 1 9-1-9 7z"/><path fill="#e03131" d="M32 46c6 0 6 9 0 9s-6-9 0-9z"/>${eye(23, 29)}${eye(41, 29)}`],
  ['Sapo', '#2b8a3e', '#d5f2c9', `<circle cx="18" cy="18" r="10" fill="#4fae4b"/><circle cx="46" cy="18" r="10" fill="#4fae4b"/><path fill="#4fae4b" d="M32 17c17 0 27 9 27 21S47 56 32 56 5 50 5 38s10-21 27-21z"/><path fill="#c9ec9f" d="M32 41c12 0 19 2 18 6s-9 9-18 9-17-5-18-9 6-6 18-6z"/><circle cx="18" cy="17" r="6.500" fill="#fff"/><circle cx="46" cy="17" r="6.500" fill="#fff"/>${eye(19, 18, 3.8)}${eye(45, 18, 3.8)}<path stroke="#17324d" stroke-width="2.600" stroke-linecap="round" fill="none" d="M15 37c10 7 24 7 34 0"/>`],
  ['Capivara', '#7a4a24', '#eddcc3', `<circle cx="16" cy="16" r="6" fill="#7d4b22"/><circle cx="48" cy="16" r="6" fill="#7d4b22"/><path fill="#a9703c" d="M32 11c15 0 20 8 20 20 0 6 1 9 1 13 0 9-9 13-21 13s-21-4-21-13c0-4 1-7 1-13 0-12 5-20 20-20z"/><path fill="#8a5628" d="M32 36c12 0 17 4 17 11s-7 10-17 10-17-3-17-10 5-11 17-11z"/><path stroke="#17324d" stroke-width="2.600" stroke-linecap="round" fill="none" d="M18 28h8M38 28h8M32 47v4M27 53c3 1 7 1 10 0"/><ellipse cx="26" cy="43" rx="2.600" ry="2" fill="#17324d"/><ellipse cx="38" cy="43" rx="2.600" ry="2" fill="#17324d"/><circle cx="32" cy="9" r="6" fill="#f7a823"/><path fill="#2b8a3e" d="M32 4c2-4 7-3 7-3s-1 5-7 3z"/>`],
  ['Tucano', '#9a6b00', '#fff0b3', `<path fill="#1f2f3d" d="M24 8c13 0 19 9 19 22S37 58 23 58 6 46 6 31 12 8 24 8z"/><path fill="#fff" d="M24 21c9 0 13 6 12 15s-6 13-13 13-12-5-12-14 5-14 13-14z"/><path fill="#f28c1c" d="M30 25c14-7 29-3 31 11 1 6-2 10-4 11-3-7-13-8-27-7z"/><path fill="#c9350f" d="M53 28c5 2 8 5 8 10 0 5-2 8-4 9-1-3-3-5-6-6z"/><circle cx="23" cy="29" r="7" fill="#4aa3df"/>${eye(23, 29, 4)}`],
  ['Tartaruga', '#0b7285', '#c5eeea', `<path fill="#c98a3a" d="M32 24c17 0 27 11 27 25v8H5v-8c0-14 10-25 27-25z"/><path stroke="#8f5a1a" stroke-width="2.600" fill="none" d="M14 57c0-13 6-20 18-20s18 7 18 20M32 25v12M12 35l8 7M52 35l-8 7"/><path fill="#7cc48a" d="M32 9c12 0 17 7 17 17S42 45 32 45s-17-9-17-19S20 9 32 9z"/>${eye(25, 25)}${eye(39, 25)}<path stroke="#17324d" stroke-width="2.400" stroke-linecap="round" fill="none" d="M26 35c4 3 8 3 12 0"/><circle cx="25" cy="25" r="7" fill="none" stroke="#17324d" stroke-width="2"/><circle cx="39" cy="25" r="7" fill="none" stroke="#17324d" stroke-width="2"/>`],
  ['Coruja', '#54606c', '#dfe5ea', `<path fill="#8c97a3" d="M12 8c7 1 12 4 20 4s13-3 20-4c-1 7 3 13 3 25 0 15-9 24-23 24S9 48 9 33C9 21 13 15 12 8z"/><circle cx="21" cy="28" r="12" fill="#fff"/><circle cx="43" cy="28" r="12" fill="#fff"/><circle cx="21" cy="28" r="7.500" fill="#ffc93c"/><circle cx="43" cy="28" r="7.500" fill="#ffc93c"/>${eye(21, 28, 4.6)}${eye(43, 28, 4.6)}<path fill="#e8590c" d="m32 33 5 5-5 8-5-8z"/><path stroke="#5d6873" stroke-width="2.600" stroke-linecap="round" fill="none" d="M22 49l3 3 3-3M36 49l3 3 3-3"/>`],
];
export const AVATAR_NAMES = AV.map((a) => a[0]);
const S = 'fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"';
const I = {
  pessoa: '<circle cx="12" cy="7.500" r="4.500" fill="currentColor"/><path fill="currentColor" d="M3 22c0-6 4-9 9-9s9 3 9 9z"/>',
  lugar: '<path fill="currentColor" fill-rule="evenodd" d="M12 1.500c5 0 8 3.700 8 8 0 5.500-5 9.500-8 13-3-3.500-8-7.500-8-13 0-4.300 3-8 8-8zm0 4.800a3.400 3.400 0 1 0 0 6.800 3.400 3.400 0 0 0 0-6.800z"/>',
  coisa: '<path fill="currentColor" d="M12 1.500 21.500 6 12 10.500 2.500 6zM2 8l9 4.300V22.500L2 18zM22 8l-9 4.300V22.500L22 18z"/>',
  tela: '<path fill="currentColor" fill-rule="evenodd" d="M7.600 1.600 12 5l4.400-3.400 1.200 1.600L15.300 5H22v14H2V5h6.700L6.400 3.200zM4.500 7.500v9h15v-9zM10 9l5 3-5 3zM6 20h3v2H6zm9 0h3v2h-3z"/>',
  close: `<path ${S} d="M5 5l14 14M19 5 5 19"/>`, menu: `<path ${S} d="M4 6h16M4 12h16M4 18h16"/>`,
  sound: `<path fill="currentColor" d="M3 9h4l6-5v16l-6-5H3z"/><path ${S} d="M16.500 8.500c2 2 2 5 0 7M19 5.500c4 4 4 9 0 13"/>`, mute: `<path fill="currentColor" d="M3 9h4l6-5v16l-6-5H3z"/><path ${S} d="m16.500 9.500 5 5M21.500 9.500l-5 5"/>`,
  help: `<path ${S} d="M8.500 8.500C8.500 3 16 3.500 15.500 8.500c-.3 3-3.500 3-3.500 6"/><circle cx="12" cy="19.500" r="1.700" fill="currentColor"/>`,
  copy: `<path ${S} d="M8 8h12v13H8zM16 8V3H4v13h4"/>`, lock: `<path fill="currentColor" d="M4 10h16v12H4z"/><path ${S} d="M7.500 10V7a4.500 4.500 0 0 1 9 0v3"/>`,
  exit: `<path ${S} d="M13 4H5v16h8M10 12h11M17 8l4 4-4 4"/>`, crown: '<path fill="currentColor" d="M2 7l5 4 5-8 5 8 5-4-2 13H4z"/>',
  smile: `<circle cx="12" cy="12" r="9.500" ${S}/><path ${S} d="M8 14c2 3 6 3 8 0M9 9v.1M15 9v.1"/>`,
  eye: `<path ${S} d="M1.500 12C6 4 18 4 22.500 12 18 20 6 20 1.500 12z"/><circle cx="12" cy="12" r="3.600" fill="currentColor"/>`,
  eyeoff: `<path ${S} d="M1.500 10c5 7 16 7 21 0M5 14l-2 3M12 16v3.500M19 14l2 3"/>`,
  flag: `<path ${S} d="M5 22V3"/><path fill="currentColor" d="M6 3h14l-4 5 4 5H6z"/>`, check: `<path ${S} stroke-width="3.400" d="m4 13 5 6L20 5"/>`,
  list: `<path ${S} d="M9 6h12M9 12h12M9 18h12M4 6h.1M4 12h.1M4 18h.1"/>`, plus: `<path ${S} stroke-width="3" d="M12 4v16M4 12h16"/>`,
  swap: `<path ${S} d="M4 9h15l-4-5M20 15H5l4 5"/>`, nophone: `<path ${S} d="M7 2h10v20H7zM3 4l18 17"/>`,
  book: `<path ${S} d="M12 6C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2zm0 0v15"/>`,
  perde: `<circle cx="12" cy="12" r="9.500" ${S}/><path ${S} d="m5.500 5.500 13 13"/>`,
  livre: '<path fill="currentColor" d="M2 6h20v4a2.500 2.500 0 0 0 0 5v4H2v-4a2.500 2.500 0 0 0 0-5z"/>',
  avanca: `<path ${S} stroke-width="3" d="m4 5 7 7-7 7M13 5l7 7-7 7"/>`, volta: `<path ${S} stroke-width="3" d="m20 5-7 7 7 7M11 5l-7 7 7 7"/>`,
  empurra: `<path ${S} stroke-width="2.600" d="M2 12h11M9 7l5 5-5 5"/><path fill="currentColor" d="M17 3h5v18h-5z"/>`,
  truque: '<path fill="currentColor" d="M12 1.500l2.900 7.600L22.500 12l-7.600 2.900L12 22.500l-2.900-7.600L1.500 12l7.600-2.900z"/>',
  raio: '<path fill="currentColor" d="M14 1 3.500 14H11l-1.500 9L20.500 9.500H13z"/>',
  dupla: `<path fill="currentColor" d="M2 4h9v16H2z"/><path ${S} d="M14.500 5H21v14h-6.500z"/>`,
  chance: `<path ${S} stroke-width="2.600" d="M4 12a8 8 0 1 0 3-6.200M7 1.500V6h4.500"/>`,
  letra: `<path ${S} stroke-width="3" d="M4 21 12 3l8 18M7.500 14.500h9"/>`,
  boca: `<circle cx="12" cy="12" r="9.500" ${S}/><path ${S} d="M7.500 15.500h9M8.500 9v.1M15.500 9v.1M9.500 14v3M12 14v3M14.500 14v3"/>`,
  dobro: `<path ${S} stroke-width="2.600" d="m2.500 9 7 9M9.500 9l-7 9M13.500 9.500c0-5 8-5 8 0 0 3.500-8 5-8 8.500h8"/>`,
};
Object.assign(I, {
  pen: `<path ${S} stroke-width="2.600" d="m4 20 1-5L16 4l4 4L9 19z"/>`, heart: '<path fill="currentColor" d="M12 21C5 15 2 12 2 8c0-6 7.500-7 10-2 2.500-5 10-4 10 2 0 4-3 7-10 13z"/>',
  star: '<path fill="currentColor" d="m12 2 3 7 7.500.6-5.700 5 1.700 7.400L12 18l-6.500 4 1.700-7.400-5.700-5L9 9z"/>', wild: `<path ${S} stroke-width="2.600" d="M4 20c3-12 6-16 9-16s2 8-1 9 5-2 8-2"/>`,
  hand: `<path ${S} d="M4 8h9v13H4zM8 5h9v13M12 2h8v13"/>`,
});
export function installSprite() {
  const d = document.createElement('div'); d.hidden = true;
  d.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${AV.map((a, i) => `<symbol id="v-${i}" viewBox="0 0 64 64">${a[3]}</symbol>`).join('')}${Object.entries(I).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('')}</svg>`;
  document.body.prepend(d);
}
export const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const at = (i) => AV[i] || AV[0];
export const color = (i) => at(i)[1];
export const avatar = (i, cls = '') => `<span class="ava ${cls}" style="--c:${at(i)[1]};--b:${at(i)[2]}"><svg viewBox="0 0 64 64" aria-hidden="true"><use href="#v-${AV[i] ? i : 0}"/></svg></span>`;
/** A vó. eyes: 'cover' (mãos nos olhos), 'peek' (espiando), 'shock' (viu tudo). */
export const vo = (eyes = 'cover', cls = '') => {
  const hand = (x, y, f) => `<g transform="translate(${x} ${y}) scale(${f} 1)"><path fill="#f0b48c" stroke="#8a4b2a" stroke-width="2" stroke-linejoin="round" d="M-15 14c-3-9-1-18 2-22 2-3 6-2 6 2v-4c1-4 7-4 7 0v3c1-4 7-3 7 1v3c2-3 6-2 6 2 1 9-1 16-6 21z"/><path fill="#7b3fa0" d="M-15 14h22l6 26h-30z"/></g>`;
  const open = eyes === 'shock';
  return `<svg class="vo ${cls} ${eyes}" viewBox="0 0 160 150" aria-hidden="true"><circle cx="80" cy="17" r="16" fill="#dfe3ea"/><path fill="#dfe3ea" d="M80 18c36 0 48 24 46 50s-10 34-46 34-44-8-46-34 10-50 46-50z"/><path fill="#7b3fa0" d="M20 150c2-30 24-42 60-42s58 12 60 42z"/><path fill="#fff" d="M54 112c8 12 44 12 52 0l-6 18c-8-6-32-6-40 0z"/><path fill="#f6c49d" d="M80 34c26 0 36 16 36 38S102 118 80 118 44 94 44 72s10-38 36-38z"/><path fill="#dfe3ea" d="M42 62c2-26 18-32 38-32s36 6 38 32c-10-14-24-20-38-20s-28 6-38 20z"/><circle cx="58" cy="90" r="7" fill="#ef8f7a"/><circle cx="102" cy="90" r="7" fill="#ef8f7a"/>${open ? '<ellipse cx="80" cy="101" rx="9" ry="11" fill="#7a1f1f"/><path fill="#ef8f7a" d="M73 106c4-4 10-4 14 0-3 6-11 6-14 0z"/>' : '<path d="M68 99c7 6 17 6 24 0" fill="none" stroke="#7a1f1f" stroke-width="3.500" stroke-linecap="round"/>'}<circle cx="63" cy="74" r="15" fill="#fff" stroke="#17324d" stroke-width="4"/><circle cx="97" cy="74" r="15" fill="#fff" stroke="#17324d" stroke-width="4"/><path d="M78 72h4M48 70l-6-4M112 70l6-4" stroke="#17324d" stroke-width="4"/><circle cx="${open ? 63 : 66}" cy="74" r="${open ? 4 : 6}" fill="#17324d"/><circle cx="${open ? 97 : 94}" cy="74" r="${open ? 4 : 6}" fill="#17324d"/>${open ? hand(30, 104, 1) + hand(130, 104, -1) : hand(56, 78, 1) + (eyes === 'peek' ? hand(118, 104, -1) : hand(104, 78, -1))}</svg>`;
};
export const logo = () => `<div class="logo">${vo('peek')}<h1><span>Vó,</span><span>Não Olha!</span></h1></div>`;
