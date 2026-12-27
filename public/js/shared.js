document.documentElement.classList.add('js');

const ICONS = {
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  arrowUpRight: '<path d="M7 17 17 7M7 7h10v10"/>',
  check: '<path d="m5 12 4.5 4.5L19 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1L8 9.7a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="m3 3 18 18M10.6 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.5 17.5 0 0 1-3 3.9M6.4 6.4A17.6 17.6 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 4.1-.9M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.2"/>',
  alert: '<path d="M12 3 2.5 20h19L12 3z"/><path d="M12 9v5M12 17.2v.2"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.8L16 9"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0V4zM7 6H3v2a4 4 0 0 0 4 4M17 6h4v2a4 4 0 0 1-4 4"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h7M15 18h5"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="13" cy="18" r="2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/>',
  trash: '<path d="M3 6h18M8 6V3h8v3M19 6l-1 15H6L5 6M10 11v5M14 11v5"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  star: '<path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3L12 17.2 6.4 20.2l1.1-6.3L2.9 9.4l6.3-.9L12 2.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  ballot: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 11 3 3 7-7"/>',
  play: '<path d="m8 5 11 7-11 7V5z"/>',
  headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1v-5zM20 14h-3v6h2a1 1 0 0 0 1-1v-5z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.7-4M4 4v4h4M4 13a8 8 0 0 0 14.7 4M20 20v-4h-4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/>',
  trendUp: '<path d="m3 17 6-6 4 4 8-8M15 7h6v6"/>',
};

export function icon(name, size = 18, className = '') {
  const body = ICONS[name] || '';
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export async function api(path, { method = 'GET', body } = {}) {
  const init = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    const error = new Error('网络连接失败，请确认网站服务已启动后重试');
    error.status = 0;
    throw error;
  }
  const contentType = response.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    data = await response.text().catch(() => '');
  }
  if (!response.ok) {
    const error = new Error(data && typeof data === 'object' && data.error ? data.error : `请求失败（${response.status}）`);
    error.status = response.status;
    error.code = data && typeof data === 'object' ? data.code : '';
    error.fields = data && typeof data === 'object' ? data.fields : null;
    error.retryAfter = data && typeof data === 'object' ? data.retryAfter : null;
    error.data = data;
    throw error;
  }
  return data;
}

export function toast(message, type = 'info', duration = 3800) {
  let region = document.getElementById('toast-region');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toast-region';
    region.className = 'toast-region';
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'false');
    document.body.appendChild(region);
  }
  const iconName = type === 'success' ? 'checkCircle' : type === 'error' ? 'alert' : type === 'loading' ? 'refresh' : 'info';
  const node = document.createElement('div');
  node.className = `toast toast--${type}`;
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  node.innerHTML = `<span class="toast__icon">${icon(iconName, 18, type === 'loading' ? 'spin' : '')}</span><span class="toast__text"></span>`;
  $('.toast__text', node).textContent = message;
  region.appendChild(node);
  requestAnimationFrame(() => node.classList.add('is-show'));
  const remove = () => {
    node.classList.remove('is-show');
    setTimeout(() => node.remove(), 260);
  };
  const timer = setTimeout(remove, duration);
  node.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
  return { close: remove };
}

export function buttonLoading(button, loading) {
  if (!button) return;
  if (loading) {
    if (!button.classList.contains('is-loading')) button.dataset.wasDisabled = button.disabled ? '1' : '0';
    button.classList.add('is-loading');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  } else {
    button.classList.remove('is-loading');
    button.disabled = button.dataset.wasDisabled === '1';
    button.removeAttribute('aria-busy');
  }
}

export function debounce(fn, delay = 180) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

const shanghaiFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function dateParts(iso) {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const map = {};
  for (const part of shanghaiFormatter.formatToParts(date)) map[part.type] = part.value;
  return { year: map.year, month: map.month, day: map.day, hour: map.hour, minute: map.minute, second: map.second };
}

export function formatDate(iso) {
  const p = dateParts(iso);
  return p ? `${p.year}.${p.month}.${p.day}` : '—';
}

export function formatDateTime(iso, { seconds = false } = {}) {
  const p = dateParts(iso);
  if (!p) return '—';
  return `${p.year}.${p.month}.${p.day} ${p.hour}:${p.minute}${seconds ? `:${p.second}` : ''}`;
}

export function formatTime(iso) {
  const p = dateParts(iso);
  return p ? `${p.hour}:${p.minute}` : '—';
}

export function formatReleaseDate(value) {
  if (!value) return '发行日期待定';
  const [y, m, d] = String(value).split('-');
  if (!y || !m || !d) return value;
  return `${y}.${m}.${d} 发行`;
}

export function formatChineseDate(iso) {
  const p = dateParts(iso);
  return p ? `${p.year} 年 ${Number(p.month)} 月 ${Number(p.day)} 日` : '—';
}

export function formatShortDateCN(iso) {
  const p = dateParts(iso);
  return p ? `${Number(p.month)} 月 ${Number(p.day)} 日` : '—';
}

export function toShanghaiInput(iso) {
  const p = dateParts(iso);
  return p ? `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` : '';
}

export function fromShanghaiInput(value) {
  if (!value) return null;
  const normalized = String(value).length === 16 ? `${value}:00+08:00` : `${value}+08:00`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return new Intl.NumberFormat('zh-CN').format(n);
}

export function pad2(value) {
  return String(Math.max(0, Number(value) || 0)).padStart(2, '0');
}

export function countdownParts(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  return {
    total,
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

export function compactDuration(milliseconds) {
  const parts = countdownParts(milliseconds);
  if (parts.total <= 0) return '0 秒';
  if (parts.days > 0) return `${parts.days} 天 ${parts.hours} 小时`;
  if (parts.hours > 0) return `${parts.hours} 小时 ${parts.minutes} 分钟`;
  if (parts.minutes > 0) return `${parts.minutes} 分钟 ${parts.seconds} 秒`;
  return `${parts.seconds} 秒`;
}

export const STATUS_META = {
  draft: { label: '草稿', tone: 'neutral' },
  scheduled: { label: '即将开始', tone: 'blue' },
  open: { label: '投票进行中', tone: 'green' },
  closed: { label: '已结束', tone: 'dark' },
  ended: { label: '已结束', tone: 'dark' },
};

export function statusMeta(status) {
  return STATUS_META[status] || { label: status || '未知', tone: 'neutral' };
}

export function initials(name) {
  const text = String(name || '听').trim();
  return Array.from(text).slice(0, 1).join('').toUpperCase() || '听';
}

export function rulesFor(status) {
  if (status === 'open') return '投票进行中 · 截止前可修改选票';
  if (status === 'scheduled') return '投票尚未开始';
  if (status === 'draft') return '投票筹备中';
  return '投票已经结束';
}

let revealObserver = null;
export function initReveal() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof IntersectionObserver === 'undefined') {
    document.querySelectorAll('[data-reveal]').forEach((node) => node.classList.add('is-visible'));
    return;
  }
  revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
        observedReveals.delete(entry.target);
      }
    }
  }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
  observeReveals(document);
}

const observedReveals = new WeakSet();
export function observeReveals(root = document) {
  const nodes = root.matches?.('[data-reveal]') ? [root] : Array.from(root.querySelectorAll?.('[data-reveal]') || []);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  for (const node of nodes) {
    if (observedReveals.has(node)) continue;
    observedReveals.add(node);
    if (reduced || !revealObserver) {
      node.classList.add('is-visible');
    } else {
      revealObserver.observe(node);
    }
  }
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 继续尝试兼容方案
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

export const ACCENTS = [
  { key: 'signal', label: '信号橙黑', bg: '#111111', fg: '#f4efe5', accent: '#ff5a36' },
  { key: 'acid', label: '酸柠绿', bg: '#d8ff3e', fg: '#11120e', accent: '#ff5a36' },
  { key: 'cobalt', label: '电光蓝', bg: '#2747f5', fg: '#f4efe5', accent: '#ff5a36' },
  { key: 'rose', label: '荧光粉', bg: '#ff6888', fg: '#17120f', accent: '#f6edd9' },
  { key: 'ochre', label: '赭石黄', bg: '#e7b44d', fg: '#17130c', accent: '#c83a18' },
  { key: 'teal', label: '深海青', bg: '#0b6460', fg: '#f4efe5', accent: '#ffd046' },
  { key: 'violet', label: '迷幻紫', bg: '#6647f5', fg: '#f4efe5', accent: '#ffb22e' },
  { key: 'mono', label: '纸本白', bg: '#f0ebdf', fg: '#151515', accent: '#ff5a36' },
];

export function accentLabel(key) {
  return ACCENTS.find((entry) => entry.key === key)?.label || key;
}
