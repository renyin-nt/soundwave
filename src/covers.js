const PALETTES = {
  signal: { label: '信号橙黑', bg: '#111111', fg: '#f4efe5', accent: '#ff5a36', accent2: '#d8ff3e', glow: '#3b2b20' },
  acid: { label: '酸柠绿', bg: '#d8ff3e', fg: '#11120e', accent: '#ff5a36', accent2: '#f4efe5', glow: '#f2ffad' },
  cobalt: { label: '电光蓝', bg: '#2747f5', fg: '#f4efe5', accent: '#ff5a36', accent2: '#d8ff3e', glow: '#7089ff' },
  rose: { label: '荧光粉', bg: '#ff6888', fg: '#17120f', accent: '#f6edd9', accent2: '#ffd84a', glow: '#ffbfcd' },
  ochre: { label: '赭石黄', bg: '#e7b44d', fg: '#17130c', accent: '#c83a18', accent2: '#f4efe5', glow: '#ffe29a' },
  teal: { label: '深海青', bg: '#0b6460', fg: '#f4efe5', accent: '#ffd046', accent2: '#063b3a', glow: '#2aa69d' },
  violet: { label: '迷幻紫', bg: '#6647f5', fg: '#f4efe5', accent: '#ffb22e', accent2: '#171226', glow: '#a390ff' },
  mono: { label: '纸本白', bg: '#f0ebdf', fg: '#151515', accent: '#ff5a36', accent2: '#2c4ce0', glow: '#ffffff' },
};

export const ACCENT_KEYS = Object.keys(PALETTES);
export const ACCENT_OPTIONS = Object.entries(PALETTES).map(([key, value]) => ({
  key,
  label: value.label,
  bg: value.bg,
  fg: value.fg,
  accent: value.accent,
  accent2: value.accent2,
}));

export const COVER_VARIANT_COUNT = 8;

function escXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function clampVariant(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return 0;
  return ((n % COVER_VARIANT_COUNT) + COVER_VARIANT_COUNT) % COVER_VARIANT_COUNT;
}

function wrapTitle(rawTitle) {
  const chars = Array.from(String(rawTitle || '未命名专辑').replace(/\s+/g, ' ').trim());
  if (chars.length <= 5) return [chars.join('') || '未命名专辑'];
  const shown = chars.slice(0, 14);
  if (chars.length > 14) shown[shown.length - 1] = '…';
  const mid = Math.ceil(shown.length / 2);
  return [shown.slice(0, mid).join(''), shown.slice(mid).join('')];
}

function ticks(cx, cy, from, to, count, attrs) {
  let out = '';
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count;
    const x1 = cx + Math.cos(angle) * from;
    const y1 = cy + Math.sin(angle) * from;
    const x2 = cx + Math.cos(angle) * to;
    const y2 = cy + Math.sin(angle) * to;
    out += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" ${attrs}/>`;
  }
  return out;
}

function artVariant(variant, p) {
  switch (variant) {
    case 0: {
      return `
        <path d="M72 548 C 250 500 336 210 842 170" fill="none" stroke="${p.fg}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 19" opacity=".85"/>
        <circle cx="658" cy="354" r="246" fill="${p.accent}"/>
        <circle cx="658" cy="354" r="188" fill="${p.bg}" stroke="${p.fg}" stroke-width="4"/>
        <circle cx="658" cy="354" r="112" fill="${p.accent2}"/>
        <circle cx="658" cy="354" r="48" fill="${p.fg}"/>
        ${ticks(658, 354, 200, 226, 20, `stroke="${p.fg}" stroke-width="5" opacity=".72"`)}
        <g stroke="${p.fg}" stroke-width="3" opacity=".55">
          <line x1="64" y1="566" x2="936" y2="566"/>
          <line x1="64" y1="594" x2="936" y2="594"/>
          <line x1="64" y1="622" x2="936" y2="622"/>
        </g>
        <rect x="64" y="552" width="126" height="9" fill="${p.accent}"/>
        <rect x="834" y="150" width="42" height="42" fill="${p.accent2}" transform="rotate(18 855 171)"/>
      `;
    }
    case 1: {
      let petals = '';
      for (let i = 0; i < 6; i += 1) {
        petals += `<ellipse cx="648" cy="342" rx="76" ry="178" fill="${p.accent2}" stroke="${p.fg}" stroke-width="6" transform="rotate(${i * 60} 648 342)"/>`;
      }
      let petalsSmall = '';
      for (let i = 0; i < 5; i += 1) {
        petalsSmall += `<ellipse cx="228" cy="384" rx="34" ry="80" fill="${p.accent}" stroke="${p.fg}" stroke-width="4" transform="rotate(${i * 72} 228 384)"/>`;
      }
      return `
        <g transform="rotate(-14 500 360)">
          <rect x="-80" y="74" width="1160" height="570" fill="${p.accent}"/>
          <rect x="-80" y="176" width="1160" height="68" fill="${p.accent2}"/>
          <rect x="-80" y="414" width="1160" height="34" fill="${p.fg}"/>
          <rect x="-80" y="520" width="1160" height="68" fill="${p.accent2}"/>
        </g>
        ${petalsSmall}
        <circle cx="228" cy="384" r="36" fill="${p.fg}"/>
        <circle cx="228" cy="384" r="14" fill="${p.accent2}"/>
        ${petals}
        <circle cx="648" cy="342" r="96" fill="${p.fg}" stroke="${p.fg}" stroke-width="6"/>
        <circle cx="648" cy="342" r="38" fill="${p.accent2}"/>
        <circle cx="648" cy="342" r="13" fill="${p.fg}"/>
        <g fill="${p.fg}">
          <circle cx="860" cy="204" r="13"/><circle cx="890" cy="248" r="8"/><circle cx="108" cy="238" r="10"/>
        </g>
      `;
    }
    case 2: {
      return `
        <rect x="64" y="593" width="872" height="28" fill="${p.fg}"/>
        <path d="M94 593 L94 376 A242 242 0 0 1 578 376 L578 593 Z" fill="${p.fg}"/>
        <path d="M150 593 L150 382 A186 186 0 0 1 522 382 L522 593 Z" fill="${p.bg}"/>
        <circle cx="336" cy="410" r="108" fill="${p.accent}"/>
        <rect x="228" y="412" width="216" height="181" fill="${p.bg}"/>
        <rect x="258" y="438" width="156" height="16" fill="${p.fg}"/>
        <rect x="258" y="478" width="156" height="16" fill="${p.fg}"/>
        <rect x="258" y="518" width="156" height="16" fill="${p.fg}"/>
        <polygon points="620,593 742,126 838,593" fill="${p.accent}" stroke="${p.fg}" stroke-width="8" stroke-linejoin="round"/>
        <polygon points="770,593 864,270 930,593" fill="${p.accent2}" stroke="${p.fg}" stroke-width="8" stroke-linejoin="round"/>
        <g fill="${p.fg}">
          <circle cx="640" cy="212" r="11"/><circle cx="600" cy="264" r="7"/><circle cx="688" cy="172" r="7"/>
        </g>
        <rect x="64" y="144" width="54" height="54" fill="none" stroke="${p.fg}" stroke-width="6" transform="rotate(12 91 171)"/>
      `;
    }
    case 3: {
      return `
        <defs>
          <clipPath id="artbox"><rect x="64" y="130" width="872" height="508"/></clipPath>
          <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="${p.glow}"/>
            <stop offset=".64" stop-color="${p.bg}"/>
            <stop offset="1" stop-color="${p.accent2}"/>
          </linearGradient>
        </defs>
        <g clip-path="url(#artbox)">
          <rect x="64" y="130" width="872" height="508" fill="url(#mist)"/>
          <circle cx="736" cy="286" r="116" fill="${p.accent}"/>
          <ellipse cx="274" cy="266" rx="230" ry="62" fill="${p.fg}" opacity=".09"/>
          <ellipse cx="496" cy="332" rx="280" ry="48" fill="${p.fg}" opacity=".08"/>
          <path d="M64 474 C 190 390 306 430 438 402 C 580 372 706 398 936 442 L936 638 L64 638 Z" fill="${p.accent2}" opacity=".82"/>
          <path d="M64 530 C 220 484 364 512 498 494 C 660 472 802 506 936 480 L936 638 L64 638 Z" fill="${p.glow}" opacity=".28"/>
          <path d="M64 558 C 242 520 398 550 544 532 C 710 512 806 548 936 528 L936 638 L64 638 Z" fill="${p.accent2}" opacity=".88"/>
          <g stroke="${p.fg}" stroke-width="3" opacity=".34">
            <line x1="92" y1="598" x2="908" y2="598"/><line x1="92" y1="614" x2="730" y2="614"/>
          </g>
          <polygon points="222,222 258,197 394,197 350,222" fill="${p.fg}" opacity=".88"/>
          <polygon points="282,246 306,229 420,229 384,246" fill="${p.fg}" opacity=".38"/>
          <path d="M104 154 H 902" stroke="${p.fg}" stroke-width="2" opacity=".4"/>
          <g stroke="${p.fg}" stroke-width="3" opacity=".6" fill="none">
            <path d="M112 154 V 168 M 358 154 V 168 M 620 154 V 168 M 882 154 V 168"/>
          </g>
        </g>
      `;
    }
    case 4: {
      return `
        <defs>
          <clipPath id="artbox"><rect x="64" y="130" width="872" height="508"/></clipPath>
          <clipPath id="ball"><circle cx="648" cy="352" r="240"/></clipPath>
          <pattern id="check" width="64" height="64" patternUnits="userSpaceOnUse">
            <rect width="32" height="32" fill="${p.fg}"/>
            <rect x="32" y="32" width="32" height="32" fill="${p.fg}"/>
          </pattern>
        </defs>
        <g clip-path="url(#artbox)">
          <rect x="64" y="130" width="872" height="508" fill="${p.fg}"/>
          <polygon points="648,352 0,184 0,316" fill="${p.bg}" opacity=".44"/>
          <polygon points="648,352 1010,174 1010,300" fill="${p.accent}" opacity=".3"/>
          <polygon points="648,352 190,660 350,660" fill="${p.accent2}" opacity=".2"/>
          <circle cx="648" cy="352" r="240" fill="${p.accent}"/>
          <g clip-path="url(#ball)">
            <rect x="390" y="96" width="520" height="520" fill="url(#check)"/>
            <path d="M390 156 L800 96 L816 164 L406 224 Z" fill="#ffffff" opacity=".28"/>
            <path d="M776 256 L792 256 L620 610 L602 610 Z" fill="#ffffff" opacity=".24"/>
            <circle cx="568" cy="264" r="118" fill="#ffffff" opacity=".12"/>
          </g>
          <circle cx="648" cy="352" r="240" fill="none" stroke="${p.accent}" stroke-width="8"/>
          <rect x="64" y="606" width="872" height="32" fill="${p.accent2}"/>
          <g fill="${p.fg}">
            <rect x="112" y="214" width="32" height="32" transform="rotate(18 128 230)"/>
            <rect x="184" y="464" width="20" height="20" transform="rotate(28 194 474)"/>
          </g>
          <g fill="${p.accent2}">
            <circle cx="172" cy="324" r="12"/><circle cx="862" cy="470" r="15"/>
          </g>
        </g>
      `;
    }
    case 5: {
      return `
        <defs><clipPath id="artbox"><rect x="64" y="130" width="872" height="508"/></clipPath></defs>
        <g clip-path="url(#artbox)">
          <rect x="64" y="130" width="872" height="508" fill="${p.accent2}"/>
          <circle cx="704" cy="306" r="172" fill="${p.accent}"/>
          <polygon points="64,500 252,292 430,500" fill="${p.fg}"/>
          <polygon points="312,500 462,356 612,500" fill="${p.fg}" opacity=".86"/>
          <polygon points="252,292 304,346 276,390 222,354" fill="${p.accent2}" opacity=".23"/>
          <rect x="64" y="500" width="872" height="150" fill="${p.fg}"/>
          <path d="M690 500 L754 500 C 786 548 842 598 920 648 L500 648 C 588 592 652 542 690 500 Z" fill="${p.bg}"/>
          <path d="M722 508 C 732 548 696 604 692 648" fill="none" stroke="${p.fg}" stroke-width="7" stroke-linecap="round" stroke-dasharray="22 24"/>
          <line x1="64" y1="500" x2="936" y2="500" stroke="${p.fg}" stroke-width="4"/>
          <g stroke="${p.fg}" stroke-width="3" opacity=".3">
            <line x1="92" y1="530" x2="180" y2="530"/><line x1="92" y1="552" x2="220" y2="552"/>
          </g>
          <path d="M114 214 C 142 194 166 194 194 210" fill="none" stroke="${p.fg}" stroke-width="5" stroke-linecap="round"/>
          <path d="M136 243 C 154 230 170 230 188 241" fill="none" stroke="${p.fg}" stroke-width="5" stroke-linecap="round"/>
        </g>
      `;
    }
    case 6: {
      const heights = [44, 82, 140, 234, 176, 276, 356, 252, 318, 414, 292, 344, 230, 300, 182, 236, 148, 198, 118, 154, 84, 112, 56];
      const fills = [p.accent, p.fg, p.fg, p.accent2, p.fg, p.fg, p.accent, p.fg, p.fg, p.accent2, p.fg, p.fg, p.accent, p.fg, p.fg, p.accent2, p.fg, p.fg, p.accent, p.fg, p.fg, p.accent2, p.fg];
      let bars = '';
      heights.forEach((height, index) => {
        const x = 74 + index * 38;
        bars += `<rect x="${x}" y="${572 - height}" width="21" height="${height}" rx="10.5" fill="${fills[index]}"/>`;
      });
      return `
        <circle cx="500" cy="364" r="248" fill="none" stroke="${p.fg}" stroke-width="3" opacity=".24"/>
        <line x1="64" y1="588" x2="936" y2="588" stroke="${p.fg}" stroke-width="2" opacity=".44"/>
        ${bars}
        <g font-family="'Consolas','SFMono-Regular',monospace" font-size="18" fill="${p.fg}" opacity=".72">
          <text x="70" y="160">FM 96.7 — LIVE</text>
          <text x="930" y="622" text-anchor="end">ONE VOICE / ONE VOTE</text>
        </g>
        <path d="M70 202 H 174" stroke="${p.accent2}" stroke-width="5"/>
      `;
    }
    default: {
      return `
        <circle cx="670" cy="356" r="250" fill="${p.accent2}"/>
        <g clip-path="url(#ringclip)">
          <rect x="360" y="92" width="70" height="530" fill="${p.fg}" opacity=".16"/>
          <rect x="540" y="92" width="24" height="530" fill="${p.bg}" opacity=".25"/>
          <rect x="740" y="92" width="110" height="530" fill="${p.fg}" opacity=".12"/>
        </g>
        <defs><clipPath id="ringclip"><circle cx="670" cy="356" r="250"/></clipPath></defs>
        <circle cx="670" cy="356" r="250" fill="none" stroke="${p.fg}" stroke-width="5"/>
        <circle cx="670" cy="356" r="203" fill="${p.accent}"/>
        <circle cx="670" cy="356" r="166" fill="${p.bg}"/>
        <circle cx="670" cy="356" r="132" fill="${p.fg}"/>
        <circle cx="670" cy="356" r="98" fill="${p.accent}"/>
        <circle cx="670" cy="356" r="63" fill="${p.accent2}"/>
        <circle cx="670" cy="356" r="31" fill="${p.bg}"/>
        <circle cx="670" cy="356" r="11" fill="${p.fg}"/>
        <g stroke="${p.fg}" stroke-width="4" opacity=".42">
          <line x1="64" y1="168" x2="352" y2="168"/><line x1="64" y1="186" x2="260" y2="186"/>
          <line x1="64" y1="548" x2="352" y2="548"/><line x1="64" y1="566" x2="260" y2="566"/>
        </g>
        <rect x="64" y="600" width="872" height="8" fill="${p.fg}" opacity=".42"/>
      `;
    }
  }
}

export function normalizeAccent(value) {
  return Object.hasOwn(PALETTES, value) ? value : 'signal';
}

export function renderCover(options = {}) {
  const accent = normalizeAccent(options.accent);
  const p = PALETTES[accent];
  const variant = clampVariant(options.variant);
  const title = String(options.title || '未命名专辑').trim() || '未命名专辑';
  const artist = String(options.artist || '未知音乐人').trim() || '未知音乐人';
  const number = Math.max(1, Number.parseInt(options.number, 10) || (variant + 1));
  const lines = wrapTitle(title);
  const oneLine = lines.length === 1;
  const longest = Math.max(...lines.map((line) => Array.from(line).length), 1);
  const fontSize = oneLine ? Math.min(166, Math.floor(850 / longest)) : Math.min(132, Math.floor(842 / longest));
  const titleX = 64;
  const titleY = oneLine ? 916 : [778, 918];
  const titleMarkup = lines.map((line, index) => {
    const y = Array.isArray(titleY) ? titleY[index] : titleY;
    return `<text x="${titleX}" y="${y}" font-size="${fontSize}" font-weight="900" letter-spacing="-4" fill="${p.fg}">${escXml(line)}</text>`;
  }).join('');
  const artistDisplay = Array.from(artist).slice(0, 18).join('') + (Array.from(artist).length > 18 ? '…' : '');
  const art = artVariant(variant, p);
  const edition = String(options.edition || '2026').replace(/[^0-9A-Za-z.—-]/g, '').slice(0, 8) || '2026';
  const serial = String(number).padStart(2, '0');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000" role="img" aria-label="${escXml(artist)}《${escXml(title)}》专辑封面">
  <title>${escXml(artist)}《${escXml(title)}》</title>
  <rect width="1000" height="1000" fill="${p.bg}"/>
  <defs>
    <pattern id="grain" width="26" height="26" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.25" fill="${p.fg}" opacity=".22"/>
    </pattern>
  </defs>
  <rect width="1000" height="1000" fill="url(#grain)" opacity=".55"/>
  ${art}
  <g font-family="'Arial Black','Microsoft YaHei','Noto Sans SC','PingFang SC',sans-serif">
    <rect x="64" y="57" width="34" height="7" fill="${p.accent}"/>
    <text x="64" y="98" font-size="28" font-weight="800" letter-spacing="1.5" fill="${p.fg}">${escXml(artistDisplay)}</text>
    <text x="936" y="94" text-anchor="end" font-family="'Consolas','SFMono-Regular',monospace" font-size="18" letter-spacing="1.5" fill="${p.fg}" opacity=".8">SW—${escXml(edition)} / NO.${serial}</text>
    ${titleMarkup}
    <text x="936" y="964" text-anchor="end" font-family="'Consolas','SFMono-Regular',monospace" font-size="15" letter-spacing="2.2" fill="${p.fg}" opacity=".7">SOUNDWAVE · PUBLIC VOTE</text>
  </g>
  <rect x="28" y="28" width="944" height="944" fill="none" stroke="${p.fg}" stroke-opacity=".24" stroke-width="2"/>
</svg>`;
}
