import {
  $, $$, api, esc, icon, toast, buttonLoading, initReveal, observeReveals,
  formatDate, formatDateTime, formatTime, formatReleaseDate, formatNumber, pad2,
  countdownParts, statusMeta, initials, copyText,
} from './shared.js';

const state = {
  config: null,
  user: null,
  data: null,
  project: {
    title: '2026最佳中国摇滚评选',
    tagline: '把年度唱片，交给每一双耳朵。',
    description: '不设唯一的总冠军。每一个分奖独立提名、独立投票，让同一张唱片可以在不同的坐标里，被听见不止一次。',
  },
  awards: [],
  awardId: null,
  serverOffset: 0,
  lastStatus: null,
  pendingAction: null,
  authNext: null,
  view: 'cover',
  refreshing: false,
  submittingAuth: false,
  albumId: null,
  vote: { picks: [], saved: [], saving: false },
  mySubmissions: [],
  submission: { coverDataUrl: null, saving: false },
  submissionSearch: {
    query: '',
    source: 'netease',
    loading: false,
    searched: false,
    results: [],
    error: '',
    importingId: null,
  },
  search: { query: '', results: [], loading: false, searched: false, error: '' },
  auth: {
    mode: 'login',
    channel: 'email',
    loginMethod: 'password',
    timerId: null,
    timerButtonId: null,
    timerDeadline: 0,
    lastCodePurpose: null,
    justAuthenticated: false,
  },
};

const els = {};
let booted = false;

function cacheElements() {
  Object.assign(els, {
    header: $('#site-header'),
    menuToggle: $('#menu-toggle'),
    mobileMenu: $('#mobile-menu'),
    indexCurrentAward: $('#index-current-award'),
    navAuth: $('#nav-auth'),
    mobileAuth: $('#mobile-auth'),
    heroStatus: $('#hero-status'),
    heroStatusText: $('#hero-status-text'),
    heroPollTitle: $('#hero-poll-title'),
    heroLede: $('#hero-lede'),
    heroAbout: $('#hero-about'),
    heroEnterBtn: $('#hero-enter-btn'),
    heroCoverBtn: $('#hero-cover-btn'),
    heroCoverImg: $('#hero-cover-img'),
    heroCoverCaption: $('#hero-cover-caption'),
    awardsOverview: $('#awards-overview'),
    awardsHeading: $('#awards-heading'),
    awardsOverviewIntro: $('#awards-overview-intro'),
    awardsList: $('#awards-list'),
    awardContext: $('#award-context'),
    awardContextTitle: $('#award-context-title'),
    awardContextMeta: $('#award-context-meta'),
    submissionView: $('#submission-view'),
    submissionInner: $('#submission-inner'),
    searchForm: $('#site-search-form'),
    searchInput: $('#site-search-input'),
    searchHint: $('#site-search-hint'),
    searchStatus: $('#site-search-status'),
    searchResults: $('#site-search-results'),
    statBallots: $('#stat-ballots'),
    statCandidates: $('#stat-candidates'),
    statParticipants: $('#stat-participants'),
    heroDeadlineLabel: $('#hero-deadline-label'),
    heroDeadlineDate: $('#hero-deadline-date'),
    cdDays: $('#cd-days'),
    cdHours: $('#cd-hours'),
    cdMinutes: $('#cd-minutes'),
    cdSeconds: $('#cd-seconds'),
    albumIntro: $('#album-intro'),
    candidateCount: $('#candidate-count'),
    albumRuleText: $('#album-rule-text'),
    resultsText: $('#results-text'),
    methodRuleTag: $('#method-rule-tag'),
    methodRuleTitle: $('#method-rule-title'),
    methodRuleText: $('#method-rule-text'),
    methodRuleFoot: $('#method-rule-foot'),
    pollNotice: $('#poll-notice'),
    pollNoticeText: $('#poll-notice-text'),
    albumGrid: $('#album-grid'),
    albumEmpty: $('#album-empty'),
    albumEmptyTitle: $('#album-empty-title'),
    albumEmptyText: $('#album-empty-text'),
    rosterPreview: $('#roster-preview'),
    rosterPreviewImg: $('#roster-preview-img'),
    rosterPreviewCaption: $('#roster-preview-caption'),
    resultTotalBallots: $('#result-total-ballots'),
    resultTotalPoints: $('#result-total-points'),
    resultTotalPeople: $('#result-total-people'),
    resultsRule: $('#results-rule'),
    resultsUpdated: $('#results-updated'),
    resultsBody: $('#results-body'),
    authDialog: $('#auth-dialog'),
    authForm: $('#auth-form'),
    authHeading: $('#auth-heading'),
    authIntro: $('#auth-intro'),
    authContext: $('#auth-context'),
    authContextText: $('#auth-context-text'),
    authIdentifier: $('#auth-identifier'),
    authIdentifierLabel: $('#auth-identifier-label'),
    authPassword: $('#auth-password'),
    authLoginCode: $('#auth-login-code'),
    authRegisterNickname: $('#auth-register-nickname'),
    authRegisterCode: $('#auth-register-code'),
    authRegisterPassword: $('#auth-register-password'),
    authRegisterConfirm: $('#auth-register-confirm'),
    authAgree: $('#auth-agree'),
    authError: $('#auth-error'),
    authDevCode: $('#auth-dev-code'),
    authSubmit: $('#auth-submit'),
    authSubmitLabel: $('#auth-submit-label'),
    authDemo: $('#auth-demo'),
    authStrength: $('#auth-strength'),
    authStrengthText: $('#auth-strength-text'),
    loginPasswordGroup: $('#auth-login-password-group'),
    loginCodeGroup: $('#auth-login-code-group'),
    registerGroup: $('#auth-register-group'),
    loginCodeBtn: $('#auth-login-code-btn'),
    registerCodeBtn: $('#auth-register-code-btn'),
    registerCodeLabel: $('#auth-register-code-label'),
    voteDialog: $('#vote-dialog'),
    voteHeading: $('#vote-heading'),
    votePollName: $('#vote-poll-name'),
    voteDeadline: $('#vote-deadline'),
    voteSaveState: $('#vote-save-state'),
    votePicksList: $('#vote-picks-list'),
    voteBrowseList: $('#vote-browse-list'),
    voteBrowseCount: $('#vote-browse-count'),
    voteScoring: $('#vote-scoring'),
    voteSubmit: $('#vote-submit'),
    voteSubmitLabel: $('#vote-submit-label'),
    albumDialog: $('#album-dialog'),
    albumDialogCover: $('#album-dialog-cover'),
    albumDialogKicker: $('#album-dialog-kicker'),
    albumDialogTitle: $('#album-dialog-title'),
    albumDialogArtist: $('#album-dialog-artist'),
    albumDialogTags: $('#album-dialog-tags'),
    albumDialogDesc: $('#album-dialog-desc'),
    albumDialogListen: $('#album-dialog-listen'),
    albumDialogRank: $('#album-dialog-rank'),
    albumDialogScore: $('#album-dialog-score'),
    albumDialogFirst: $('#album-dialog-first'),
    albumDialogPick: $('#album-dialog-pick'),
    albumDialogNote: $('#album-dialog-note'),
    passwordDialog: $('#password-dialog'),
    passwordForm: $('#password-form'),
    passwordCurrent: $('#password-current'),
    passwordNew: $('#password-new'),
    passwordConfirm: $('#password-confirm'),
    passwordError: $('#password-error'),
    passwordSubmit: $('#password-submit'),
    rulesDialog: $('#rules-dialog'),
  });
}

function setText(elementOrId, text) {
  const el = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
  if (el) el.textContent = text;
}

function setHidden(elementOrId, hidden) {
  const el = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
  if (el) el.hidden = hidden;
}

function getPoll() {
  return state.data?.poll || null;
}

function getCandidates() {
  return state.data?.candidates || [];
}

function candidateById(id) {
  return getCandidates().find((candidate) => Number(candidate.id) === Number(id)) || null;
}

function getMyPickIds() {
  return Array.isArray(state.data?.myBallot?.candidateIds) ? state.data.myBallot.candidateIds.map(Number) : [];
}

function nowMs() {
  return Date.now() + state.serverOffset;
}

function currentStatus(at = nowMs()) {
  const poll = getPoll();
  if (!poll) return 'none';
  if (poll.rawStatus === 'draft') return 'draft';
  if (poll.rawStatus === 'closed') return 'closed';
  const start = Date.parse(poll.startAt);
  const end = Date.parse(poll.endAt);
  if (Number.isFinite(start) && at < start) return 'scheduled';
  if (Number.isFinite(end) && at > end) return 'ended';
  return 'open';
}

function maxChoices() {
  return getPoll()?.maxChoices || 3;
}

function rankWord(index) {
  return ['第一选择', '第二选择', '第三选择', '第四选择', '第五选择'][index] || `第 ${index + 1} 选择`;
}

function avatarVariant(id) {
  return ['', 'avatar--acid', 'avatar--cobalt', 'avatar--rose'][Number(id) % 4] || '';
}

function voteButtonLabel() {
  const status = currentStatus();
  if (status === 'none') return '暂无投票';
  if (status === 'scheduled') return '投票尚未开始';
  if (status === 'draft') return '投票筹备中';
  if (status === 'ended' || status === 'closed') return '投票已结束';
  if (!state.user) return '登录后投票';
  if (state.user.role === 'creator') return '创作者账号不参与投票';
  if (state.data?.myBallot) return '已投票 · 修改选票';
  return maxChoices() === 1 ? '投出我的这一票' : '投出我的年度前三';
}

function updateVoteCtas() {
  const status = currentStatus();
  const label = voteButtonLabel();
  $$('[data-vote-open]').forEach((button) => {
    const labelNode = button.querySelector('[data-vote-label]');
    if (labelNode) labelNode.textContent = label;
    else if (button.tagName === 'BUTTON') button.textContent = label;
    button.disabled = status !== 'open';
    if (status !== 'open') button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    if (button.tagName === 'BUTTON') {
      button.title = status === 'scheduled'
        ? `投票将于 ${formatDateTime(getPoll()?.startAt)} 开始`
        : status === 'ended' || status === 'closed'
          ? '本场投票已经结束'
          : '';
    }
  });
}

/* ── 导航与账号菜单 ─────────────────────────────────── */
function accountMenuMarkup(user) {
  const items = [];
  if (user.role === 'creator') {
    items.push(`<a href="/admin">${icon('settings', 17)}创作者工作台</a>`);
  } else {
    items.push(`<button type="button" data-action="my-ballot">${icon('ballot', 17)}我的选票</button>`);
  }
  items.push(`<button type="button" data-action="change-password">${icon('lock', 17)}修改密码</button>`);
  items.push(`<button type="button" class="is-danger" data-action="logout">${icon('logout', 17)}退出登录</button>`);
  return `
    <div class="account">
      <button class="account-btn" id="account-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="account-menu">
        <span class="avatar ${avatarVariant(user.id)}">${esc(initials(user.nickname))}</span>
        <span class="account-btn__name">${esc(user.nickname)}</span>
        ${icon('chevronDown', 15)}
      </button>
      <div class="account-menu" id="account-menu" hidden>
        <div class="account-menu__head">
          <strong>${esc(user.nickname)}</strong>
          <span>${user.role === 'creator' ? '创作者 · 投票发布与管理' : '认证听审 · 一人一票'}</span>
        </div>
        ${items.join('')}
      </div>
    </div>
  `;
}

function mobileAccountMarkup(user) {
  const actionItems = [];
  if (user.role === 'creator') {
    actionItems.push(`<a href="/admin">${icon('settings', 17)}创作者工作台 <span aria-hidden="true">→</span></a>`);
  } else {
    actionItems.push(`<button type="button" data-action="my-ballot">${icon('ballot', 17)}我的选票 <span aria-hidden="true">→</span></button>`);
  }
  actionItems.push(`<button type="button" data-action="change-password">${icon('lock', 17)}修改密码</button>`);
  actionItems.push(`<button type="button" data-action="logout">${icon('logout', 17)}退出登录</button>`);
  return `
    <div class="mobile-account">
      <div class="mobile-account__head">
        <span class="avatar ${avatarVariant(user.id)}">${esc(initials(user.nickname))}</span>
        <div>
          <strong>${esc(user.nickname)}</strong>
          <small>${user.role === 'creator' ? '创作者 · 可发布与管理投票' : '认证听审 · 一个账号一票'}</small>
        </div>
      </div>
      ${actionItems.join('')}
    </div>
  `;
}

function syncCreatorLinks() {
  const isCreator = state.user?.role === 'creator';
  $$('[data-creator-only]').forEach((link) => {
    link.hidden = !isCreator;
  });
}

function renderAuthSurfaces() {
  syncCreatorLinks();
  if (state.user) {
    els.navAuth.innerHTML = accountMenuMarkup(state.user);
    els.mobileAuth.innerHTML = mobileAccountMarkup(state.user);
  } else {
    els.navAuth.innerHTML = `
      <div class="nav-guest">
        <button class="nav-login" type="button" data-open-auth="login">登录</button>
        <button class="btn btn--ink btn--sm" type="button" data-open-auth="register">注册投票</button>
      </div>
    `;
    els.mobileAuth.innerHTML = `
      <div class="mobile-guest">
        <button class="btn btn--outline" type="button" data-open-auth="login">登录</button>
        <button class="btn btn--ink" type="button" data-open-auth="register">注册成为听审</button>
      </div>
    `;
  }
  renderSubmissionView();
}

function closeAccountMenu() {
  const menu = $('#account-menu');
  const button = $('#account-btn');
  if (menu) menu.hidden = true;
  if (button) button.setAttribute('aria-expanded', 'false');
}

const menuIcon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
const closeIcon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

function closeMobileMenu() {
  if (!els.mobileMenu) return;
  els.mobileMenu.hidden = true;
  els.menuToggle.setAttribute('aria-expanded', 'false');
  els.menuToggle.setAttribute('aria-label', '打开菜单');
  els.menuToggle.innerHTML = menuIcon;
}

function toggleMobileMenu() {
  const willOpen = els.mobileMenu.hidden;
  els.mobileMenu.hidden = !willOpen;
  els.menuToggle.setAttribute('aria-expanded', String(willOpen));
  els.menuToggle.setAttribute('aria-label', willOpen ? '关闭菜单' : '打开菜单');
  els.menuToggle.innerHTML = willOpen ? closeIcon : menuIcon;
  if (willOpen) closeAccountMenu();
}

function openMobileMenu() {
  if (!els.mobileMenu || !els.mobileMenu.hidden) return;
  toggleMobileMenu();
}

const INDEX_VIEWS = new Set(['cover', 'awards', 'albums', 'search', 'rankings', 'method', 'submit']);

function viewFromLocation() {
  const hash = window.location.hash.replace(/^#/, '');
  return INDEX_VIEWS.has(hash) ? hash : 'cover';
}

function setView(view, { updateHistory = true, scroll = true } = {}) {
  const next = INDEX_VIEWS.has(view) ? view : 'cover';
  state.view = next;
  document.body.dataset.view = next;
  $$('[data-index-view]', els.mobileMenu).forEach((link) => {
    const active = link.dataset.indexView === next;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (updateHistory) {
    const path = `${window.location.pathname}${window.location.search}${next === 'cover' ? '' : `#${next}`}`;
    window.history.replaceState({}, '', path);
  }
  if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  if (next === 'submit') renderSubmissionView();
  if (next === 'search') {
    renderSearchView();
    window.setTimeout(() => els.searchInput?.focus(), 80);
  }
}

/* ── 奖项项目：一个总项目，多个独立分奖 ───────────────── */
function renderProjectIntro() {
  const project = state.project || {};
  const title = project.title || '2026最佳中国摇滚评选';
  if (els.heroPollTitle) els.heroPollTitle.textContent = title;
  if (els.heroLede) els.heroLede.textContent = project.tagline || '把年度唱片，交给每一双耳朵。';
  if (els.heroAbout) els.heroAbout.textContent = project.description || '';
  if (els.awardsHeading) els.awardsHeading.textContent = title;
  if (els.awardsOverviewIntro) els.awardsOverviewIntro.textContent = project.description || '';
  document.title = `${title} · 声浪 SOUNDWAVE｜NINJATIGER · renyin`;
}

let heroShowcaseSeq = 0;
async function refreshHeroCover() {
  const seq = ++heroShowcaseSeq;
  try {
    const data = await api('/api/public/showcase');
    if (seq !== heroShowcaseSeq) return;
    const candidate = data.candidate;
    if (candidate) {
      els.heroCoverImg.src = candidate.coverUrl;
      els.heroCoverImg.alt = `${candidate.artist}《${candidate.title}》专辑封面`;
      els.heroCoverCaption.textContent = `${candidate.artist}《${candidate.title}》`;
    } else {
      els.heroCoverImg.src = '/assets/cover-placeholder.svg';
      els.heroCoverImg.alt = '等待下一张候选专辑';
      els.heroCoverCaption.textContent = '候选专辑即将公布';
    }
    delete els.heroCoverBtn.dataset.albumId;
    els.heroCoverBtn.disabled = false;
    els.heroCoverBtn.setAttribute('aria-label', candidate ? `翻开听审目录 · 封面：${candidate.artist}《${candidate.title}》` : '翻开听审目录');
  } catch (error) {
    console.warn('[showcase]', error);
  }
}

/* ── 听众投稿：提交后进入创作者审核 ───────────────────── */
const SUBMISSION_STATUS_LABELS = { pending: '待审核', approved: '已通过', rejected: '未通过' };

function submissionAwards() {
  return state.awards.filter((award) => {
    const status = award.effectiveStatus || award.status;
    return ['open', 'scheduled'].includes(status);
  });
}

function submissionWebSearchMarkup() {
  const search = state.submissionSearch;
  const sources = [
    { value: 'netease', label: '网易云音乐' },
    { value: 'itunes', label: 'Apple Music / iTunes' },
    { value: 'musicbrainz', label: 'MusicBrainz' },
  ];
  return `
    <section class="submission-web-search" aria-labelledby="submission-web-search-heading">
      <div class="submission-web-search__head">
        <span class="kicker">SEARCH &amp; RECOMMEND · 网络搜索推荐</span>
        <h3 id="submission-web-search-heading">不用手打资料，搜到就推荐。</h3>
        <p>输入专辑名或音乐人，在网易云音乐等公开来源找到专辑。点「推荐这张」后，系统会自动补全豆瓣简介、详细曲风、网易云链接和封面，再交给创作者审核。</p>
      </div>
      <form class="submission-web-search__form" id="submission-web-search-form" role="search">
        <label class="sr-only" for="submission-web-search-input">搜索专辑关键词</label>
        <input id="submission-web-search-input" type="search" maxlength="80" placeholder="专辑名、音乐人…" value="${esc(search.query)}" autocomplete="off">
        <label class="sr-only" for="submission-web-search-source">专辑来源</label>
        <select id="submission-web-search-source">
          ${sources.map((source) => `<option value="${source.value}"${search.source === source.value ? ' selected' : ''}>${source.label}</option>`).join('')}
        </select>
        <button class="btn btn--outline" id="submission-web-search-netease" type="button">从网易云搜索</button>
        <button class="btn btn--ink" id="submission-web-search-btn" type="submit">搜索专辑</button>
      </form>
      <p class="submission-web-search__status" id="submission-web-search-status" role="status" aria-live="polite"></p>
      <div id="submission-web-search-results"></div>
    </section>
  `;
}

function renderSubmissionView() {
  if (!els.submissionInner) return;
  const user = state.user;
  const heading = `
    <header class="submission-head">
      <span class="kicker">SUBMIT AN ALBUM · 听众投稿</span>
      <h2 id="submission-heading">把那张专辑，交给听审。</h2>
      <p>你听见了一张值得被留下的专辑吗？把它的资料交给创作者审核。审核通过后，它会进入对应分奖的候选专辑列表，由所有听审一起投票。</p>
    </header>
  `;
  if (!user) {
    els.submissionInner.innerHTML = `${heading}
      <div class="submission-gate">
        <span class="submission-gate__mark" aria-hidden="true">↗</span>
        <h2>先登录，再投稿。</h2>
        <p>投稿需要听众账号。登录后可以填写专辑资料、上传封面，并在「我的投稿」里查看审核进度。</p>
        <div class="submission-gate__actions">
          <button class="btn btn--ink" type="button" data-open-auth="login">登录后投稿</button>
          <button class="btn btn--outline" type="button" data-open-auth="register">注册成为听审</button>
        </div>
      </div>`;
    return;
  }
  if (user.role === 'creator') {
    els.submissionInner.innerHTML = `${heading}
      <div class="submission-gate">
        <span class="submission-gate__mark" aria-hidden="true">!</span>
        <h2>创作者账号不参与投稿。</h2>
        <p>请退出后使用听众账号投稿，再到工作台的「投稿审核」里处理投稿。</p>
      </div>`;
    return;
  }

  const awards = submissionAwards();
  const coverSrc = state.submission.coverDataUrl || '/assets/cover-placeholder.svg';
  const form = awards.length ? `
    <form class="submission-form" id="submission-form" novalidate>
      <div class="submission-form__main">
        <div class="submission-form__head">
          <span class="kicker">ALBUM FOR REVIEW · 专辑资料</span>
          <h2>让它被听见。</h2>
          <p>带 <span aria-hidden="true">*</span> 的项目必填。提交后不会立即出现在候选列表里，需要创作者审核通过。</p>
        </div>
        <div class="field">
          <label for="submission-award">投稿到哪个分奖 <span aria-hidden="true">*</span></label>
          <select id="submission-award" name="award" required>
            ${awards.map((award) => `<option value="${award.id}">${esc(award.title)}</option>`).join('')}
          </select>
        </div>
        <div class="submission-form__two">
          <div class="field">
            <label for="submission-title">专辑名称 <span aria-hidden="true">*</span></label>
            <input id="submission-title" name="title" type="text" maxlength="80" autocomplete="off" required>
          </div>
          <div class="field">
            <label for="submission-artist">音乐人 / 乐队 <span aria-hidden="true">*</span></label>
            <input id="submission-artist" name="artist" type="text" maxlength="80" autocomplete="off" required>
          </div>
        </div>
        <div class="submission-form__two">
          <div class="field">
            <label for="submission-release">发行日期 <small>可选</small></label>
            <input id="submission-release" name="releaseDate" type="date">
          </div>
          <div class="field">
            <label for="submission-tags">风格标签 <small>可选，最多 3 个，用逗号分隔</small></label>
            <input id="submission-tags" name="genreTags" type="text" maxlength="60" placeholder="例如：自赏、噪音摇滚">
          </div>
        </div>
        <div class="field">
          <label for="submission-description">推荐理由 / 专辑介绍 <small>可选，最多 3000 字</small></label>
          <textarea id="submission-description" name="description" maxlength="3000" rows="4" placeholder="这张专辑为什么值得被放进年度候选？"></textarea>
        </div>
        <div class="field">
          <label for="submission-listen">试听 / 专辑详情链接 <small>可选，需以 http:// 或 https:// 开头</small></label>
          <input id="submission-listen" name="listenUrl" type="url" maxlength="500" placeholder="https://…">
        </div>
      </div>
      <aside class="submission-form__cover">
        <span class="kicker">COVER · 封面</span>
        <img id="submission-cover-preview" src="${esc(coverSrc)}" alt="投稿专辑的封面预览" width="420" height="420">
        <p class="submission-cover__hint">可选。上传 jpg、png 或 webp 图片，系统会自动裁成方形并压缩；没有封面时审核通过后会生成原创封面。</p>
        <input class="sr-only" id="submission-cover-file" type="file" accept="image/jpeg,image/png,image/webp">
        <div class="submission-cover__actions">
          <label class="btn btn--outline btn--sm" for="submission-cover-file">选择封面图片</label>
          <button class="btn btn--sm submission-cover__clear" id="submission-cover-clear" type="button" ${state.submission.coverDataUrl ? '' : 'hidden'}>移除封面</button>
        </div>
        <p class="submission-cover__name" id="submission-cover-name">${state.submission.coverDataUrl ? '已选择封面' : '尚未选择封面'}</p>
      </aside>
      <p class="submission-error" id="submission-error" role="alert" hidden></p>
      <div class="submission-form__foot">
        <p>所有投稿都会先进入待审核状态。评审结果只会通过「我的投稿」告知，不会公开展示投稿人的账号信息。</p>
        <button class="btn btn--signal" id="submission-submit" type="submit">提交审核 <span aria-hidden="true">→</span></button>
      </div>
    </form>` : `
    <div class="submission-gate">
      <span class="submission-gate__mark" aria-hidden="true">×</span>
      <h2>目前没有可投稿的分奖。</h2>
      <p>已经结束或尚未公开的分奖不接收投稿。等创作者开放或恢复一个分奖后再来投稿。</p>
    </div>`;

  const mine = state.mySubmissions.length ? `
    <section class="submission-mine" aria-labelledby="submission-mine-heading">
      <div class="submission-mine__head">
        <span class="kicker">MY SUBMISSIONS · 我的投稿</span>
        <h2 id="submission-mine-heading">审核进度</h2>
      </div>
      <div class="submission-mine__list">
        ${state.mySubmissions.map((item) => {
          const label = SUBMISSION_STATUS_LABELS[item.status] || item.status;
          return `
            <article class="submission-mine__item">
              <img src="${esc(item.coverUrl)}" alt="" width="56" height="56" loading="lazy">
              <div class="submission-mine__info">
                <strong>${esc(item.title)}</strong>
                <small>${esc(item.artist)} · ${esc(item.pollTitle || '投稿分奖')}</small>
              </div>
              <span class="submission-status is-${esc(item.status)}">${esc(label)}</span>
            </article>
          `;
        }).join('')}
      </div>
    </section>` : '';

  const webSearch = awards.length ? submissionWebSearchMarkup() : '';
  els.submissionInner.innerHTML = `${heading}${webSearch}${form}${mine}`;
  bindSubmissionForm();
  renderSubmissionSearchResults();
}

function showSubmissionError(message) {
  const box = els.submissionInner?.querySelector('#submission-error');
  if (!box) {
    toast(message, 'error', 4200);
    return;
  }
  box.textContent = message;
  box.hidden = false;
}

let submissionSearchSeq = 0;

function submissionSearchSourceLabel(source) {
  if (source === 'netease') return '网易云音乐';
  if (source === 'itunes') return 'APPLE MUSIC';
  return 'MUSICBRAINZ';
}

function renderSubmissionSearchResults() {
  const status = els.submissionInner?.querySelector('#submission-web-search-status');
  const resultsBox = els.submissionInner?.querySelector('#submission-web-search-results');
  if (!status || !resultsBox) return;
  const search = state.submissionSearch;
  if (search.loading) {
    status.textContent = '正在搜索公开音乐数据库…';
    resultsBox.innerHTML = '';
    return;
  }
  if (search.error) {
    status.textContent = '';
    resultsBox.innerHTML = `<p class="submission-web-search__empty">${esc(search.error)}</p>`;
    return;
  }
  if (!search.searched) {
    status.textContent = '';
    resultsBox.innerHTML = '';
    return;
  }
  status.textContent = search.results.length
    ? `找到 ${search.results.length} 张专辑，点「推荐这张」交给创作者审核。`
    : '没有找到匹配的专辑，可以换个关键词或来源。';
  if (!search.results.length) {
    resultsBox.innerHTML = '<p class="submission-web-search__empty">换关键词，或改用其他来源再试一次。</p>';
    return;
  }
  resultsBox.innerHTML = `<div class="submission-web-search__list">${search.results.map((item) => {
    const key = `${item.source}:${item.id}`;
    const busy = search.importingId === key;
    const tags = Array.isArray(item.genreTags) ? item.genreTags : [];
    return `
      <article class="submission-web-result">
        <img src="${esc(item.coverUrl || '/assets/cover-placeholder.svg')}" alt="${esc(item.artist)}《${esc(item.title)}》专辑封面" width="60" height="60" loading="lazy">
        <div class="submission-web-result__body">
          <span class="submission-web-result__source">${submissionSearchSourceLabel(item.source)}</span>
          <strong>${esc(item.title)}</strong>
          <small>${esc(item.artist)}${item.releaseDate ? ` · ${esc(item.releaseDate)}` : ''}</small>
          ${tags.length ? `<span class="submission-web-result__tags">${tags.map((tag) => `<i>${esc(tag)}</i>`).join('')}</span>` : ''}
        </div>
        <button class="btn btn--outline btn--sm" type="button" data-submission-web-source="${esc(item.source)}" data-submission-web-id="${esc(item.id)}" ${search.importingId ? 'disabled' : ''}>${busy ? '正在推荐…' : '推荐这张'}</button>
      </article>
    `;
  }).join('')}</div>`;
}

async function searchSubmissionAlbums(form) {
  const input = form.querySelector('#submission-web-search-input');
  const sourceSelect = form.querySelector('#submission-web-search-source');
  const query = (input?.value || '').trim().slice(0, 80);
  const source = sourceSelect?.value || 'netease';
  if (!query) {
    state.submissionSearch.error = '请输入专辑或音乐人关键词。';
    state.submissionSearch.loading = false;
    state.submissionSearch.searched = false;
    renderSubmissionSearchResults();
    input?.focus();
    return;
  }
  const seq = ++submissionSearchSeq;
  state.submissionSearch = { query, source, loading: true, searched: false, results: [], error: '', importingId: null };
  renderSubmissionSearchResults();
  try {
    const data = await api(`/api/submissions/album-search?source=${encodeURIComponent(source)}&q=${encodeURIComponent(query)}`);
    if (seq !== submissionSearchSeq) return;
    state.submissionSearch = {
      ...state.submissionSearch,
      loading: false,
      searched: true,
      results: Array.isArray(data.results) ? data.results : [],
      error: '',
    };
  } catch (error) {
    if (seq !== submissionSearchSeq) return;
    state.submissionSearch = {
      ...state.submissionSearch,
      loading: false,
      searched: true,
      results: [],
      error: error.message || '搜索失败，请稍后再试。',
    };
  }
  renderSubmissionSearchResults();
}

async function importSubmissionWebAlbum(source, externalId) {
  if (state.submissionSearch.importingId) return;
  const pollId = Number(els.submissionInner?.querySelector('#submission-award')?.value || 0);
  if (!pollId) {
    state.submissionSearch.error = '请先选择要推荐的分奖。';
    renderSubmissionSearchResults();
    return;
  }
  const key = `${source}:${externalId}`;
  state.submissionSearch.importingId = key;
  state.submissionSearch.error = '';
  renderSubmissionSearchResults();
  try {
    const response = await api('/api/submissions/from-web', {
      method: 'POST',
      body: { source, id: externalId, pollId },
    });
    state.submissionSearch.importingId = null;
    const missing = [];
    if (response.enrichment && response.enrichment.doubanDescriptionFound === false) missing.push('豆瓣简介未匹配');
    if (response.enrichment && response.enrichment.neteaseFound === false) missing.push('网易云链接未匹配');
    toast(`《${response.submission.title}》已推荐，等待创作者审核${missing.length ? `（${missing.join('、')}）` : ''}。`, 'success', 5400);
    state.submissionSearch = { query: '', source: state.submissionSearch.source, loading: false, searched: false, results: [], error: '', importingId: null };
    await loadMySubmissions();
  } catch (error) {
    state.submissionSearch.importingId = null;
    state.submissionSearch.error = error.message || '推荐失败，请稍后再试。';
    renderSubmissionSearchResults();
    if (error.code === 'AUTH_REQUIRED') {
      state.user = null;
      renderAuthSurfaces();
      openAuth({ mode: 'login', message: '请先登录后再推荐专辑。' });
    }
  }
}

function bindSubmissionForm() {
  const searchForm = els.submissionInner?.querySelector('#submission-web-search-form');
  if (searchForm) {
    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      searchSubmissionAlbums(searchForm);
    });
    searchForm.querySelector('#submission-web-search-netease')?.addEventListener('click', () => {
      const sourceSelect = searchForm.querySelector('#submission-web-search-source');
      if (sourceSelect) sourceSelect.value = 'netease';
      searchSubmissionAlbums(searchForm);
    });
  }
  els.submissionInner?.querySelector('#submission-web-search-results')?.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-submission-web-source]') : null;
    if (!button || button.disabled) return;
    importSubmissionWebAlbum(button.dataset.submissionWebSource, button.dataset.submissionWebId);
  });
  const form = els.submissionInner?.querySelector('#submission-form');
  if (!form) return;
  form.addEventListener('submit', handleSubmissionSubmit);
  const fileInput = form.querySelector('#submission-cover-file');
  const clearButton = form.querySelector('#submission-cover-clear');
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressSubmissionCover(file);
      state.submission.coverDataUrl = dataUrl;
      const preview = form.querySelector('#submission-cover-preview');
      const name = form.querySelector('#submission-cover-name');
      if (preview) preview.src = dataUrl;
      if (name) name.textContent = file.name || '已选择封面';
      if (clearButton) clearButton.hidden = false;
      const errorBox = form.querySelector('#submission-error');
      if (errorBox) errorBox.hidden = true;
    } catch (error) {
      showSubmissionError(error.message);
    } finally {
      fileInput.value = '';
    }
  });
  clearButton?.addEventListener('click', () => {
    state.submission.coverDataUrl = null;
    const preview = form.querySelector('#submission-cover-preview');
    const name = form.querySelector('#submission-cover-name');
    if (preview) preview.src = '/assets/cover-placeholder.svg';
    if (name) name.textContent = '尚未选择封面';
    clearButton.hidden = true;
    if (fileInput) fileInput.value = '';
  });
}

function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片读取失败，请换一张图片后重试。'));
    image.src = url;
  });
}

async function compressSubmissionCover(file) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('封面仅支持 JPG、PNG 或 WebP 图片。');
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('原始图片不能超过 10MB，请压缩后再上传。');
  const objectUrl = URL.createObjectURL(file);
  let image;
  try {
    image = await loadImageFromUrl(objectUrl);
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const side = Math.min(width, height);
  if (!side || !width || !height) {
    URL.revokeObjectURL(objectUrl);
    throw new Error('无法识别这张图片的尺寸，请换一张图片。');
  }
  const output = Math.min(1000, side);
  const canvas = document.createElement('canvas');
  canvas.width = output;
  canvas.height = output;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, output, output);
  URL.revokeObjectURL(objectUrl);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
  if (!blob) throw new Error('图片处理失败，请换一张图片后重试。');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('图片处理失败，请换一张图片后重试。'));
    reader.readAsDataURL(blob);
  });
  if (dataUrl.length > 3_400_000) throw new Error('图片处理后仍然过大，请换一张更小的图片。');
  return dataUrl;
}

async function handleSubmissionSubmit(event) {
  event.preventDefault();
  if (state.submission.saving) return;
  const form = event.currentTarget;
  const value = (id) => form.querySelector(`#${id}`)?.value.trim() ?? '';
  const payload = {
    pollId: Number(value('submission-award')),
    title: value('submission-title'),
    artist: value('submission-artist'),
    releaseDate: value('submission-release'),
    genreTags: value('submission-tags').split(/[,，、]/).map((tag) => tag.trim()).filter(Boolean),
    description: value('submission-description'),
    listenUrl: value('submission-listen'),
  };
  if (state.submission.coverDataUrl) payload.coverDataUrl = state.submission.coverDataUrl;
  if (!payload.pollId) {
    showSubmissionError('请选择要投稿的分奖。');
    return;
  }
  if (!payload.title || payload.title.length > 80) {
    showSubmissionError('请填写专辑名称（不超过 80 个字符）。');
    form.querySelector('#submission-title')?.focus();
    return;
  }
  if (!payload.artist || payload.artist.length > 80) {
    showSubmissionError('请填写音乐人或乐队名称（不超过 80 个字符）。');
    form.querySelector('#submission-artist')?.focus();
    return;
  }
  const button = form.querySelector('#submission-submit');
  state.submission.saving = true;
  buttonLoading(button, true);
  try {
    await api('/api/submissions', { method: 'POST', body: payload });
    state.submission.saving = false;
    state.submission.coverDataUrl = null;
    buttonLoading(button, false);
    toast('投稿已提交，等待创作者审核。通过后会进入候选专辑列表。', 'success', 4200);
    await loadMySubmissions();
  } catch (error) {
    state.submission.saving = false;
    buttonLoading(button, false);
    showSubmissionError(error.message || '提交失败，请稍后再试。');
    if (error.code === 'AUTH_REQUIRED') {
      state.user = null;
      renderAuthSurfaces();
      openAuth({ mode: 'login', message: '请先登录后再投稿。' });
    }
  }
}

async function loadMySubmissions() {
  if (!state.user || state.user.role !== 'participant') {
    state.mySubmissions = [];
    renderSubmissionView();
    return;
  }
  try {
    const data = await api('/api/submissions/mine');
    state.mySubmissions = Array.isArray(data.submissions) ? data.submissions : [];
  } catch (error) {
    console.warn('[submissions]', error);
    if (error.code === 'AUTH_REQUIRED') {
      state.user = null;
      state.mySubmissions = [];
      renderAuthSurfaces();
      return;
    }
  }
  renderSubmissionView();
}

/* ── 站内搜索：跨分奖匹配专辑名、音乐人、风格和介绍 ─────── */
let siteSearchSeq = 0;

function renderSearchView() {
  if (!els.searchStatus || !els.searchResults) return;
  const search = state.search;
  if (search.loading) {
    els.searchStatus.textContent = '正在搜索…';
    els.searchResults.innerHTML = '';
    return;
  }
  if (search.error) {
    els.searchStatus.textContent = '';
    els.searchResults.innerHTML = `<p class="site-search__empty">${esc(search.error)}</p>`;
    return;
  }
  if (!search.searched) {
    els.searchStatus.textContent = '';
    els.searchResults.innerHTML = '';
    return;
  }
  els.searchStatus.textContent = search.results.length
    ? `找到 ${search.results.length} 张与「${search.query}」相关的专辑`
    : `没有找到与「${search.query}」相关的专辑`;
  if (!search.results.length) {
    els.searchResults.innerHTML = '<p class="site-search__empty">换个关键词试试，比如《夜航西飞》、野渡，或者“后摇”。</p>';
    return;
  }
  els.searchResults.innerHTML = search.results.map((item) => {
    const tags = Array.isArray(item.genreTags) ? item.genreTags : [];
    const description = String(item.description || '').replace(/\s+/g, ' ').trim();
    const excerpt = description.length > 120 ? `${description.slice(0, 120)}…` : description;
    return `
      <button class="search-result" type="button" data-search-result data-award-id="${item.pollId}" data-candidate-id="${item.id}">
        <img src="${esc(item.coverUrl)}" alt="${esc(item.artist)}《${esc(item.title)}》专辑封面" width="88" height="88" loading="lazy">
        <span class="search-result__body">
          <span class="search-result__award">${esc(item.pollTitle)}</span>
          <strong class="search-result__title">${esc(item.title)}</strong>
          <span class="search-result__artist">${esc(item.artist)}${item.releaseDate ? ` · ${esc(item.releaseDate)}` : ''}</span>
          ${tags.length ? `<span class="search-result__tags">${tags.map((tag) => `<i>${esc(tag)}</i>`).join('')}</span>` : ''}
          ${excerpt ? `<span class="search-result__desc">${esc(excerpt)}</span>` : ''}
        </span>
        <span class="search-result__arrow" aria-hidden="true">↗</span>
      </button>
    `;
  }).join('');
}

async function handleSiteSearchSubmit(event) {
  event.preventDefault();
  const query = (els.searchInput?.value || '').trim().slice(0, 60);
  if (!query) {
    state.search = { query: '', results: [], loading: false, searched: false, error: '' };
    renderSearchView();
    els.searchInput?.focus();
    return;
  }
  const seq = ++siteSearchSeq;
  state.search = { query, results: [], loading: true, searched: false, error: '' };
  renderSearchView();
  try {
    const data = await api(`/api/public/search?q=${encodeURIComponent(query)}`);
    if (seq !== siteSearchSeq) return;
    state.search = {
      query,
      results: Array.isArray(data.results) ? data.results : [],
      loading: false,
      searched: true,
      error: '',
    };
  } catch (error) {
    if (seq !== siteSearchSeq) return;
    state.search = { query, results: [], loading: false, searched: true, error: error.message || '搜索失败，请稍后重试。' };
  }
  renderSearchView();
}

async function openSearchResult(awardId, candidateId) {
  if (!state.awards.some((award) => Number(award.id) === Number(awardId))) {
    toast('这张专辑所在的分奖已不在公开列表中。', 'info', 3200);
    return;
  }
  await selectAward(awardId);
  if (Number(state.awardId) !== Number(awardId) || !getCandidates().some((candidate) => Number(candidate.id) === Number(candidateId))) {
    toast('没有找到这张候选专辑。', 'info', 3000);
    return;
  }
  openAlbum(Number(candidateId));
}

function renderAwardsList() {
  if (!els.awardsList) return;
  if (!state.awards.length) {
    els.awardsList.innerHTML = '<p class="awards-empty">本届分奖还在筹备中。</p>';
    return;
  }
  els.awardsList.innerHTML = state.awards.map((award, index) => {
    const status = award.effectiveStatus || award.status;
    const subtitle = award.subtitle && award.subtitle !== state.project.title ? award.subtitle : '';
    return `
      <button class="award-row${Number(award.id) === Number(state.awardId) ? ' is-current' : ''}" type="button" data-award-select="${Number(award.id)}">
        <span class="award-row__no">${pad2(index + 1)}</span>
        <span class="award-row__body">
          <span class="award-row__title">${esc(award.title)}</span>
          ${subtitle ? `<span class="award-row__subtitle">${esc(subtitle)}</span>` : ''}
        </span>
        <span class="award-row__side">
          <span class="award-row__status">${esc(statusMeta(status).label)}</span>
          <span class="award-row__count">${pad2(award.candidateCount ?? 0)} 张候选 · ${formatNumber(award.ballotCount ?? 0)} 张选票</span>
        </span>
        <span class="award-row__arrow" aria-hidden="true">↗</span>
      </button>
    `;
  }).join('');
}

function updateAwardContext() {
  const poll = getPoll();
  const summary = state.awards.find((award) => Number(award.id) === Number(state.awardId)) || null;
  const title = poll?.title || summary?.title || '分奖即将公布';
  if (els.awardContextTitle) els.awardContextTitle.textContent = title;
  if (els.awardContextMeta) {
    let text = '';
    if (poll) {
      const status = poll.effectiveStatus || currentStatus();
      text = `${statusMeta(status).label} · ${getCandidates().length} 张候选 · ${formatNumber(state.data?.stats?.ballots ?? 0)} 张选票`;
    } else if (summary) {
      text = `${statusMeta(summary.effectiveStatus || summary.status).label} · ${pad2(summary.candidateCount ?? 0)} 张候选 · ${formatNumber(summary.ballotCount ?? 0)} 张选票`;
    }
    els.awardContextMeta.textContent = text;
  }
  if (els.indexCurrentAward) {
    els.indexCurrentAward.textContent = poll?.title ? `当前分奖 · ${poll.title}` : '选择你想翻开的一页。';
  }
}

function updateAwardSummaryFromData(data) {
  const poll = data?.poll;
  if (!poll) return;
  const summary = state.awards.find((award) => Number(award.id) === Number(poll.id));
  if (!summary) return;
  summary.candidateCount = data.stats?.candidates ?? summary.candidateCount;
  summary.ballotCount = data.stats?.ballots ?? summary.ballotCount;
  summary.effectiveStatus = poll.effectiveStatus || summary.effectiveStatus;
  summary.status = poll.rawStatus || summary.status;
  summary.isFeatured = Boolean(poll.isFeatured);
}

async function loadAwards() {
  try {
    const data = await api('/api/public/awards');
    if (data.project) state.project = { ...state.project, ...data.project };
    state.awards = Array.isArray(data.awards) ? data.awards : [];
    const requested = Number(new URLSearchParams(window.location.search).get('award'));
    const preferred = state.awards.find((award) => Number(award.id) === requested)?.id
      ?? data.defaultAwardId
      ?? state.awards[0]?.id
      ?? null;
    if (state.awardId === null || !state.awards.some((award) => Number(award.id) === Number(state.awardId))) {
      state.awardId = preferred === null ? null : Number(preferred);
    }
  } catch (error) {
    console.warn('[awards]', error);
    state.awards = [];
  }
  renderProjectIntro();
  renderAwardsList();
  updateAwardContext();
  renderSubmissionView();
}

async function selectAward(awardId) {
  const nextId = Number(awardId);
  if (!state.awards.some((award) => Number(award.id) === nextId)) return;
  closeMobileMenu();
  if (Number(state.awardId) === nextId) {
    setView('albums');
    return;
  }
  const previous = { awardId: state.awardId, data: state.data, lastStatus: state.lastStatus };
  const url = new URL(window.location.href);
  state.awardId = nextId;
  state.vote = { picks: [], saved: [], saving: false };
  state.albumId = null;
  url.searchParams.set('award', String(nextId));
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash || ''}`);
  const ok = await loadPoll();
  if (!ok) {
    state.awardId = previous.awardId;
    state.data = previous.data;
    state.lastStatus = previous.lastStatus;
    const restore = new URL(window.location.href);
    if (previous.awardId == null) restore.searchParams.delete('award');
    else restore.searchParams.set('award', String(previous.awardId));
    window.history.replaceState({}, '', `${restore.pathname}${restore.search}${restore.hash || ''}`);
    renderAwardsList();
    updateAwardContext();
    return;
  }
  setView('albums');
}

/* ── 加载首页数据 ───────────────────────────────────── */
async function loadPoll({ silent = false } = {}) {
  if (state.refreshing) return false;
  state.refreshing = true;
  let ok = false;
  try {
    const data = await api(state.awardId == null ? '/api/public/poll' : `/api/public/awards/${state.awardId}`);
    state.data = data;
    if (state.awardId == null && data.poll) state.awardId = Number(data.poll.id);
    state.serverOffset = Date.parse(data.serverNow) - Date.now();
    state.lastStatus = currentStatus();
    updateAwardSummaryFromData(data);
    renderPoll();
    updateAwardContext();
    renderAwardsList();
    ok = true;
  } catch (error) {
    console.error('[poll]', error);
    if (!silent) renderLoadError(error.message);
    else toast(error.message, 'error');
  } finally {
    state.refreshing = false;
  }
  return ok;
}

function renderLoadError(message) {
  if (!state.data) {
    els.albumGrid.hidden = true;
    els.albumGrid.innerHTML = '';
    els.albumEmpty.hidden = false;
    els.albumEmptyTitle.textContent = '候选专辑没有加载出来。';
    els.albumEmptyText.innerHTML = '';
    els.albumEmptyText.append(document.createTextNode(`${message} `));
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn--outline btn--sm';
    retry.dataset.retryLoad = '1';
    retry.textContent = '重新加载';
    retry.style.marginTop = '12px';
    els.albumEmptyText.appendChild(retry);
    els.resultsBody.innerHTML = '<div class="results-empty"><h3>声量榜暂时离线。</h3><p>请稍后刷新页面，或确认网站服务仍在运行。</p></div>';
    els.resultsUpdated.textContent = '暂时无法获取';
  }
  toast(message, 'error', 5000);
}

function renderPoll() {
  const data = state.data;
  if (!data) return;
  const poll = data.poll;
  if (!poll) {
    renderNoPoll();
    return;
  }
  const status = currentStatus();

  els.albumIntro.textContent = poll.description || '每一张唱片，都是一次认真发声。';
  els.candidateCount.textContent = `${pad2(getCandidates().length)} 张候选专辑`;
  els.albumRuleText.textContent = poll.rule === 'single' ? '单选制 · 选出年度一张' : '排序制 · 选出年度前三';
  if (poll.rule === 'single') {
    els.resultsText.textContent = '每一张选票都会即时计入。每位听审选择一张，每张选票计 1 声量；声量越高，越靠近这项分奖。';
    els.methodRuleTag.textContent = '单选';
    els.methodRuleTitle.textContent = '选出你心中的那一张';
    els.methodRuleText.textContent = '从候选专辑里选出一张。每张选票计 1 声量；得票最高的专辑获得这项分奖。';
    els.methodRuleFoot.textContent = 'PICK YOUR ONE';
  } else {
    els.resultsText.textContent = '每一张选票都会即时计入。第一名得 5 声量，第二名得 3 声量，第三名得 1 声量；声量越高，越靠近这项分奖。';
    els.methodRuleTag.textContent = '排序';
    els.methodRuleTitle.textContent = '排出你的年度前三';
    els.methodRuleText.textContent = '从候选专辑里选出一至三张，按喜爱程度排序。第一选择计 5 声量，第二选择计 3 声量，第三选择计 1 声量。';
    els.methodRuleFoot.textContent = 'RANK YOUR TOP 3';
  }

  els.heroStatus.classList.remove('is-closed', 'is-scheduled');
  const statusLabels = { open: '投票进行中', scheduled: '即将开始', draft: '筹备中', closed: '投票已结束', ended: '投票已结束' };
  els.heroStatusText.textContent = statusLabels[status] || '年度听审';
  if (status === 'closed' || status === 'ended') els.heroStatus.classList.add('is-closed');
  if (status === 'scheduled' || status === 'draft') els.heroStatus.classList.add('is-scheduled');

  els.statBallots.textContent = formatNumber(data.stats.ballots);
  els.statCandidates.textContent = pad2(data.stats.candidates);
  els.statParticipants.textContent = formatNumber(data.stats.participants);

  if (poll.notice && status !== 'draft') {
    els.pollNotice.hidden = false;
    els.pollNoticeText.textContent = poll.notice;
  } else {
    els.pollNotice.hidden = true;
  }

  renderAlbumGrid(status);
  renderResults(status);
  updateVoteCtas();
  updateDeadlineText();
  tickClock();
}

function renderNoPoll() {
  els.heroStatusText.textContent = '等待发布';
  els.heroStatus.classList.add('is-closed');
  els.statBallots.textContent = '0';
  els.statCandidates.textContent = '00';
  els.statParticipants.textContent = '0';
  els.albumIntro.textContent = '新的听审还在准备。创作者发布投票后，候选专辑会出现在这里。';
  els.candidateCount.textContent = '00 张候选专辑';
  els.albumRuleText.textContent = '等待第一场听审';
  els.pollNotice.hidden = true;
  els.albumGrid.hidden = true;
  els.albumGrid.innerHTML = '';
  els.albumEmpty.hidden = false;
  els.albumEmptyTitle.textContent = '还没有发布的投票。';
  els.albumEmptyText.textContent = '创作者可以从工作台发布第一场听审，候选专辑会在这里亮起来。';
  els.resultTotalBallots.textContent = '0';
  els.resultTotalPoints.textContent = '0';
  els.resultTotalPeople.textContent = '0';
  els.resultsUpdated.textContent = '等待创作者发布';
  els.resultsBody.innerHTML = `
    <div class="results-empty">
      <div class="results-empty__disc" aria-hidden="true"></div>
      <h3>舞台已经搭好，<br>只等第一场听审。</h3>
      <p>当前还没有公开的投票。主办方发布后，这里会实时显示大众选出的声量榜。</p>
      <small>WAITING FOR THE FIRST POLL</small>
    </div>
  `;
  setText('cd-days', '--');
  setText('cd-hours', '--');
  setText('cd-minutes', '--');
  setText('cd-seconds', '--');
  els.heroDeadlineDate.textContent = '等待公布';
  updateVoteCtas();
}

function updateRosterPreview(card = null) {
  if (!els.rosterPreview) return;
  const cards = $$('.album-card', els.albumGrid);
  if (!cards.length) {
    els.rosterPreview.hidden = true;
    return;
  }
  const chosen = card || cards.find((item) => item.classList.contains('is-preview')) || cards[0];
  const cover = $('img', chosen);
  const artist = $('.album-artist', chosen)?.textContent.trim() || '';
  const title = $('.album-name', chosen)?.textContent.trim() || '';
  if (cover && els.rosterPreviewImg) {
    const source = cover.getAttribute('src') || '';
    if (els.rosterPreviewImg.getAttribute('src') !== source) els.rosterPreviewImg.setAttribute('src', source);
    els.rosterPreviewImg.alt = cover.getAttribute('alt') || '';
  }
  if (els.rosterPreviewCaption) els.rosterPreviewCaption.textContent = artist ? `${artist} — ${title}` : title;
  els.rosterPreview.hidden = false;
  for (const item of cards) item.classList.toggle('is-preview', item === chosen);
}

function renderAlbumGrid(status) {
  const candidates = getCandidates();
  if (status === 'draft' || candidates.length === 0) {
    els.albumGrid.hidden = true;
    els.albumGrid.innerHTML = '';
    els.albumEmpty.hidden = false;
    updateRosterPreview(null);
    if (status === 'draft') {
      els.albumEmptyTitle.textContent = '这一场听审，正在筹备。';
      els.albumEmptyText.textContent = '候选专辑和开始时间即将公布，请稍后再来。';
    } else {
      els.albumEmptyTitle.textContent = '候选名单正在整理中。';
      els.albumEmptyText.textContent = '等第一张唱片落位，这里就会亮起来。';
    }
    return;
  }

  els.albumEmpty.hidden = true;
  els.albumGrid.hidden = false;
  const picks = getMyPickIds();
  els.albumGrid.innerHTML = candidates.map((candidate, index) => {
    const pickedIndex = picks.indexOf(Number(candidate.id));
    const tags = candidate.genreTags.length
      ? candidate.genreTags.map((tag) => `<span class="album-tag">${esc(tag)}</span>`).join('')
      : '<span class="album-tag">摇滚</span>';
    const scoreText = candidate.score > 0 ? `${formatNumber(candidate.score)} 声量` : '等待第一票';
    return `
      <article class="album-card" data-reveal style="transition-delay:${Math.min(index, 6) * 45}ms">
        <button class="album-cover" type="button" data-album-open="${candidate.id}" aria-label="查看 ${esc(candidate.artist)}《${esc(candidate.title)}》">
          <img src="${esc(candidate.coverUrl)}" alt="${esc(candidate.artist)}《${esc(candidate.title)}》专辑封面" width="1000" height="1000" loading="${index < 4 ? 'eager' : 'lazy'}">
          <span class="album-index">NO. ${pad2(index + 1)}</span>
          ${pickedIndex >= 0 ? `<span class="album-picked">${icon('check', 12)} 我的${rankWord(pickedIndex)}</span>` : ''}
          <span class="album-cover__hover"><span>查看专辑</span><span aria-hidden="true">↗</span></span>
        </button>
        <div class="album-meta">
          <div class="album-artist">${esc(candidate.artist)}</div>
          <button class="album-name" type="button" data-album-open="${candidate.id}">${esc(candidate.title)}</button>
          <div class="album-tags">${tags}</div>
          <p class="album-desc">${esc(candidate.description || '这张专辑的创作手记尚未公布。')}</p>
          <div class="album-foot">
            <span>${esc(formatReleaseDate(candidate.releaseDate))}</span>
            <span class="album-score"><i></i>${esc(scoreText)}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');
  observeReveals(els.albumGrid);
  updateRosterPreview();
}

function resultsRuleText() {
  const poll = getPoll();
  if (!poll) return '';
  if (poll.rule === 'single') {
    return '单选制：每张选票计 1 声量。同分时依次比较候选展示顺序与编号顺序。';
  }
  return '计分：第 1 选择 +5 · 第 2 选择 +3 · 第 3 选择 +1。同分时依次比较首选票、前三票、候选展示顺序。';
}

function renderResults(status = currentStatus()) {
  const data = state.data;
  if (!data?.poll) return;
  const candidates = getCandidates();
  const { stats } = data;
  els.resultTotalBallots.textContent = formatNumber(stats.ballots);
  els.resultTotalPoints.textContent = formatNumber(stats.totalPoints);
  els.resultTotalPeople.textContent = formatNumber(stats.participants);
  els.resultsRule.textContent = resultsRuleText();
  els.resultsUpdated.textContent = stats.updatedAt && stats.ballots > 0
    ? `更新于 ${formatDateTime(stats.updatedAt)}`
    : '等待第一张选票';

  if (stats.ballots === 0 || candidates.length === 0) {
    let title = '第一张选票，正等一个人投下。';
    let text = '选一张最打动你的唱片，给它一个被听见的位置。';
    let action = '';
    let small = 'BE THE FIRST VOICE';
    if (status === 'scheduled') {
      title = '投票尚未开始，先看看候选。';
      text = `听审将于 ${formatDateTime(getPoll().startAt)} 开始，届时就可以投出你的年度选择。`;
      action = '<a class="btn btn--acid" href="#albums">先看候选专辑 <span aria-hidden="true">↓</span></a>';
      small = 'THE VOTE OPENS SOON';
    } else if (status === 'draft') {
      title = '这一场听审还在筹备。';
      text = '开始时间与候选专辑公布后，声量榜会在这里实时生长。';
      small = 'COMING SOON';
    } else if (status === 'closed' || status === 'ended') {
      title = '这一场听审已经落幕。';
      text = '本轮投票已截止，最终声量榜会保留在这里。等待下一场听审开场。';
      small = 'THAT’S A WRAP';
    } else if (candidates.length === 0) {
      title = '候选名单还在整理。';
      text = '等创作者公布候选专辑后，就可以开始投票了。';
      small = 'THE SHORTLIST IS COMING';
    } else {
      action = `<button class="btn btn--signal" type="button" data-vote-open><span data-vote-label>${esc(voteButtonLabel())}</span><span aria-hidden="true">→</span></button>`;
    }
    els.resultsBody.innerHTML = `
      <div class="results-empty">
        <div class="results-empty__disc" aria-hidden="true"></div>
        <h3>${esc(title)}</h3>
        <p>${esc(text)}</p>
        ${action}
        <small>${esc(small)}</small>
      </div>
    `;
    return;
  }

  els.resultsBody.innerHTML = candidates.map((candidate, index) => {
    const isTop = index === 0;
    const barPercent = Math.round(Math.max(0, Math.min(1, candidate.relativeScore || 0)) * 100);
    const breakdown = data.poll.rule === 'single'
      ? `得票 ${formatNumber(candidate.votes)}`
      : `首选 ${formatNumber(candidate.firstChoiceVotes)} · 前三 ${formatNumber(candidate.top3Votes)}`;
    return `
      <button class="result-row${isTop ? ' is-top' : ''}" type="button" data-album-open="${candidate.id}" aria-label="第 ${candidate.rank} 名，${esc(candidate.artist)}《${esc(candidate.title)}》，${formatNumber(candidate.score)} 声量">
        <span class="result-rank">${pad2(candidate.rank)}</span>
        <img class="result-cover" src="${esc(candidate.coverUrl)}" alt="" width="66" height="66" loading="lazy">
        <span class="result-meta">
          <span class="result-artist">${esc(candidate.artist)}</span>
          <span class="result-title">${esc(candidate.title)}</span>
          <span class="result-barline">
            <span class="result-bar"><i style="--bar:${barPercent}%"></i></span>
            <span class="result-breakdown">${esc(breakdown)}</span>
          </span>
        </span>
        <span class="result-score">
          <strong>${formatNumber(candidate.score)}</strong>
          <span>声量 SCORE</span>
        </span>
      </button>
    `;
  }).join('');
}

function updateDeadlineText() {
  const poll = getPoll();
  if (!poll) return;
  const status = currentStatus();
  if (status === 'scheduled' || status === 'draft') {
    els.heroDeadlineDate.textContent = status === 'scheduled' ? `开始 · ${formatDateTime(poll.startAt)}` : '开始时间待公布';
  } else {
    els.heroDeadlineDate.textContent = `截止 · ${formatDateTime(poll.endAt)}`;
  }
}

function tickClock() {
  const poll = getPoll();
  if (!poll) return;
  const status = currentStatus();
  if (state.lastStatus && state.lastStatus !== status) {
    state.lastStatus = status;
    loadPoll({ silent: true });
  }
  if (status === 'open' || status === 'scheduled') {
    const target = status === 'scheduled' ? Date.parse(poll.startAt) : Date.parse(poll.endAt);
    const parts = countdownParts(target - nowMs());
    els.heroDeadlineLabel.textContent = status === 'scheduled' ? '距投票开始' : '距投票截止';
    els.cdDays.textContent = String(parts.days);
    els.cdHours.textContent = pad2(parts.hours);
    els.cdMinutes.textContent = pad2(parts.minutes);
    els.cdSeconds.textContent = pad2(parts.seconds);
  } else if (status === 'draft') {
    els.heroDeadlineLabel.textContent = '投票筹备中';
    els.cdDays.textContent = '--';
    els.cdHours.textContent = '--';
    els.cdMinutes.textContent = '--';
    els.cdSeconds.textContent = '--';
  } else {
    els.heroDeadlineLabel.textContent = '投票已结束';
    els.cdDays.textContent = '00';
    els.cdHours.textContent = '00';
    els.cdMinutes.textContent = '00';
    els.cdSeconds.textContent = '00';
  }
}

/* ── 登录 / 注册 ────────────────────────────────────── */
function authTarget(channel, value) {
  const trimmed = String(value || '').trim();
  return channel === 'email' ? trimmed.toLowerCase() : trimmed.replace(/[\s\-()]/g, '');
}

function validateAuthTarget(channel, value, focus = true) {
  const target = authTarget(channel, value);
  const valid = channel === 'email'
    ? /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target)
    : /^1[3-9]\d{9}$/.test(target.replace(/^\+86/, ''));
  if (!valid) {
    if (focus) {
      focusFieldError(els.authIdentifier);
      showAuthError(channel === 'email' ? '请输入正确的邮箱地址，例如 name@example.com' : '请输入 11 位中国大陆手机号');
      els.authIdentifier.focus();
    }
    return false;
  }
  return true;
}

function showAuthError(message) {
  els.authError.textContent = message;
  els.authError.hidden = false;
}

function clearAuthError() {
  els.authError.hidden = true;
  els.authError.textContent = '';
  $$('.field.has-error', els.authDialog).forEach((field) => field.classList.remove('has-error'));
}

function focusFieldError(input) {
  input?.closest('.field')?.classList.add('has-error');
}

function resetCodeTimer() {
  if (state.auth.timerId) clearInterval(state.auth.timerId);
  state.auth.timerId = null;
  state.auth.timerButtonId = null;
  state.auth.timerDeadline = 0;
  for (const id of ['auth-login-code-btn', 'auth-register-code-btn']) {
    const button = document.getElementById(id);
    if (button) {
      button.disabled = false;
      button.textContent = '获取验证码';
    }
  }
  state.auth.lastCodePurpose = null;
  if (els.authDevCode) {
    els.authDevCode.hidden = true;
    els.authDevCode.innerHTML = '';
  }
}

function startCodeCountdown(buttonId, seconds) {
  if (state.auth.timerId) clearInterval(state.auth.timerId);
  const deadline = Date.now() + Math.max(1, Number(seconds) || 60) * 1000;
  state.auth.timerButtonId = buttonId;
  state.auth.timerDeadline = deadline;
  for (const id of ['auth-login-code-btn', 'auth-register-code-btn']) {
    const button = document.getElementById(id);
    if (!button) continue;
    if (id !== buttonId) {
      button.disabled = false;
      button.textContent = '获取验证码';
    }
  }
  const update = () => {
    const button = document.getElementById(buttonId);
    const remaining = Math.ceil((deadline - Date.now()) / 1000);
    if (remaining > 0) {
      if (button) {
        button.disabled = true;
        button.textContent = `${remaining} 秒后重发`;
      }
    } else {
      clearInterval(state.auth.timerId);
      state.auth.timerId = null;
      state.auth.timerButtonId = null;
      if (button) {
        button.disabled = false;
        button.textContent = '重新获取';
      }
    }
  };
  update();
  state.auth.timerId = setInterval(update, 500);
}

function showDevCode(code, purpose) {
  if (!els.authDevCode) return;
  els.authDevCode.hidden = false;
  els.authDevCode.innerHTML = `<span>本地演示验证码：<strong>${esc(code)}</strong>（仅本机显示，10 分钟内有效）</span><button type="button" data-fill-code="${esc(purpose)}">填入验证码</button>`;
}

function renderDemoBox() {
  const hint = state.config?.demoAdminHint;
  if (!hint || state.auth.mode !== 'login') {
    els.authDemo.hidden = true;
    els.authDemo.innerHTML = '';
    return;
  }
  els.authDemo.hidden = false;
  els.authDemo.innerHTML = `
    <p>本地演示 · 创作者账号已就绪</p>
    <button class="text-btn" type="button" data-fill-demo-admin>填入演示账号</button>
  `;
}

function updatePasswordMeter() {
  const password = els.authRegisterPassword.value;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/\p{L}/u.test(password) && /\d/.test(password)) score += 1;
  if (password.length >= 12 && /[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ['输入密码', '可以更稳一点', '强度不错', '很可靠'];
  els.authStrength.dataset.score = String(password ? score : 0);
  els.authStrengthText.textContent = password ? labels[score] : '输入密码';
}

function setAuthMode(mode, { keepError = false, resetCode = true } = {}) {
  state.auth.mode = mode === 'register' ? 'register' : 'login';
  $$('[data-auth-tab]', els.authDialog).forEach((tab) => {
    const active = tab.dataset.authTab === state.auth.mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  const isLogin = state.auth.mode === 'login';
  els.authHeading.textContent = isLogin ? '欢迎回来，听审。' : '成为年度听审。';
  els.authIntro.textContent = isLogin
    ? '登录你的账号，继续投出年度选择。'
    : '完成邮箱或手机号验证，创建你的参与者账号。';
  els.loginPasswordGroup.hidden = !isLogin || state.auth.loginMethod !== 'password';
  els.loginCodeGroup.hidden = !isLogin || state.auth.loginMethod !== 'code';
  els.registerGroup.hidden = isLogin;
  els.authSubmitLabel.textContent = isLogin ? '登录' : '注册并登录';
  if (!keepError) clearAuthError();
  if (resetCode) resetCodeTimer();
  renderDemoBox();
}

function setAuthChannel(channel, { keepError = false, resetCode = true } = {}) {
  state.auth.channel = channel === 'phone' ? 'phone' : 'email';
  $$('[data-auth-channel]', els.authDialog).forEach((button) => {
    button.classList.toggle('is-active', button.dataset.authChannel === state.auth.channel);
  });
  const isEmail = state.auth.channel === 'email';
  els.authIdentifierLabel.textContent = isEmail ? '邮箱地址' : '手机号';
  els.authIdentifier.type = isEmail ? 'email' : 'tel';
  els.authIdentifier.inputMode = isEmail ? 'email' : 'tel';
  els.authIdentifier.autocomplete = isEmail ? 'email' : 'tel';
  els.authIdentifier.placeholder = isEmail ? 'name@example.com' : '11 位中国大陆手机号';
  els.registerCodeLabel.textContent = isEmail ? '邮箱验证码' : '短信验证码';
  els.authLoginCode.placeholder = isEmail ? '6 位邮箱验证码' : '6 位短信验证码';
  els.authRegisterCode.placeholder = '6 位验证码';
  const config = state.config || {};
  $$('[data-auth-channel]', els.authDialog).forEach((button) => {
    const mode = config.delivery?.[button.dataset.authChannel] || 'unavailable';
    const unavailable = mode === 'unavailable';
    button.disabled = unavailable;
    button.title = unavailable ? '该验证方式尚未配置，请联系主办方' : '';
  });
  if (!keepError) clearAuthError();
  if (resetCode) resetCodeTimer();
}

function firstAvailableChannel() {
  const delivery = state.config?.delivery || {};
  if (delivery.email !== 'unavailable') return 'email';
  if (delivery.phone !== 'unavailable') return 'phone';
  return 'email';
}

function openAuth({ mode = 'login', channel = null, message = '', next = null } = {}) {
  state.authNext = next;
  els.authForm.reset();
  clearAuthError();
  resetCodeTimer();
  state.auth.loginMethod = 'password';
  setAuthMode(mode, { keepError: true, resetCode: false });
  const chosenChannel = channel || state.auth.channel || firstAvailableChannel();
  const delivery = state.config?.delivery || {};
  const finalChannel = delivery[chosenChannel] === 'unavailable' ? firstAvailableChannel() : chosenChannel;
  setAuthChannel(finalChannel, { keepError: true, resetCode: false });
  updatePasswordMeter();
  if (message) {
    els.authContextText.textContent = message;
    els.authContext.hidden = false;
  } else {
    els.authContext.hidden = true;
    els.authContextText.textContent = '';
  }
  if (!els.authDialog.open) els.authDialog.showModal();
  setTimeout(() => els.authIdentifier.focus(), 40);
}

function setLoginMethod(method) {
  state.auth.loginMethod = method === 'code' ? 'code' : 'password';
  els.loginPasswordGroup.hidden = state.auth.mode !== 'login' || state.auth.loginMethod !== 'password';
  els.loginCodeGroup.hidden = state.auth.mode !== 'login' || state.auth.loginMethod !== 'code';
  clearAuthError();
  resetCodeTimer();
}

async function requestAuthCode(purpose) {
  clearAuthError();
  if (!validateAuthTarget(state.auth.channel, els.authIdentifier.value)) return;
  const button = purpose === 'register' ? els.registerCodeBtn : els.loginCodeBtn;
  if (button.disabled) return;
  const target = authTarget(state.auth.channel, els.authIdentifier.value);
  button.classList.add('is-loading');
  button.disabled = true;
  try {
    const response = await api('/api/auth/send-code', {
      method: 'POST',
      body: { channel: state.auth.channel, target, purpose },
    });
    state.auth.lastCodePurpose = purpose;
    startCodeCountdown(button.id, response.resendAfter || 60);
    if (response.devCode) {
      showDevCode(response.devCode, purpose);
    } else {
      els.authDevCode.hidden = true;
      els.authDevCode.innerHTML = '';
      toast('验证码已发送，请查收邮箱或短信。', 'success', 3200);
    }
  } catch (error) {
    if (error.retryAfter) {
      startCodeCountdown(button.id, error.retryAfter);
    } else {
      button.classList.remove('is-loading');
      button.disabled = false;
      button.textContent = '获取验证码';
    }
    showAuthError(error.message);
  } finally {
    button.classList.remove('is-loading');
    if (!state.auth.timerId) button.disabled = false;
  }
}

function validateAuthForm() {
  const mode = state.auth.mode;
  if (!validateAuthTarget(state.auth.channel, els.authIdentifier.value)) return false;
  if (mode === 'login') {
    if (state.auth.loginMethod === 'password') {
      if (!els.authPassword.value) {
        focusFieldError(els.authPassword);
        showAuthError('请输入登录密码');
        els.authPassword.focus();
        return false;
      }
      return true;
    }
    if (!/^\d{6}$/.test(els.authLoginCode.value.trim())) {
      focusFieldError(els.authLoginCode);
      showAuthError('请输入 6 位数字验证码');
      els.authLoginCode.focus();
      return false;
    }
    return true;
  }

  const nickname = els.authRegisterNickname.value.trim();
  if (nickname.length < 2 || nickname.length > 16) {
    focusFieldError(els.authRegisterNickname);
    showAuthError('昵称需为 2–16 个字符');
    els.authRegisterNickname.focus();
    return false;
  }
  if (!/^\d{6}$/.test(els.authRegisterCode.value.trim())) {
    focusFieldError(els.authRegisterCode);
    showAuthError('请输入 6 位数字验证码');
    els.authRegisterCode.focus();
    return false;
  }
  const password = els.authRegisterPassword.value;
  if (password.length < 8 || password.length > 72 || !/\p{L}/u.test(password) || !/\d/.test(password)) {
    focusFieldError(els.authRegisterPassword);
    showAuthError('密码需为 8–72 位，并同时包含字母和数字');
    els.authRegisterPassword.focus();
    return false;
  }
  if (els.authRegisterConfirm.value !== password) {
    focusFieldError(els.authRegisterConfirm);
    showAuthError('两次输入的密码不一致');
    els.authRegisterConfirm.focus();
    return false;
  }
  if (!els.authAgree.checked) {
    showAuthError('请先阅读并勾选同意《投票规则与隐私说明》');
    els.authAgree.focus();
    return false;
  }
  return true;
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (state.submittingAuth) return;
  clearAuthError();
  if (!validateAuthForm()) return;
  const mode = state.auth.mode;
  const channel = state.auth.channel;
  const target = authTarget(channel, els.authIdentifier.value);
  const body = mode === 'login'
    ? (state.auth.loginMethod === 'password'
        ? { channel, target, password: els.authPassword.value }
        : { channel, target, code: els.authLoginCode.value.trim() })
    : {
        channel,
        target,
        code: els.authRegisterCode.value.trim(),
        nickname: els.authRegisterNickname.value.trim().replace(/\s+/g, ' '),
        password: els.authRegisterPassword.value,
        agree: els.authAgree.checked,
      };
  state.submittingAuth = true;
  buttonLoading(els.authSubmit, true);
  try {
    const response = await api(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { method: 'POST', body });
    const next = state.authNext;
    const action = state.pendingAction;
    state.user = response.user;
    state.mySubmissions = [];
    state.submission.coverDataUrl = null;
    state.submissionSearch = { query: '', source: 'netease', loading: false, searched: false, results: [], error: '', importingId: null };
    state.auth.justAuthenticated = true;
    state.authNext = null;
    state.pendingAction = null;
    buttonLoading(els.authSubmit, false);
    state.submittingAuth = false;
    els.authDialog.close();
    closeMobileMenu();
    closeAccountMenu();
    renderAuthSurfaces();
    resetCodeTimer();
    const nickname = state.user.nickname;
    toast(mode === 'register' ? `欢迎加入，${nickname}。你的听审账号已就绪。` : `欢迎回来，${nickname}。`, 'success', 3200);
    await loadPoll({ silent: true });
    await refreshHeroCover();
    await loadMySubmissions();
    if (next && next.startsWith('/admin')) {
      if (state.user.role === 'creator') {
        window.location.assign('/admin');
        return;
      }
      toast('当前登录的是参与者账号，无法进入创作者工作台。请退出后使用创作者账号登录。', 'info', 5200);
      return;
    }
    if (action && action.type === 'vote') {
      if (state.user.role === 'creator') {
        toast('创作者账号不参与投票，请退出后使用参与者账号登录。', 'info', 4800);
      } else {
        openVoteDialog({ addId: action.addId || null });
      }
    }
  } catch (error) {
    buttonLoading(els.authSubmit, false);
    state.submittingAuth = false;
    showAuthError(error.message);
    if (error.fields) {
      const fieldMap = {
        target: els.authIdentifier,
        password: mode === 'register' ? els.authRegisterPassword : els.authPassword,
        nickname: els.authRegisterNickname,
        code: mode === 'register' ? els.authRegisterCode : els.authLoginCode,
      };
      for (const key of Object.keys(error.fields)) {
        if (fieldMap[key]) focusFieldError(fieldMap[key]);
      }
    }
  }
}

async function logout() {
  closeAccountMenu();
  closeMobileMenu();
  try {
    await api('/api/auth/logout', { method: 'POST', body: {} });
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  state.user = null;
  state.mySubmissions = [];
  state.submission.coverDataUrl = null;
  state.submissionSearch = { query: '', source: 'netease', loading: false, searched: false, results: [], error: '', importingId: null };
  renderAuthSurfaces();
  toast('已退出登录。', 'info', 2600);
  await loadPoll({ silent: true });
  await refreshHeroCover();
}

/* ── 修改密码 ────────────────────────────────────────── */
function openPasswordDialog() {
  els.passwordForm.reset();
  els.passwordError.hidden = true;
  els.passwordError.textContent = '';
  $$('.field.has-error', els.passwordForm).forEach((field) => field.classList.remove('has-error'));
  if (!els.passwordDialog.open) els.passwordDialog.showModal();
  setTimeout(() => els.passwordCurrent.focus(), 40);
}

async function handlePasswordSubmit(event) {
  event.preventDefault();
  els.passwordError.hidden = true;
  $$('.field.has-error', els.passwordForm).forEach((field) => field.classList.remove('has-error'));
  const current = els.passwordCurrent.value;
  const next = els.passwordNew.value;
  const confirm = els.passwordConfirm.value;
  const fail = (message, input) => {
    els.passwordError.textContent = message;
    els.passwordError.hidden = false;
    if (input) {
      focusFieldError(input);
      input.focus();
    }
  };
  if (!current) return fail('请输入当前密码', els.passwordCurrent);
  if (next.length < 8 || next.length > 72 || !/\p{L}/u.test(next) || !/\d/.test(next)) {
    return fail('新密码需为 8–72 位，并同时包含字母和数字', els.passwordNew);
  }
  if (next === current) return fail('新密码不能与当前密码相同', els.passwordNew);
  if (next !== confirm) return fail('两次输入的新密码不一致', els.passwordConfirm);
  buttonLoading(els.passwordSubmit, true);
  try {
    await api('/api/auth/password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
    buttonLoading(els.passwordSubmit, false);
    els.passwordDialog.close();
    toast('密码已更新，其他设备上的登录已自动退出。', 'success', 4200);
  } catch (error) {
    buttonLoading(els.passwordSubmit, false);
    fail(error.message);
    if (error.code === 'AUTH_REQUIRED') {
      els.passwordDialog.close();
      state.user = null;
      renderAuthSurfaces();
      openAuth({ mode: 'login', message: '登录状态已过期，请重新登录。' });
    }
  }
}

/* ── 专辑详情 ────────────────────────────────────────── */
function openAlbum(id) {
  const candidate = candidateById(id);
  if (!candidate) return;
  state.albumId = Number(id);
  const index = getCandidates().findIndex((entry) => entry.id === candidate.id);
  const picks = getMyPickIds();
  const pickedIndex = picks.indexOf(Number(candidate.id));
  const status = currentStatus();

  els.albumDialogCover.src = candidate.coverUrl;
  els.albumDialogCover.alt = `${candidate.artist}《${candidate.title}》专辑封面`;
  els.albumDialogKicker.textContent = `CANDIDATE NO. ${pad2(index + 1)} · ${formatReleaseDate(candidate.releaseDate)}`;
  els.albumDialogTitle.textContent = candidate.title;
  els.albumDialogArtist.textContent = candidate.artist;
  els.albumDialogTags.innerHTML = (candidate.genreTags.length ? candidate.genreTags : ['摇滚'])
    .map((tag) => `<span class="album-tag">${esc(tag)}</span>`).join('');
  els.albumDialogDesc.textContent = candidate.description || '这张专辑的创作手记尚未公布。';
  if (candidate.listenUrl) {
    els.albumDialogListen.href = candidate.listenUrl;
    els.albumDialogListen.hidden = false;
  } else {
    els.albumDialogListen.hidden = true;
    els.albumDialogListen.removeAttribute('href');
  }
  els.albumDialogRank.textContent = `#${pad2(candidate.rank)}`;
  els.albumDialogScore.textContent = formatNumber(candidate.score);
  els.albumDialogFirst.textContent = formatNumber(candidate.firstChoiceVotes);

  let label = '加入我的选票';
  let note = maxChoices() === 1 ? '把这张专辑选为你的年度最佳。' : '把这张专辑放进你的年度前三。';
  let disabled = false;
  if (status !== 'open') {
    disabled = true;
    label = status === 'scheduled' ? '投票尚未开始' : '投票已结束';
    note = status === 'scheduled' ? `投票将于 ${formatDateTime(getPoll()?.startAt)} 开始。` : '本场投票已经结束，不再接受新的选票。';
  } else if (!state.user) {
    label = '登录后加入选票';
    note = '登录或注册成为听审后，就可以把它放进你的年度选择。';
  } else if (state.user.role === 'creator') {
    disabled = true;
    label = '创作者账号不参与投票';
    note = '创作者账号仅用于发布与管理投票；请退出后使用参与者账号投票。';
  } else if (pickedIndex >= 0) {
    label = `调整我的选票（当前${rankWord(pickedIndex)}）`;
    note = '点击后可以修改你的完整排名。';
  } else if (picks.length >= maxChoices()) {
    label = '已选满 · 调整我的选票';
    note = maxChoices() === 1 ? '你已有一张选票，点击后可更换专辑。' : '你已选满三张，点击后可调整已选专辑。';
  }
  els.albumDialogPick.textContent = label;
  els.albumDialogPick.disabled = disabled;
  els.albumDialogPick.setAttribute('aria-disabled', String(disabled));
  els.albumDialogNote.textContent = note;
  if (!els.albumDialog.open) els.albumDialog.showModal();
}

function handleAlbumPick() {
  const candidate = candidateById(state.albumId);
  if (!candidate) return;
  const status = currentStatus();
  if (status !== 'open') return;
  if (!state.user) {
    state.pendingAction = { type: 'vote', addId: candidate.id };
    els.albumDialog.close();
    openAuth({ mode: 'login', message: '登录或注册成为听审后，就可以把它放进你的年度选择。' });
    return;
  }
  if (state.user.role !== 'participant') {
    toast('创作者账号不参与投票，请退出后使用参与者账号登录。', 'info', 4200);
    return;
  }
  const picked = getMyPickIds().includes(Number(candidate.id));
  els.albumDialog.close();
  openVoteDialog({ addId: picked ? null : candidate.id });
}

/* ── 排序投票弹窗 ────────────────────────────────────── */
function requestVote() {
  const status = currentStatus();
  if (status !== 'open') {
    if (status !== 'none') toast(`当前状态：${statusMeta(status).label}`, 'info', 2800);
    return;
  }
  if (!state.user) {
    state.pendingAction = { type: 'vote', addId: null };
    openAuth({ mode: 'login', message: '登录或注册成为听审后，就可以投出你的年度选择。' });
    return;
  }
  if (state.user.role !== 'participant') {
    toast('创作者账号不参与投票，请退出后使用参与者账号登录。', 'info', 4500);
    return;
  }
  openVoteDialog();
}

function picksDirty() {
  return JSON.stringify(state.vote.picks) !== JSON.stringify(state.vote.saved);
}

function openVoteDialog({ addId = null } = {}) {
  const data = state.data;
  const poll = getPoll();
  if (!data || !poll) return;
  const max = maxChoices();
  const existing = getMyPickIds().filter((id) => candidateById(id)).slice(0, max);
  const picks = [...existing];
  if (addId && candidateById(addId) && !picks.includes(Number(addId))) {
    if (picks.length < max) picks.push(Number(addId));
    else toast('你的选票已选满，可以先移出一张再加入。', 'info', 3000);
  }
  state.vote.picks = picks;
  state.vote.saved = [...existing];
  state.vote.saving = false;
  renderVoteModal();
  if (!els.voteDialog.open) els.voteDialog.showModal();
}

function renderVoteModal() {
  const poll = getPoll();
  if (!poll) return;
  const max = maxChoices();
  const picks = state.vote.picks;
  const saved = state.vote.saved;
  const dirty = picksDirty();

  els.voteHeading.textContent = max === 1 ? '选出你心中的年度专辑。' : '排出你的年度前三。';
  els.votePollName.textContent = poll.title;
  els.voteDeadline.textContent = `投票截止 ${formatDateTime(poll.endAt)}，截止前可随时修改。`;

  const stateWrap = els.voteSaveState.closest('.vote-bar__state');
  stateWrap.classList.toggle('is-dirty', dirty);
  els.voteSaveState.textContent = saved.length && !dirty ? '已保存 · 当前排名' : dirty ? '有未提交的改动' : '尚未提交';

  let picksHtml = '';
  for (let index = 0; index < max; index += 1) {
    const candidate = picks[index] ? candidateById(picks[index]) : null;
    if (candidate) {
      picksHtml += `
        <div class="pick-slot" data-pick-id="${candidate.id}">
          <div class="pick-slot__rank">${pad2(index + 1)}<small>${rankWord(index)}</small></div>
          <img class="pick-slot__cover" src="${esc(candidate.coverUrl)}" alt="" width="58" height="58">
          <div class="pick-slot__meta">
            <div class="pick-slot__artist">${esc(candidate.artist)}</div>
            <div class="pick-slot__title">${esc(candidate.title)}</div>
          </div>
          <div class="pick-slot__controls">
            <button class="icon-btn" type="button" data-pick-move="up" data-index="${index}" aria-label="上移 ${esc(candidate.title)}" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp', 15)}</button>
            <button class="icon-btn" type="button" data-pick-move="down" data-index="${index}" aria-label="下移 ${esc(candidate.title)}" ${index === picks.length - 1 ? 'disabled' : ''}>${icon('arrowDown', 15)}</button>
            <button class="icon-btn is-remove" type="button" data-pick-remove="${index}" aria-label="移出 ${esc(candidate.title)}">${icon('x', 15)}</button>
          </div>
        </div>
      `;
    } else {
      picksHtml += `
        <div class="pick-slot is-empty">
          <div class="pick-slot__rank">${pad2(index + 1)}<small>${rankWord(index)}</small></div>
          <div class="pick-slot__empty-text"><b>${index === 0 ? '还没有选择' : `还空着一个位置`}</b>从右侧候选专辑中选择</div>
        </div>
      `;
    }
  }
  els.votePicksList.innerHTML = picksHtml;
  els.voteScoring.innerHTML = `<strong>计分方式</strong>${
    state.data.scoring.map((entry) => `<span class="score-pill">第 ${entry.rank} 选择 <b>+${entry.points}</b></span>`).join('')
  }<span>· 最多选 ${max} 张，也可以只选 1 张</span>`;

  const full = picks.length >= max;
  els.voteBrowseCount.textContent = `已选 ${picks.length} / ${max}`;
  els.voteBrowseList.innerHTML = getCandidates().map((candidate, index) => {
    const position = picks.indexOf(Number(candidate.id));
    const selected = position >= 0;
    const disabled = !selected && full;
    const action = selected ? `已选 #${position + 1}` : disabled ? '已选满' : '＋ 选择';
    return `
      <button class="vote-option${selected ? ' is-selected' : ''}" type="button" data-vote-toggle="${candidate.id}" aria-pressed="${selected}" ${disabled ? 'disabled' : ''}>
        <span class="vote-option__rank">${pad2(index + 1)}</span>
        <img class="vote-option__cover" src="${esc(candidate.coverUrl)}" alt="" width="46" height="46" loading="lazy">
        <span class="vote-option__meta">
          <span class="vote-option__artist">${esc(candidate.artist)}</span>
          <span class="vote-option__title">${esc(candidate.title)}</span>
        </span>
        <span class="vote-option__action">${esc(action)}</span>
      </button>
    `;
  }).join('') || '<p class="field-hint">本场投票暂时没有候选专辑。</p>';

  const savedExists = saved.length > 0;
  let submitLabel = savedExists ? '更新我的选票' : '提交选票';
  if (picks.length === 0) submitLabel = '请先选择专辑';
  else if (savedExists && !dirty) submitLabel = '已是提交的选票';
  els.voteSubmitLabel.textContent = submitLabel;
  els.voteSubmit.disabled = state.vote.saving || picks.length === 0 || (savedExists && !dirty);
}

function refocusAfterVoteChange(selector) {
  requestAnimationFrame(() => {
    const target = selector ? document.querySelector(selector) : els.voteSubmit;
    if (target && !target.disabled) target.focus({ preventScroll: true });
  });
}

function handleVotePicksClick(event) {
  const picks = state.vote.picks;
  const removeButton = event.target.closest('[data-pick-remove]');
  if (removeButton) {
    const index = Number(removeButton.dataset.pickRemove);
    if (index >= 0 && index < picks.length) picks.splice(index, 1);
    renderVoteModal();
    refocusAfterVoteChange(`[data-vote-toggle="${picks[index] || picks[index - 1] || ''}"]`);
    return;
  }
  const moveButton = event.target.closest('[data-pick-move]');
  if (moveButton && !moveButton.disabled) {
    const index = Number(moveButton.dataset.index);
    const direction = moveButton.dataset.pickMove === 'up' ? -1 : 1;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= picks.length) return;
    [picks[index], picks[targetIndex]] = [picks[targetIndex], picks[index]];
    renderVoteModal();
    const selector = `[data-pick-move="${direction === -1 ? 'up' : 'down'}"][data-index="${targetIndex}"]`;
    refocusAfterVoteChange(selector);
  }
}

function handleVoteBrowseClick(event) {
  const button = event.target.closest('[data-vote-toggle]');
  if (!button || button.disabled) return;
  const id = Number(button.dataset.voteToggle);
  const picks = state.vote.picks;
  const position = picks.indexOf(id);
  if (position >= 0) {
    picks.splice(position, 1);
  } else if (picks.length >= maxChoices()) {
    toast(`最多选择 ${maxChoices()} 张专辑，请先移出一张。`, 'info', 2600);
    return;
  } else {
    picks.push(id);
  }
  renderVoteModal();
  const stillSelected = picks.includes(id);
  refocusAfterVoteChange(stillSelected ? `[data-vote-toggle="${id}"]` : `[data-vote-toggle="${id}"]`);
}

async function submitVote() {
  if (state.vote.saving) return;
  const poll = getPoll();
  if (!poll) return;
  const picks = state.vote.picks;
  if (!picks.length) {
    toast('请先选择至少一张候选专辑。', 'info', 2600);
    return;
  }
  if (picks.length > maxChoices()) {
    toast(`最多选择 ${maxChoices()} 张专辑。`, 'info', 2600);
    return;
  }
  const wasExisting = Boolean(state.data?.myBallot);
  state.vote.saving = true;
  els.voteSubmit.disabled = true;
  buttonLoading(els.voteSubmit, true);
  try {
    await api('/api/ballots', { method: 'POST', body: { pollId: poll.id, candidateIds: picks } });
    state.vote.saving = false;
    buttonLoading(els.voteSubmit, false);
    els.voteDialog.close();
    toast(wasExisting ? '选票已更新，感谢你让判断被听见。' : '选票已计入，感谢你让判断被听见。', 'success', 4200);
    await loadPoll({ silent: true });
  } catch (error) {
    state.vote.saving = false;
    buttonLoading(els.voteSubmit, false);
    toast(error.message, 'error', 4500);
    if (error.code === 'AUTH_REQUIRED') {
      els.voteDialog.close();
      state.user = null;
      renderAuthSurfaces();
      openAuth({ mode: 'login', message: '登录状态已过期，请重新登录后再投票。' });
    } else if (error.code === 'POLL_NOT_OPEN') {
      els.voteDialog.close();
      await loadPoll({ silent: true });
    } else {
      renderVoteModal();
    }
  }
}

/* ── 公共事件 ────────────────────────────────────────── */
function openRules() {
  if (!els.rulesDialog.open) els.rulesDialog.showModal();
}

async function handleAccountAction(action) {
  if (action === 'logout') {
    await logout();
  } else if (action === 'my-ballot') {
    closeAccountMenu();
    closeMobileMenu();
    requestVote();
  } else if (action === 'change-password') {
    closeAccountMenu();
    closeMobileMenu();
    openPasswordDialog();
  }
}

function initHeroTilt() {
  const cover = els.heroCoverBtn;
  const stage = cover?.closest('.hero-stage');
  if (!cover || !stage) return;
  const reset = () => {
    cover.classList.remove('is-tilting');
    cover.style.removeProperty('--tilt-x');
    cover.style.removeProperty('--tilt-y');
    cover.style.removeProperty('--glow-x');
    cover.style.removeProperty('--glow-y');
  };
  stage.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || event.pointerType === 'pen') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(-0.5, Math.min(0.5, (event.clientX - rect.left) / rect.width - 0.5));
    const y = Math.max(-0.5, Math.min(0.5, (event.clientY - rect.top) / rect.height - 0.5));
    cover.classList.add('is-tilting');
    cover.style.setProperty('--tilt-x', `${(-y * 5).toFixed(2)}deg`);
    cover.style.setProperty('--tilt-y', `${(x * 6).toFixed(2)}deg`);
    cover.style.setProperty('--glow-x', `${((x + 0.5) * 100).toFixed(1)}%`);
    cover.style.setProperty('--glow-y', `${((y + 0.5) * 100).toFixed(1)}%`);
  });
  stage.addEventListener('pointerleave', reset);
  stage.addEventListener('pointercancel', reset);
}

function bindEvents() {
  els.menuToggle.addEventListener('click', toggleMobileMenu);
  $$('.mobile-nav a', els.mobileMenu).forEach((link) => link.addEventListener('click', closeMobileMenu));
  els.searchForm?.addEventListener('submit', handleSiteSearchSubmit);
  els.searchInput?.addEventListener('input', () => {
    if (!els.searchInput.value.trim() && state.search.searched) {
      state.search = { query: '', results: [], loading: false, searched: false, error: '' };
      renderSearchView();
    }
  });
  els.albumGrid.addEventListener('pointerover', (event) => {
    const card = event.target.closest?.('.album-card');
    if (card) updateRosterPreview(card);
  });
  els.albumGrid.addEventListener('focusin', (event) => {
    const card = event.target.closest?.('.album-card');
    if (card) updateRosterPreview(card);
  });

  window.addEventListener('scroll', () => {
    els.header.classList.toggle('is-scrolled', window.scrollY > 14);
  }, { passive: true });

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const brandLink = target.closest('.site-header a.brand');
    if (brandLink) {
      event.preventDefault();
      closeMobileMenu();
      setView('cover');
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const indexViewTrigger = target.closest('[data-index-view]');
    if (indexViewTrigger) {
      event.preventDefault();
      setView(indexViewTrigger.dataset.indexView);
      closeMobileMenu();
      return;
    }

    const indexVoteTrigger = target.closest('[data-index-vote]');
    if (indexVoteTrigger) {
      event.preventDefault();
      closeMobileMenu();
      requestVote();
      return;
    }

    const awardSelectTrigger = target.closest('[data-award-select]');
    if (awardSelectTrigger) {
      event.preventDefault();
      selectAward(Number(awardSelectTrigger.dataset.awardSelect));
      return;
    }

    const searchResultTrigger = target.closest('[data-search-result]');
    if (searchResultTrigger) {
      event.preventDefault();
      openSearchResult(Number(searchResultTrigger.dataset.awardId), Number(searchResultTrigger.dataset.candidateId));
      return;
    }

    if (target.closest('[data-open-index]')) {
      event.preventDefault();
      openMobileMenu();
      return;
    }

    const accountButton = target.closest('#account-btn');
    if (accountButton) {
      const menu = $('#account-menu');
      const willOpen = menu.hidden;
      menu.hidden = !willOpen;
      accountButton.setAttribute('aria-expanded', String(willOpen));
      return;
    }
    if (!target.closest('.account')) closeAccountMenu();
    if (els.mobileMenu && !els.mobileMenu.hidden && !target.closest('.site-header')) closeMobileMenu();

    const closeTrigger = target.closest('[data-close-dialog]');
    if (closeTrigger) {
      closeTrigger.closest('dialog')?.close();
      return;
    }

    const openRulesTrigger = target.closest('[data-open-rules]');
    if (openRulesTrigger) {
      event.preventDefault();
      closeMobileMenu();
      openRules();
      return;
    }

    const openAuthTrigger = target.closest('[data-open-auth]');
    if (openAuthTrigger) {
      closeMobileMenu();
      openAuth({ mode: openAuthTrigger.dataset.openAuth === 'register' ? 'register' : 'login' });
      return;
    }

    const voteTrigger = target.closest('[data-vote-open]');
    if (voteTrigger) {
      if (voteTrigger.disabled) return;
      requestVote();
      return;
    }

    const albumTrigger = target.closest('[data-album-open]');
    if (albumTrigger) {
      openAlbum(Number(albumTrigger.dataset.albumOpen));
      return;
    }

    const actionTrigger = target.closest('[data-action]');
    if (actionTrigger) {
      handleAccountAction(actionTrigger.dataset.action);
      return;
    }

    const retry = target.closest('[data-retry-load]');
    if (retry) {
      loadPoll();
      return;
    }

    const fillDemo = target.closest('[data-fill-demo-admin]');
    if (fillDemo) {
      const hint = state.config?.demoAdminHint;
      if (!hint) return;
      setAuthMode('login', { keepError: true, resetCode: true });
      setAuthChannel('email', { keepError: true, resetCode: true });
      els.authIdentifier.value = hint.email;
      els.authPassword.value = hint.password;
      clearAuthError();
      els.authPassword.focus();
      toast('已填入本地演示创作者账号，点击「登录」即可。', 'info', 3000);
      return;
    }

    const fillCode = target.closest('[data-fill-code]');
    if (fillCode) {
      const purpose = fillCode.dataset.fillCode;
      const sourceInput = purpose === 'register' ? els.authRegisterCode : els.authLoginCode;
      const devStrong = els.authDevCode.querySelector('strong');
      if (sourceInput && devStrong) {
        sourceInput.value = devStrong.textContent.trim();
        sourceInput.focus();
        clearAuthError();
      }
    }
  });

  initHeroTilt();
  els.heroCoverBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    openMobileMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAccountMenu();
      if (els.mobileMenu && !els.mobileMenu.hidden) closeMobileMenu();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 980 && els.mobileMenu && !els.mobileMenu.hidden) closeMobileMenu();
  });

  /* 登录 / 注册弹窗内的事件 */
  $$('[data-auth-tab]', els.authDialog).forEach((tab) => {
    tab.addEventListener('click', () => setAuthMode(tab.dataset.authTab));
  });
  $$('[data-auth-channel]', els.authDialog).forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      els.authIdentifier.value = '';
      els.authLoginCode.value = '';
      els.authRegisterCode.value = '';
      setAuthChannel(button.dataset.authChannel);
      els.authIdentifier.focus();
    });
  });
  $$('[data-login-method]', els.authDialog).forEach((button) => {
    button.addEventListener('click', () => setLoginMethod(button.dataset.loginMethod));
  });
  $$('[data-toggle-password]', els.authDialog).forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.togglePassword);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    });
  });
  els.loginCodeBtn.addEventListener('click', () => requestAuthCode('login'));
  els.registerCodeBtn.addEventListener('click', () => requestAuthCode('register'));
  els.authForm.addEventListener('submit', handleAuthSubmit);
  els.authForm.addEventListener('input', (event) => {
    const input = event.target;
    if (input instanceof Element) input.closest('.field')?.classList.remove('has-error');
    if (input.id === 'auth-register-password') updatePasswordMeter();
  });
  els.authIdentifier.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    if (state.auth.mode === 'login' && state.auth.loginMethod === 'password') return;
    event.preventDefault();
    const purpose = state.auth.mode === 'register' ? 'register' : 'login';
    const btn = purpose === 'register' ? els.registerCodeBtn : els.loginCodeBtn;
    if (btn.disabled) return;
    const codeInput = purpose === 'register' ? els.authRegisterCode : els.authLoginCode;
    if (els.authIdentifier.value.trim()) requestAuthCode(purpose);
    else if (!codeInput.value) requestAuthCode(purpose);
  });

  /* 投票弹窗 */
  els.votePicksList.addEventListener('click', handleVotePicksClick);
  els.voteBrowseList.addEventListener('click', handleVoteBrowseClick);
  els.voteSubmit.addEventListener('click', submitVote);

  /* 专辑弹窗 */
  els.albumDialogPick.addEventListener('click', handleAlbumPick);

  /* 修改密码 */
  els.passwordForm.addEventListener('submit', handlePasswordSubmit);
  els.passwordForm.addEventListener('input', (event) => {
    if (event.target instanceof Element) event.target.closest('.field')?.classList.remove('has-error');
  });

  /* 弹窗行为 */
  els.authDialog.addEventListener('close', () => {
    if (state.auth.justAuthenticated) {
      state.auth.justAuthenticated = false;
    } else {
      state.pendingAction = null;
      state.authNext = null;
      if (els.authDialog.returnValue !== 'authenticated') resetCodeTimer();
    }
    closeMobileMenu();
  });
  els.authDialog.addEventListener('click', (event) => {
    if (event.target === els.authDialog) els.authDialog.close();
  });
  els.albumDialog.addEventListener('click', (event) => {
    if (event.target === els.albumDialog) els.albumDialog.close();
  });
  els.passwordDialog.addEventListener('click', (event) => {
    if (event.target === els.passwordDialog) els.passwordDialog.close();
  });
  els.rulesDialog.addEventListener('click', (event) => {
    if (event.target === els.rulesDialog) els.rulesDialog.close();
  });
  els.passwordDialog.addEventListener('close', () => {
    buttonLoading(els.passwordSubmit, false);
    els.passwordError.hidden = true;
  });
}

/* ── 启动 ────────────────────────────────────────────── */
function handleDeepLink() {
  const params = new URLSearchParams(window.location.search);
  const wantsAdmin = params.get('next') === '/admin';
  const wantsLogin = params.get('login') === '1';
  const wantsVote = params.get('vote') === '1';
  if (!wantsAdmin && !wantsLogin && !wantsVote) return;
  window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash || ''}`);
  if (wantsAdmin) {
    if (!state.user) {
      openAuth({ mode: 'login', message: '请使用创作者账号登录，进入工作台发布和管理投票。', next: '/admin' });
    } else if (state.user.role === 'creator') {
      window.location.assign('/admin');
    } else {
      toast('当前登录的是参与者账号，无法进入创作者工作台。请退出后使用创作者账号登录。', 'info', 5200);
    }
  } else if (wantsVote) {
    requestVote();
  } else if (wantsLogin && !state.user) {
    openAuth({ mode: 'login' });
  }
}

async function boot() {
  cacheElements();
  initReveal();
  bindEvents();
  setView(viewFromLocation(), { updateHistory: false, scroll: false });
  renderAuthSurfaces();
  try {
    const [config, me] = await Promise.all([
      api('/api/config').catch(() => ({ siteName: '声浪 SOUNDWAVE', edition: '2026', delivery: { email: 'dev', phone: 'dev' }, demoAdminHint: null })),
      api('/api/auth/me').catch(() => ({ user: null })),
    ]);
    state.config = config;
    state.user = me.user || null;
    state.project = {
      title: config.awardTitle || state.project.title,
      tagline: config.awardTagline || state.project.tagline,
      description: config.awardDescription || state.project.description,
    };
  } catch (error) {
    console.error('[boot]', error);
    toast('初始化失败，请刷新页面重试。', 'error', 5000);
  }
  await loadAwards();
  renderAuthSurfaces();
  await loadPoll();
  await refreshHeroCover();
  await loadMySubmissions();
  handleDeepLink();
  if (!booted) {
    booted = true;
    window.setInterval(tickClock, 1000);
  }
}

boot();
