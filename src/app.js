import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadConfig, validateConfig } from './config.js';
import { createDatabase, closeDatabase } from './db.js';
import {
  AppError,
  RateLimiter,
  clientIp,
  generateCode,
  generateToken,
  hashCode,
  hashPassword,
  hmacHex,
  loadOrCreateSecret,
  maskIdentifier,
  normalizeEmail,
  normalizeIdentifier,
  normalizePhone,
  parseCookies,
  passwordProblem,
  requestProto,
  safeEqualHex,
  sha256,
  validateIdentifier,
  verifyPassword,
} from './security.js';
import {
  ACCENT_KEYS,
  COVER_VARIANT_COUNT,
  normalizeAccent,
  renderCover,
} from './covers.js';
import {
  buildBallotsCsv,
  buildRankingCsv,
  candidateCoverUrl,
  effectiveStatus,
  getAdminBallots,
  getAwardContent,
  getBallot,
  getPollRow,
  getPollSummary,
  getPublicPoll,
  getRandomShowcaseCandidate,
  getResults,
  listPolls,
  listPublicAwards,
  maxChoicesForRule,
  scoringForRule,
  serializeCandidate,
  serializePollAdmin,
  setAwardContent,
} from './poll-service.js';
import { sendSmtpMail } from './smtp.js';

const SESSION_COOKIE = 'sw_session';
const API_JSON_LIMIT = 250_000;
const API_UPLOAD_LIMIT = 6_000_000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function applyBaseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  if (res.writableEnded) return;
  const body = Buffer.from(JSON.stringify(payload));
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', body.length);
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end(body);
}

function sendError(res, error) {
  if (res.writableEnded) return;
  const payload = { error: error.message || '请求失败' };
  if (error.code) payload.code = error.code;
  if (error.extra && typeof error.extra === 'object') Object.assign(payload, error.extra);
  sendJson(res, error.status || 500, payload);
}

function fieldError(message, field) {
  return new AppError(400, message, 'VALIDATION', field ? { fields: { [field]: message } } : {});
}

function cleanText(value) {
  return String(value ?? '').trim();
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, '请求格式不正确', 'BAD_REQUEST');
  }
  return value;
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > maxBytes) {
      req.resume();
      reject(new AppError(413, '提交内容过大，请压缩图片后重试', 'PAYLOAD_TOO_LARGE'));
      return;
    }
    const chunks = [];
    let size = 0;
    let settled = false;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        if (!settled) {
          settled = true;
          reject(new AppError(413, '提交内容过大，请压缩图片后重试', 'PAYLOAD_TOO_LARGE'));
        }
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled || tooLarge) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new AppError(400, '请求内容必须是 JSON 对象', 'BAD_REQUEST'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new AppError(400, 'JSON 格式不正确', 'BAD_REQUEST'));
      }
    });
    req.on('error', (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // 回滚失败时保留原始错误
    }
    throw error;
  }
}

function formatShanghai(iso) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

function escapeHtmlText(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function truncateSeoText(text, max = 220) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function buildNoscriptIndex(db, config) {
  const project = getAwardContent(db, config);
  const polls = db.prepare(`
    SELECT * FROM polls WHERE status <> 'draft'
    ORDER BY is_featured DESC, created_at ASC, id ASC
  `).all();
  const lines = [`<h1>${escapeHtmlText(project.title)} · 声浪 SOUNDWAVE</h1>`];
  lines.push('<p>主办：NINJATIGER（renyin / 壬寅）</p>');
  if (project.tagline) lines.push(`<p>${escapeHtmlText(project.tagline)}</p>`);
  if (project.description) lines.push(`<p>${escapeHtmlText(project.description)}</p>`);
  if (!polls.length) {
    lines.push('<p>当前暂时没有公开的投票，欢迎稍后再来。</p>');
    return lines.join('\n');
  }
  for (const poll of polls) {
    const status = effectiveStatus(poll);
    lines.push('<section>');
    lines.push(`<h2>${escapeHtmlText(poll.title)}</h2>`);
    if (poll.subtitle) lines.push(`<p>${escapeHtmlText(poll.subtitle)}</p>`);
    if (poll.description) lines.push(`<p>${escapeHtmlText(poll.description)}</p>`);
    if (poll.notice) lines.push(`<p><strong>主办方公告：</strong>${escapeHtmlText(poll.notice)}</p>`);
    lines.push(`<p>投票时间：${formatShanghai(poll.start_at)} 至 ${formatShanghai(poll.end_at)}（北京时间）。</p>`);
    const candidates = db.prepare(`
      SELECT artist, title, release_date, genre_tags, description FROM candidates
      WHERE poll_id = ? ORDER BY sort_order ASC, id ASC
    `).all(poll.id);
    if (candidates.length) {
      lines.push(`<h3>候选专辑</h3><ul>${candidates.map((candidate) => {
        const tags = parseTags(candidate.genre_tags);
        return `<li><strong>${escapeHtmlText(candidate.artist)}《${escapeHtmlText(candidate.title)}》</strong>`
          + `${candidate.release_date ? ` · ${escapeHtmlText(candidate.release_date)} 发行` : ''}`
          + `${tags.length ? ` · 风格：${tags.map((tag) => escapeHtmlText(tag)).join('、')}` : ''}`
          + `${candidate.description ? `：${escapeHtmlText(candidate.description)}` : ''}</li>`;
      }).join('')}</ul>`);
    } else if (status === 'draft') {
      lines.push('<p>这场听审正在筹备中，候选专辑与开始时间即将公布。</p>');
    }
    lines.push('</section>');
  }
  lines.push('<p>请启用 JavaScript 以使用注册、搜索、排序投票与实时声量榜功能。</p>');
  return lines.join('\n');
}

function buildSitemapXml(siteUrl, lastmod, db) {
  const entries = [{
    loc: `${siteUrl}/`,
    lastmod,
    changefreq: 'daily',
    priority: '1.0',
  }];
  const polls = db.prepare("SELECT id, updated_at FROM polls WHERE status <> 'draft' ORDER BY id ASC").all();
  for (const poll of polls) {
    entries.push({
      loc: `${siteUrl}/?award=${poll.id}`,
      lastmod: poll.updated_at ? String(poll.updated_at).slice(0, 10) : lastmod,
      changefreq: 'weekly',
      priority: '0.8',
    });
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.flatMap((entry) => [
      '  <url>',
      `    <loc>${escapeHtmlText(entry.loc)}</loc>`,
      `    <lastmod>${escapeHtmlText(entry.lastmod)}</lastmod>`,
      `    <changefreq>${entry.changefreq}</changefreq>`,
      `    <priority>${entry.priority}</priority>`,
      '  </url>',
    ]),
    '</urlset>',
    '',
  ].join('\n');
}

function buildHomeSeo(db, config, url) {
  const siteUrl = config.siteUrl;
  const project = getAwardContent(db, config);
  const polls = db.prepare(`
    SELECT * FROM polls WHERE status <> 'draft'
    ORDER BY is_featured DESC, created_at ASC, id ASC
  `).all();
  const requestedAward = Number(url.searchParams.get('award'));
  const focus = polls.find((poll) => Number(poll.id) === requestedAward) || null;
  const candidates = db.prepare(`
    SELECT c.*, p.title AS poll_title FROM candidates c
    JOIN polls p ON p.id = c.poll_id
    WHERE p.status <> 'draft'
    ORDER BY p.is_featured DESC, c.sort_order ASC, c.id ASC
  `).all();
  const relevantCandidates = focus
    ? candidates.filter((candidate) => Number(candidate.poll_id) === Number(focus.id))
    : candidates;

  const keywordText = String(project.keywords || '')
    .split(/[,，\n]/)
    .map((keyword) => keyword.trim())
    .filter(Boolean)
    .filter((keyword, index, list) => list.indexOf(keyword) === index)
    .join(',')
    .slice(0, 1000);
  const title = focus
    ? `${focus.title} · ${project.title}｜声浪 SOUNDWAVE · NINJATIGER · renyin`
    : `${project.title} · 声浪 SOUNDWAVE｜NINJATIGER · renyin`;
  const candidateLine = relevantCandidates.slice(0, 12).map((candidate) => `${candidate.artist}《${candidate.title}》`).join('、');
  const description = truncateSeoText([
    '由 NINJATIGER（renyin / 壬寅）呈现。',
    project.description || project.tagline || '',
    focus?.description || '',
    candidateLine ? `候选专辑：${candidateLine}` : '',
  ].filter(Boolean).join(' '), 155);
  const canonical = `${siteUrl}/${focus ? `?award=${focus.id}` : ''}`;
  const ogImage = `${siteUrl}/assets/og-cover.png`;

  const ldCandidates = relevantCandidates.slice(0, 50).map((candidate) => {
    const tags = parseTags(candidate.genre_tags);
    let coverUrl;
    try {
      coverUrl = new URL(candidateCoverUrl(candidate), `${siteUrl}/`).href;
    } catch {
      coverUrl = ogImage;
    }
    return {
      '@type': 'MusicAlbum',
      name: candidate.title,
      byArtist: { '@type': 'MusicGroup', name: candidate.artist },
      ...(tags.length ? { genre: tags } : {}),
      ...(candidate.release_date ? { datePublished: candidate.release_date } : {}),
      ...(candidate.description ? { description: truncateSeoText(candidate.description, 300) } : {}),
      image: coverUrl,
      url: `${siteUrl}/?award=${candidate.poll_id}#albums`,
    };
  });
  const graph = [
    {
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      name: '声浪 SOUNDWAVE',
      alternateName: ['NINJATIGER', 'Ninjatiger', 'renyin', '壬寅'],
      url: `${siteUrl}/`,
      description: project.description,
      inLanguage: 'zh-CN',
      publisher: { '@type': 'Organization', name: 'NINJATIGER（renyin / 壬寅）' },
    },
    ...(ldCandidates.length ? [{
      '@type': 'ItemList',
      name: focus ? `${focus.title} 候选专辑` : `${project.title} 候选专辑`,
      itemListElement: ldCandidates.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item,
      })),
    }] : []),
  ];
  const jsonLd = `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c')}</script>`;
  return {
    title,
    description,
    keywords: keywordText,
    canonical,
    ogTitle: title,
    ogDescription: description,
    ogUrl: canonical,
    ogImage,
    twitterTitle: title,
    twitterDescription: description,
    twitterImage: ogImage,
    jsonLd,
  };
}

/* ── 公开音乐数据库：按关键词搜索专辑并导入为待审核投稿 ── */
const ALBUM_IMPORT_TIMEOUT_MS = 12_000;

function normalizeAlbumReleaseDate(value) {
  const date = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
}

async function fetchAlbumJson(url, userAgent) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(ALBUM_IMPORT_TIMEOUT_MS),
    });
    if (response.ok) return response.json();
    if (response.status === 503 && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    throw new Error(`album source responded ${response.status}`);
  }
  throw new Error('album source unavailable');
}

function normalizeItunesAlbum(item) {
  if (!item || item.wrapperType !== 'collection' || item.collectionType !== 'Album') return null;
  const id = String(item.collectionId || '');
  const title = cleanText(item.collectionName).slice(0, 80);
  const artist = cleanText(item.artistName).slice(0, 80);
  if (!/^\d+$/.test(id) || !title || !artist) return null;
  const genre = cleanText(item.primaryGenreName);
  const coverUrl = String(item.artworkUrl100 || item.artworkUrl60 || '')
    .replace(/\/\d+x\d+bb\.(jpg|jpeg|png)$/i, '/600x600bb.$1');
  return {
    source: 'itunes',
    id,
    title,
    artist,
    releaseDate: normalizeAlbumReleaseDate(item.releaseDate),
    genreTags: genre && genre.length <= 16 ? [genre] : [],
    description: '',
    coverUrl,
    listenUrl: /^https:\/\/music\.apple\.com\//.test(item.collectionViewUrl || '') ? item.collectionViewUrl : '',
  };
}

function normalizeMusicBrainzAlbum(item) {
  const id = cleanText(item?.id || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  if (item['primary-type'] && item['primary-type'] !== 'Album') return null;
  const title = cleanText(item.title).slice(0, 80);
  const artist = (Array.isArray(item['artist-credit']) ? item['artist-credit'] : [])
    .map((credit) => cleanText(credit.name || credit.artist?.name || ''))
    .filter(Boolean)
    .join(' / ')
    .slice(0, 80);
  if (!title || !artist) return null;
  const genreTags = (Array.isArray(item.tags) ? item.tags : [])
    .map((tag) => cleanText(tag.name))
    .filter((tag) => tag && tag.length <= 16)
    .filter((tag, index, list) => list.indexOf(tag) === index)
    .slice(0, 3);
  return {
    source: 'musicbrainz',
    id,
    title,
    artist,
    releaseDate: normalizeAlbumReleaseDate(item['first-release-date']),
    genreTags,
    description: '',
    coverUrl: `https://coverartarchive.org/release-group/${id}/front-500`,
    listenUrl: `https://musicbrainz.org/release-group/${id}`,
  };
}

async function searchItunesAlbums(query, userAgent) {
  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', query);
  url.searchParams.set('entity', 'album');
  url.searchParams.set('media', 'music');
  url.searchParams.set('limit', '12');
  url.searchParams.set('country', 'US');
  const data = await fetchAlbumJson(url, userAgent);
  return (Array.isArray(data.results) ? data.results : []).map(normalizeItunesAlbum).filter(Boolean);
}

async function searchMusicBrainzAlbums(query, userAgent) {
  const url = new URL('https://musicbrainz.org/ws/2/release-group/');
  url.searchParams.set('query', query);
  url.searchParams.set('fmt', 'json');
  url.searchParams.set('limit', '12');
  const data = await fetchAlbumJson(url, userAgent);
  return (Array.isArray(data['release-groups']) ? data['release-groups'] : [])
    .map(normalizeMusicBrainzAlbum)
    .filter(Boolean)
    .slice(0, 12);
}

async function fetchAlbumBySource(source, id, userAgent) {
  if (source === 'itunes') {
    const url = new URL('https://itunes.apple.com/lookup');
    url.searchParams.set('id', id);
    url.searchParams.set('entity', 'album');
    url.searchParams.set('country', 'US');
    const data = await fetchAlbumJson(url, userAgent);
    const item = (Array.isArray(data.results) ? data.results : [])
      .find((entry) => String(entry.collectionId) === String(id) && entry.wrapperType === 'collection');
    return item ? normalizeItunesAlbum(item) : null;
  }
  if (source === 'musicbrainz') {
    const url = new URL(`https://musicbrainz.org/ws/2/release-group/${encodeURIComponent(id)}`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('inc', 'artist-credits+tags');
    const item = await fetchAlbumJson(url, userAgent);
    return normalizeMusicBrainzAlbum(item);
  }
  if (source === 'netease') {
    const data = await fetchNeteaseJson(`https://music.163.com/api/v1/album/${encodeURIComponent(id)}`);
    return data.album ? normalizeNeteaseAlbum(data.album) : null;
  }
  return null;
}

async function downloadAlbumCover(url, config, userAgent) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const allowedHost = parsed.protocol === 'https:' && (
      parsed.hostname === 'coverartarchive.org'
      || parsed.hostname.endsWith('.mzstatic.com')
      || parsed.hostname.endsWith('.music.126.net')
    );
    if (!allowedHost) return null;
    const response = await fetch(parsed, {
      headers: { 'User-Agent': userAgent, Accept: 'image/jpeg,image/png,image/webp' },
      signal: AbortSignal.timeout(ALBUM_IMPORT_TIMEOUT_MS),
      redirect: 'follow',
    });
    if (!response.ok) return null;
    const rawMime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 80 || buffer.length > config.maxUploadBytes) return null;
    return saveCoverDataUrl(`data:${mime};base64,${buffer.toString('base64')}`, config);
  } catch {
    return null;
  }
}

const DOUBAN_BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function decodeHtmlEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function htmlFragmentToPlainText(html) {
  const withBreaks = String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  return decodeHtmlEntities(withBreaks)
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function normalizeAlbumMatchText(value) {
  return String(value || '').toLowerCase().normalize('NFKC')
    .replace(/[\s\u3000·・:：\-—–_/／\\,，.。!！?？'"“”‘’()（）[\]【】《》<>]/g, '');
}

function bestSearchedAlbum(items, title, artist, releaseDate, kind) {
  const wantedTitle = normalizeAlbumMatchText(title);
  const wantedArtist = normalizeAlbumMatchText(artist);
  let best = null;
  let bestScore = -1;
  for (const item of items) {
    const itemTitle = kind === 'douban' ? item.title : item.name;
    const itemArtist = kind === 'douban' ? item.abstract : item.artist?.name;
    if (!itemTitle) continue;
    const variants = String(itemTitle).split(/\s+\/\s+/).map(normalizeAlbumMatchText).filter(Boolean);
    let score = 0;
    if (variants.includes(wantedTitle)) score += 8;
    else if (variants.some((variant) => variant.length >= 2 && (variant.includes(wantedTitle) || wantedTitle.includes(variant)))) score += 4;
    const artistText = normalizeAlbumMatchText(itemArtist);
    if (wantedArtist && artistText.includes(wantedArtist)) score += 3;
    const releaseYear = String(releaseDate || '').slice(0, 4);
    if (releaseYear && String(item.abstract || '').includes(releaseYear)) score += 1;
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

async function findDoubanAlbum(artist, title, releaseDate) {
  const queries = [`${artist} ${title}`.trim(), title, `${title} ${artist}`.trim()];
  for (const query of Array.from(new Set(queries)).filter(Boolean)) {
    const url = new URL('https://music.douban.com/subject_search');
    url.searchParams.set('search_text', query.slice(0, 80));
    url.searchParams.set('cat', '1003');
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': DOUBAN_BROWSER_UA, Accept: 'text/html', 'Accept-Language': 'zh-CN,zh;q=0.9' },
        signal: AbortSignal.timeout(ALBUM_IMPORT_TIMEOUT_MS),
      });
      if (!response.ok) continue;
      const html = await response.text();
      const dataMatch = html.match(/window\.__DATA__\s*=\s*(\{[\s\S]*?\});\s*\n/);
      if (!dataMatch) continue;
      const data = JSON.parse(dataMatch[1]);
      const items = (Array.isArray(data.items) ? data.items : [])
        .filter((item) => item.tpl_name === 'search_subject' && item.id && item.url);
      if (!items.length) continue;
      const best = bestSearchedAlbum(items, title, artist, releaseDate, 'douban');
      if (best) return best;
    } catch {
      // 换下一个关键词重试
    }
  }
  return null;
}

async function fetchDoubanAlbumDetails(item) {
  if (!item?.url) return null;
  try {
    const response = await fetch(item.url, {
      headers: { 'User-Agent': DOUBAN_BROWSER_UA, Accept: 'text/html', 'Accept-Language': 'zh-CN,zh;q=0.9' },
      signal: AbortSignal.timeout(ALBUM_IMPORT_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const html = await response.text();
    const full = html.match(/<span class="all hidden">\s*([\s\S]*?)<\/span>/)
      || html.match(/<span property="v:summary">([\s\S]*?)<\/span>/);
    const description = full ? htmlFragmentToPlainText(full[1]).slice(0, 3000) : '';
    const genreMatch = html.match(/<span class="pl">流派:<\/span>\s*&nbsp;([\s\S]*?)<br/);
    const genres = genreMatch
      ? htmlFragmentToPlainText(genreMatch[1]).split(/[/、,，]/).map((genre) => genre.trim()).filter(Boolean)
      : [];
    return { description, genres };
  } catch {
    return null;
  }
}

async function findNeteaseAlbumUrl(artist, title) {
  const url = new URL('https://music.163.com/api/search/get');
  url.searchParams.set('type', '10');
  url.searchParams.set('s', `${artist} ${title}`.trim().slice(0, 100));
  url.searchParams.set('limit', '10');
  url.searchParams.set('offset', '0');
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': DOUBAN_BROWSER_UA,
        Accept: 'application/json',
        Referer: 'https://music.163.com/',
      },
      signal: AbortSignal.timeout(ALBUM_IMPORT_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const albums = Array.isArray(data.result?.albums) ? data.result.albums : [];
    const best = bestSearchedAlbum(albums, title, artist, '', 'netease');
    return best?.id ? `https://music.163.com/album?id=${best.id}` : null;
  } catch {
    return null;
  }
}

async function fetchNeteaseJson(url) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': DOUBAN_BROWSER_UA,
      Accept: 'application/json',
      Referer: 'https://music.163.com/',
    },
    signal: AbortSignal.timeout(ALBUM_IMPORT_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`netease responded ${response.status}`);
  const data = await response.json();
  if (data?.code && data.code !== 200) throw new Error(`netease code ${data.code}`);
  return data;
}

function normalizeNeteaseAlbum(item) {
  const id = String(item?.id || '');
  if (!/^\d+$/.test(id)) return null;
  const title = cleanText(item.name).slice(0, 80);
  const artist = cleanText(
    item.artist?.name
    || (Array.isArray(item.artists) ? item.artists.map((entry) => entry.name).filter(Boolean).join(' / ') : ''),
  ).slice(0, 80);
  if (!title || !artist) return null;
  const publish = Number(item.publishTime);
  const releaseDate = Number.isFinite(publish) && publish > 0
    ? normalizeAlbumReleaseDate(new Date(publish).toISOString())
    : '';
  const coverBase = String(item.picUrl || item.blurPicUrl || '').replace(/^http:\/\//, 'https://');
  const neteaseTags = String(item.tags || '')
    .split(/[\s,，、/]+/)
    .map((tag) => cleanText(tag))
    .filter((tag) => tag && tag.length <= 16)
    .slice(0, 3);
  return {
    source: 'netease',
    id,
    title,
    artist,
    releaseDate,
    genreTags: neteaseTags,
    description: cleanText(item.description || item.briefDesc || '').slice(0, 3000),
    coverUrl: coverBase ? `${coverBase}${coverBase.includes('?') ? '&' : '?'}param=600y600` : '',
    listenUrl: `https://music.163.com/album?id=${id}`,
  };
}

async function searchNeteaseAlbums(query) {
  const url = new URL('https://music.163.com/api/search/get');
  url.searchParams.set('type', '10');
  url.searchParams.set('s', query);
  url.searchParams.set('limit', '12');
  url.searchParams.set('offset', '0');
  const data = await fetchNeteaseJson(url);
  return (Array.isArray(data.result?.albums) ? data.result.albums : [])
    .map(normalizeNeteaseAlbum)
    .filter(Boolean)
    .slice(0, 12);
}

function analyzeAlbumGenres(description, doubanGenres, fallbackTags) {
  const tags = [];
  const add = (raw) => {
    const tag = cleanText(raw);
    if (tag && tag.length <= 16 && !tags.includes(tag)) tags.push(tag);
  };
  const text = String(description || '').toLowerCase();
  // 先提取简介中明确出现的细分风格（必须是指定风格名，避免把“器乐段落”“吉他噪音”误判）。
  const detailedRules = [
    ['后摇', /后摇|post[-\s]?rock/],
    ['盯鞋摇滚', /盯鞋|自赏|shoe[-\s]?gaze/],
    ['梦幻流行', /梦幻流行|梦泡|dream[-\s]?pop/],
    ['器乐摇滚', /器乐摇滚|纯器乐|纯演奏|instrumental rock/],
    ['噪音摇滚', /噪音摇滚|noise[-\s]?rock/],
    ['噪音流行', /噪音流行|noise[-\s]?pop/],
    ['数学摇滚', /数学摇滚|math[-\s]?rock/],
    ['后朋克', /后朋克|post[-\s]?punk/],
    ['迷幻民谣', /迷幻民谣|psychedelic folk/],
    ['迷幻摇滚', /迷幻摇滚|psychedelic rock/],
    ['迷幻', /迷幻|psychedelic/],
    ['实验民谣', /实验民谣|experimental folk/],
    ['实验摇滚', /实验摇滚|experimental rock/],
    ['实验', /实验|experimental|avant/],
    ['室内民谣', /室内民谣|室内乐|chamber folk|chamber music/],
    ['民族民谣', /民族民谣|彝族|蒙古族|原生态/],
    ['世界音乐', /世界音乐|world music/],
    ['原声配乐', /原声|配乐|soundtrack/],
    ['采样拼贴', /采样|sample|拼贴/],
    ['独立民谣', /独立民谣|indie folk/],
    ['独立摇滚', /独立摇滚|indie rock/],
    ['另类摇滚', /另类摇滚|alternative rock/],
    ['艺术流行', /艺术流行|art pop/],
    ['艺术摇滚', /艺术摇滚|art rock/],
    ['电子', /电子乐|电子音乐|电子节拍|electronic/],
    ['氛围', /氛围|ambient|环境声响/],
    ['爵士', /爵士|jazz/],
    ['金属', /金属|metal/],
    ['朋克', /朋克|punk/],
  ];
  for (const [tag, pattern] of detailedRules) {
    if (tags.length >= 3) break;
    if (pattern.test(text)) add(tag);
  }
  // 没有足够的细节时，把官方大类细化成更具体的独立音乐子类。
  const officialMap = { 摇滚: '独立摇滚', 民谣: '独立民谣', 流行: '独立流行', 电子: '电子', 爵士: '爵士', 金属: '金属', 朋克: '朋克' };
  for (const genre of doubanGenres) {
    if (tags.length >= 3) break;
    add(officialMap[cleanText(genre)] || genre);
  }
  const fallbackMap = {
    rock: '独立摇滚', alternative: '另类摇滚', folk: '独立民谣', electronic: '电子',
    pop: '独立流行', metal: '金属', punk: '朋克', jazz: '爵士', country: '乡村', classical: '古典',
  };
  if (tags.length < 2) {
    for (const raw of fallbackTags) {
      if (tags.length >= 3) break;
      add(fallbackMap[cleanText(raw).toLowerCase()] || raw);
    }
  }
  return tags.slice(0, 3);
}

async function enrichImportedAlbum(remote) {
  let douban = null;
  const doubanItem = await findDoubanAlbum(remote.artist, remote.title, remote.releaseDate);
  if (doubanItem) douban = await fetchDoubanAlbumDetails(doubanItem);
  const neteaseUrl = await findNeteaseAlbumUrl(remote.artist, remote.title);
  const description = douban?.description || remote.description || '';
  const genreTags = analyzeAlbumGenres(description, douban?.genres || [], remote.genreTags || []);
  return {
    ...remote,
    description,
    genreTags,
    listenUrl: neteaseUrl || '',
    enrichment: {
      descriptionFound: Boolean(description),
      doubanDescriptionFound: Boolean(douban?.description),
      doubanMatched: Boolean(doubanItem),
      neteaseFound: Boolean(neteaseUrl),
    },
  };
}

function parsePollInput(body, existing = null) {
  const merged = existing
    ? {
        title: existing.title,
        subtitle: existing.subtitle,
        description: existing.description,
        notice: existing.notice,
        rule: existing.rule,
        status: existing.status,
        startAt: existing.start_at,
        endAt: existing.end_at,
      }
    : {
        title: '',
        subtitle: '',
        description: '',
        notice: '',
        rule: 'ranked',
        status: 'draft',
        startAt: '',
        endAt: '',
      };
  for (const key of ['title', 'subtitle', 'description', 'notice', 'rule', 'status', 'startAt', 'endAt']) {
    if (Object.hasOwn(body, key)) merged[key] = body[key];
  }
  const title = cleanText(merged.title);
  const subtitle = cleanText(merged.subtitle);
  const description = cleanText(merged.description);
  const notice = cleanText(merged.notice);
  const rule = cleanText(merged.rule);
  const status = cleanText(merged.status);
  if (title.length < 2 || title.length > 100) throw fieldError('投票标题需为 2–100 个字符', 'title');
  if (subtitle.length > 120) throw fieldError('副标题不能超过 120 个字符', 'subtitle');
  if (description.length > 2000) throw fieldError('投票说明不能超过 2000 个字符', 'description');
  if (notice.length > 320) throw fieldError('公告不能超过 320 个字符', 'notice');
  if (!['ranked', 'single'].includes(rule)) throw fieldError('请选择有效的投票规则', 'rule');
  if (!['draft', 'open', 'closed'].includes(status)) throw fieldError('请选择有效的投票状态', 'status');
  const startMs = Date.parse(String(merged.startAt ?? ''));
  const endMs = Date.parse(String(merged.endAt ?? ''));
  if (!Number.isFinite(startMs)) throw fieldError('请填写有效的开始时间', 'startAt');
  if (!Number.isFinite(endMs)) throw fieldError('请填写有效的结束时间', 'endAt');
  if (endMs <= startMs) throw fieldError('结束时间必须晚于开始时间', 'endAt');
  const year = new Date(startMs).getUTCFullYear();
  if (year < 2020 || year > 2100) throw fieldError('开始时间不在有效范围内', 'startAt');
  return {
    title,
    subtitle,
    description,
    notice,
    rule,
    status,
    start_at: new Date(startMs).toISOString(),
    end_at: new Date(endMs).toISOString(),
  };
}

function parseTags(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseCandidateInput(body, existing = null) {
  const base = existing
    ? {
        title: existing.title,
        artist: existing.artist,
        releaseDate: existing.release_date || '',
        genreTags: parseTags(existing.genre_tags),
        description: existing.description || '',
        listenUrl: existing.listen_url || '',
        accent: existing.accent,
        coverVariant: Number(existing.cover_variant) || 0,
      }
    : {
        title: '',
        artist: '',
        releaseDate: '',
        genreTags: [],
        description: '',
        listenUrl: '',
        accent: 'signal',
        coverVariant: 0,
      };
  const merged = { ...base };
  for (const key of ['title', 'artist', 'releaseDate', 'genreTags', 'description', 'listenUrl', 'accent', 'coverVariant']) {
    if (Object.hasOwn(body, key)) merged[key] = body[key];
  }
  const title = cleanText(merged.title);
  const artist = cleanText(merged.artist);
  const description = cleanText(merged.description);
  const releaseDate = cleanText(merged.releaseDate);
  const listenUrl = cleanText(merged.listenUrl);
  const accent = cleanText(merged.accent) || 'signal';
  const coverVariant = Number(merged.coverVariant);
  if (title.length < 1 || title.length > 80) throw fieldError('专辑名称需为 1–80 个字符', 'title');
  if (artist.length < 1 || artist.length > 80) throw fieldError('音乐人名称需为 1–80 个字符', 'artist');
  if (description.length > 3000) throw fieldError('专辑介绍不能超过 3000 个字符', 'description');
  if (releaseDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(releaseDate);
    const date = match ? new Date(`${releaseDate}T00:00:00.000Z`) : null;
    if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== releaseDate) {
      throw fieldError('发行日期格式不正确，应为 YYYY-MM-DD', 'releaseDate');
    }
  }
  if (listenUrl) {
    if (listenUrl.length > 500) throw fieldError('收听链接过长', 'listenUrl');
    let parsed;
    try {
      parsed = new URL(listenUrl);
    } catch {
      parsed = null;
    }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      throw fieldError('收听链接需以 http:// 或 https:// 开头', 'listenUrl');
    }
  }
  if (!ACCENT_KEYS.includes(accent)) throw fieldError('请选择有效的封面配色', 'accent');
  if (!Number.isInteger(coverVariant) || coverVariant < 0 || coverVariant >= COVER_VARIANT_COUNT) {
    throw fieldError('请选择有效的自动封面样式', 'coverVariant');
  }
  let rawTags = merged.genreTags;
  if (!Array.isArray(rawTags)) rawTags = String(rawTags ?? '').split(/[,，、]/);
  const tags = [];
  for (const raw of rawTags) {
    const tag = cleanText(raw);
    if (!tag) continue;
    if (tag.length > 16) throw fieldError('单个风格标签不能超过 16 个字符', 'genreTags');
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > 3) throw fieldError('风格标签最多填写 3 个', 'genreTags');
  return {
    title,
    artist,
    release_date: releaseDate || null,
    genre_tags: JSON.stringify(tags),
    description,
    listen_url: listenUrl || null,
    accent,
    cover_variant: coverVariant,
  };
}

function decodeCoverDataUrl(dataUrl, maxBytes) {
  if (typeof dataUrl !== 'string') throw fieldError('封面图片格式不正确', 'cover');
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) throw fieldError('封面仅支持 JPG、PNG 或 WebP 图片', 'cover');
  const mime = match[1];
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length < 80) throw fieldError('封面图片内容无效', 'cover');
  if (buffer.length > maxBytes) throw fieldError('封面图片过大，请压缩到 2.5MB 以内', 'cover');
  let ext = '';
  let valid = false;
  if (mime === 'image/png') {
    ext = 'png';
    valid = buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  } else if (mime === 'image/jpeg') {
    ext = 'jpg';
    valid = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  } else if (mime === 'image/webp') {
    ext = 'webp';
    valid = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (!valid) throw fieldError('封面文件内容与格式不匹配，请重新选择图片', 'cover');
  return { buffer, ext };
}

function saveCoverDataUrl(dataUrl, config) {
  const { buffer, ext } = decodeCoverDataUrl(dataUrl, config.maxUploadBytes);
  const filename = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(config.uploadsDir, filename), buffer, { flag: 'wx', mode: 0o644 });
  return `/uploads/${filename}`;
}

function submissionCoverUrl(row) {
  if (row.cover_url) return row.cover_url;
  const query = new URLSearchParams({
    title: row.title,
    artist: row.artist,
    accent: row.accent || 'signal',
    variant: String(Number(row.cover_variant) || 0),
    number: '1',
  });
  return `/api/covers/preview.svg?${query.toString()}`;
}

function serializeSubmission(row, { includeSubmitter = false } = {}) {
  const submission = {
    id: Number(row.id),
    pollId: Number(row.poll_id),
    pollTitle: row.poll_title || '',
    title: row.title,
    artist: row.artist,
    releaseDate: row.release_date || '',
    genreTags: parseTags(row.genre_tags),
    description: row.description || '',
    listenUrl: row.listen_url || '',
    accent: row.accent || 'signal',
    coverVariant: Number(row.cover_variant) || 0,
    coverUrl: submissionCoverUrl(row),
    status: row.status,
    reviewNote: row.review_note || '',
    reviewedAt: row.reviewed_at || null,
    candidateId: row.candidate_id == null ? null : Number(row.candidate_id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeSubmitter) {
    let channel = '';
    let target = '';
    if (row.submitter_email) {
      channel = 'email';
      target = row.submitter_email;
    } else if (row.submitter_phone) {
      channel = 'phone';
      target = row.submitter_phone;
    }
    submission.submitter = {
      id: Number(row.user_id),
      nickname: row.submitter_nickname || '听审',
      channel,
      accountMasked: target ? maskIdentifier(channel, target) : '',
    };
  }
  return submission;
}

function deliveryConfigured(config, channel) {
  if (channel === 'email') {
    return Boolean(
      (config.resendApiKey && config.mailFrom)
      || (config.brevoApiKey && config.brevoSenderEmail)
      || (config.smtpHost && config.smtpFromEmail && config.smtpUser && config.smtpPass),
    );
  }
  return Boolean(config.smsWebhookUrl);
}

async function deliverVerificationCode(config, { channel, target, code, purpose }) {
  const purposeLabel = purpose === 'register' ? '注册验证' : '登录验证';
  if (channel === 'email' && deliveryConfigured(config, 'email')) {
    const subject = `声浪 SOUNDWAVE｜${purposeLabel}验证码 ${code}`;
    const text = `你的声浪 SOUNDWAVE ${purposeLabel}验证码是 ${code}，10 分钟内有效。请勿将验证码转发给他人。`;
    const html = `<div style="font-family:Arial,'Microsoft YaHei',sans-serif;color:#171717"><h2>声浪 SOUNDWAVE</h2><p>你的${purposeLabel}验证码是：</p><p style="font-size:32px;font-weight:800;letter-spacing:6px">${code}</p><p>验证码 10 分钟内有效，仅可使用一次。请勿转发给他人。</p></div>`;

    if (config.resendApiKey && config.mailFrom) {
      let response;
      try {
        response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: config.mailFrom,
            to: [target],
            subject,
            text,
            html,
          }),
          signal: AbortSignal.timeout(12_000),
        });
      } catch (error) {
        console.error(`[mail] Resend 请求失败：${error.message}`);
        throw new AppError(502, '验证邮件发送失败，请稍后再试', 'DELIVERY_FAILED');
      }
      if (!response.ok) {
        const detail = (await response.text().catch(() => '')).slice(0, 300);
        console.error(`[mail] Resend 返回 ${response.status}：${detail}`);
        throw new AppError(502, '验证邮件发送失败，请稍后再试', 'DELIVERY_FAILED');
      }
      return { dev: false };
    }

    // 零成本起步可用 Brevo：免费额度每天 300 封，验证单个发件邮箱即可发信。
    if (config.brevoApiKey && config.brevoSenderEmail) {
      let response;
      try {
        response = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': config.brevoApiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: config.brevoSenderName, email: config.brevoSenderEmail },
            to: [{ email: target }],
            subject,
            textContent: text,
            htmlContent: html,
          }),
          signal: AbortSignal.timeout(12_000),
        });
      } catch (error) {
        console.error(`[mail] Brevo 请求失败：${error.message}`);
        throw new AppError(502, '验证邮件发送失败，请稍后再试', 'DELIVERY_FAILED');
      }
      if (!response.ok) {
        const detail = (await response.text().catch(() => '')).slice(0, 300);
        console.error(`[mail] Brevo 返回 ${response.status}：${detail}`);
        throw new AppError(502, '验证邮件发送失败，请稍后再试', 'DELIVERY_FAILED');
      }
      return { dev: false };
    }

    // 直接用现有邮箱的 SMTP 授权码发信（例如 QQ 邮箱 / 163 邮箱 / Gmail，端口 465）。
    if (config.smtpHost && config.smtpFromEmail && config.smtpUser && config.smtpPass) {
      try {
        await sendSmtpMail({
          host: config.smtpHost,
          port: config.smtpPort,
          secure: config.smtpSecure,
          user: config.smtpUser,
          pass: config.smtpPass,
          fromEmail: config.smtpFromEmail,
          fromName: config.smtpFromName,
          to: target,
          subject,
          text,
        });
      } catch (error) {
        console.error(`[mail] SMTP 发送失败：${error.message}`);
        throw new AppError(502, '验证邮件发送失败，请稍后再试', 'DELIVERY_FAILED');
      }
      return { dev: false };
    }
  }

  if (channel === 'phone' && deliveryConfigured(config, 'phone')) {
    const headers = { 'Content-Type': 'application/json' };
    if (config.smsWebhookToken) headers.Authorization = `Bearer ${config.smsWebhookToken}`;
    let response;
    try {
      response = await fetch(config.smsWebhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          phone: target,
          code,
          purpose,
          expiresInMinutes: Math.floor(config.codeTtlSeconds / 60),
        }),
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      console.error(`[sms] Webhook 请求失败：${error.message}`);
      throw new AppError(502, '短信验证码发送失败，请稍后再试', 'DELIVERY_FAILED');
    }
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 200);
      console.error(`[sms] Webhook 返回 ${response.status}：${detail}`);
      throw new AppError(502, '短信验证码发送失败，请稍后再试', 'DELIVERY_FAILED');
    }
    return { dev: false };
  }

  if (config.allowDevCodes) {
    console.log(`[dev-code] ${channel} ${target} · ${purpose} · ${code}`);
    return { dev: true };
  }

  throw new AppError(
    503,
    channel === 'email' ? '邮箱验证服务尚未配置，请联系主办方' : '短信验证服务尚未配置，请联系主办方',
    'DELIVERY_NOT_CONFIGURED',
  );
}

function loadSessionUser(db, req) {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const tokenHash = sha256(raw);
  const row = db.prepare(`
    SELECT u.*, s.token_hash AS session_token_hash, s.expires_at AS session_expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!row) return null;
  if (Date.parse(row.session_expires_at) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return row;
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: Number(user.id),
    nickname: user.nickname,
    role: user.role,
    email: user.email || null,
    phone: user.phone || null,
    channel: user.email ? 'email' : 'phone',
    createdAt: user.created_at,
    verifiedAt: user.email_verified_at || user.phone_verified_at || null,
  };
}

function findUserByTarget(db, channel, target) {
  if (channel === 'email') return db.prepare('SELECT * FROM users WHERE email = ?').get(target) || null;
  return db.prepare('SELECT * FROM users WHERE phone = ?').get(target) || null;
}

function cookieFor(config, proto, token, maxAgeSeconds) {
  const secure = config.cookieSecure === null ? proto === 'https' : config.cookieSecure;
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

function startSession(ctx, userId) {
  const { db, config, req, res } = ctx;
  const token = generateToken(32);
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + config.sessionDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(createdAt);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?)').run(
    sha256(token),
    userId,
    createdAt,
    expiresAt,
    hmacHex(ctx.secret, `ip:${ctx.ip}`),
    String(req.headers['user-agent'] || '').slice(0, 300),
  );
  res.setHeader('Set-Cookie', cookieFor(config, ctx.proto, token, config.sessionDays * 24 * 60 * 60));
  return token;
}

function clearSessionCookie(ctx) {
  const cookies = parseCookies(ctx.req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (raw) ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(raw));
  ctx.res.setHeader('Set-Cookie', cookieFor(ctx.config, ctx.proto, '', 0));
}

function latestCodeRow(db, channel, target, purpose) {
  return db.prepare(`
    SELECT * FROM verification_codes
    WHERE channel = ? AND target = ? AND purpose = ?
    ORDER BY id DESC LIMIT 1
  `).get(channel, target, purpose);
}

function verifyCodeOrThrow(ctx, { channel, target, purpose, code }) {
  const codeText = cleanText(code);
  if (!/^\d{6}$/.test(codeText)) throw fieldError('请输入 6 位数字验证码', 'code');
  const row = latestCodeRow(ctx.db, channel, target, purpose);
  if (!row || row.consumed_at || Date.parse(row.expires_at) <= Date.now()) {
    throw new AppError(400, '验证码已过期或已使用，请重新获取', 'CODE_EXPIRED');
  }
  if (Number(row.attempts) >= 5) {
    throw new AppError(429, '验证码错误次数过多，请重新获取', 'CODE_TOO_MANY_ATTEMPTS');
  }
  const expected = hashCode(ctx.secret, purpose, channel, target, codeText);
  if (!safeEqualHex(expected, row.code_hash)) {
    ctx.db.prepare('UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    throw new AppError(400, '验证码不正确，请检查后重试', 'CODE_INVALID');
  }
  return row;
}

function consumeCode(db, row) {
  const result = db.prepare('UPDATE verification_codes SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL')
    .run(new Date().toISOString(), row.id);
  if (Number(result.changes) !== 1) {
    throw new AppError(400, '验证码已使用，请重新获取', 'CODE_USED');
  }
}

function requireUser(ctx) {
  if (!ctx.user) throw new AppError(401, '请先登录后再继续', 'AUTH_REQUIRED');
  return ctx.user;
}

function requireCreator(ctx) {
  const user = requireUser(ctx);
  if (user.role !== 'creator') throw new AppError(403, '需要创作者权限才能访问此功能', 'FORBIDDEN');
  return user;
}

function takeRate(ctx, key, limit, windowMs, message) {
  const result = ctx.limiter.consume(key, limit, windowMs);
  if (!result.allowed) {
    throw new AppError(429, message, 'RATE_LIMITED', { retryAfter: result.retryAfter });
  }
  return result;
}

function parsedId(value, message = '参数不正确') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, message, 'VALIDATION');
  return id;
}

function contentDisposition(asciiName, utf8Name) {
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(utf8Name)}`;
}

function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  validateConfig(config);
  const secret = loadOrCreateSecret(config.secretPath);
  const db = createDatabase(config);
  const limiter = new RateLimiter();

  let demoAdminHint = null;
  if (!config.isProduction && config.showDemoHints) {
    const admin = db.prepare("SELECT * FROM users WHERE role = 'creator' AND email = ?").get(config.adminEmail);
    if (admin && verifyPassword(config.adminPassword, admin.password_hash)) {
      demoAdminHint = { email: config.adminEmail, password: config.adminPassword };
    }
  }

  async function handleApi(ctx) {
    const { req, res, url, db: database } = ctx;
    ctx.user = loadSessionUser(database, req);
    const method = req.method || 'GET';
    const pathname = url.pathname;
    const route = routes.find((entry) => entry.method === method && entry.pattern.test(pathname));

    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      const origin = req.headers.origin;
      if (origin) {
        let parsed;
        try {
          parsed = new URL(origin);
        } catch {
          parsed = null;
        }
        if (!parsed || parsed.host !== req.headers.host || parsed.protocol.replace(':', '') !== ctx.proto) {
          throw new AppError(403, '跨站请求已被拒绝', 'BAD_ORIGIN');
        }
      }
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.startsWith('application/json')) {
        throw new AppError(415, '请求需使用 application/json', 'UNSUPPORTED_MEDIA_TYPE');
      }
      const limit = route?.upload ? API_UPLOAD_LIMIT : API_JSON_LIMIT;
      ctx.body = await readJsonBody(req, limit);
    } else {
      ctx.body = {};
    }

    if (!route) throw new AppError(404, '接口不存在', 'NOT_FOUND');
    const match = route.pattern.exec(pathname);
    ctx.params = match ? match.slice(1).map((value) => {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }) : [];
    await route.handler(ctx);
  }

  async function apiSendCode(ctx) {
    const b = requireObject(ctx.body);
    const channel = cleanText(b.channel);
    const purpose = cleanText(b.purpose);
    if (!['email', 'phone'].includes(channel) || !['register', 'login'].includes(purpose)) {
      throw fieldError('认证方式或验证码用途不正确', 'channel');
    }
    if (!deliveryConfigured(config, channel) && !config.allowDevCodes) {
      throw new AppError(
        503,
        channel === 'email' ? '邮箱验证服务尚未配置，请联系主办方' : '短信验证服务尚未配置，请联系主办方',
        'DELIVERY_NOT_CONFIGURED',
      );
    }
    takeRate(ctx, `send:ip:${ctx.ip}`, 40, 60 * 60 * 1000, '验证码请求过于频繁，请稍后再试');
    const target = normalizeIdentifier(channel, b.target);
    if (!validateIdentifier(channel, target)) {
      throw fieldError(channel === 'email' ? '请输入正确的邮箱地址' : '请输入 11 位中国大陆手机号', 'target');
    }
    const existingUser = findUserByTarget(ctx.db, channel, target);
    if (purpose === 'register' && existingUser) {
      throw new AppError(409, channel === 'email' ? '该邮箱已注册，请直接登录' : '该手机号已注册，请直接登录', 'ACCOUNT_EXISTS');
    }
    if (purpose === 'login' && !existingUser) {
      throw new AppError(404, '该账号尚未注册，请先注册', 'ACCOUNT_NOT_FOUND');
    }
    const last = ctx.db.prepare(`
      SELECT created_at FROM verification_codes
      WHERE channel = ? AND target = ? AND purpose = ?
      ORDER BY id DESC LIMIT 1
    `).get(channel, target, purpose);
    if (last) {
      const elapsed = (Date.now() - Date.parse(last.created_at)) / 1000;
      if (elapsed < config.codeCooldownSeconds) {
        const retryAfter = Math.max(1, Math.ceil(config.codeCooldownSeconds - elapsed));
        throw new AppError(429, `验证码发送太频繁，请 ${retryAfter} 秒后再试`, 'CODE_COOLDOWN', { retryAfter });
      }
    }
    takeRate(ctx, `send:target:${channel}:${target}`, 8, 60 * 60 * 1000, '该账号的验证码请求次数过多，请稍后再试');

    const code = generateCode();
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + config.codeTtlSeconds * 1000).toISOString();
    ctx.db.prepare(`
      UPDATE verification_codes SET consumed_at = ?
      WHERE channel = ? AND target = ? AND purpose = ? AND consumed_at IS NULL
    `).run(now, channel, target, purpose);
    const inserted = ctx.db.prepare(`
      INSERT INTO verification_codes (channel, target, purpose, code_hash, expires_at, consumed_at, attempts, created_at, ip_hash)
      VALUES (?, ?, ?, ?, ?, NULL, 0, ?, ?)
    `).run(
      channel,
      target,
      purpose,
      hashCode(secret, purpose, channel, target, code),
      expiresAt,
      now,
      hmacHex(secret, `ip:${ctx.ip}`),
    );
    let delivery;
    try {
      delivery = await deliverVerificationCode(config, { channel, target, code, purpose });
    } catch (error) {
      ctx.db.prepare('DELETE FROM verification_codes WHERE id = ?').run(inserted.lastInsertRowid);
      throw error;
    }
    sendJson(ctx.res, 200, {
      ok: true,
      message: delivery.dev ? '演示验证码已生成' : '验证码已发送，请查收',
      expiresIn: config.codeTtlSeconds,
      resendAfter: config.codeCooldownSeconds,
      ...(delivery.dev ? { devCode: code } : {}),
    });
  }

  async function apiRegister(ctx) {
    takeRate(ctx, `register:ip:${ctx.ip}`, 30, 60 * 60 * 1000, '注册请求过于频繁，请稍后再试');
    const b = requireObject(ctx.body);
    const channel = cleanText(b.channel);
    if (!['email', 'phone'].includes(channel)) throw fieldError('请选择邮箱或手机号注册', 'channel');
    const target = normalizeIdentifier(channel, b.target);
    if (!validateIdentifier(channel, target)) {
      throw fieldError(channel === 'email' ? '请输入正确的邮箱地址' : '请输入 11 位中国大陆手机号', 'target');
    }
    const nickname = cleanText(b.nickname).replace(/\s+/g, ' ');
    if (nickname.length < 2 || nickname.length > 16) throw fieldError('昵称需为 2–16 个字符', 'nickname');
    if (b.agree !== true) throw fieldError('请先阅读并同意投票规则与隐私说明', 'agree');
    const pwProblem = passwordProblem(b.password);
    if (pwProblem) throw fieldError(pwProblem, 'password');
    if (findUserByTarget(ctx.db, channel, target)) {
      throw new AppError(409, channel === 'email' ? '该邮箱已注册，请直接登录' : '该手机号已注册，请直接登录', 'ACCOUNT_EXISTS');
    }
    takeRate(ctx, `code:verify:${ctx.ip}`, 100, 60 * 60 * 1000, '操作过于频繁，请稍后再试');
    const codeRow = verifyCodeOrThrow(ctx, { channel, target, purpose: 'register', code: b.code });
    const pwHash = hashPassword(b.password);
    let user;
    try {
      user = transaction(ctx.db, () => {
        consumeCode(ctx.db, codeRow);
        if (findUserByTarget(ctx.db, channel, target)) {
          throw new AppError(409, '该账号已注册，请直接登录', 'ACCOUNT_EXISTS');
        }
        const now = new Date().toISOString();
        const result = ctx.db.prepare(`
          INSERT INTO users (role, nickname, email, phone, password_hash, email_verified_at, phone_verified_at, created_at, updated_at)
          VALUES ('participant', ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          nickname,
          channel === 'email' ? target : null,
          channel === 'phone' ? target : null,
          pwHash,
          channel === 'email' ? now : null,
          channel === 'phone' ? now : null,
          now,
          now,
        );
        return ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
      });
    } catch (error) {
      if (String(error.message || '').includes('UNIQUE constraint failed')) {
        throw new AppError(409, '该账号已注册，请直接登录', 'ACCOUNT_EXISTS');
      }
      throw error;
    }
    startSession(ctx, user.id);
    sendJson(ctx.res, 201, { user: publicUser(user), message: '注册成功' });
  }

  async function apiLogin(ctx) {
    takeRate(ctx, `login:ip:${ctx.ip}`, 60, 15 * 60 * 1000, '登录尝试过于频繁，请稍后再试');
    const b = requireObject(ctx.body);
    const channel = cleanText(b.channel);
    if (!['email', 'phone'].includes(channel)) throw fieldError('请选择邮箱或手机号登录', 'channel');
    const target = normalizeIdentifier(channel, b.target);
    if (!validateIdentifier(channel, target)) {
      throw fieldError(channel === 'email' ? '请输入正确的邮箱地址' : '请输入 11 位中国大陆手机号', 'target');
    }
    const mode = typeof b.password === 'string' ? 'password' : typeof b.code === 'string' ? 'code' : '';
    if (!mode) throw fieldError('请输入密码或验证码', 'password');
    const failKey = `login:fail:${channel}:${target}`;
    const user = findUserByTarget(ctx.db, channel, target);
    if (!user) {
      takeRate(ctx, failKey, 8, 15 * 60 * 1000, '登录尝试过于频繁，请 15 分钟后再试');
      throw new AppError(401, mode === 'password' ? '账号或密码不正确' : '账号或验证码不正确', 'INVALID_CREDENTIALS');
    }
    if (mode === 'password') {
      if (typeof b.password !== 'string' || !verifyPassword(b.password, user.password_hash)) {
        takeRate(ctx, failKey, 8, 15 * 60 * 1000, '登录尝试过于频繁，请 15 分钟后再试');
        throw new AppError(401, '账号或密码不正确', 'INVALID_CREDENTIALS');
      }
    } else {
      takeRate(ctx, `code:verify:${ctx.ip}`, 100, 60 * 60 * 1000, '操作过于频繁，请稍后再试');
      const row = verifyCodeOrThrow(ctx, { channel, target, purpose: 'login', code: b.code });
      consumeCode(ctx.db, row);
    }
    limiter.reset(failKey);
    startSession(ctx, user.id);
    sendJson(ctx.res, 200, { user: publicUser(user), message: '登录成功' });
  }

  async function apiBallot(ctx) {
    const user = requireUser(ctx);
    if (user.role !== 'participant') {
      throw new AppError(403, '创作者账号仅用于管理，不参与投票；请使用参与者账号投票', 'CREATOR_CANNOT_VOTE');
    }
    const b = requireObject(ctx.body);
    const pollId = parsedId(b.pollId, '投票编号不正确');
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const status = effectiveStatus(poll);
    if (status !== 'open') {
      const labels = { scheduled: '投票尚未开始', ended: '投票已经结束', closed: '投票已经结束', draft: '投票尚未开始' };
      throw new AppError(409, labels[status] || '当前不能投票', 'POLL_NOT_OPEN');
    }
    const rawIds = b.candidateIds;
    if (!Array.isArray(rawIds) || rawIds.some((id) => !Number.isInteger(Number(id)) || Number(id) <= 0)) {
      throw fieldError('选票内容不正确', 'candidateIds');
    }
    const ids = rawIds.map(Number);
    if (new Set(ids).size !== ids.length) throw fieldError('不能重复选择同一张专辑', 'candidateIds');
    const maxChoices = maxChoicesForRule(poll.rule);
    if (ids.length < 1 || ids.length > maxChoices) {
      throw fieldError(poll.rule === 'single' ? '请选择 1 张专辑' : `请选择 1–${maxChoices} 张专辑并排序`, 'candidateIds');
    }
    const validIds = new Set(ctx.db.prepare('SELECT id FROM candidates WHERE poll_id = ?').all(poll.id).map((row) => Number(row.id)));
    if (ids.some((id) => !validIds.has(id))) throw fieldError('选票中包含不属于本场投票的候选专辑', 'candidateIds');
    takeRate(ctx, `vote:${user.id}`, 60, 10 * 60 * 1000, '改票操作过于频繁，请稍后再试');
    const scoring = scoringForRule(poll.rule);
    const now = new Date().toISOString();
    const ipHash = hmacHex(secret, `ip:${ctx.ip}`);
    const uaHash = hmacHex(secret, `ua:${String(ctx.req.headers['user-agent'] || '').slice(0, 300)}`);
    transaction(ctx.db, () => {
      const existing = ctx.db.prepare('SELECT id FROM ballots WHERE poll_id = ? AND user_id = ?').get(poll.id, user.id);
      let ballotId;
      if (existing) {
        ballotId = Number(existing.id);
        ctx.db.prepare('UPDATE ballots SET updated_at = ?, ip_hash = ?, user_agent_hash = ? WHERE id = ?').run(now, ipHash, uaHash, ballotId);
        ctx.db.prepare('DELETE FROM ballot_items WHERE ballot_id = ?').run(ballotId);
      } else {
        const inserted = ctx.db.prepare(`
          INSERT INTO ballots (poll_id, user_id, created_at, updated_at, ip_hash, user_agent_hash)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(poll.id, user.id, now, now, ipHash, uaHash);
        ballotId = Number(inserted.lastInsertRowid);
      }
      const insertItem = ctx.db.prepare('INSERT INTO ballot_items (ballot_id, candidate_id, rank, points) VALUES (?, ?, ?, ?)');
      ids.forEach((candidateId, index) => {
        insertItem.run(ballotId, candidateId, index + 1, scoring[index].points);
      });
    });
    sendJson(ctx.res, 200, { ok: true, ballot: getBallot(ctx.db, poll.id, user.id) });
  }

  async function apiAdminCreatePoll(ctx) {
    requireCreator(ctx);
    const input = parsePollInput(requireObject(ctx.body));
    const now = new Date().toISOString();
    const pollCount = Number(ctx.db.prepare('SELECT COUNT(*) AS count FROM polls').get().count);
    const result = ctx.db.prepare(`
      INSERT INTO polls (title, subtitle, description, notice, rule, status, start_at, end_at, is_featured, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.title,
      input.subtitle,
      input.description,
      input.notice,
      input.rule,
      input.status,
      input.start_at,
      input.end_at,
      pollCount === 0 ? 1 : 0,
      ctx.user.id,
      now,
      now,
    );
    sendJson(ctx.res, 201, { poll: getPollSummary(ctx.db, Number(result.lastInsertRowid)) });
  }

  async function apiAdminUpdatePoll(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const existing = getPollRow(ctx.db, pollId);
    if (!existing) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const b = requireObject(ctx.body);
    const input = parsePollInput(b, existing);
    const ballotCount = Number(ctx.db.prepare('SELECT COUNT(*) AS count FROM ballots WHERE poll_id = ?').get(pollId).count);
    if (input.rule !== existing.rule && ballotCount > 0) {
      throw new AppError(409, '这场投票已有选票，不能再更换计分规则；如需更换，请新建一场投票', 'POLL_HAS_BALLOTS');
    }
    const now = new Date().toISOString();
    ctx.db.prepare(`
      UPDATE polls SET title = ?, subtitle = ?, description = ?, notice = ?, rule = ?, status = ?,
        start_at = ?, end_at = ?, updated_at = ? WHERE id = ?
    `).run(
      input.title,
      input.subtitle,
      input.description,
      input.notice,
      input.rule,
      input.status,
      input.start_at,
      input.end_at,
      now,
      pollId,
    );
    sendJson(ctx.res, 200, { poll: getPollSummary(ctx.db, pollId) });
  }

  async function apiAdminDeletePoll(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const existing = getPollRow(ctx.db, pollId);
    if (!existing) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const ballotCount = Number(ctx.db.prepare('SELECT COUNT(*) AS count FROM ballots WHERE poll_id = ?').get(pollId).count);
    if (ballotCount > 0) {
      throw new AppError(409, '这场投票已有选票，为保留记录不能删除；可将其状态改为「提前结束」', 'POLL_HAS_BALLOTS');
    }
    transaction(ctx.db, () => {
      ctx.db.prepare('DELETE FROM polls WHERE id = ?').run(pollId);
      if (existing.is_featured) {
        const next = ctx.db.prepare('SELECT id FROM polls ORDER BY created_at DESC, id DESC LIMIT 1').get();
        if (next) ctx.db.prepare('UPDATE polls SET is_featured = 1 WHERE id = ?').run(next.id);
      }
    });
    sendJson(ctx.res, 200, { ok: true });
  }

  async function apiAdminFeaturePoll(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const existing = getPollRow(ctx.db, pollId);
    if (!existing) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    transaction(ctx.db, () => {
      ctx.db.prepare('UPDATE polls SET is_featured = 0 WHERE is_featured = 1 AND id <> ?').run(pollId);
      ctx.db.prepare('UPDATE polls SET is_featured = 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), pollId);
    });
    sendJson(ctx.res, 200, { ok: true, poll: getPollSummary(ctx.db, pollId) });
  }

  async function apiAdminResults(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const results = getResults(ctx.db, poll);
    sendJson(ctx.res, 200, { poll: getPollSummary(ctx.db, pollId), serverNow: new Date().toISOString(), ...results });
  }

  async function apiAdminBallots(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const result = getAdminBallots(ctx.db, pollId, {
      limit: ctx.url.searchParams.get('limit') || 20,
      offset: ctx.url.searchParams.get('offset') || 0,
    });
    sendJson(ctx.res, 200, { poll: getPollSummary(ctx.db, pollId), ...result });
  }

  /* ── 公开音乐数据库：搜索并导入为待审核投稿 ─────────────── */
  async function apiAdminAlbumSearch(ctx) {
    const user = requireCreator(ctx);
    takeRate(ctx, `album-search:user:${user.id}`, 30, 60 * 1000, '搜索过于频繁，请稍后再试。');
    const query = cleanText(ctx.url.searchParams.get('q') || '');
    if (!query || query.length > 80) throw fieldError('请输入 1–80 个字符的专辑或音乐人关键词', 'q');
    const source = cleanText(ctx.url.searchParams.get('source') || 'itunes');
    if (!['itunes', 'musicbrainz', 'netease'].includes(source)) throw fieldError('请选择支持的专辑来源', 'source');
    const userAgent = `SoundwaveAlbumImport/1.0 (${config.siteUrl}/)`;
    try {
      const results = source === 'itunes'
        ? await searchItunesAlbums(query, userAgent)
        : source === 'musicbrainz'
          ? await searchMusicBrainzAlbums(query, userAgent)
          : await searchNeteaseAlbums(query);
      sendJson(ctx.res, 200, { source, query, results });
    } catch (error) {
      console.error('[album-search]', error.message);
      throw new AppError(502, '公开音乐数据库暂时无法访问，请稍后再试。', 'UPSTREAM_UNAVAILABLE');
    }
  }

  async function apiAdminAlbumImport(ctx) {
    const user = requireCreator(ctx);
    takeRate(ctx, `album-import:user:${user.id}`, 60, 60 * 1000, '导入过于频繁，请稍后再试。');
    const b = requireObject(ctx.body);
    const source = cleanText(b.source);
    if (!['itunes', 'musicbrainz', 'netease'].includes(source)) throw fieldError('请选择支持的专辑来源', 'source');
    const externalId = cleanText(b.id);
    if ((source === 'itunes' || source === 'netease') && !/^\d+$/.test(externalId)) throw fieldError('专辑编号不正确', 'id');
    if (source === 'musicbrainz' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(externalId)) {
      throw fieldError('专辑编号不正确', 'id');
    }
    const pollId = parsedId(b.pollId, '请选择要导入的分奖');
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '要导入的分奖不存在', 'POLL_NOT_FOUND');
    const userAgent = `SoundwaveAlbumImport/1.0 (${config.siteUrl}/)`;
    let remote;
    try {
      remote = await fetchAlbumBySource(source, externalId, userAgent);
    } catch (error) {
      console.error('[album-import]', error.message);
      throw new AppError(502, '公开音乐数据库暂时无法访问，请稍后再试。', 'UPSTREAM_UNAVAILABLE');
    }
    if (!remote) throw new AppError(404, '没有在公开音乐数据库里找到这张专辑。', 'ALBUM_NOT_FOUND');
    const enriched = await enrichImportedAlbum(remote);
    const accent = ACCENT_KEYS[Math.floor(Math.random() * ACCENT_KEYS.length)];
    const coverVariant = Math.floor(Math.random() * COVER_VARIANT_COUNT);
    const input = parseCandidateInput({
      title: enriched.title,
      artist: enriched.artist,
      releaseDate: enriched.releaseDate,
      genreTags: enriched.genreTags,
      description: enriched.description,
      listenUrl: enriched.listenUrl,
      accent,
      coverVariant,
    });
    const duplicate = ctx.db.prepare(`
      SELECT id FROM album_submissions
      WHERE poll_id = ? AND lower(title) = lower(?) AND lower(artist) = lower(?)
        AND status IN ('pending', 'approved')
      LIMIT 1
    `).get(pollId, input.title, input.artist);
    if (duplicate) {
      throw new AppError(409, `《${input.title}》已经在「${poll.title}」的投稿或候选里，请到「投稿审核」查看。`, 'SUBMISSION_EXISTS');
    }
    const coverUrl = await downloadAlbumCover(remote.coverUrl, config, userAgent);
    const now = new Date().toISOString();
    let submissionId;
    try {
      submissionId = transaction(ctx.db, () => {
        const result = ctx.db.prepare(`
          INSERT INTO album_submissions (
            poll_id, user_id, artist, title, release_date, genre_tags, description, listen_url,
            cover_url, accent, cover_variant, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
        `).run(
          pollId,
          user.id,
          input.artist,
          input.title,
          input.release_date,
          input.genre_tags,
          input.description,
          input.listen_url,
          coverUrl,
          input.accent,
          input.cover_variant,
          now,
          now,
        );
        return Number(result.lastInsertRowid);
      });
    } catch (error) {
      if (coverUrl) {
        try {
          fs.unlinkSync(path.join(config.uploadsDir, path.basename(coverUrl)));
        } catch {
          // 清理失败不影响主要错误
        }
      }
      throw error;
    }
    const row = ctx.db.prepare(`
      SELECT s.*, p.title AS poll_title,
        u.nickname AS submitter_nickname, u.email AS submitter_email, u.phone AS submitter_phone
      FROM album_submissions s
      JOIN polls p ON p.id = s.poll_id
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `).get(submissionId);
    sendJson(ctx.res, 201, {
      submission: serializeSubmission(row, { includeSubmitter: true }),
      enrichment: enriched.enrichment,
    });
  }

  async function apiSubmissionAlbumSearch(ctx) {
    const user = requireUser(ctx);
    if (user.role !== 'participant') {
      throw new AppError(403, '请使用听众账号搜索并推荐专辑。', 'CREATOR_CANNOT_SUBMIT');
    }
    takeRate(ctx, `submission-album-search:${user.id}`, 30, 60 * 1000, '搜索过于频繁，请稍后再试。');
    const query = cleanText(ctx.url.searchParams.get('q') || '');
    if (!query || query.length > 80) throw fieldError('请输入 1–80 个字符的专辑或音乐人关键词', 'q');
    const source = cleanText(ctx.url.searchParams.get('source') || 'netease');
    if (!['itunes', 'musicbrainz', 'netease'].includes(source)) throw fieldError('请选择支持的专辑来源', 'source');
    const userAgent = `SoundwaveAlbumImport/1.0 (${config.siteUrl}/)`;
    try {
      const results = source === 'itunes'
        ? await searchItunesAlbums(query, userAgent)
        : source === 'musicbrainz'
          ? await searchMusicBrainzAlbums(query, userAgent)
          : await searchNeteaseAlbums(query);
      sendJson(ctx.res, 200, { source, query, results });
    } catch (error) {
      console.error('[submission-album-search]', error.message);
      throw new AppError(502, '公开音乐数据库暂时无法访问，请稍后再试。', 'UPSTREAM_UNAVAILABLE');
    }
  }

  async function apiCreateSubmissionFromWeb(ctx) {
    const user = requireUser(ctx);
    if (user.role !== 'participant') {
      throw new AppError(403, '创作者账号不参与听审投稿，请使用听众账号推荐专辑。', 'CREATOR_CANNOT_SUBMIT');
    }
    takeRate(ctx, `submission-album-import:${user.id}`, 20, 60 * 1000, '推荐过于频繁，请稍后再试。');
    const b = requireObject(ctx.body);
    const source = cleanText(b.source);
    if (!['itunes', 'musicbrainz', 'netease'].includes(source)) throw fieldError('请选择支持的专辑来源', 'source');
    const externalId = cleanText(b.id);
    if ((source === 'itunes' || source === 'netease') && !/^\d+$/.test(externalId)) throw fieldError('专辑编号不正确', 'id');
    if (source === 'musicbrainz' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(externalId)) {
      throw fieldError('专辑编号不正确', 'id');
    }
    const pollId = parsedId(b.pollId, '请选择要推荐的分奖');
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '要推荐的分奖不存在', 'POLL_NOT_FOUND');
    const pollStatus = effectiveStatus(poll, Date.now());
    if (poll.status === 'draft' || pollStatus === 'closed' || pollStatus === 'ended') {
      throw new AppError(409, '这个分奖目前不接收推荐，请换一个分奖。', 'AWARD_NOT_ACCEPTING');
    }
    const userAgent = `SoundwaveAlbumImport/1.0 (${config.siteUrl}/)`;
    let remote;
    try {
      remote = await fetchAlbumBySource(source, externalId, userAgent);
    } catch (error) {
      console.error('[submission-album-import]', error.message);
      throw new AppError(502, '公开音乐数据库暂时无法访问，请稍后再试。', 'UPSTREAM_UNAVAILABLE');
    }
    if (!remote) throw new AppError(404, '没有在公开音乐数据库里找到这张专辑。', 'ALBUM_NOT_FOUND');
    const enriched = await enrichImportedAlbum(remote);
    const accent = ACCENT_KEYS[Math.floor(Math.random() * ACCENT_KEYS.length)];
    const coverVariant = Math.floor(Math.random() * COVER_VARIANT_COUNT);
    const input = parseCandidateInput({
      title: enriched.title,
      artist: enriched.artist,
      releaseDate: enriched.releaseDate,
      genreTags: enriched.genreTags,
      description: enriched.description,
      listenUrl: enriched.listenUrl,
      accent,
      coverVariant,
    });
    const duplicate = ctx.db.prepare(`
      SELECT id FROM album_submissions
      WHERE user_id = ? AND poll_id = ? AND lower(title) = lower(?) AND lower(artist) = lower(?)
        AND status IN ('pending', 'approved')
      LIMIT 1
    `).get(user.id, pollId, input.title, input.artist);
    if (duplicate) {
      throw new AppError(409, '你已经推荐过这张专辑，请等待审核或在「我的投稿」查看进度。', 'SUBMISSION_EXISTS');
    }
    const alreadyCandidate = ctx.db.prepare(`
      SELECT id FROM candidates
      WHERE poll_id = ? AND lower(title) = lower(?) AND lower(artist) = lower(?)
      LIMIT 1
    `).get(pollId, input.title, input.artist);
    if (alreadyCandidate) {
      throw new AppError(409, '这张专辑已经在候选列表里了，不需要重复推荐。', 'ALREADY_CANDIDATE');
    }
    const coverUrl = await downloadAlbumCover(enriched.coverUrl, config, userAgent);
    const now = new Date().toISOString();
    let submissionId;
    try {
      submissionId = transaction(ctx.db, () => {
        const result = ctx.db.prepare(`
          INSERT INTO album_submissions (
            poll_id, user_id, artist, title, release_date, genre_tags, description, listen_url,
            cover_url, accent, cover_variant, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
        `).run(
          pollId,
          user.id,
          input.artist,
          input.title,
          input.release_date,
          input.genre_tags,
          input.description,
          input.listen_url,
          coverUrl,
          input.accent,
          input.cover_variant,
          now,
          now,
        );
        return Number(result.lastInsertRowid);
      });
    } catch (error) {
      if (coverUrl) {
        try {
          fs.unlinkSync(path.join(config.uploadsDir, path.basename(coverUrl)));
        } catch {
          // 清理失败不影响主要错误
        }
      }
      throw error;
    }
    const row = ctx.db.prepare(`
      SELECT s.*, p.title AS poll_title
      FROM album_submissions s JOIN polls p ON p.id = s.poll_id
      WHERE s.id = ?
    `).get(submissionId);
    sendJson(ctx.res, 201, {
      submission: serializeSubmission(row),
      enrichment: enriched.enrichment,
    });
  }

  /* ── 听众投稿与创作者审核 ───────────────────────────── */
  async function apiCreateSubmission(ctx) {
    const user = requireUser(ctx);
    if (user.role !== 'participant') {
      throw new AppError(403, '创作者账号不参与听审投稿，请使用听众账号投稿。', 'CREATOR_CANNOT_SUBMIT');
    }
    takeRate(ctx, `submission:user:${user.id}`, 10, 60 * 60 * 1000, '投稿过于频繁，请稍后再试。');
    const b = requireObject(ctx.body);
    const pollId = parsedId(b.pollId, '请选择要投稿的分奖');
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '要投稿的分奖不存在', 'POLL_NOT_FOUND');
    const pollStatus = effectiveStatus(poll, Date.now());
    if (poll.status === 'draft' || pollStatus === 'closed' || pollStatus === 'ended') {
      throw new AppError(409, '这个分奖目前不接收投稿，请换一个分奖。', 'AWARD_NOT_ACCEPTING');
    }
    const accent = ACCENT_KEYS.includes(b.accent)
      ? b.accent
      : ACCENT_KEYS[Math.floor(Math.random() * ACCENT_KEYS.length)];
    const proposedVariant = Number(b.coverVariant);
    const coverVariant = Number.isInteger(proposedVariant) && proposedVariant >= 0 && proposedVariant < COVER_VARIANT_COUNT
      ? proposedVariant
      : Math.floor(Math.random() * COVER_VARIANT_COUNT);
    const input = parseCandidateInput({
      title: b.title,
      artist: b.artist,
      releaseDate: b.releaseDate,
      genreTags: b.genreTags,
      description: b.description,
      listenUrl: b.listenUrl,
      accent,
      coverVariant,
    });
    const duplicate = ctx.db.prepare(`
      SELECT id FROM album_submissions
      WHERE user_id = ? AND poll_id = ? AND lower(title) = lower(?) AND lower(artist) = lower(?)
        AND status IN ('pending', 'approved')
      LIMIT 1
    `).get(user.id, pollId, input.title, input.artist);
    if (duplicate) {
      throw new AppError(409, '你已经投过这张专辑，请等待审核或在「我的投稿」里查看进度。', 'SUBMISSION_EXISTS');
    }
    const hasCover = typeof b.coverDataUrl === 'string' && b.coverDataUrl.length > 0;
    const coverUrl = hasCover ? saveCoverDataUrl(b.coverDataUrl, config) : null;
    const now = new Date().toISOString();
    let submissionId;
    try {
      submissionId = transaction(ctx.db, () => {
        const result = ctx.db.prepare(`
          INSERT INTO album_submissions (
            poll_id, user_id, artist, title, release_date, genre_tags, description, listen_url,
            cover_url, accent, cover_variant, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
        `).run(
          pollId,
          user.id,
          input.artist,
          input.title,
          input.release_date,
          input.genre_tags,
          input.description,
          input.listen_url,
          coverUrl,
          input.accent,
          input.cover_variant,
          now,
          now,
        );
        return Number(result.lastInsertRowid);
      });
    } catch (error) {
      if (coverUrl) {
        try {
          fs.unlinkSync(path.join(config.uploadsDir, path.basename(coverUrl)));
        } catch {
          // 清理失败不影响主要错误
        }
      }
      throw error;
    }
    const row = ctx.db.prepare(`
      SELECT s.*, p.title AS poll_title FROM album_submissions s
      JOIN polls p ON p.id = s.poll_id WHERE s.id = ?
    `).get(submissionId);
    sendJson(ctx.res, 201, { submission: serializeSubmission(row) });
  }

  function apiMySubmissions(ctx) {
    const user = requireUser(ctx);
    const rows = ctx.db.prepare(`
      SELECT s.*, p.title AS poll_title FROM album_submissions s
      JOIN polls p ON p.id = s.poll_id
      WHERE s.user_id = ?
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT 100
    `).all(user.id);
    sendJson(ctx.res, 200, { submissions: rows.map((row) => serializeSubmission(row)) });
  }

  function apiAdminSubmissions(ctx) {
    requireCreator(ctx);
    const statusFilter = ctx.url.searchParams.get('status');
    const filter = ['pending', 'approved', 'rejected'].includes(statusFilter) ? statusFilter : null;
    const baseQuery = `
      SELECT s.*, p.title AS poll_title,
        u.nickname AS submitter_nickname, u.email AS submitter_email, u.phone AS submitter_phone
      FROM album_submissions s
      JOIN polls p ON p.id = s.poll_id
      JOIN users u ON u.id = s.user_id
    `;
    const rows = filter
      ? ctx.db.prepare(`${baseQuery} WHERE s.status = ?
          ORDER BY CASE s.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
            s.created_at DESC, s.id DESC LIMIT 200`).all(filter)
      : ctx.db.prepare(`${baseQuery}
          ORDER BY CASE s.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
            s.created_at DESC, s.id DESC LIMIT 200`).all();
    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const row of ctx.db.prepare('SELECT status, COUNT(*) AS count FROM album_submissions GROUP BY status').all()) {
      if (Object.hasOwn(counts, row.status)) counts[row.status] = Number(row.count);
    }
    sendJson(ctx.res, 200, {
      submissions: rows.map((row) => serializeSubmission(row, { includeSubmitter: true })),
      counts,
    });
  }

  function apiAdminApproveSubmission(ctx) {
    const user = requireCreator(ctx);
    const id = parsedId(ctx.params[0]);
    const b = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const note = cleanText(b.note || '');
    if (note.length > 320) throw fieldError('审核备注不能超过 320 个字符', 'note');
    const now = new Date().toISOString();
    const approved = transaction(ctx.db, () => {
      const submission = ctx.db.prepare('SELECT * FROM album_submissions WHERE id = ?').get(id);
      if (!submission) throw new AppError(404, '这条投稿不存在', 'SUBMISSION_NOT_FOUND');
      if (submission.status !== 'pending') {
        throw new AppError(409, '这条投稿已经审核过了，请刷新列表。', 'SUBMISSION_ALREADY_REVIEWED');
      }
      const poll = getPollRow(ctx.db, submission.poll_id);
      if (!poll) throw new AppError(404, '投稿对应的分奖不存在', 'POLL_NOT_FOUND');
      const next = ctx.db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM candidates WHERE poll_id = ?').get(poll.id).n;
      const candidateResult = ctx.db.prepare(`
        INSERT INTO candidates (
          poll_id, artist, title, release_date, genre_tags, description, listen_url, cover_url,
          accent, cover_variant, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        poll.id,
        submission.artist,
        submission.title,
        submission.release_date,
        submission.genre_tags,
        submission.description,
        submission.listen_url,
        submission.cover_url,
        submission.accent,
        Number(submission.cover_variant) || 0,
        Number(next),
        now,
        now,
      );
      const candidateId = Number(candidateResult.lastInsertRowid);
      ctx.db.prepare('UPDATE polls SET updated_at = ? WHERE id = ?').run(now, poll.id);
      ctx.db.prepare(`
        UPDATE album_submissions
        SET status = 'approved', candidate_id = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ?
        WHERE id = ? AND status = 'pending'
      `).run(candidateId, user.id, now, note, now, id);
      return { candidateId, pollId: Number(poll.id) };
    });
    const row = ctx.db.prepare(`
      SELECT s.*, p.title AS poll_title,
        u.nickname AS submitter_nickname, u.email AS submitter_email, u.phone AS submitter_phone
      FROM album_submissions s
      JOIN polls p ON p.id = s.poll_id
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `).get(id);
    const candidateRow = ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').get(approved.candidateId);
    sendJson(ctx.res, 200, {
      submission: serializeSubmission(row, { includeSubmitter: true }),
      candidate: serializeCandidate(candidateRow),
      poll: getPollSummary(ctx.db, approved.pollId),
    });
  }

  function apiAdminRejectSubmission(ctx) {
    const user = requireCreator(ctx);
    const id = parsedId(ctx.params[0]);
    const b = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
    const note = cleanText(b.note || '');
    if (note.length > 320) throw fieldError('审核备注不能超过 320 个字符', 'note');
    const now = new Date().toISOString();
    transaction(ctx.db, () => {
      const submission = ctx.db.prepare('SELECT * FROM album_submissions WHERE id = ?').get(id);
      if (!submission) throw new AppError(404, '这条投稿不存在', 'SUBMISSION_NOT_FOUND');
      if (submission.status !== 'pending') {
        throw new AppError(409, '这条投稿已经审核过了，请刷新列表。', 'SUBMISSION_ALREADY_REVIEWED');
      }
      ctx.db.prepare(`
        UPDATE album_submissions
        SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ?
        WHERE id = ? AND status = 'pending'
      `).run(user.id, now, note, now, id);
    });
    const row = ctx.db.prepare(`
      SELECT s.*, p.title AS poll_title,
        u.nickname AS submitter_nickname, u.email AS submitter_email, u.phone AS submitter_phone
      FROM album_submissions s
      JOIN polls p ON p.id = s.poll_id
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `).get(id);
    sendJson(ctx.res, 200, { submission: serializeSubmission(row, { includeSubmitter: true }) });
  }

  async function apiAdminCreateCandidate(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const b = requireObject(ctx.body);
    const input = parseCandidateInput(b);
    const hasCover = typeof b.coverDataUrl === 'string' && b.coverDataUrl.length > 0;
    const coverUrl = hasCover ? saveCoverDataUrl(b.coverDataUrl, config) : null;
    const now = new Date().toISOString();
    let candidateId;
    try {
      candidateId = transaction(ctx.db, () => {
        const next = ctx.db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM candidates WHERE poll_id = ?').get(pollId).n;
        const result = ctx.db.prepare(`
          INSERT INTO candidates (poll_id, artist, title, release_date, genre_tags, description, listen_url, cover_url, accent, cover_variant, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          pollId,
          input.artist,
          input.title,
          input.release_date,
          input.genre_tags,
          input.description,
          input.listen_url,
          coverUrl,
          input.accent,
          input.cover_variant,
          Number(next),
          now,
          now,
        );
        ctx.db.prepare('UPDATE polls SET updated_at = ? WHERE id = ?').run(now, pollId);
        return Number(result.lastInsertRowid);
      });
    } catch (error) {
      if (coverUrl) {
        try {
          fs.unlinkSync(path.join(config.uploadsDir, path.basename(coverUrl)));
        } catch {
          // 清理失败不影响主要错误
        }
      }
      throw error;
    }
    const row = ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').get(candidateId);
    sendJson(ctx.res, 201, { candidate: serializeCandidate(row), poll: getPollSummary(ctx.db, pollId) });
  }

  async function apiAdminUpdateCandidate(ctx) {
    requireCreator(ctx);
    const candidateId = parsedId(ctx.params[0]);
    const existing = ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').get(candidateId);
    if (!existing) throw new AppError(404, '这张候选专辑不存在', 'CANDIDATE_NOT_FOUND');
    const b = requireObject(ctx.body);
    const input = parseCandidateInput(b, existing);
    let coverUrl = existing.cover_url;
    let newCover = null;
    if (Object.hasOwn(b, 'coverDataUrl')) {
      if (b.coverDataUrl === null || b.coverDataUrl === '') {
        coverUrl = null;
      } else {
        newCover = saveCoverDataUrl(b.coverDataUrl, config);
        coverUrl = newCover;
      }
    }
    const now = new Date().toISOString();
    try {
      ctx.db.prepare(`
        UPDATE candidates SET artist = ?, title = ?, release_date = ?, genre_tags = ?, description = ?, listen_url = ?,
          cover_url = ?, accent = ?, cover_variant = ?, updated_at = ? WHERE id = ?
      `).run(
        input.artist,
        input.title,
        input.release_date,
        input.genre_tags,
        input.description,
        input.listen_url,
        coverUrl,
        input.accent,
        input.cover_variant,
        now,
        candidateId,
      );
      ctx.db.prepare('UPDATE polls SET updated_at = ? WHERE id = ?').run(now, existing.poll_id);
    } catch (error) {
      if (newCover) {
        try {
          fs.unlinkSync(path.join(config.uploadsDir, path.basename(newCover)));
        } catch {
          // 忽略清理错误
        }
      }
      throw error;
    }
    const row = ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').get(candidateId);
    sendJson(ctx.res, 200, { candidate: serializeCandidate(row), poll: getPollSummary(ctx.db, existing.poll_id) });
  }

  async function apiAdminDeleteCandidate(ctx) {
    requireCreator(ctx);
    const candidateId = parsedId(ctx.params[0]);
    const existing = ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').get(candidateId);
    if (!existing) throw new AppError(404, '这张候选专辑不存在', 'CANDIDATE_NOT_FOUND');
    const poll = getPollRow(ctx.db, existing.poll_id);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const now = new Date().toISOString();
    transaction(ctx.db, () => {
      const affectedBallots = ctx.db.prepare('SELECT DISTINCT ballot_id FROM ballot_items WHERE candidate_id = ?').all(candidateId)
        .map((row) => Number(row.ballot_id));
      const scoring = scoringForRule(poll.rule);
      for (const ballotId of affectedBallots) {
        const remaining = ctx.db.prepare(`
          SELECT id FROM ballot_items
          WHERE ballot_id = ? AND candidate_id <> ?
          ORDER BY rank ASC
        `).all(ballotId, candidateId);
        ctx.db.prepare('DELETE FROM ballot_items WHERE ballot_id = ? AND candidate_id = ?').run(ballotId, candidateId);
        if (!remaining.length) {
          ctx.db.prepare('DELETE FROM ballots WHERE id = ?').run(ballotId);
          continue;
        }
        const updateItem = ctx.db.prepare('UPDATE ballot_items SET rank = ?, points = ? WHERE id = ?');
        remaining.forEach((item, index) => {
          const points = scoring[index]?.points || 1;
          updateItem.run(index + 1, points, item.id);
        });
        ctx.db.prepare('UPDATE ballots SET updated_at = ? WHERE id = ?').run(now, ballotId);
      }
      ctx.db.prepare('DELETE FROM candidates WHERE id = ?').run(candidateId);
      const remaining = ctx.db.prepare('SELECT id FROM candidates WHERE poll_id = ? ORDER BY sort_order ASC, id ASC').all(existing.poll_id);
      const updateOrder = ctx.db.prepare('UPDATE candidates SET sort_order = ? WHERE id = ?');
      remaining.forEach((row, index) => updateOrder.run(index, row.id));
      ctx.db.prepare('UPDATE polls SET updated_at = ? WHERE id = ?').run(now, existing.poll_id);
    });
    sendJson(ctx.res, 200, { ok: true, poll: getPollSummary(ctx.db, existing.poll_id) });
  }

  async function apiAdminReorder(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const b = requireObject(ctx.body);
    if (!Array.isArray(b.ids) || b.ids.some((id) => !Number.isInteger(Number(id)))) {
      throw fieldError('排序数据不正确', 'ids');
    }
    const ids = b.ids.map(Number);
    const current = ctx.db.prepare('SELECT id FROM candidates WHERE poll_id = ? ORDER BY sort_order ASC, id ASC').all(pollId).map((row) => Number(row.id));
    if (ids.length !== current.length || new Set(ids).size !== ids.length || ids.some((id) => !current.includes(id))) {
      throw fieldError('排序数据与候选列表不一致，请刷新后重试', 'ids');
    }
    transaction(ctx.db, () => {
      const update = ctx.db.prepare('UPDATE candidates SET sort_order = ? WHERE id = ? AND poll_id = ?');
      ids.forEach((id, index) => update.run(index, id, pollId));
      ctx.db.prepare('UPDATE polls SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), pollId);
    });
    sendJson(ctx.res, 200, { ok: true });
  }

  async function apiAdminExport(ctx) {
    requireCreator(ctx);
    const pollId = parsedId(ctx.params[0]);
    const poll = getPollRow(ctx.db, pollId);
    if (!poll) throw new AppError(404, '这场投票不存在', 'POLL_NOT_FOUND');
    const type = ctx.url.searchParams.get('type') === 'ballots' ? 'ballots' : 'ranking';
    let csv;
    let utf8Name;
    if (type === 'ranking') {
      const results = getResults(ctx.db, poll);
      csv = buildRankingCsv(poll, results);
      utf8Name = `${poll.title}-声量榜.csv`;
    } else {
      const all = [];
      let offset = 0;
      let total = Infinity;
      while (all.length < total && offset < 100_000) {
        const page = getAdminBallots(ctx.db, pollId, { limit: 100, offset });
        total = page.total;
        all.push(...page.ballots);
        if (page.ballots.length === 0) break;
        offset += page.ballots.length;
      }
      csv = buildBallotsCsv(poll, all);
      utf8Name = `${poll.title}-选票明细.csv`;
    }
    const body = Buffer.from(csv, 'utf8');
    ctx.res.statusCode = 200;
    ctx.res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    ctx.res.setHeader('Content-Disposition', contentDisposition(`soundwave-poll-${pollId}-${type}.csv`, utf8Name));
    ctx.res.setHeader('Content-Length', body.length);
    ctx.res.setHeader('Cache-Control', 'no-store');
    ctx.res.end(body);
  }

  const routes = [
    {
      method: 'GET', pattern: /^\/api\/health$/,
      handler: ({ res }) => sendJson(res, 200, { ok: true, now: new Date().toISOString(), service: 'soundwave-vote' }),
    },
    {
      method: 'GET', pattern: /^\/api\/config$/,
      handler: ({ res, db: database }) => {
        const project = getAwardContent(database, config);
        return sendJson(res, 200, {
        siteName: '声浪 SOUNDWAVE',
        edition: '2026',
        timezone: 'Asia/Shanghai',
        awardTitle: project.title,
        awardTagline: project.tagline,
        awardDescription: project.description,
        awardKeywords: project.keywords,
        demoMode: !config.isProduction,
        delivery: {
          email: deliveryConfigured(config, 'email') ? 'provider' : config.allowDevCodes ? 'dev' : 'unavailable',
          phone: deliveryConfigured(config, 'phone') ? 'provider' : config.allowDevCodes ? 'dev' : 'unavailable',
        },
        demoAdminHint,
        });
      },
    },
    {
      method: 'GET', pattern: /^\/api\/auth\/me$/,
      handler: ({ res, user }) => sendJson(res, 200, { user: publicUser(user) }),
    },
    { method: 'POST', pattern: /^\/api\/auth\/send-code$/, handler: apiSendCode },
    { method: 'POST', pattern: /^\/api\/auth\/register$/, handler: apiRegister },
    { method: 'POST', pattern: /^\/api\/auth\/login$/, handler: apiLogin },
    {
      method: 'POST', pattern: /^\/api\/auth\/logout$/,
      handler: (ctx) => {
        clearSessionCookie(ctx);
        sendJson(ctx.res, 200, { ok: true });
      },
    },
    {
      method: 'POST', pattern: /^\/api\/auth\/password$/,
      handler: async (ctx) => {
        const user = requireUser(ctx);
        const b = requireObject(ctx.body);
        if (!verifyPassword(typeof b.currentPassword === 'string' ? b.currentPassword : '', user.password_hash)) {
          throw fieldError('当前密码不正确', 'currentPassword');
        }
        const nextProblem = passwordProblem(b.newPassword);
        if (nextProblem) throw fieldError(nextProblem, 'newPassword');
        if (b.newPassword === b.currentPassword) throw fieldError('新密码不能与当前密码相同', 'newPassword');
        const now = new Date().toISOString();
        ctx.db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(b.newPassword), now, user.id);
        ctx.db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(user.id, user.session_token_hash);
        sendJson(ctx.res, 200, { ok: true, message: '密码已更新，其他设备已退出登录' });
      },
    },
    {
      method: 'GET', pattern: /^\/api\/public\/poll$/,
      handler: ({ res, user, db: database }) => sendJson(res, 200, getPublicPoll(database, user)),
    },
    {
      method: 'GET', pattern: /^\/api\/public\/showcase$/,
      handler: ({ res, db: database }) => sendJson(res, 200, {
        candidate: getRandomShowcaseCandidate(database),
        serverNow: new Date().toISOString(),
      }),
    },
    {
      method: 'GET', pattern: /^\/api\/public\/search$/,
      handler: (ctx) => {
        const query = cleanText(ctx.url.searchParams.get('q') || '');
        if (!query) {
          sendJson(ctx.res, 200, { query: '', results: [] });
          return;
        }
        if (query.length > 60) throw fieldError('搜索关键词不能超过 60 个字符', 'q');
        const escaped = query.replace(/[\\%_]/g, '\\$&');
        const pattern = `%${escaped}%`;
        const rows = ctx.db.prepare(`
          SELECT c.*, p.title AS poll_title FROM candidates c
          JOIN polls p ON p.id = c.poll_id
          WHERE p.status <> 'draft' AND (
            c.title LIKE ? ESCAPE '\\'
            OR c.artist LIKE ? ESCAPE '\\'
            OR c.genre_tags LIKE ? ESCAPE '\\'
            OR c.description LIKE ? ESCAPE '\\'
          )
          ORDER BY p.is_featured DESC, p.id ASC, c.sort_order ASC, c.id ASC
          LIMIT 30
        `).all(pattern, pattern, pattern, pattern);
        sendJson(ctx.res, 200, {
          query,
          results: rows.map((row) => ({
            id: Number(row.id),
            pollId: Number(row.poll_id),
            pollTitle: row.poll_title,
            title: row.title,
            artist: row.artist,
            releaseDate: row.release_date || '',
            genreTags: parseTags(row.genre_tags),
            description: row.description || '',
            coverUrl: candidateCoverUrl(row),
          })),
        });
      },
    },
    {
      method: 'GET', pattern: /^\/api\/public\/awards$/,
      handler: ({ res, db: database }) => {
        const now = Date.now();
        const awards = listPublicAwards(database, now);
        const defaultAwardId = awards.find((award) => award.isFeatured)?.id ?? awards[0]?.id ?? null;
        const project = getAwardContent(database, config);
        sendJson(res, 200, {
          project: {
            title: project.title,
            tagline: project.tagline,
            description: project.description,
          },
          awards,
          defaultAwardId,
          serverNow: new Date(now).toISOString(),
        });
      },
    },
    {
      method: 'GET', pattern: /^\/api\/public\/awards\/(\d+)$/,
      handler: (ctx) => sendJson(ctx.res, 200, getPublicPoll(ctx.db, ctx.user, Date.now(), Number(ctx.params[0]))),
    },
    { method: 'GET', pattern: /^\/api\/submissions\/mine$/, handler: apiMySubmissions },
    { method: 'GET', pattern: /^\/api\/submissions\/album-search$/, handler: apiSubmissionAlbumSearch },
    { method: 'POST', pattern: /^\/api\/submissions\/from-web$/, handler: apiCreateSubmissionFromWeb },
    { method: 'POST', pattern: /^\/api\/submissions$/, handler: apiCreateSubmission, upload: true },
    {
      method: 'POST', pattern: /^\/api\/ballots$/, handler: apiBallot,
    },
    { method: 'GET', pattern: /^\/api\/admin\/submissions$/, handler: apiAdminSubmissions },
    { method: 'POST', pattern: /^\/api\/admin\/submissions\/(\d+)\/approve$/, handler: apiAdminApproveSubmission },
    { method: 'POST', pattern: /^\/api\/admin\/submissions\/(\d+)\/reject$/, handler: apiAdminRejectSubmission },
    { method: 'GET', pattern: /^\/api\/admin\/album-search$/, handler: apiAdminAlbumSearch },
    { method: 'POST', pattern: /^\/api\/admin\/album-import$/, handler: apiAdminAlbumImport },
    {
      method: 'GET', pattern: /^\/api\/admin\/polls$/,
      handler: (ctx) => { requireCreator(ctx); sendJson(ctx.res, 200, { polls: listPolls(ctx.db) }); },
    },
    {
      method: 'GET', pattern: /^\/api\/admin\/content$/,
      handler: (ctx) => {
        requireCreator(ctx);
        sendJson(ctx.res, 200, { project: getAwardContent(ctx.db, config) });
      },
    },
    {
      method: 'PATCH', pattern: /^\/api\/admin\/content$/,
      handler: (ctx) => {
        requireCreator(ctx);
        const b = requireObject(ctx.body);
        const current = getAwardContent(ctx.db, config);
        const next = {
          title: Object.hasOwn(b, 'title') ? cleanText(b.title) : current.title,
          tagline: Object.hasOwn(b, 'tagline') ? cleanText(b.tagline) : current.tagline,
          description: Object.hasOwn(b, 'description') ? cleanText(b.description) : current.description,
          keywords: Object.hasOwn(b, 'keywords') ? cleanText(b.keywords) : current.keywords,
        };
        if (next.title.length < 2 || next.title.length > 100) throw fieldError('项目名称需为 2–100 个字符', 'title');
        if (next.tagline.length > 160) throw fieldError('项目标语不能超过 160 个字符', 'tagline');
        if (next.description.length > 3000) throw fieldError('项目介绍不能超过 3000 个字符', 'description');
        if (next.keywords.length > 600) throw fieldError('搜索关键词不能超过 600 个字符', 'keywords');
        setAwardContent(ctx.db, next);
        sendJson(ctx.res, 200, { project: next });
      },
    },
    { method: 'POST', pattern: /^\/api\/admin\/polls$/, handler: apiAdminCreatePoll },
    { method: 'PATCH', pattern: /^\/api\/admin\/polls\/(\d+)$/, handler: apiAdminUpdatePoll },
    { method: 'DELETE', pattern: /^\/api\/admin\/polls\/(\d+)$/, handler: apiAdminDeletePoll },
    { method: 'POST', pattern: /^\/api\/admin\/polls\/(\d+)\/feature$/, handler: apiAdminFeaturePoll },
    { method: 'GET', pattern: /^\/api\/admin\/polls\/(\d+)\/results$/, handler: apiAdminResults },
    { method: 'GET', pattern: /^\/api\/admin\/polls\/(\d+)\/ballots$/, handler: apiAdminBallots },
    { method: 'GET', pattern: /^\/api\/admin\/polls\/(\d+)\/export$/, handler: apiAdminExport },
    { method: 'POST', pattern: /^\/api\/admin\/polls\/(\d+)\/candidates$/, handler: apiAdminCreateCandidate, upload: true },
    { method: 'POST', pattern: /^\/api\/admin\/polls\/(\d+)\/reorder$/, handler: apiAdminReorder },
    { method: 'PATCH', pattern: /^\/api\/admin\/candidates\/(\d+)$/, handler: apiAdminUpdateCandidate, upload: true },
    { method: 'DELETE', pattern: /^\/api\/admin\/candidates\/(\d+)$/, handler: apiAdminDeleteCandidate },
    {
      method: 'GET', pattern: /^\/api\/covers\/candidate-(\d+)\.svg$/,
      handler: (ctx) => {
        const candidateId = Number(ctx.params[0]);
        const row = ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').get(candidateId);
        if (!row) throw new AppError(404, '封面不存在', 'NOT_FOUND');
        const svg = renderCover({
          title: row.title,
          artist: row.artist,
          accent: normalizeAccent(row.accent),
          variant: row.cover_variant,
          number: Number(row.sort_order) + 1,
        });
        ctx.res.statusCode = 200;
        ctx.res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        ctx.res.setHeader('Content-Length', Buffer.byteLength(svg));
        ctx.res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
        ctx.res.end(svg);
      },
    },
    {
      method: 'GET', pattern: /^\/api\/covers\/preview\.svg$/,
      handler: (ctx) => {
        const title = String(ctx.url.searchParams.get('title') || '未命名专辑').slice(0, 80);
        const artist = String(ctx.url.searchParams.get('artist') || '未知音乐人').slice(0, 80);
        const accent = normalizeAccent(ctx.url.searchParams.get('accent') || 'signal');
        const variant = Number.parseInt(ctx.url.searchParams.get('variant') || '0', 10);
        const number = Math.max(1, Number.parseInt(ctx.url.searchParams.get('number') || '1', 10) || 1);
        const svg = renderCover({ title, artist, accent, variant, number });
        ctx.res.statusCode = 200;
        ctx.res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        ctx.res.setHeader('Content-Length', Buffer.byteLength(svg));
        ctx.res.setHeader('Cache-Control', 'no-store');
        ctx.res.end(svg);
      },
    },
  ];

  function serveStatic(ctx) {
    const { req, res, url, config: cfg } = ctx;
    if (!['GET', 'HEAD'].includes(req.method || 'GET')) {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Method Not Allowed');
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Bad Request');
      return;
    }
    if (pathname === '/') pathname = '/index.html';
    else if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
    else if (pathname === '/favicon.ico') pathname = '/assets/favicon.svg';

    if (pathname === '/robots.txt') {
      const body = Buffer.from([
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        '',
        `Sitemap: ${cfg.siteUrl}/sitemap.xml`,
        '',
      ].join('\n'));
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Content-Length', body.length);
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    if (pathname === '/sitemap.xml') {
      const latest = db.prepare('SELECT MAX(updated_at) AS latest FROM polls').get()?.latest;
      const lastmod = latest ? String(latest).slice(0, 10) : new Date().toISOString().slice(0, 10);
      const body = Buffer.from(buildSitemapXml(cfg.siteUrl, lastmod, db));
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Content-Length', body.length);
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    let filePath;
    let cacheControl = 'no-cache';
    if (pathname.startsWith('/uploads/')) {
      const file = pathname.slice('/uploads/'.length);
      if (!/^[a-f0-9]{24}\.(png|jpg|webp)$/.test(file)) {
        sendNotFound(ctx);
        return;
      }
      filePath = path.join(cfg.uploadsDir, file);
      cacheControl = 'public, max-age=31536000, immutable';
      res.setHeader('Content-Security-Policy', "default-src 'none'");
    } else {
      const relative = pathname.replace(/^\/+/, '');
      filePath = path.resolve(cfg.publicDir, relative);
      if (!filePath.startsWith(`${path.resolve(cfg.publicDir)}${path.sep}`) && filePath !== path.resolve(cfg.publicDir)) {
        sendNotFound(ctx);
        return;
      }
    }
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      sendNotFound(ctx);
      return;
    }
    if (!stat.isFile()) {
      sendNotFound(ctx);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    let body;
    try {
      body = fs.readFileSync(filePath);
    } catch {
      sendNotFound(ctx);
      return;
    }
    if (ext === '.html') {
      let html = body.toString('utf8').replaceAll('__SITE_URL__', cfg.siteUrl);
      if (pathname === '/index.html') {
        const seo = buildHomeSeo(db, cfg, ctx.url);
        const tokens = {
          __SEO_TITLE__: seo.title,
          __SEO_DESCRIPTION__: seo.description,
          __SEO_KEYWORDS__: seo.keywords,
          __SEO_CANONICAL__: seo.canonical,
          __SEO_OG_TITLE__: seo.ogTitle,
          __SEO_OG_DESCRIPTION__: seo.ogDescription,
          __SEO_OG_URL__: seo.ogUrl,
          __SEO_OG_IMAGE__: seo.ogImage,
          __SEO_TWITTER_TITLE__: seo.twitterTitle,
          __SEO_TWITTER_DESCRIPTION__: seo.twitterDescription,
          __SEO_TWITTER_IMAGE__: seo.twitterImage,
        };
        for (const [token, value] of Object.entries(tokens)) {
          html = html.split(token).join(escapeHtmlText(value));
        }
        html = html.split('__SEO_JSON_LD__').join(seo.jsonLd);
        html = html.replace('<!--SEO_FALLBACK-->', buildNoscriptIndex(db, config));
      }
      body = Buffer.from(html, 'utf8');
    }
    const etag = ext === '.html'
      ? `W/"${crypto.createHash('sha1').update(body).digest('hex')}"`
      : `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Length', body.length);
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  }

  function sendNotFound(ctx) {
    const { req, res } = ctx;
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>404 · 声浪 SOUNDWAVE</title><body style="margin:0;background:#111;color:#f4efe5;font-family:Arial,\'Microsoft YaHei\',sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center"><main><div style="font:900 96px/1 Arial,sans-serif;color:#d8ff3e">404</div><h1 style="font-size:28px;margin:20px 0 10px">这里没有声音。</h1><p style="color:#aaa79e;margin:0 0 26px">你访问的页面不存在，或已经被移动。</p><a href="/" style="display:inline-block;background:#ff5a36;color:#111;text-decoration:none;font-weight:800;padding:14px 24px">← 回到投票首页</a></main></body></html>';
    res.end(req.method === 'HEAD' ? undefined : html);
  }

  async function handler(req, res) {
    const started = performance.now();
    applyBaseHeaders(res);
    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Bad Request');
      return;
    }
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    res.on('finish', () => {
      if (isApi && !url.pathname.startsWith('/api/covers/') && url.pathname !== '/api/health') {
        const elapsed = Math.round(performance.now() - started);
        console.log(`[api] ${req.method} ${url.pathname} ${res.statusCode} ${elapsed}ms`);
      }
    });
    const ctx = {
      req,
      res,
      url,
      db,
      config,
      secret,
      limiter,
      ip: clientIp(req, config),
      proto: requestProto(req, config),
      user: null,
      body: {},
      params: [],
    };
    if (isApi) {
      try {
        await handleApi(ctx);
      } catch (error) {
        if (res.writableEnded) return;
        if (error instanceof AppError) {
          sendError(res, error);
        } else {
          console.error(`[error] ${req.method} ${url.pathname}:`, error);
          sendError(res, new AppError(500, '服务器暂时开小差了，请稍后再试', 'INTERNAL_ERROR'));
        }
      }
      return;
    }
    try {
      serveStatic(ctx);
    } catch (error) {
      console.error('[static] 处理失败：', error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      }
      if (!res.writableEnded) res.end('Internal Server Error');
    }
  }

  return {
    config,
    db,
    handler,
    close: () => closeDatabase(db),
  };
}

export { createApp, formatShanghai, maskIdentifier };
