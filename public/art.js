// Vector artwork: Indian landmark illustrations (64x64), UI icons (24x24) and the pawn.
// Everything is inline SVG so there are no image downloads and it stays crisp on any screen.

const T = (x, y, s, ch) =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-size="${s}" font-weight="800" fill="#fff" fill-opacity=".9" font-family="Fredoka,Arial,sans-serif">${ch}</text>`;

export const GLYPHS = {
  temple: '<path d="M32 5c9 7 14 17 14 29v4H18v-4C18 22 23 12 32 5z"/><path d="M13 38h38v6H13zM9 44h46v6H9zM5 50h54v7H5z" opacity=".6"/><path d="M32 5v-3" stroke="currentColor" stroke-width="2"/>',
  dome: '<path d="M17 38a15 15 0 0 1 30 0z"/><rect x="30.5" y="11" width="3" height="10" rx="1"/><rect x="12" y="38" width="40" height="18" opacity=".75"/><rect x="5" y="24" width="5" height="32" rx="1"/><rect x="54" y="24" width="5" height="32" rx="1"/><path d="M4 24a3.5 3.5 0 0 1 7 0zM53 24a3.5 3.5 0 0 1 7 0z"/><path fill-rule="evenodd" d="M26 56V46a6 6 0 0 1 12 0v10z" fill="#000" fill-opacity=".25"/>',
  gate: '<path fill-rule="evenodd" d="M10 58V20h44v38H44V38a12 12 0 0 0-24 0v20z"/><rect x="6" y="12" width="52" height="8" rx="1" opacity=".7"/><rect x="3" y="58" width="58" height="4" rx="1"/><rect x="28" y="6" width="8" height="6" rx="1" opacity=".6"/>',
  gateway: '<path fill-rule="evenodd" d="M5 58V28h14v-6h6v6h14v-6h6v6h14v30zM25 58V40a7 7 0 0 1 14 0v18zM9 58V45a3.5 3.5 0 0 1 7 0v13zM48 58V45a3.5 3.5 0 0 1 7 0v13z"/><path d="M19 22a3 3 0 0 1 6 0zM39 22a3 3 0 0 1 6 0zM25 28a7 7 0 0 1 14 0z" opacity=".65"/><rect x="3" y="58" width="58" height="4" rx="1" opacity=".8"/>',
  charminar: '<path fill-rule="evenodd" d="M16 58V30h32v28H38V47a6 6 0 0 0-12 0v11z"/><rect x="8" y="14" width="8" height="44" rx="1" opacity=".75"/><rect x="48" y="14" width="8" height="44" rx="1" opacity=".75"/><path d="M7 14a5 5 0 0 1 10 0zM47 14a5 5 0 0 1 10 0z"/><path d="M22 30a10 10 0 0 1 20 0z" opacity=".85"/><rect x="31" y="14" width="2" height="6"/>',
  hawa: '<path d="M6 58V46h8V36h8V26h8V12h4v14h8v10h8v10h8v12z"/><g fill="#000" fill-opacity=".28"><circle cx="14" cy="52" r="2"/><circle cx="22" cy="52" r="2"/><circle cx="30" cy="52" r="2"/><circle cx="38" cy="52" r="2"/><circle cx="46" cy="52" r="2"/><circle cx="52" cy="52" r="2"/><circle cx="20" cy="42" r="2"/><circle cx="28" cy="42" r="2"/><circle cx="36" cy="42" r="2"/><circle cx="44" cy="42" r="2"/><circle cx="26" cy="32" r="2"/><circle cx="38" cy="32" r="2"/><circle cx="32" cy="22" r="2"/></g>',
  palace: '<path d="M6 58V38h12v-8h4v8h20v-8h4v8h12v20z"/><path d="M20 38a12 12 0 0 1 24 0z" opacity=".75"/><rect x="31" y="14" width="2" height="12"/><path d="M28 16a4 4 0 0 1 8 0z"/><path d="M18 30a2.5 2.5 0 0 1 5 0zM41 30a2.5 2.5 0 0 1 5 0z"/><path fill-rule="evenodd" d="M27 58V48a5 5 0 0 1 10 0v10z" fill="#000" fill-opacity=".25"/>',
  fort: '<path fill-rule="evenodd" d="M4 58V26h7v-5h7v5h7v-5h14v5h7v-5h7v5h7v32zM26 58V46a6 6 0 0 1 12 0v12z"/><path d="M4 26h56" stroke="#000" stroke-opacity=".2" stroke-width="2"/><rect x="2" y="58" width="60" height="4" rx="1" opacity=".8"/>',
  gopuram: '<path d="M10 58h44v-7H10zM14 51h36v-7H14zM18 44h28v-7H18zM22 37h20v-7H22zM26 30h12v-7H26z"/><path d="M32 23l3-10h-6z" opacity=".8"/><rect x="31" y="6" width="2" height="8"/><g fill="#000" fill-opacity=".25"><rect x="29" y="52" width="6" height="6" rx="3"/><rect x="26" y="45" width="3" height="4"/><rect x="35" y="45" width="3" height="4"/></g>',
  arches: '<path fill-rule="evenodd" d="M4 58V20h56v38zM10 58V38a6 6 0 0 1 12 0v20zM26 58V38a6 6 0 0 1 12 0v20zM42 58V38a6 6 0 0 1 12 0v20z"/><rect x="2" y="12" width="60" height="8" rx="1" opacity=".7"/>',
  mountain: '<path d="M2 58L22 16l12 22 9-13 19 33z"/><path d="M22 16l-7 14 7-4 5 5z" fill="#fff" fill-opacity=".75"/><path d="M43 25l-5 8 5-3 4 4z" fill="#fff" fill-opacity=".6"/>',
  bridge: '<g fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"><path d="M4 46h56"/><path d="M14 46V16l14 30M50 46V16L36 46M28 46l4-30 4 30M14 16h36"/></g><path d="M2 52h60v4H2z" opacity=".5"/>',
  kite: '<path d="M32 3l16 19-16 27L16 22z"/><path d="M32 3v46M16 22h32" stroke="#fff" stroke-opacity=".55" stroke-width="2" fill="none"/><path d="M32 49c-5 4 5 6 0 10s5 4 3 6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
  diamond: '<path d="M17 12h30l13 15-28 31L4 27z"/><path d="M4 27h56M23 12l-6 15 15 31 15-31-6-15M32 12v15" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>',
  orange: '<circle cx="32" cy="37" r="22"/><path d="M32 15c0-7 5-11 13-11-1 8-6 11-13 11z" opacity=".75"/><ellipse cx="24" cy="30" rx="5" ry="8" fill="#fff" fill-opacity=".3" transform="rotate(30 24 30)"/>',
  boat: '<path d="M4 44h56l-8 14H12z"/><path d="M31 6v34H12z" opacity=".75"/><path d="M35 14l17 26H35z"/><path d="M2 60c8-3 12 3 20 0s12 3 20 0 12 3 20 0" fill="none" stroke="currentColor" stroke-width="2.5" opacity=".5"/>',
  chip: '<rect x="16" y="16" width="32" height="32" rx="5"/><path d="M24 7v9M32 7v9M40 7v9M24 48v9M32 48v9M40 48v9M7 24h9M7 32h9M7 40h9M48 24h9M48 32h9M48 40h9" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" fill="none"/><rect x="24" y="24" width="16" height="16" rx="3" fill="#fff" fill-opacity=".4"/>',
  modern: '<rect x="6" y="30" width="16" height="28" rx="1"/><rect x="25" y="10" width="16" height="48" rx="1" opacity=".8"/><rect x="44" y="22" width="14" height="36" rx="1"/><g fill="#fff" fill-opacity=".5"><rect x="10" y="35" width="3" height="3"/><rect x="15" y="35" width="3" height="3"/><rect x="10" y="43" width="3" height="3"/><rect x="15" y="43" width="3" height="3"/><rect x="29" y="16" width="3" height="3"/><rect x="34" y="16" width="3" height="3"/><rect x="29" y="25" width="3" height="3"/><rect x="34" y="25" width="3" height="3"/><rect x="29" y="34" width="3" height="3"/><rect x="34" y="34" width="3" height="3"/><rect x="48" y="28" width="3" height="3"/><rect x="48" y="36" width="3" height="3"/></g>',
  train: '<path d="M14 8h36a5 5 0 0 1 5 5v31H9V13a5 5 0 0 1 5-5z"/><rect x="14" y="14" width="14" height="13" rx="2" fill="#fff" fill-opacity=".65"/><rect x="36" y="14" width="14" height="13" rx="2" fill="#fff" fill-opacity=".65"/><rect x="9" y="34" width="46" height="4" fill="#000" fill-opacity=".25"/><circle cx="20" cy="48" r="4.5"/><circle cx="44" cy="48" r="4.5"/><path d="M12 58l7-8M52 58l-7-8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  bulb: '<path d="M32 4a17 17 0 0 0-9 31v7h18v-7A17 17 0 0 0 32 4z"/><rect x="23" y="46" width="18" height="5" rx="2.5" opacity=".7"/><rect x="26" y="53" width="12" height="5" rx="2.5" opacity=".7"/><path d="M27 20l5 8 5-8" stroke="#fff" stroke-opacity=".7" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
  drop: '<path d="M32 4C21 20 14 29 14 39a18 18 0 0 0 36 0C50 29 43 20 32 4z"/><path d="M23 40a9 9 0 0 0 9 9" stroke="#fff" stroke-opacity=".65" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  coin: `<circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="20" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2"/>${T(32, 43, 30, '₹')}`,
  question: `<circle cx="32" cy="32" r="26"/>${T(32, 45, 38, '?')}`,
  chest: '<path d="M6 28a26 15 0 0 1 52 0v28H6z"/><rect x="6" y="30" width="52" height="6" opacity=".45"/><rect x="26" y="28" width="12" height="14" rx="2.5" fill="#fff" fill-opacity=".85"/><circle cx="32" cy="35" r="2" fill="#000" fill-opacity=".5"/>',
  bars: '<rect x="6" y="8" width="52" height="7" rx="2"/><rect x="6" y="49" width="52" height="7" rx="2"/><path d="M15 15v34M25 15v34M39 15v34M49 15v34" stroke="currentColor" stroke-width="5" fill="none"/>',
  cuffs: '<g fill="none" stroke="currentColor" stroke-width="6"><circle cx="22" cy="40" r="14"/><circle cx="43" cy="24" r="14"/></g><path d="M31 31l5-3" stroke="currentColor" stroke-width="4"/>',
  cup: '<path d="M8 26h38v14a15 15 0 0 1-15 15h-8A15 15 0 0 1 8 40z"/><path d="M46 31h3a7 7 0 0 1 0 14h-6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M19 6c-5 5 4 8 0 14M28 6c-5 5 4 8 0 14M37 6c-5 5 4 8 0 14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".7"/><rect x="6" y="57" width="42" height="3" rx="1.5" opacity=".6"/>',
  arrow: '<path d="M4 23h32V8l24 24-24 24V41H4z"/>',
  tax: `<rect x="10" y="6" width="44" height="52" rx="5"/><path d="M18 18h28M18 27h28M18 36h16" stroke="#fff" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/>${T(44, 52, 20, '₹')}`,
};

// Which illustration each tile uses.
const BY_NAME = {
  Guwahati: 'temple', Patna: 'dome', Lucknow: 'arches', Chandigarh: 'modern', Dehradun: 'mountain', Jaipur: 'hawa',
  Udaipur: 'palace', Jodhpur: 'fort', Indore: 'palace', Bhopal: 'dome', Nagpur: 'orange', Ahmedabad: 'kite',
  Surat: 'diamond', Vadodara: 'palace', Pune: 'fort', Kolkata: 'bridge', Hyderabad: 'charminar', Kochi: 'boat',
  Chennai: 'gopuram', Bengaluru: 'chip', Delhi: 'gate', Mumbai: 'gateway',
};
const BY_TYPE = { start: 'arrow', jail: 'bars', parking: 'cup', gotojail: 'cuffs', chance: 'question', khazana: 'chest', rail: 'train', tax: 'tax' };

export function artFor(tile) {
  if (tile.type === 'utility') return tile.name.includes('Water') ? 'drop' : 'bulb';
  return BY_NAME[tile.name] || BY_TYPE[tile.type] || 'coin';
}

// Landmark name shown on the title deed ("Famous for…").
export const FAMOUS = {
  Guwahati: 'Kamakhya Temple', Patna: 'Golghar', Lucknow: 'Bara Imambara', Chandigarh: 'Le Corbusier city', Dehradun: 'Himalayan foothills',
  Jaipur: 'Hawa Mahal', Udaipur: 'City of Lakes', Jodhpur: 'Mehrangarh Fort', Indore: 'Rajwada Palace', Bhopal: 'Taj-ul-Masajid',
  Nagpur: 'Orange City', Ahmedabad: 'Kite Festival', Surat: 'Diamond City', Vadodara: 'Laxmi Vilas Palace', Pune: 'Shaniwar Wada',
  Kolkata: 'Howrah Bridge', Hyderabad: 'Charminar', Kochi: 'Backwaters', Chennai: 'Gopuram Temples', Bengaluru: 'Silicon Valley of India',
  Delhi: 'India Gate', Mumbai: 'Gateway of India',
};

export const glyph = (name, cls = '') =>
  `<svg class="glyph ${cls}" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true" focusable="false">${GLYPHS[name] || GLYPHS.coin}</svg>`;

const ICONS = {
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.3"/><circle cx="15.5" cy="15.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="15.5" cy="8.5" r="1.3"/><circle cx="8.5" cy="15.5" r="1.3"/>',
  swap: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
  gavel: '<path d="M14 4l6 6M9.5 8.5l6 6M13 5l-5 5 6 6 5-5M3 21l8-8"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19.5 6a8 8 0 0 1 0 12"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4"/><circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/>',
  crown: '<path d="M3 18L2 7l5 4 5-7 5 7 5-4-1 11z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  home: '<path d="M3 11l9-7 9 7v9H3zM9 20v-6h6v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M17 5a3.5 3.5 0 0 1 0 7M18 14c3 .5 4 3 4 6"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  jail: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3v2a4 4 0 0 0 4 4M17 6h4v2a4 4 0 0 1-4 4M12 14v4M8 21h8"/>',
  tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  hammer: '<path d="M14 4l6 6-3 3-6-6zM12 10l-8 8 2 2 8-8"/>',
};

export const icon = (name, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;

// Chess-style pawn used as the player token.
export const pawn = (cls = '') =>
  `<svg class="pawn ${cls}" viewBox="0 0 40 56" aria-hidden="true"><defs><radialGradient id="pg" cx="35%" cy="25%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs><ellipse cx="20" cy="52" rx="15" ry="3.5" fill="#000" fill-opacity=".35"/><path fill="currentColor" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" d="M20 3a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM14 20h12l-2.5 4h-7zM16.5 24h7l1.5 13c4 2 7 6 7.5 12H7.5C8 43 11 39 15 37z"/><path fill="url(#pg)" d="M20 3a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM16.5 24h7l1.5 13c4 2 7 6 7.5 12H7.5C8 43 11 39 15 37z"/></svg>`;

export function el(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}
