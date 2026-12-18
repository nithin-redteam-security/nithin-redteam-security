import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));

let fetched = null;
try {
  fetched = JSON.parse(await readFile(path.join(here, 'data', 'github.json'), 'utf8'));
} catch { /* sample data */ }
const sample = !fetched;

// ---------- sample data (labelled on cards, never presented as real) ----------
function sampleDays() {
  const rand = rng('sample-contributions');
  const days = [];
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - 370 * 86400000);
  for (let i = 0; i < 371; i += 1) {
    const d = new Date(start.getTime() + i * 86400000);
    const wave = Math.sin(i / 23) * 0.5 + 0.5;
    const count = rand() < 0.42 + wave * 0.3 ? Math.floor(rand() * 9) : 0;
    days.push({ date: d.toISOString().slice(0, 10), contributionCount: count });
  }
  return days;
}
function streaks(days) {
  let longest = { length: 0, start: null, end: null };
  let run = { length: 0, start: null };
  for (const d of days) {
    if (d.contributionCount > 0) {
      if (!run.length) run.start = d.date;
      run.length += 1;
      if (run.length > longest.length) longest = { length: run.length, start: run.start, end: d.date };
    } else run = { length: 0, start: null };
  }
  let current = { length: 0, start: null, end: null };
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (i === days.length - 1 && days[i].contributionCount === 0) continue;
    if (days[i].contributionCount > 0) {
      current.length += 1; current.start = days[i].date; current.end ??= days[i].date;
    } else break;
  }
  return { current, longest };
}
const sDays = sampleDays();
const sStreak = streaks(sDays);
const data = fetched || {
  stats: { commits: 128, pullRequests: 12, issues: 8, stars: 24, repos: 6 },
  languages: [
    { name: 'HTML', percent: 52 }, { name: 'JavaScript', percent: 33 }, { name: 'CSS', percent: 15 },
  ],
  contributions: {
    total: sDays.reduce((a, d) => a + d.contributionCount, 0),
    days: sDays, currentStreak: sStreak.current, longestStreak: sStreak.longest,
  },
};

// ---------- helpers ----------
function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5; let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const shortHash = (s) => {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (const c of s) {
    const ch = c.charCodeAt(0);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 7);
};
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
function sevenShades(pal, mode) {
  // empty -> full in 7 steps; dark mode flips so the face still reads
  const stops = mode === 'light'
    ? [pal.squares[0], pal.squares[1], pal.squares[2], pal.squares[3], pal.squares[4]]
    : [pal.squares[0], pal.squares[1], pal.squares[2], pal.squares[3], pal.squares[3]];
  return Array.from({ length: 7 }, (_, i) => {
    const t = (i / 6) * (stops.length - 1);
    const lo = Math.floor(t); const hi = Math.min(stops.length - 1, lo + 1);
    return mix(stops[lo], stops[hi], t - lo);
  });
}

const fontBuffer = await readFile(path.join(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'));
const fontBoldBuffer = await readFile(path.join(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'));

async function svgWrap(w, h, mode, body, duration = 12) {
  const pal = config.colors[mode];
  const text = [...body.matchAll(/>([^<]+)</g)].map((m) => m[1]).join('') + '0123456789.,:;@#%+-/()[]<>_ ';
  const chars = [...new Set(text)].join('');
  const [regular, bold] = await Promise.all([
    subsetFont(fontBuffer, chars, { targetFormat: 'woff2' }),
    subsetFont(fontBoldBuffer, chars, { targetFormat: 'woff2' }),
  ]);
  const css = `
@font-face{font-family:'JetBrains Mono';font-weight:400;src:url(data:font/woff2;base64,${regular.toString('base64')}) format('woff2')}
@font-face{font-family:'JetBrains Mono';font-weight:700;src:url(data:font/woff2;base64,${bold.toString('base64')}) format('woff2')}
text{font-family:'JetBrains Mono',ui-monospace,monospace;fill:${pal.text}}
.sec{fill:${pal.secondary}} .acc{fill:${pal.squares[3]}} .b{font-weight:700}
.p,.f,.flip{transform-box:fill-box;transform-origin:center}
.p{animation:pop ${duration}s ease-in-out infinite;animation-delay:var(--d,0s)}
.f{animation:fade ${duration}s ease-in-out infinite;animation-delay:var(--d,0s)}
.flip{animation:flip ${duration}s ease-in-out infinite;animation-delay:var(--d,0s)}
@keyframes pop{0%{opacity:0;transform:scale(.15)}7%{opacity:1;transform:scale(1)}88%{opacity:1;transform:scale(1)}96%,100%{opacity:0;transform:scale(.6)}}
@keyframes fade{0%{opacity:0;transform:translateY(10px)}8%{opacity:1;transform:translateY(0)}88%{opacity:1}96%,100%{opacity:0}}
@keyframes flip{0%{opacity:0;transform:rotateY(90deg) scale(.8)}9%{opacity:1;transform:rotateY(0) scale(1)}88%{opacity:1}96%,100%{opacity:0;transform:rotateY(-70deg)}}
.sweep{animation:sweep ${duration}s ease-in-out infinite}
@keyframes sweep{0%,18%{transform:translateX(-260px);opacity:0}30%{opacity:.55}55%,100%{transform:translateX(760px);opacity:0}}
.draw{transform-box:fill-box;transform-origin:top;animation:draw ${duration}s ease-in-out infinite}
@keyframes draw{0%{transform:scaleY(0)}22%{transform:scaleY(1)}88%{opacity:1}96%,100%{opacity:0}}
.pulse{animation:pulse ${duration}s ease-in-out infinite;animation-delay:var(--d,0s)}
@keyframes pulse{0%,10%{opacity:.35}18%,88%{opacity:1}96%,100%{opacity:.35}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img"><style>${css}</style><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${pal.card}" stroke="${pal.border}" stroke-width="2"/>${body}</svg>\n`;
}
const sampleLabel = (pal, x, y) => (sample ? `<text x="${x}" y="${y}" font-size="15" text-anchor="end" class="sec">Sample data</text>` : '');
const title = (pal, text, x = 44, y = 52) => `<text x="${x}" y="${y}" font-size="27" class="b"><tspan class="acc">&gt;_</tspan> ${esc(text)}</text>`;

const ICONS = {
  'Kali Linux': 'siKalilinux', Linux: 'siLinux', Recon: 'siTarget', VAPT: 'siBugcrowd',
  'Ethical Hacking': 'siHackthebox', 'Network Security': 'siWireshark', 'Cisco Packet Tracer': 'siCisco',
  HTML: 'siHtml5', CSS: 'siCss', JavaScript: 'siJavascript', GitHub: 'siGithub', 'Node.js': 'siNodedotjs',
  instagram: 'siInstagram', github: 'siGithub', mail: 'siGmail',
};
function icon(name, x, y, size, pal) {
  const key = ICONS[name];
  const iconData = key ? simpleIcons[key] : null;
  if (!iconData) {
    // simple line icon fallback (e.g. LinkedIn, removed from simple-icons)
    const label = name === 'linkedin' ? 'in' : name.slice(0, 2);
    return `<g class="f"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="9" fill="none" stroke="${pal.squares[3]}" stroke-width="3"/><text x="${x + size / 2}" y="${y + size / 2 + size * 0.18}" font-size="${size * 0.42}" text-anchor="middle" class="b acc">${esc(label)}</text></g>`;
  }
  const s = size / 24;
  return `<path d="${iconData.path}" transform="translate(${x} ${y}) scale(${s})" fill="${pal.squares[3]}"/>`;
}

// ---------- header ----------
const PIXEL = {
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};
async function photoGrid(mode) {
  const pal = config.colors[mode];
  const shades = sevenShades(pal, mode);
  let raw;
  try {
    raw = await sharp(path.join(here, 'avatar.jpg'))
      .resize(40, 40, { fit: 'cover', position: 'attention' })
      .grayscale().raw().toBuffer();
  } catch {
    raw = Buffer.alloc(1600, 128);
  }
  let out = '';
  const cell = 9; const ox = 42; const oy = 30;
  for (let y = 0; y < 40; y += 1) {
    for (let x = 0; x < 40; x += 1) {
      const lum = raw[y * 40 + x] / 255;
      // light: dark pixels -> strong red, plain light bg -> empty. dark: flipped.
      let strength = mode === 'light' ? 1 - lum : lum;
      strength = mode === 'light'
        ? Math.max(0, Math.min(1, (strength - 0.05) / 0.85))
        : Math.pow(Math.max(0, Math.min(1, (strength - 0.18) / 0.72)), 1.2);
      const idx = Math.max(0, Math.min(6, Math.round(strength * 6)));
      const delay = ((x + y) / 80 * 0.9).toFixed(2);
      out += `<rect class="p" style="--d:${delay}s" x="${ox + x * cell}" y="${oy + y * cell}" width="7.4" height="7.4" rx="2" fill="${shades[idx]}"/>`;
    }
  }
  return out;
}
async function headerCard(mode) {
  const pal = config.colors[mode];
  const rand = rng(`header-${mode}`);
  let bg = '';
  const bx = 452; const by = 58; const cell = 17;
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 46; c += 1) {
      const level = Math.floor(rand() * 3);
      bg += `<rect x="${bx + c * cell}" y="${by + r * cell}" width="13" height="13" rx="3" fill="${pal.squares[level]}" opacity="0.55"/>`;
    }
  }
  let name = '';
  const word = config.shortName.toUpperCase();
  const unit = 17; const nx = 470; const ny = 76;
  [...word].forEach((letter, li) => {
    const glyph = PIXEL[letter] || PIXEL[' '];
    glyph.forEach((row, r) => {
      [...row].forEach((bit, c) => {
        if (bit === '1') {
          const gx = li * 6 + c;
          name += `<rect class="p" style="--d:${(0.25 + gx * 0.035).toFixed(2)}s" x="${nx + gx * unit}" y="${ny + r * unit}" width="14" height="14" rx="3.5" fill="${pal.squares[3]}"/>`;
        }
      });
    });
  });
  const body = `${await photoGrid(mode)}${bg}${name}
  <defs><linearGradient id="sweepG" x1="0" x2="1"><stop offset="0" stop-color="${pal.squares[4]}" stop-opacity="0"/><stop offset=".5" stop-color="${pal.squares[4]}" stop-opacity=".8"/><stop offset="1" stop-color="${pal.squares[4]}" stop-opacity="0"/></linearGradient>
  <clipPath id="nameClip"><rect x="${bx}" y="${by}" width="782" height="153"/></clipPath></defs>
  <g clip-path="url(#nameClip)"><rect class="sweep" opacity="0" x="${bx}" y="${by}" width="180" height="153" fill="url(#sweepG)"/></g>
  <text class="f b" style="--d:.7s" x="470" y="262" font-size="30">Red Team specialist</text>
  <text class="f b" style="--d:.78s" x="470" y="300" font-size="30">deep active recon + VAPT</text>
  <text class="f sec" style="--d:.85s" x="470" y="340" font-size="23">${esc(config.location)}  ·  @${esc(config.username)}</text>
  <text class="f acc" style="--d:1s" x="470" y="378" font-size="20">Think like an attacker. Defend like an owner.</text>
  ${sampleLabel(pal, 1236, 40)}`;
  return svgWrap(1280, 420, mode, body, 13);
}

// ---------- about ----------
function aboutCard(mode) {
  const pal = config.colors[mode];
  let rows = '';
  config.about.forEach((item, i) => {
    const y = 118 + i * 46;
    const head = i === 0 ? ' <tspan class="acc">(HEAD -&gt; main)</tspan>' : '';
    rows += `<circle class="p" style="--d:${(0.2 + i * 0.25).toFixed(2)}s" cx="74" cy="${y - 8}" r="9" fill="${pal.squares[3]}"/>
    <text class="f" style="--d:${(0.25 + i * 0.25).toFixed(2)}s" x="104" y="${y}" font-size="23"><tspan class="acc">${shortHash(item.message)}</tspan>  ${esc(item.message)}${head}</text>
    <text class="f sec" style="--d:${(0.3 + i * 0.25).toFixed(2)}s" x="1236" y="${y}" font-size="20" text-anchor="end">${esc(item.when)}</text>`;
  });
  const body = `${title(pal, 'git log --graph --oneline')}
  <rect class="draw" x="71" y="104" width="6" height="150" rx="3" fill="${pal.squares[2]}"/>${rows}`;
  return svgWrap(1280, 310, mode, body, 12);
}

// ---------- stack ----------
function stackCard(mode) {
  const pal = config.colors[mode];
  let tiles = '';
  config.stack.slice(0, 16).forEach((tool, i) => {
    const col = i % 8; const row = Math.floor(i / 8);
    const x = 24 + col * 156; const y = 76 + row * 138;
    const label = tool.length > 13 ? tool.replace('Cisco Packet Tracer', 'Cisco PT').replace('Network Security', 'Net Security').replace('Ethical Hacking', 'Ethical Hack') : tool;
    tiles += `<g class="flip" style="--d:${(i * 0.12).toFixed(2)}s">
      <rect x="${x}" y="${y}" width="140" height="120" rx="14" fill="${pal.squares[0]}" stroke="${pal.border}" stroke-width="2"/>
      ${icon(tool, x + 48, y + 18, 44, pal)}
      <text x="${x + 70}" y="${y + 96}" font-size="17" text-anchor="middle">${esc(label)}</text></g>`;
  });
  return svgWrap(1280, 372, mode, `${title(pal, 'stack / arsenal')}${tiles}`, 12);
}

// ---------- stats ----------
function statsCard(mode) {
  const pal = config.colors[mode];
  const items = [
    ['Commits', data.stats.commits], ['PRs', data.stats.pullRequests], ['Issues', data.stats.issues],
    ['Stars', data.stats.stars], ['Repos', data.stats.repos],
  ];
  const max = Math.max(...items.map((i) => i[1]), 1);
  let cols = '';
  items.forEach(([label, value], i) => {
    const cx = 78 + i * 118;
    const blocks = Math.max(1, Math.round(1 + (Math.log10(value + 1) / Math.log10(max + 1)) * 7));
    for (let b = 0; b < blocks; b += 1) {
      const y = 272 - b * 22;
      cols += `<rect class="p" style="--d:${(i * 0.15 + b * 0.07).toFixed(2)}s" x="${cx - 30}" y="${y}" width="60" height="17" rx="4" fill="${pal.squares[Math.min(4, 1 + Math.floor(b / 3))]}"/>`;
    }
    cols += `<text class="f b" style="--d:${(0.4 + i * 0.15).toFixed(2)}s" x="${cx}" y="${258 - blocks * 22}" font-size="27" text-anchor="middle">${value}</text>
    <text class="f sec" style="--d:.5s" x="${cx}" y="318" font-size="19" text-anchor="middle">${label}</text>`;
  });
  return svgWrap(630, 344, mode, `${title(pal, 'stats', 36, 50)}${sampleLabel(pal, 594, 42)}${cols}`, 11);
}

// ---------- languages ----------
function languagesCard(mode) {
  const pal = config.colors[mode];
  const langs = data.languages.slice(0, 6);
  const shades = [pal.squares[4], pal.squares[3], pal.squares[2], pal.squares[1], pal.secondary, pal.squares[0]];
  const counts = langs.map((l) => Math.round(l.percent));
  counts[0] += 100 - counts.reduce((a, b) => a + b, 0);
  let cells = ''; let idx = 0;
  langs.forEach((lang, li) => {
    for (let k = 0; k < counts[li]; k += 1) {
      const col = idx % 10; const row = Math.floor(idx / 10);
      cells += `<rect class="p" style="--d:${(idx * 0.012).toFixed(2)}s" x="${44 + col * 27}" y="${78 + row * 24}" width="22" height="19" rx="4" fill="${shades[li % shades.length]}"/>`;
      idx += 1;
    }
  });
  let legend = '';
  langs.forEach((lang, li) => {
    const y = 104 + li * 38;
    legend += `<rect class="f" style="--d:${(0.3 + li * 0.12).toFixed(2)}s" x="348" y="${y - 17}" width="20" height="20" rx="5" fill="${shades[li % shades.length]}"/>
    <text class="f" style="--d:${(0.35 + li * 0.12).toFixed(2)}s" x="380" y="${y}" font-size="21">${esc(lang.name)} <tspan class="sec">${lang.percent}%</tspan></text>`;
  });
  return svgWrap(630, 344, mode, `${title(pal, 'languages', 36, 50)}${sampleLabel(pal, 594, 42)}${cells}${legend}`, 11);
}

// ---------- streak ----------
function streakCard(mode) {
  const pal = config.colors[mode];
  const days = data.contributions.days.slice(-371);
  const longest = data.contributions.longestStreak;
  const current = data.contributions.currentStreak;
  let cells = ''; let streakIdx = 0;
  days.forEach((d, i) => {
    const col = Math.floor(i / 7); const row = i % 7;
    const level = d.contributionCount === 0 ? 0 : Math.min(4, 1 + Math.floor(d.contributionCount / 3));
    const inLongest = longest.start && d.date >= longest.start && d.date <= longest.end;
    const cls = inLongest ? 'pulse' : 'p';
    const delay = inLongest ? (0.8 + streakIdx++ * 0.09) : (col * 0.014 + row * 0.02);
    cells += `<rect class="${cls}" style="--d:${delay.toFixed(2)}s" x="${44 + col * 18}" y="${92 + row * 18}" width="14" height="14" rx="3.5" fill="${pal.squares[level]}"${inLongest ? ` stroke="${pal.squares[4]}" stroke-width="1.6"` : ''}/>`;
  });
  const fmt = (s) => (s.start ? `${s.start.slice(5)} → ${s.end.slice(5)}` : '—');
  const side = `
  <text class="f b" style="--d:.4s" x="1030" y="112" font-size="44">${data.contributions.total}</text>
  <text class="f sec" style="--d:.45s" x="1030" y="140" font-size="17">contributions / year</text>
  <text class="f b acc" style="--d:.6s" x="1030" y="196" font-size="36">${current.length} days</text>
  <text class="f sec" style="--d:.65s" x="1030" y="222" font-size="16">current streak</text>
  <text class="f sec" style="--d:.68s" x="1030" y="246" font-size="15">${esc(fmt(current))}</text>
  <text class="f b" style="--d:.8s" x="1030" y="300" font-size="36">${longest.length} days</text>
  <text class="f sec" style="--d:.85s" x="1030" y="326" font-size="16">longest streak</text>
  <text class="f sec" style="--d:.88s" x="1030" y="350" font-size="15">${esc(fmt(longest))}</text>`;
  return svgWrap(1280, 380, mode, `${title(pal, 'contribution streak')}${sampleLabel(pal, 1236, 42)}${cells}${side}`, 14);
}

// ---------- projects ----------
const LANG_COLORS = { HTML: '#E1141A', JavaScript: '#F08A80', CSS: '#9A0B10' };
function projectsHeading(mode) {
  const pal = config.colors[mode];
  return svgWrap(1280, 112, mode, `${title(pal, 'ls ~/projects', 44, 70)}<text class="f sec" style="--d:.3s" x="1236" y="70" font-size="20" text-anchor="end">selected work</text>`, 10);
}
function projectCard(mode, project, i) {
  const pal = config.colors[mode];
  let tags = ''; let tx = 40;
  for (const tag of project.tags) {
    const w = tag.length * 12 + 28;
    tags += `<g class="f" style="--d:${(0.45 + i * 0.1).toFixed(2)}s"><rect x="${tx}" y="158" width="${w}" height="34" rx="17" fill="${pal.squares[0]}" stroke="${pal.border}"/><text x="${tx + w / 2}" y="181" font-size="17" text-anchor="middle" class="sec">${esc(tag)}</text></g>`;
    tx += w + 14;
  }
  const body = `${icon('GitHub', 40, 34, 34, pal)}
  <text class="f b" style="--d:.15s" x="90" y="62" font-size="29">${esc(project.name)}</text>
  <text class="f sec" style="--d:.3s" x="40" y="112" font-size="22">${esc(project.description)}</text>
  <circle class="p" style="--d:.4s" cx="52" cy="140" r="8" fill="${LANG_COLORS[project.language] || pal.squares[3]}"/>
  <text class="f" style="--d:.42s" x="70" y="148" font-size="19">${esc(project.language)}</text>${tags}`;
  return svgWrap(630, 224, mode, body, 11);
}

// ---------- links ----------
function linkCard(mode, link) {
  const pal = config.colors[mode];
  const body = `<g class="flip" style="--d:.15s">${icon(link.icon, 34, 33, 44, pal)}
  <text x="96" y="70" font-size="25" class="b">${esc(link.label)}</text></g>`;
  return svgWrap(300, 112, mode, body, 10);
}

// ---------- footer ----------
function footerCard(mode) {
  const pal = config.colors[mode];
  let bar = '';
  for (let i = 0; i < 44; i += 1) {
    bar += `<rect class="p" style="--d:${(0.25 + i * 0.045).toFixed(2)}s" x="${44 + i * 20}" y="104" width="16" height="16" rx="4" fill="${pal.squares[i % 5 === 4 ? 4 : 3]}"/>`;
  }
  const body = `<text class="f" style="--d:.1s" x="44" y="66" font-size="28"><tspan class="acc">$</tspan> git push origin main</text>${bar}
  <text class="f sec" style="--d:2.5s" x="950" y="120" font-size="23">Everything up-to-date</text>`;
  return svgWrap(1280, 168, mode, body, 12);
}

// ---------- assemble ----------
const cards = [
  ['header', (m) => headerCard(m), 'NITHIN — Red Team specialist doing deep active recon and VAPT, Bengaluru, India'],
  ['about', aboutCard, 'About: red team recon and VAPT at ShieldByte, learning adversary emulation, shipped security labs and portfolio, started Bachelor of Cyber Security in 2023'],
  ['stack', stackCard, `Stack: ${config.stack.join(', ')}`],
  ['stats', statsCard, 'GitHub stats: commits, pull requests, issues, stars and repositories'],
  ['languages', languagesCard, 'Most used languages'],
  ['streak', streakCard, 'Contribution graph with current and longest streak'],
  ['projects-heading', projectsHeading, 'Projects'],
  ...config.projects.map((p, i) => [`project-${i + 1}`, (m) => projectCard(m, p, i), `${p.name}: ${p.description}, ${p.language}`]),
  ...config.links.map((l) => [`link-${l.label.toLowerCase()}`, (m) => linkCard(m, l), l.label]),
  ['footer', footerCard, 'git push origin main — Everything up-to-date'],
];

await mkdir(path.join(here, 'cards'), { recursive: true });
for (const [name, fn] of cards) {
  for (const mode of ['light', 'dark']) {
    const svg = await fn(mode);
    await writeFile(path.join(here, 'cards', `${name}-${mode}.svg`), svg);
    console.log(`profile/cards/${name}-${mode}.svg ${(svg.length / 1024).toFixed(1)} KiB`);
  }
}

const pic = (name, alt, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img alt="${esc(alt)}" src="profile/cards/${name}-light.svg" width="${width}"></picture>`;
const altOf = (name) => cards.find((c) => c[0] === name)[2];
const projectPics = config.projects.map((p, i) => `<a href="${p.link}">${pic(`project-${i + 1}`, altOf(`project-${i + 1}`), '49%')}</a>`);
const linkPics = config.links.map((l) => `<a href="${l.url}">${pic(`link-${l.label.toLowerCase()}`, l.label, '23%')}</a>`);

const readme = `<p align="center">
${pic('header', altOf('header'), '100%')}
</p>

<p align="center">
${pic('about', altOf('about'), '100%')}
</p>

<p align="center">
${pic('stack', altOf('stack'), '100%')}
</p>

<p align="center">
${pic('stats', altOf('stats'), '49%')}
${pic('languages', altOf('languages'), '49%')}
</p>

<p align="center">
${pic('streak', altOf('streak'), '100%')}
</p>

<p align="center">
${pic('projects-heading', altOf('projects-heading'), '100%')}
</p>

<p align="center">
${projectPics[0]}
${projectPics[1]}
</p>

<p align="center">
${projectPics[2]}
${projectPics[3]}
</p>

<p align="center">
${linkPics.join('\n')}
</p>

<p align="center">
${pic('footer', altOf('footer'), '100%')}
</p>
`;
await writeFile(path.join(root, 'README.md'), readme);

// ---------- local preview ----------
const previewCards = (mode) => cards.map(([name]) => {
  const half = ['stats', 'languages'].includes(name) || name.startsWith('project-') && name !== 'projects-heading';
  const link = name.startsWith('link-');
  const w = link ? '23%' : half ? '49%' : '100%';
  return `<img alt="${esc(altOf(name))}" src="profile/cards/${name}-${mode}.svg" style="width:${w};vertical-align:top;margin:4px 0">`;
}).join('\n');
const preview = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(config.username)} — profile cards preview</title>
<style>body{font-family:ui-monospace,monospace;margin:0}section{padding:32px 16px}h2{max-width:896px;margin:0 auto 16px}.wrap{max-width:896px;margin:0 auto;text-align:center}.light{background:#ffffff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}</style></head>
<body>
<section class="light"><h2>Light</h2><div class="wrap">${previewCards('light')}</div></section>
<section class="dark"><h2>Dark</h2><div class="wrap">${previewCards('dark')}</div></section>
</body></html>
`;
await writeFile(path.join(root, 'preview.html'), preview);
console.log(`Wrote README.md, preview.html and ${cards.length * 2} cards (${sample ? 'sample data' : 'fetched data'}).`);
