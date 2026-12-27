import {
  $, $$, api, esc, icon, toast, buttonLoading, formatDate, formatDateTime, formatNumber, pad2,
  statusMeta, initials, toShanghaiInput, fromShanghaiInput, copyText, ACCENTS,
} from './shared.js';

const TABS = {
  overview: '总览',
  candidates: '候选专辑',
  polls: '投票管理',
  results: '实时结果',
  ballots: '选票明细',
  copy: '内容速编',
  submissions: '投稿审核',
};

const state = {
  config: null,
  user: null,
  polls: [],
  pollId: null,
  poll: null,
  detail: null,
  tab: 'overview',
  ballots: null,
  serverOffset: 0,
  refreshSeq: 0,
  moveBusy: false,
  candidateSaving: false,
  pollSaving: false,
  copySaving: false,
  submissions: [],
  submissionCounts: { pending: 0, approved: 0, rejected: 0 },
  albumImport: {
    open: false,
    query: '',
    source: 'itunes',
    loading: false,
    searched: false,
    results: [],
    error: '',
    importingId: null,
  },
  confirmResolver: null,
  candidateForm: {
    id: null,
    coverMode: 'auto',
    coverDataUrl: null,
    existingCustomUrl: null,
    originalCustom: false,
    coverVariant: 0,
  },
};

const els = {};
let booted = false;

function cacheElements() {
  Object.assign(els, {
    loading: $('#studio-loading'),
    app: $('#admin-app'),
    forbidden: $('#studio-forbidden'),
    forbiddenUser: $('#forbidden-user'),
    forbiddenSwitch: $('#forbidden-switch'),
    sidebar: $('#studio-sidebar'),
    sidebarClose: $('#studio-sidebar-close'),
    overlay: $('#studio-overlay'),
    menuBtn: $('#studio-menu-btn'),
    nav: $('#studio-nav'),
    crumb: $('#studio-crumb'),
    pollSwitcher: $('#poll-switcher'),
    newPoll: $('#studio-new-poll'),
    main: $('#studio-main'),
    content: $('#studio-content'),
    userMini: $('#studio-user-mini'),
    candidateDialog: $('#candidate-dialog'),
    candidateForm: $('#candidate-form'),
    candidateTitle: $('#candidate-title'),
    candidateArtist: $('#candidate-artist'),
    candidateRelease: $('#candidate-release'),
    candidateAccent: $('#candidate-accent'),
    candidateTags: $('#candidate-tags'),
    candidateDescription: $('#candidate-description'),
    candidateDescCount: $('#candidate-desc-count'),
    candidateListen: $('#candidate-listen'),
    candidatePreview: $('#candidate-cover-preview'),
    candidatePreviewWrap: $('#candidate-cover-preview-wrap'),
    candidateClearCover: $('#candidate-clear-cover'),
    candidateCoverFile: $('#candidate-cover-file'),
    candidateUploadBtn: $('#candidate-upload-btn'),
    candidateShuffle: $('#candidate-shuffle-variant'),
    candidateVariantLabel: $('#candidate-variant-label'),
    candidateError: $('#candidate-error'),
    candidateSave: $('#candidate-save'),
    candidateLockNote: $('#candidate-lock-note'),
    pollDialog: $('#poll-dialog'),
    pollForm: $('#poll-form'),
    pollTitle: $('#poll-title'),
    pollSubtitle: $('#poll-subtitle'),
    pollDescription: $('#poll-description'),
    pollNotice: $('#poll-notice'),
    pollStart: $('#poll-start'),
    pollEnd: $('#poll-end'),
    pollStatus: $('#poll-status'),
    pollRulePicker: $('#poll-rule-picker'),
    pollRuleLockedNote: $('#poll-rule-locked-note'),
    pollDescCount: $('#poll-desc-count'),
    pollNoticeCount: $('#poll-notice-count'),
    pollError: $('#poll-error'),
    pollSubmit: $('#poll-submit'),
    confirmDialog: $('#confirm-dialog'),
    confirmPanel: $('#confirm-panel'),
    confirmTitle: $('#confirm-title'),
    confirmText: $('#confirm-text'),
    confirmOk: $('#confirm-ok'),
    confirmCancel: $('#confirm-cancel'),
  });
}

function nowMs() {
  return Date.now() + state.serverOffset;
}

function currentPollStatus(poll, now = nowMs()) {
  if (!poll) return 'none';
  if (poll.status === 'draft') return 'draft';
  if (poll.status === 'closed') return 'closed';
  if (now < Date.parse(poll.startAt)) return 'scheduled';
  if (now > Date.parse(poll.endAt)) return 'ended';
  return 'open';
}

function avatarVariant(id) {
  return ['', 'avatar--acid', 'avatar--cobalt', 'avatar--rose'][Number(id) % 4] || '';
}

function statusBadge(status) {
  const meta = statusMeta(status);
  return `<span class="status-badge status-badge--${meta.tone}"><i></i>${esc(meta.label)}</span>`;
}

function percent(value) {
  const n = Number(value) || 0;
  return `${(n * 100).toFixed(1)}%`;
}

function ruleLabel(rule) {
  return rule === 'single' ? '单选制' : '排序制';
}

/* ── 启动、权限与导航 ─────────────────────────────────── */
function installViewportHeight() {
  const root = document.documentElement;
  const sync = () => {
    const height = Math.round(window.visualViewport?.height || window.innerHeight || 0);
    if (height > 0) root.style.setProperty('--app-height', `${height}px`);
  };
  sync();
  window.addEventListener('resize', sync, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(sync, 200), { passive: true });
  window.visualViewport?.addEventListener('resize', sync, { passive: true });
  window.visualViewport?.addEventListener('scroll', sync, { passive: true });
}

async function boot() {
  installViewportHeight();
  cacheElements();
  hydrateAccentOptions();
  bindGlobalEvents();
  try {
    const [config, me] = await Promise.all([api('/api/config'), api('/api/auth/me')]);
    state.config = config;
    state.user = me.user;
  } catch (error) {
    showFatal(error.message);
    return;
  }
  if (!state.user) {
    window.location.replace('/?login=1&next=/admin');
    return;
  }
  if (state.user.role !== 'creator') {
    showForbidden();
    return;
  }
  els.loading.hidden = true;
  els.app.hidden = false;
  state.tab = TABS[window.location.hash.replace(/^#/, '')] ? window.location.hash.replace(/^#/, '') : 'overview';
  renderUserMini();
  renderChrome();
  await refreshAll();
}

function showFatal(message) {
  els.loading.hidden = false;
  els.loading.innerHTML = '';
  const title = document.createElement('p');
  title.textContent = `工作台没有加载成功：${message}`;
  title.style.maxWidth = '440px';
  title.style.textAlign = 'center';
  title.style.lineHeight = '1.8';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn btn--acid';
  retry.textContent = '重新加载';
  retry.addEventListener('click', () => window.location.reload());
  els.loading.append(title, retry);
}

function showForbidden() {
  els.loading.hidden = true;
  els.app.hidden = true;
  els.forbidden.hidden = false;
  const identity = state.user?.email || state.user?.phone || '';
  els.forbiddenUser.textContent = state.user ? `${state.user.nickname}${identity ? `（${identity}）` : ''}` : '';
}

function renderUserMini() {
  const user = state.user;
  els.userMini.innerHTML = `
    <span class="avatar ${avatarVariant(user.id)}">${esc(initials(user.nickname))}</span>
    <div class="studio-user-mini__info">
      <strong>${esc(user.nickname)}</strong>
      <small>创作者 · 发布与管理</small>
    </div>
    <button class="studio-user-mini__logout" type="button" data-studio-logout aria-label="退出登录" title="退出登录">
      ${icon('logout', 15)}
    </button>
  `;
}

function renderChrome() {
  $$('.studio-nav__item', els.nav).forEach((button) => {
    const active = button.dataset.tab === state.tab;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  els.crumb.textContent = TABS[state.tab] || '总览';
  document.title = `${TABS[state.tab] || '总览'} · 创作者工作台 · 声浪 SOUNDWAVE`;
}

function renderPollSwitcher() {
  if (!state.polls.length) {
    els.pollSwitcher.innerHTML = '<option value="">尚未创建投票</option>';
    els.pollSwitcher.disabled = true;
    return;
  }
  els.pollSwitcher.disabled = false;
  els.pollSwitcher.innerHTML = state.polls.map((poll) => {
    const prefix = poll.effectiveStatus === 'open' ? '' : `[${statusMeta(poll.effectiveStatus).label}] `;
    return `<option value="${poll.id}">${esc(prefix + poll.title)}</option>`;
  }).join('');
  els.pollSwitcher.value = String(state.pollId ?? '');
}

function render() {
  renderChrome();
  renderPollSwitcher();
  const view = document.createElement('div');
  view.className = 'view';
  view.innerHTML = renderView();
  els.content.replaceChildren(view);
}

function renderView() {
  if (state.tab === 'copy') return renderCopyView();
  if (state.tab === 'submissions') return renderSubmissionsView();
  if (!state.pollId || !state.poll || !state.detail) {
    if (state.loadError) return renderErrorView();
    return renderNoPollView();
  }
  if (state.tab === 'candidates') return renderCandidatesView();
  if (state.tab === 'polls') return renderPollsView();
  if (state.tab === 'results') return renderResultsView();
  if (state.tab === 'ballots') return renderBallotsView();
  return renderOverviewView();
}

function renderErrorView() {
  return `
    <div class="empty-workspace">
      <div class="empty-workspace__art" aria-hidden="true"></div>
      <span class="kicker">CONNECTION LOST</span>
      <h1>工作台暂时离线。</h1>
      <p>${esc(state.loadError || '请稍后重试。')}</p>
      <button class="btn btn--signal btn--lg" type="button" data-action="refresh-all">重新加载 <span aria-hidden="true">↻</span></button>
    </div>
  `;
}

function renderNoPollView() {
  return `
    <div class="empty-workspace">
      <div class="empty-workspace__art" aria-hidden="true"></div>
      <span class="kicker">START HERE</span>
      <h1>先发布第一场听审。</h1>
      <p>在投票管理里创建投票主题、时间与计分方式，再添加候选专辑。之后把首页链接分享给听审，他们用邮箱或手机号完成认证后就能投票。</p>
      <button class="btn btn--signal btn--lg" type="button" data-action="new-poll"><span aria-hidden="true">＋</span> 新建投票</button>
    </div>
  `;
}

/* ── 内容速编：一屏改完项目和当前分奖的文案 ─────────────── */
function renderCopyView() {
  const projectTitle = state.config?.awardTitle || '2026最佳中国摇滚评选';
  const projectTagline = state.config?.awardTagline || '';
  const projectDescription = state.config?.awardDescription || '';
  const projectKeywords = state.config?.awardKeywords || '';
  const poll = state.poll;
  const candidates = state.detail?.candidates || [];

  const pollPanel = poll ? `
    <section class="panel copy-panel">
      <div class="copy-panel__head">
        <span class="copy-panel__num">B</span>
        <div>
          <h2>当前分奖文案</h2>
          <p>正在编辑：<strong>${esc(poll.title)}</strong>。只影响这一个分奖；要改别的分奖，先在右上角切换。</p>
        </div>
      </div>
      <div class="field">
        <label for="copy-poll-title">分奖标题</label>
        <input id="copy-poll-title" name="pollTitle" type="text" maxlength="100" value="${esc(poll.title)}" required>
      </div>
      <div class="field">
        <label for="copy-poll-subtitle">副标题 <small>可选</small></label>
        <input id="copy-poll-subtitle" name="pollSubtitle" type="text" maxlength="120" value="${esc(poll.subtitle || '')}">
      </div>
      <div class="field">
        <label for="copy-poll-description">分奖说明</label>
        <textarea id="copy-poll-description" name="pollDescription" maxlength="2000" rows="5">${esc(poll.description || '')}</textarea>
      </div>
      <div class="field">
        <label for="copy-poll-notice">前台公告 <small>可选</small></label>
        <textarea id="copy-poll-notice" name="pollNotice" maxlength="320" rows="2">${esc(poll.notice || '')}</textarea>
      </div>
    </section>
  ` : `
    <section class="panel copy-panel copy-panel--empty">
      <div class="copy-panel__head">
        <span class="copy-panel__num">B</span>
        <div>
          <h2>还没有分奖</h2>
          <p>先新建一个分奖，再回来编辑它的标题、说明与公告。</p>
        </div>
      </div>
      <button class="btn btn--outline" type="button" data-action="go-tab" data-tab="polls">去新建分奖 <span aria-hidden="true">→</span></button>
    </section>
  `;

  return `
    <header class="tab-heading">
      <div>
        <span class="kicker">QUICK EDIT · 内容速编</span>
        <h1>把文字，改成你想说的。</h1>
        <p>在一个页面里修改项目文案与当前分奖的文案。点一次保存，前台立即更新，不用碰文件或服务器。</p>
      </div>
    </header>

    <form id="copy-form" class="copy-form" novalidate>
      <section class="panel copy-panel">
        <div class="copy-panel__head">
          <span class="copy-panel__num">A</span>
          <div>
            <h2>项目首页文案</h2>
            <p>整个「${esc(projectTitle)}」的封面页与分奖总览共用这组文字。</p>
          </div>
        </div>
        <div class="field">
          <label for="copy-project-title">项目名称</label>
          <input id="copy-project-title" name="projectTitle" type="text" maxlength="100" value="${esc(projectTitle)}" required>
        </div>
        <div class="field">
          <label for="copy-project-tagline">项目标语 <small>标题下方那一行</small></label>
          <input id="copy-project-tagline" name="projectTagline" type="text" maxlength="160" value="${esc(projectTagline)}">
        </div>
        <div class="field">
          <label for="copy-project-description">项目介绍 <small>首页那段较长的文字</small></label>
          <textarea id="copy-project-description" name="projectDescription" maxlength="3000" rows="4">${esc(projectDescription)}</textarea>
          <p class="field-hint">最多 3000 字。建议写清楚这个奖项是什么、怎么评选、分奖之间是什么关系。</p>
        </div>
        <div class="field">
          <label for="copy-project-keywords">搜索关键词 <small>SEO meta keywords</small></label>
          <input id="copy-project-keywords" name="projectKeywords" type="text" maxlength="600" value="${esc(projectKeywords)}" placeholder="例如：声浪 SOUNDWAVE,2026最佳中国摇滚评选,NINJATIGER,renyin">
          <p class="field-hint">用逗号分隔。只保留品牌、项目名和你希望关联的词；这些词不会显示在页面正文中。</p>
        </div>
      </section>

      ${pollPanel}

      <p class="form-error" id="copy-error" role="alert" hidden></p>
      <div class="copy-savebar">
        <p>保存后会立即更新前台页面；不会改动候选专辑、选票或计票规则。</p>
        <button class="btn btn--signal btn--lg" id="copy-save" type="submit"><span id="copy-save-label">保存全部内容</span> <span aria-hidden="true">→</span></button>
      </div>
    </form>

    <section class="panel copy-panel copy-candidates">
      <div class="copy-panel__head">
        <span class="copy-panel__num">C</span>
        <div>
          <h2>候选专辑文案</h2>
          <p>候选专辑的标题、音乐人、介绍、封面和试听链接，用下面各自的按钮直接修改。</p>
        </div>
        <button class="btn btn--outline btn--sm" type="button" data-action="go-tab" data-tab="candidates">打开候选管理</button>
      </div>
      ${candidates.length ? `
        <div class="copy-candidate-list">
          ${candidates.map((candidate) => `
            <div class="copy-candidate">
              <div class="copy-candidate__info">
                <strong>${esc(candidate.title)}</strong>
                <small>${esc(candidate.artist)}</small>
              </div>
              <button class="btn btn--outline btn--sm" type="button" data-action="edit-candidate" data-id="${candidate.id}">编辑专辑</button>
            </div>
          `).join('')}
        </div>
      ` : '<p class="copy-empty">当前分奖还没有候选专辑。可以点右上角「添加候选专辑」开始。</p>'}
    </section>
  `;
}

/* ── 听众投稿审核：通过即加入对应分奖的候选列表 ─────────── */
function renderSubmissionsView() {
  const submissions = state.submissions;
  const pending = submissions.filter((item) => item.status === 'pending');
  const history = submissions.filter((item) => item.status !== 'pending');
  const counts = state.submissionCounts || { pending: 0, approved: 0, rejected: 0 };

  const card = (item, isHistory = false) => {
    const statusLabel = item.status === 'approved' ? '已通过' : item.status === 'rejected' ? '未通过' : '待审核';
    const submitter = item.submitter || {};
    const tags = Array.isArray(item.genreTags) ? item.genreTags : [];
    return `
      <article class="submission-card${isHistory ? ' is-history' : ''}">
        <img class="submission-card__cover" src="${esc(item.coverUrl)}" alt="${esc(item.artist)}《${esc(item.title)}》投稿封面" width="110" height="110" loading="lazy">
        <div class="submission-card__body">
          <div class="submission-card__titleline">
            <div>
              <span class="submission-card__artist">${esc(item.artist)}</span>
              <h2>${esc(item.title)}</h2>
            </div>
            <span class="submission-card__status is-${esc(item.status)}">${statusLabel}</span>
          </div>
          <div class="submission-card__meta">
            <span>投稿分奖 · ${esc(item.pollTitle)}</span>
            <span>投稿人 · ${esc(submitter.nickname || '听审')}${submitter.accountMasked ? `（${esc(submitter.accountMasked)}）` : ''}</span>
            <span>${formatDateTime(item.createdAt)}</span>
          </div>
          ${tags.length ? `<div class="submission-card__tags">${tags.map((tag) => `<span class="album-tag">${esc(tag)}</span>`).join('')}</div>` : ''}
          ${item.description ? `<p class="submission-card__desc">${esc(item.description)}</p>` : ''}
          <div class="submission-card__links">
            ${item.releaseDate ? `<span>发行 · ${esc(item.releaseDate)}</span>` : ''}
            ${item.listenUrl ? `<a href="${esc(item.listenUrl)}" target="_blank" rel="noopener noreferrer">试听 / 详情 ↗</a>` : ''}
          </div>
          ${!isHistory && item.status === 'pending' ? `
            <div class="submission-card__actions">
              <button class="btn btn--signal btn--sm" type="button" data-action="approve-submission" data-id="${item.id}">通过并加入候选</button>
              <button class="btn btn--outline btn--sm" type="button" data-action="reject-submission" data-id="${item.id}">不通过</button>
            </div>
          ` : ''}
        </div>
      </article>
    `;
  };

  const pendingSection = pending.length
    ? `<div class="submission-admin-list">${pending.map((item) => card(item)).join('')}</div>`
    : `<div class="panel-empty submission-admin-empty">
        <div class="panel-empty__disc" aria-hidden="true"></div>
        <h3>等待审核的投稿已经清空。</h3>
    <p>听众通过首页「投稿专辑」提交的专辑会出现在这里。通过后会立即加入对应分奖的候选列表；即使分奖已有选票也可以继续增删候选。</p>
      </div>`;

  const historySection = history.length
    ? `<section class="submission-admin-history">
        <div class="submission-admin-section-head">
          <span class="kicker">REVIEW HISTORY · 审核记录</span>
          <h2>已经处理过的投稿</h2>
        </div>
        <div class="submission-admin-list">${history.map((item) => card(item, true)).join('')}</div>
      </section>`
    : '';

  return `
    <header class="tab-heading">
      <div>
        <span class="kicker">LISTENER SUBMISSIONS · 投稿审核</span>
        <h1>听众投稿，待你定夺。</h1>
        <p>听众在首页提交的专辑先进入这里。通过后才会成为对应分奖的候选专辑；未通过会保留记录并告知投稿听众。</p>
      </div>
    </header>

    <div class="submission-admin-summary">
      <span><strong>${formatNumber(counts.pending || 0)}</strong> 条待审核</span>
      <span><strong>${formatNumber(counts.approved || 0)}</strong> 条已通过</span>
      <span><strong>${formatNumber(counts.rejected || 0)}</strong> 条未通过</span>
    </div>

    <section class="panel submission-admin-panel">
      <div class="submission-admin-section-head">
        <span class="kicker">PENDING · 待审核</span>
        <h2>${pending.length ? `${pending.length} 条投稿正在等你` : '待审核队列为空'}</h2>
      </div>
      ${pendingSection}
    </section>
    ${historySection}
  `;
}

async function saveCopyForm(form) {
  if (state.copySaving) return;
  const value = (id) => form.querySelector(`#${id}`)?.value.trim() ?? '';
  const errorBox = form.querySelector('#copy-error');
  const project = {
    title: value('copy-project-title'),
    tagline: value('copy-project-tagline'),
    description: value('copy-project-description'),
    keywords: value('copy-project-keywords'),
  };
  if (project.title.length < 2) {
    errorBox.textContent = '项目名称至少需要 2 个字符。';
    errorBox.hidden = false;
    form.querySelector('#copy-project-title')?.focus();
    return;
  }
  const pollBody = state.poll ? {
    title: value('copy-poll-title'),
    subtitle: value('copy-poll-subtitle'),
    description: value('copy-poll-description'),
    notice: value('copy-poll-notice'),
  } : null;
  if (pollBody && pollBody.title.length < 2) {
    errorBox.textContent = '分奖标题至少需要 2 个字符。';
    errorBox.hidden = false;
    form.querySelector('#copy-poll-title')?.focus();
    return;
  }
  errorBox.hidden = true;
  const saveButton = form.querySelector('#copy-save');
  state.copySaving = true;
  buttonLoading(saveButton, true);
  try {
    const savedProject = await api('/api/admin/content', { method: 'PATCH', body: project });
    state.config = {
      ...state.config,
      awardTitle: savedProject.project.title,
      awardTagline: savedProject.project.tagline,
      awardDescription: savedProject.project.description,
      awardKeywords: savedProject.project.keywords,
    };
    if (state.poll && pollBody) {
      await api(`/api/admin/polls/${state.pollId}`, { method: 'PATCH', body: pollBody });
    }
    state.copySaving = false;
    buttonLoading(saveButton, false);
    toast('网页内容已保存，前台已经更新。', 'success', 3400);
    await refreshAll();
  } catch (error) {
    state.copySaving = false;
    buttonLoading(saveButton, false);
    errorBox.textContent = error.message || '保存失败，请稍后再试。';
    errorBox.hidden = false;
  }
}

function greeting() {
  const hour = Number.parseInt(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', hourCycle: 'h23',
  }).format(new Date(nowMs())), 10);
  if (hour < 6) return '夜深了';
  if (hour < 12) return '上午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

/* ── 数据加载 ────────────────────────────────────────── */
async function refreshAll({ selectId = null } = {}) {
  const seq = ++state.refreshSeq;
  try {
    const response = await api('/api/admin/polls');
    if (seq !== state.refreshSeq) return;
    state.polls = response.polls;
    state.loadError = null;
    if (selectId !== null) state.pollId = selectId;
    if (!state.polls.length) {
      state.pollId = null;
      state.poll = null;
      state.detail = null;
      state.ballots = null;
      state.submissions = [];
      state.submissionCounts = { pending: 0, approved: 0, rejected: 0 };
      render();
      return;
    }
    if (!state.pollId || !state.polls.some((poll) => poll.id === state.pollId)) {
      state.pollId = (state.polls.find((poll) => poll.isFeatured) || state.polls[0]).id;
    }
    const [detail, submissionData] = await Promise.all([
      api(`/api/admin/polls/${state.pollId}/results`),
      api('/api/admin/submissions'),
    ]);
    if (seq !== state.refreshSeq) return;
    state.detail = detail;
    state.poll = detail.poll;
    state.submissions = Array.isArray(submissionData.submissions) ? submissionData.submissions : [];
    state.submissionCounts = submissionData.counts || { pending: 0, approved: 0, rejected: 0 };
    const parsedServerTime = Date.parse(detail.serverNow || '');
    state.serverOffset = Number.isFinite(parsedServerTime) ? parsedServerTime - Date.now() : 0;
    const index = state.polls.findIndex((poll) => poll.id === state.pollId);
    if (index >= 0) state.polls[index] = detail.poll;
    state.ballots = null;
    render();
    if (state.tab === 'ballots') await loadBallots(0);
  } catch (error) {
    if (seq !== state.refreshSeq) return;
    const handled = await handleAdminError(error);
    if (!handled) {
      state.loadError = error.message;
      if (!state.detail) render();
    }
  }
}

async function handleAdminError(error) {
  if (error.status === 401) {
    window.location.replace('/?login=1&next=/admin');
    return true;
  }
  if (error.status === 403) {
    showForbidden();
    return true;
  }
  toast(error.message || '操作失败，请稍后再试。', 'error', 4500);
  return false;
}

async function loadBallots(offset = 0) {
  if (!state.pollId) return;
  const pollId = state.pollId;
  const previous = state.ballots && state.ballots.pollId === pollId ? state.ballots : null;
  state.ballots = {
    pollId,
    rows: previous?.rows || [],
    total: previous?.total || state.detail?.totalBallots || 0,
    offset: Number(offset) || 0,
    limit: 20,
    loading: true,
    error: null,
  };
  if (state.tab === 'ballots') render();
  try {
    const data = await api(`/api/admin/polls/${pollId}/ballots?limit=20&offset=${Number(offset) || 0}`);
    if (state.pollId !== pollId) return;
    state.ballots = {
      pollId,
      rows: data.ballots,
      total: data.total,
      offset: data.offset,
      limit: data.limit,
      loading: false,
      error: null,
    };
    if (state.tab === 'ballots') render();
  } catch (error) {
    if (state.pollId !== pollId) return;
    state.ballots = { ...state.ballots, loading: false, error: error.message };
    if (state.tab === 'ballots') render();
    await handleAdminError(error);
  }
}

async function switchTab(tab) {
  if (!TABS[tab]) return;
  state.tab = tab;
  window.history.replaceState(null, '', `#${tab}`);
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
  closeSidebar();
  if (tab === 'ballots' && state.pollId) {
    if (!state.ballots || state.ballots.pollId !== state.pollId) await loadBallots(0);
  }
}

function openSidebar() {
  els.sidebar.classList.add('is-open');
  els.overlay.hidden = false;
  els.menuBtn.setAttribute('aria-expanded', 'true');
}

function closeSidebar() {
  els.sidebar.classList.remove('is-open');
  els.overlay.hidden = true;
  els.menuBtn.setAttribute('aria-expanded', 'false');
}

async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST', body: {} });
  } catch {
    // 即使会话已经失效也返回首页
  }
  window.location.assign('/');
}

/* ── 总览 ─────────────────────────────────────────────── */
function renderAdminRanking(candidates, limit, rule) {
  return `
    <div class="admin-rank-list">
      ${candidates.slice(0, limit).map((candidate, index) => {
        const width = Math.max(0, Math.min(100, Math.round((candidate.relativeScore || 0) * 100)));
        const mini = rule === 'single'
          ? `得票 ${formatNumber(candidate.votes)}`
          : `首选 ${formatNumber(candidate.firstChoiceVotes)} · 前三 ${formatNumber(candidate.top3Votes)}`;
        return `
          <div class="admin-rank-row${index === 0 ? ' is-first' : ''}">
            <span class="admin-rank-num">${pad2(candidate.rank)}</span>
            <img src="${esc(candidate.coverUrl)}" alt="" width="50" height="50" loading="lazy">
            <div class="admin-rank-info">
              <small>${esc(candidate.artist)}</small>
              <strong>${esc(candidate.title)}</strong>
              <div class="admin-rank-bar"><i style="width:${width}%"></i></div>
            </div>
            <div class="admin-rank-stats"><strong>${formatNumber(candidate.score)}</strong><span>声量 SCORE</span></div>
            <div class="admin-rank-mini">${esc(mini)}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function remainingCard(poll, status, now) {
  if (status === 'open') {
    const remaining = Math.max(0, Date.parse(poll.endAt) - now);
    const day = Math.ceil(remaining / 86400000);
    const hour = Math.max(1, Math.ceil(remaining / 3600000));
    return day >= 1
      ? { value: formatNumber(day), unit: '天', foot: `截止 ${formatDateTime(poll.endAt)}`, word: false }
      : { value: formatNumber(hour), unit: '小时', foot: `截止 ${formatDateTime(poll.endAt)}`, word: false };
  }
  if (status === 'scheduled') {
    const until = Math.max(0, Date.parse(poll.startAt) - now);
    const day = Math.ceil(until / 86400000);
    const hour = Math.max(1, Math.ceil(until / 3600000));
    return day >= 1
      ? { value: formatNumber(day), unit: '天', foot: `距开始 · ${formatDateTime(poll.startAt)}`, word: false }
      : { value: formatNumber(hour), unit: '小时', foot: `距开始 · ${formatDateTime(poll.startAt)}`, word: false };
  }
  if (status === 'draft') return { value: '草稿', unit: '', foot: '候选内容暂不公开', word: true };
  return { value: '已结束', unit: '', foot: `截止 ${formatDateTime(poll.endAt)}`, word: true };
}

function renderOverviewView() {
  const poll = state.poll;
  const detail = state.detail;
  const candidates = detail.candidates;
  const status = currentPollStatus(poll);
  const now = nowMs();
  const countdown = remainingCard(poll, status, now);
  const start = Date.parse(poll.startAt);
  const end = Date.parse(poll.endAt);
  let progress = 0;
  if (status === 'open') progress = Math.max(0, Math.min(100, ((now - start) / Math.max(1, end - start)) * 100));
  else if (status === 'closed' || status === 'ended') progress = 100;
  const emptyActions = [];
  if (detail.totalBallots === 0) {
    emptyActions.push(`<button class="btn btn--signal btn--sm" type="button" data-action="add-candidate"><span aria-hidden="true">＋</span> ${candidates.length ? '继续添加候选' : '添加候选专辑'}</button>`);
  }
  emptyActions.push(`<button class="btn ${detail.totalBallots === 0 ? 'btn--outline' : 'btn--ink'} btn--sm" type="button" data-action="copy-link">${icon('copy', 15)} 复制前台链接</button>`);
  if (status === 'draft') emptyActions.unshift(`<button class="btn btn--ink btn--sm" type="button" data-action="edit-poll" data-id="${poll.id}">编辑并开放投票</button>`);

  const rulePills = poll.rule === 'single'
    ? ['<span class="score-pill">每张选票 <b>+1</b></span>']
    : ['<span class="score-pill">第 1 选择 <b>+5</b></span>', '<span class="score-pill">第 2 选择 <b>+3</b></span>', '<span class="score-pill">第 3 选择 <b>+1</b></span>'];

  return `
    <header class="page-heading">
      <div>
        <span class="kicker">OVERVIEW · 总览</span>
        <h1>让热爱，有据可查。</h1>
        <p class="page-heading__sub">${greeting()}，${esc(state.user.nickname)}。这里汇总了「${esc(poll.title)}」的最新投票数据与操作入口。</p>
      </div>
      <div class="page-heading__meta">
        ${statusBadge(status)}
        <small>更新于 ${formatDateTime(new Date(now).toISOString())}</small>
        <button class="icon-btn" type="button" data-action="refresh-all" aria-label="刷新数据" title="刷新数据">${icon('refresh', 16)}</button>
      </div>
    </header>

    <div class="stat-grid">
      <article class="stat-card stat-card--ink">
        <div class="stat-card__top"><span>有效选票</span><span class="stat-card__icon">${icon('ballot', 18)}</span></div>
        <div class="stat-card__value">${formatNumber(detail.totalBallots)}</div>
        <div class="stat-card__foot">今日新增 <b>${formatNumber(detail.todayBallotCount)}</b> 张 · 一账号一票</div>
        <span class="stat-card__deco" aria-hidden="true"></span>
      </article>
      <article class="stat-card">
        <div class="stat-card__top"><span>候选专辑</span><span class="stat-card__icon">${icon('disc', 18)}</span></div>
        <div class="stat-card__value">${formatNumber(candidates.length)}</div>
        <div class="stat-card__foot">${candidates.length ? '展示顺序可在候选管理中调整' : '还没有候选专辑，先添加第一张'}</div>
        <span class="stat-card__deco" aria-hidden="true"></span>
      </article>
      <article class="stat-card stat-card--acid">
        <div class="stat-card__top"><span>认证听审</span><span class="stat-card__icon">${icon('users', 18)}</span></div>
        <div class="stat-card__value">${formatNumber(detail.participantCount)}</div>
        <div class="stat-card__foot">通过邮箱或手机号认证的参与者账号</div>
        <span class="stat-card__deco" aria-hidden="true"></span>
      </article>
      <article class="stat-card stat-card--signal">
        <div class="stat-card__top"><span>${status === 'open' ? '距离截止' : status === 'scheduled' ? '距离开始' : '投票周期'}</span><span class="stat-card__icon">${icon('clock', 18)}</span></div>
        <div class="stat-card__value${countdown.word ? ' is-word' : ''}">${esc(countdown.value)}${countdown.unit ? `<small>${esc(countdown.unit)}</small>` : ''}</div>
        <div class="stat-card__foot">${esc(countdown.foot)}</div>
        <span class="stat-card__deco" aria-hidden="true"></span>
      </article>
    </div>

    <div class="studio-grid">
      <section class="panel ranking-panel" aria-labelledby="overview-ranking-title">
        <header class="panel-head">
          <div><span class="kicker">LIVE STANDINGS</span><h2 id="overview-ranking-title">当前声量排行</h2></div>
          <button class="btn btn--outline btn--sm" type="button" data-action="go-tab" data-tab="results">完整结果 <span aria-hidden="true">↗</span></button>
        </header>
        ${detail.totalBallots > 0 && candidates.length
          ? renderAdminRanking(candidates, 5, poll.rule)
          : `<div class="panel-empty">
              <div class="panel-empty__disc" aria-hidden="true"></div>
              <h3>${detail.totalBallots > 0 ? '候选专辑暂时为空。' : '还没有人投出第一票。'}</h3>
              <p>${candidates.length ? '把投票首页分享给听审，实时结果会在这里生长。' : '先添加候选专辑，再邀请听审为它们投票。'}</p>
              <div class="panel-empty__actions">${emptyActions.join('')}</div>
            </div>`}
      </section>

      <div class="studio-stack">
        <section class="panel poll-control" aria-labelledby="poll-control-title">
          <div class="poll-control__head">
            <span class="kicker">POLL CONTROL</span>
            ${statusBadge(status)}
          </div>
          <h2 id="poll-control-title">${esc(poll.title)}</h2>
          <p class="poll-control__sub">${esc(poll.subtitle || '还没有副标题')}</p>
          <div class="poll-control__dates">
            <div><span>开始 START</span><b>${formatDateTime(poll.startAt)}</b></div>
            <div><span>结束 END</span><b>${formatDateTime(poll.endAt)}</b></div>
          </div>
          <div class="progress-track" aria-hidden="true"><i style="width:${progress.toFixed(1)}%"></i></div>
          <div class="progress-labels">
            <span>${status === 'open' ? `已进行 ${Math.round(progress)}%` : status === 'scheduled' ? '尚未开始' : status === 'draft' ? '草稿，未开放' : '投票已结束'}</span>
            <span>${ruleLabel(poll.rule)} · 共 ${Math.max(1, Math.ceil((end - start) / 86400000))} 天</span>
          </div>
          <div class="poll-control__actions">
            <button class="btn btn--ink btn--sm" type="button" data-action="edit-poll" data-id="${poll.id}">编辑投票设置</button>
            <button class="btn btn--outline btn--sm" type="button" data-action="copy-link">${icon('copy', 14)} 复制前台链接</button>
          </div>
        </section>

        <section class="panel rule-card" aria-label="计分规则">
          <h3>${icon('shield', 17)} 计分规则 <span>HOW SCORING WORKS</span></h3>
          <div class="rule-pills">${rulePills.join('')}</div>
          <p>${poll.rule === 'single'
            ? '每位听审只可选择一张专辑，每张选票贡献 1 声量。同分时依次比较候选展示顺序与编号顺序。'
            : '每位听审选择 1–3 张专辑并排序。按总声量排出榜单，同分时依次比较首选票、前三票、候选展示顺序与编号顺序。'}</p>
        </section>
      </div>
    </div>
  `;
}

/* ── 候选专辑 ─────────────────────────────────────────── */
function renderAlbumImportPanel() {
  const imp = state.albumImport;
  if (!imp.open) return '';
  const results = Array.isArray(imp.results) ? imp.results : [];
  const importingId = imp.importingId;
  const sourceOptions = [
    { value: 'itunes', label: 'Apple Music / iTunes' },
    { value: 'musicbrainz', label: 'MusicBrainz' },
    { value: 'netease', label: '网易云音乐' },
  ];
  const sourceLabel = (source) => (source === 'itunes' ? 'APPLE MUSIC' : source === 'netease' ? '网易云音乐' : 'MUSICBRAINZ');
  const cards = results.map((item) => {
    const key = `${item.source}:${item.id}`;
    const busy = importingId === key;
    const tags = Array.isArray(item.genreTags) ? item.genreTags : [];
    return `
      <article class="album-import-result">
        <img src="${esc(item.coverUrl || '/assets/cover-placeholder.svg')}" alt="${esc(item.artist)}《${esc(item.title)}》封面" width="76" height="76" loading="lazy">
        <div class="album-import-result__body">
          <span class="album-import-result__source">${sourceLabel(item.source)}</span>
          <strong>${esc(item.title)}</strong>
          <small>${esc(item.artist)}${item.releaseDate ? ` · ${esc(item.releaseDate)}` : ''}</small>
          ${tags.length ? `<span class="album-import-result__tags">${tags.map((tag) => `<i>${esc(tag)}</i>`).join('')}</span>` : ''}
          ${item.listenUrl ? `<a href="${esc(item.listenUrl)}" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>` : ''}
        </div>
        <button class="btn btn--signal btn--sm" type="button" data-action="import-album" data-source="${esc(item.source)}" data-id="${esc(item.id)}" ${importingId ? 'disabled' : ''}>${busy ? '导入中…' : '导入待审核'}</button>
      </article>
    `;
  }).join('');
  const resultArea = imp.loading
    ? '<p class="album-import__status">正在搜索公开音乐数据库…</p>'
    : imp.searched
      ? (results.length ? `<div class="album-import-list">${cards}</div>` : '<p class="album-import__status">没有找到匹配的专辑。可以换个关键词，或改用另一个来源。</p>')
      : '<p class="album-import__status">输入专辑名或音乐人，先搜索再选择要导入的专辑。</p>';

  return `
    <section class="panel album-import-panel" id="album-import-panel">
      <div class="album-import-head">
        <div>
          <span class="kicker">AUTO IMPORT · 网络专辑搜索</span>
          <h2>按关键词找专辑，导入待审核。</h2>
          <p>从公开音乐数据库搜索专辑资料和封面。导入时自动补全：简介从豆瓣专辑页抓取，曲风根据豆瓣流派与简介分析，网址填网易云音乐链接。导入后先进入「投稿审核」，你通过后才会加入当前分奖的候选列表；不会上传音频。</p>
        </div>
        <button class="icon-btn" type="button" data-action="close-album-import" aria-label="关闭网络专辑搜索">${icon('x', 16)}</button>
      </div>
      <form class="album-import-form" id="album-import-form" novalidate>
        <div class="field album-import-query">
          <label for="album-import-query">关键词 <small>专辑名、音乐人或关键词</small></label>
          <input id="album-import-query" name="query" type="search" maxlength="80" value="${esc(imp.query)}" placeholder="例如：惘闻、夜航西飞、万能青年旅店" required>
        </div>
        <div class="field album-import-source">
          <label for="album-import-source">来源</label>
          <select id="album-import-source" name="source">
            ${sourceOptions.map((option) => `<option value="${option.value}"${imp.source === option.value ? ' selected' : ''}>${option.label}</option>`).join('')}
          </select>
        </div>
        <div class="album-import-buttons">
          <button class="btn btn--outline" type="button" data-action="search-netease-import" ${imp.loading ? 'disabled' : ''}>从网易云搜索</button>
          <button class="btn btn--ink" type="submit" ${imp.loading ? 'disabled' : ''}>${imp.loading ? '搜索中…' : '搜索专辑'}</button>
        </div>
      </form>
      <p class="album-import__target">将导入到当前分奖：<strong>${esc(state.poll?.title || '')}</strong> · 简介：豆瓣 · 曲风：自动分析 · 网址：网易云音乐 · 也可直接点「从网易云搜索」</p>
      ${imp.error ? `<p class="album-import__error" role="alert">${esc(imp.error)}</p>` : ''}
      ${resultArea}
    </section>
  `;
}

function renderCandidatesView() {
  const poll = state.poll;
  const detail = state.detail;
  const candidates = detail.candidates;
  const hasBallots = detail.totalBallots > 0 || (poll.ballotCount || 0) > 0;
  const addButton = `<button class="btn btn--signal" type="button" data-action="add-candidate"><span aria-hidden="true">＋</span> 添加候选专辑</button>`;
  const rows = candidates.map((candidate, index) => `
    <div class="candidate-row">
      <span class="candidate-row__order">${pad2(index + 1)}</span>
      <img src="${esc(candidate.coverUrl)}" alt="${esc(candidate.artist)}《${esc(candidate.title)}》封面" width="68" height="68" loading="lazy">
      <div class="candidate-row__info">
        <div class="candidate-row__artist">${esc(candidate.artist)}</div>
        <div class="candidate-row__title">${esc(candidate.title)}</div>
        <div class="candidate-row__tags">${(candidate.genreTags.length ? candidate.genreTags : ['摇滚']).map((tag) => `<span class="album-tag">${esc(tag)}</span>`).join('')}</div>
      </div>
      <div class="candidate-row__stats"><strong>${formatNumber(candidate.score)}</strong><span>声量 SCORE</span></div>
      <div class="candidate-row__actions">
        <button class="icon-btn" type="button" data-action="move-candidate" data-direction="-1" data-id="${candidate.id}" aria-label="上移 ${esc(candidate.title)}" title="上移" ${index === 0 ? 'disabled' : ''}>${icon('arrowUp', 15)}</button>
        <button class="icon-btn" type="button" data-action="move-candidate" data-direction="1" data-id="${candidate.id}" aria-label="下移 ${esc(candidate.title)}" title="下移" ${index === candidates.length - 1 ? 'disabled' : ''}>${icon('arrowDown', 15)}</button>
        <button class="btn btn--outline btn--sm" type="button" data-action="edit-candidate" data-id="${candidate.id}" aria-label="编辑专辑 ${esc(candidate.title)}">编辑专辑</button>
        <button class="icon-btn icon-btn--danger" type="button" data-action="delete-candidate" data-id="${candidate.id}" aria-label="删除 ${esc(candidate.title)}" title="删除候选">${icon('trash', 15)}</button>
      </div>
    </div>
  `).join('');

  return `
    <header class="tab-heading">
      <div>
        <span class="kicker">ALBUMS · 候选管理</span>
        <h1>这张名单，由你定。</h1>
        <p>添加、编辑或调整候选专辑的展示顺序。封面可以上传，也可以使用系统自动生成的原创设计。展示顺序只在同分时作为排名依据之一。</p>
      </div>
      <div class="tab-heading__actions">
        <button class="btn btn--outline btn--sm" type="button" data-action="toggle-album-import">从网络搜索导入</button>
        ${addButton}
      </div>
    </header>
    ${hasBallots ? `<div class="inline-note">${icon('info', 16)}<span>本场投票已收到选票。你仍可新增、删除候选并调整展示顺序；删除候选会移除相关选票中的该选择，并按当前规则重算其余选择（没有剩余选择的选票会被删除）。计分规则仍继续保持锁定。</span></div>` : ''}
    ${renderAlbumImportPanel()}
    <section class="panel">
      ${candidates.length
        ? `<div class="candidate-list">${rows}</div>`
        : `<div class="studio-empty">
            <div class="panel-empty__disc" aria-hidden="true"></div>
            <h3>还没有候选专辑。</h3>
            <p>添加第一张专辑，填写音乐人、发行日期、风格和介绍。你还可以上传方形封面，或让系统自动生成。</p>
            ${addButton}
          </div>`}
    </section>
  `;
}

/* ── 投票管理 ─────────────────────────────────────────── */
function renderPollsView() {
  const cards = state.polls.map((poll) => {
    const current = poll.id === state.pollId;
    return `
      <article class="poll-card${current ? ' is-current' : ''}">
        <div class="poll-card__top">
          <div class="poll-card__flags">
            ${statusBadge(poll.effectiveStatus)}
            ${poll.isFeatured ? '<span class="featured-badge">★ 首页展示</span>' : ''}
            ${current ? '<small>当前正在管理</small>' : ''}
          </div>
          <small class="mono">#${String(poll.id).padStart(3, '0')} · ${ruleLabel(poll.rule)}</small>
        </div>
        <h2>${esc(poll.title)}</h2>
        <p class="poll-card__subtitle">${esc(poll.subtitle || '还没有副标题')}</p>
        <div class="poll-card__meta">
          <div><span>投票周期</span><b>${formatDate(poll.startAt)} — ${formatDate(poll.endAt)}</b></div>
          <div><span>候选专辑</span><b>${formatNumber(poll.candidateCount)} 张</b></div>
          <div><span>有效选票</span><b>${formatNumber(poll.ballotCount)} 张</b></div>
          <div><span>更新时间</span><b>${formatDateTime(poll.updatedAt)}</b></div>
        </div>
        <div class="poll-card__actions">
          <button class="btn btn--ink btn--sm" type="button" data-action="edit-poll" data-id="${poll.id}">编辑设置</button>
          ${poll.isFeatured ? '' : `<button class="btn btn--acid btn--sm" type="button" data-action="feature-poll" data-id="${poll.id}">设为首页</button>`}
          ${current ? '' : `<button class="btn btn--outline btn--sm" type="button" data-action="select-poll" data-id="${poll.id}">进入管理 <span aria-hidden="true">→</span></button>`}
          ${poll.ballotCount === 0 ? `<button class="btn btn--outline btn--sm btn--danger-outline" type="button" data-action="delete-poll" data-id="${poll.id}">删除</button>` : ''}
        </div>
      </article>
    `;
  }).join('');

  return `
    <header class="tab-heading">
      <div>
        <span class="kicker">POLLS · 投票管理</span>
        <h1>每一场听审，<br>从这里开始。</h1>
        <p>创建投票主题、投票周期与计分规则；一场投票可以独立管理自己的候选专辑与结果。被设为「首页展示」的投票会出现在访客打开网站时看到的首页。</p>
      </div>
      <div class="tab-heading__actions"><button class="btn btn--signal" type="button" data-action="new-poll"><span aria-hidden="true">＋</span> 新建投票</button></div>
    </header>
    <div class="poll-list">${cards}</div>
  `;
}

/* ── 实时结果 ─────────────────────────────────────────── */
function renderResultsView() {
  const poll = state.poll;
  const detail = state.detail;
  const candidates = detail.candidates;
  const status = currentPollStatus(poll);
  const exportBase = `/api/admin/polls/${poll.id}/export`;
  const emptyCopy = status === 'draft'
    ? ['这场投票还是草稿。', '当前只向主办方展示数据。将状态设为「开放投票」并到达开始时间后，听审就可以参与。']
    : candidates.length === 0
      ? ['先有候选，才有声量。', '把候选专辑添加完整后，再把投票链接分享给听审。']
      : status === 'ended' || status === 'closed'
        ? ['投票已结束，等待结果归档。', '当前还没有收到有效选票。']
        : ['声量榜还在等第一票。', '把投票首页分享给听审，结果会随着每一张选票即时变化。'];
  return `
    <header class="tab-heading">
      <div>
        <span class="kicker">RESULTS · 实时结果</span>
        <h1>实时声量榜。</h1>
        <p>数据随每一张有效选票即时更新。可以导出榜单与选票明细，用于公示、复核或归档。</p>
      </div>
      <div class="tab-heading__actions">
        <a class="btn btn--outline btn--sm" href="${exportBase}?type=ranking" download>${icon('download', 15)} 导出排名 CSV</a>
        <a class="btn btn--outline btn--sm" href="${exportBase}?type=ballots" download>${icon('download', 15)} 导出选票 CSV</a>
      </div>
    </header>
    <div class="metric-strip">
      <div><span>有效选票</span><strong class="acid">${formatNumber(detail.totalBallots)}</strong></div>
      <div><span>总声量</span><strong>${formatNumber(detail.totalPoints)}</strong></div>
      <div><span>认证听审</span><strong>${formatNumber(detail.participantCount)}</strong></div>
      <div><span>今日新增选票</span><strong>+${formatNumber(detail.todayBallotCount)}</strong></div>
    </div>
    <section class="panel results-board">
      ${detail.totalBallots > 0 && candidates.length
        ? `<div class="results-board__head"><span>排名</span><span>专辑</span><span>声量走势</span><span>声量分</span><span>票数构成</span></div>
          ${candidates.map((candidate, index) => {
            const width = Math.max(0, Math.min(100, Math.round((candidate.relativeScore || 0) * 100)));
            const composition = poll.rule === 'single'
              ? `<div class="position-counts"><span>得票 <b>${formatNumber(candidate.votes)}</b></span></div>`
              : `<div class="position-counts">${candidate.positionVotes.map((count, position) => `<span><i></i>${['首选', '第二', '第三'][position]} <b>${formatNumber(count)}</b></span>`).join('')}</div>`;
            return `
              <article class="result-admin-row${index === 0 ? ' is-top' : ''}">
                <div class="result-admin-row__rank">${pad2(candidate.rank)}</div>
                <img src="${esc(candidate.coverUrl)}" alt="" width="64" height="64" loading="lazy">
                <div class="result-admin-row__info">
                  <small>${esc(candidate.artist)}</small>
                  <h3>${esc(candidate.title)}</h3>
                  <div class="result-admin-row__bar"><i style="width:${width}%"></i></div>
                </div>
                <div class="result-admin-row__score"><strong>${formatNumber(candidate.score)}</strong><span>声量分</span></div>
                <div class="result-admin-row__detail">
                  ${composition}
                  <small>占全部声量 ${percent(candidate.pointShare)}</small>
                </div>
              </article>
            `;
          }).join('')}
    <p class="results-note">排名按声量分降序；同分时依次比较首选票、前三票、候选展示顺序与编号顺序。选票明细与导出的 CSV 使用同一份实时数据。</p>`
        : `<div class="panel-empty">
            <div class="panel-empty__disc" aria-hidden="true"></div>
            <h3>${esc(emptyCopy[0])}</h3>
            <p>${esc(emptyCopy[1])}</p>
            <div class="panel-empty__actions">
              ${candidates.length === 0 && detail.totalBallots === 0 ? '<button class="btn btn--signal btn--sm" type="button" data-action="add-candidate">＋ 添加候选专辑</button>' : ''}
              <button class="btn btn--ink btn--sm" type="button" data-action="copy-link">${icon('copy', 15)} 复制前台链接</button>
            </div>
          </div>`}
    </section>
  `;
}

/* ── 选票明细 ─────────────────────────────────────────── */
function renderBallotsView() {
  const poll = state.poll;
  const detail = state.detail;
  const ballots = state.ballots;
  const exportBase = `/api/admin/polls/${poll.id}/export`;
  const header = `
    <header class="tab-heading">
      <div>
        <span class="kicker">BALLOTS · 选票明细</span>
        <h1>每一票，都有迹可循。</h1>
        <p>仅创作者可见。听审的认证账号已脱敏，用于核对重复投票与异常改票；公开页面不会展示这里的任何个人信息。</p>
      </div>
      <div class="tab-heading__actions">
        <a class="btn btn--outline btn--sm" href="${exportBase}?type=ballots" download>${icon('download', 15)} 导出全部选票 CSV</a>
      </div>
    </header>
  `;
  if (detail.totalBallots === 0) {
    return `${header}
      <section class="panel">
        <div class="panel-empty">
          <div class="panel-empty__disc" aria-hidden="true"></div>
          <h3>还没有选票明细。</h3>
          <p>当听审提交第一张选票，这里会出现提交时间、认证账号（脱敏）与排序选择。</p>
        </div>
      </section>`;
  }
  if (!ballots || ballots.pollId !== poll.id || (ballots.loading && !ballots.rows.length)) {
    return `${header}<section class="panel"><div class="ballots-loading">${icon('refresh', 19, 'spin')} 正在读取选票明细…</div></section>`;
  }
  if (ballots.error) {
    return `${header}
      <section class="panel"><div class="panel-empty">
        <div class="panel-empty__disc" aria-hidden="true"></div>
        <h3>选票明细没有读取成功。</h3><p>${esc(ballots.error)}</p>
        <div class="panel-empty__actions"><button class="btn btn--ink btn--sm" type="button" data-action="ballots-retry">重新加载</button></div>
      </div></section>`;
  }
  const { rows, total, offset, limit, loading } = ballots;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  const rowsHtml = rows.map((ballot) => `
    <tr>
      <td><span class="ballot-id">#${String(ballot.id).padStart(4, '0')}</span></td>
      <td><div class="ballot-person"><strong>${esc(ballot.nickname)}</strong></div></td>
      <td><span class="account-cell">${icon(ballot.channel === 'email' ? 'mail' : 'phone', 14)} ${esc(ballot.accountMasked)}</span></td>
      <td>
        <div class="ballot-choices">
          ${ballot.items.map((item, index) => `<span class="ballot-choice"><i>${index + 1}</i>${esc(item.artist)}《${esc(item.title)}》</span>`).join('')}
        </div>
      </td>
      <td>
        <div class="ballot-time">
          ${formatDateTime(ballot.createdAt, { seconds: true })}
          ${ballot.updatedAt !== ballot.createdAt ? `<small>改于 ${formatDateTime(ballot.updatedAt, { seconds: true })}</small>` : ''}
        </div>
      </td>
    </tr>
  `).join('');
  return `
    ${header}
    <section class="panel ballots-panel">
      <div class="ballots-toolbar">
        <span>共 <b>${formatNumber(total)}</b> 张有效选票 · 按最近更新排序</span>
        <span>${icon('shield', 14)} 账号已脱敏 · 仅用于投票复核</span>
      </div>
      <div class="table-scroll">
        <table class="ballots-table">
          <thead><tr><th>编号</th><th>听审昵称</th><th>认证账号</th><th>选择（按排名）</th><th>提交 / 更新</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="table-pagination">
        <span>第 ${page} / ${pages} 页 · 当前显示 ${rows.length} 张${loading ? ' · 更新中…' : ''}</span>
        <div class="table-pagination__buttons">
          <button class="icon-btn" type="button" data-action="ballots-page" data-offset="${Math.max(0, offset - limit)}" aria-label="上一页" ${offset <= 0 || loading ? 'disabled' : ''}>${icon('arrowLeft', 15)}</button>
          <button class="icon-btn" type="button" data-action="ballots-page" data-offset="${offset + limit}" aria-label="下一页" ${offset + limit >= total || loading ? 'disabled' : ''}>${icon('arrowRight', 15)}</button>
        </div>
      </div>
    </section>
  `;
}

async function searchAlbumsForImport(form) {
  const query = form.querySelector('#album-import-query')?.value.trim() || '';
  const source = form.querySelector('#album-import-source')?.value || 'itunes';
  state.albumImport.query = query.slice(0, 80);
  state.albumImport.source = source;
  if (!query) {
    state.albumImport.error = '请输入专辑或音乐人关键词。';
    render();
    return;
  }
  if (state.albumImport.loading) return;
  state.albumImport.loading = true;
  state.albumImport.searched = false;
  state.albumImport.results = [];
  state.albumImport.error = '';
  render();
  try {
    const response = await api(`/api/admin/album-search?source=${encodeURIComponent(source)}&q=${encodeURIComponent(query)}`);
    state.albumImport.loading = false;
    state.albumImport.searched = true;
    state.albumImport.results = Array.isArray(response.results) ? response.results : [];
  } catch (error) {
    state.albumImport.loading = false;
    state.albumImport.searched = false;
    state.albumImport.results = [];
    state.albumImport.error = error.message || '搜索失败，请稍后再试。';
  }
  render();
}

async function importAlbumFromSearch(source, externalId) {
  if (!source || !externalId || state.albumImport.importingId) return;
  const key = `${source}:${externalId}`;
  state.albumImport.importingId = key;
  state.albumImport.error = '';
  render();
  try {
    const response = await api('/api/admin/album-import', {
      method: 'POST',
      body: { source, id: externalId, pollId: state.pollId },
    });
    state.albumImport.importingId = null;
    const missing = [];
    if (response.enrichment && response.enrichment.doubanDescriptionFound === false) missing.push('豆瓣简介未匹配');
    if (response.enrichment && !response.enrichment.neteaseFound) missing.push('网易云链接未匹配');
    toast(`《${response.submission.title}》已导入为待审核投稿${missing.length ? `（${missing.join('、')}）` : ''}。请到「投稿审核」通过后加入候选。`, 'success', 5600);
    await refreshAll();
  } catch (error) {
    state.albumImport.importingId = null;
    if (error.status === 401 || error.status === 403) {
      await handleAdminError(error);
    } else {
      state.albumImport.error = error.message || '导入失败，请稍后再试。';
      toast(state.albumImport.error, 'error', 4600);
    }
    render();
  }
}

/* ── 内容区事件分发 ───────────────────────────────────── */
async function handleContentClick(event) {
  const trigger = event.target.closest('[data-action]');
  if (!trigger || trigger.disabled) return;
  const action = trigger.dataset.action;
  const id = trigger.dataset.id ? Number(trigger.dataset.id) : null;
  if (action === 'new-poll') openPollDialog(null);
  else if (action === 'go-tab') await switchTab(trigger.dataset.tab);
  else if (action === 'refresh-all') await manualRefresh();
  else if (action === 'copy-link') await copyShareLink();
  else if (action === 'edit-poll') openPollDialog(id);
  else if (action === 'feature-poll') await featurePoll(id);
  else if (action === 'delete-poll') await deletePoll(id);
  else if (action === 'select-poll') await selectPoll(id);
  else if (action === 'add-candidate') openCandidateDialog(null);
  else if (action === 'edit-candidate') openCandidateDialog(id);
  else if (action === 'delete-candidate') await deleteCandidate(id);
  else if (action === 'move-candidate') await moveCandidate(id, Number(trigger.dataset.direction) || 0);
  else if (action === 'ballots-page') await loadBallots(Number(trigger.dataset.offset) || 0);
  else if (action === 'ballots-retry') await loadBallots(state.ballots?.offset || 0);
  else if (action === 'approve-submission') await reviewSubmission(id, 'approve');
  else if (action === 'reject-submission') await reviewSubmission(id, 'reject');
  else if (action === 'toggle-album-import') {
    state.albumImport.open = !state.albumImport.open;
    state.albumImport.error = '';
    render();
  } else if (action === 'close-album-import') {
    state.albumImport.open = false;
    render();
  } else if (action === 'search-netease-import') {
    const form = trigger.closest('form');
    const sourceSelect = form?.querySelector('#album-import-source');
    if (sourceSelect) sourceSelect.value = 'netease';
    state.albumImport.source = 'netease';
    if (form) await searchAlbumsForImport(form);
  } else if (action === 'import-album') await importAlbumFromSearch(trigger.dataset.source, trigger.dataset.id);
}

async function reviewSubmission(id, decision) {
  const item = state.submissions.find((submission) => submission.id === id);
  if (!item) return;
  const approve = decision === 'approve';
  const confirmed = await askConfirm({
    title: approve ? '通过这条投稿？' : '不通过这条投稿？',
    text: approve
      ? `《${item.title}》会立即加入「${item.pollTitle}」的候选专辑列表，由听众投票。`
      : `《${item.title}》不会进入候选列表。投稿听众会在首页「我的投稿」里看到未通过的状态。`,
    confirmLabel: approve ? '通过并加入候选' : '确认不通过',
    danger: !approve,
  });
  if (!confirmed) return;
  try {
    await api(`/api/admin/submissions/${id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: {} });
    toast(approve ? `《${item.title}》已加入「${item.pollTitle}」候选列表。` : '这条投稿已标记为不通过。', 'success', 3600);
    await refreshAll();
  } catch (error) {
    await handleAdminError(error);
  }
}

async function manualRefresh() {
  await refreshAll();
  if (!state.loadError) toast('已刷新最新数据。', 'success', 2200);
}

async function copyShareLink() {
  const url = `${window.location.origin}/`;
  const ok = await copyText(url);
  if (ok) toast(`投票首页链接已复制：${url}`, 'success', 3600);
  else toast('复制失败，请手动复制地址栏中的首页链接。', 'error', 3500);
}

async function selectPoll(id) {
  state.pollId = id;
  state.detail = null;
  state.poll = null;
  state.ballots = null;
  state.tab = 'overview';
  window.history.replaceState(null, '', '#overview');
  renderChrome();
  await refreshAll();
}

/* ── 投票设置弹窗 ─────────────────────────────────────── */
let pollEditId = null;

function setPollError(message) {
  if (!message) {
    els.pollError.hidden = true;
    els.pollError.textContent = '';
    return;
  }
  els.pollError.textContent = message;
  els.pollError.hidden = false;
}

function updatePollCounters() {
  els.pollDescCount.textContent = String(els.pollDescription.value.length);
  els.pollNoticeCount.textContent = String(els.pollNotice.value.length);
}

function setPollRule(rule) {
  $$('input[name="poll-rule"]', els.pollForm).forEach((input) => {
    input.checked = input.value === rule;
  });
}

function selectedPollRule() {
  return $('input[name="poll-rule"]:checked', els.pollForm)?.value || 'ranked';
}

function openPollDialog(id = null) {
  pollEditId = id ? Number(id) : null;
  const poll = pollEditId ? state.polls.find((entry) => entry.id === pollEditId) : null;
  if (pollEditId && !poll) {
    toast('没有找到这场投票，请刷新后重试。', 'error');
    return;
  }
  els.pollForm.reset();
  setPollError('');
  $$('.field.has-error', els.pollForm).forEach((field) => field.classList.remove('has-error'));
  if (poll) {
    els.pollTitle.value = poll.title;
    els.pollSubtitle.value = poll.subtitle || '';
    els.pollDescription.value = poll.description || '';
    els.pollNotice.value = poll.notice || '';
    setPollRule(poll.rule);
    els.pollStart.value = toShanghaiInput(poll.startAt);
    els.pollEnd.value = toShanghaiInput(poll.endAt);
    els.pollStatus.value = poll.status;
  } else {
    const base = nowMs() + 30 * 60000;
    const startMs = Math.ceil(base / 3600000) * 3600000;
    const endMs = startMs + 30 * 86400000;
    setPollRule('ranked');
    els.pollStart.value = toShanghaiInput(new Date(startMs).toISOString());
    els.pollEnd.value = toShanghaiInput(new Date(endMs).toISOString());
    els.pollStatus.value = 'draft';
  }
  const locked = Boolean(poll && poll.ballotCount > 0);
  $$('input[name="poll-rule"]', els.pollForm).forEach((input) => { input.disabled = locked; });
  els.pollRuleLockedNote.hidden = !locked;
  els.pollRulePicker.style.opacity = locked ? '0.72' : '1';
  $('#poll-dialog-title').textContent = poll ? '编辑投票设置' : '新建投票';
  $('#poll-dialog-sub').textContent = poll ? '修改这场听审的主题、说明、周期与状态。' : '设置投票主题、周期与计分方式。创建后即可添加候选专辑。';
  els.pollSubmit.querySelector('span').textContent = poll ? '保存修改' : '创建投票';
  updatePollCounters();
  if (!els.pollDialog.open) els.pollDialog.showModal();
  setTimeout(() => els.pollTitle.focus(), 40);
}

function validatePollForm() {
  setPollError('');
  $$('.field.has-error', els.pollForm).forEach((field) => field.classList.remove('has-error'));
  const fail = (message, input) => {
    setPollError(message);
    if (input) {
      input.closest('.field')?.classList.add('has-error');
      input.focus();
    }
    return false;
  };
  const title = els.pollTitle.value.trim();
  if (title.length < 2 || title.length > 100) return fail('投票标题需为 2–100 个字符', els.pollTitle);
  if (els.pollDescription.value.trim().length > 2000) return fail('投票说明不能超过 2000 个字符', els.pollDescription);
  if (els.pollNotice.value.trim().length > 320) return fail('前台公告不能超过 320 个字符', els.pollNotice);
  const startIso = fromShanghaiInput(els.pollStart.value);
  const endIso = fromShanghaiInput(els.pollEnd.value);
  if (!startIso) return fail('请填写有效的开始时间', els.pollStart);
  if (!endIso) return fail('请填写有效的结束时间', els.pollEnd);
  if (Date.parse(endIso) <= Date.parse(startIso)) return fail('结束时间必须晚于开始时间', els.pollEnd);
  if (els.pollStatus.value === 'open' && Date.parse(endIso) <= Date.now()) {
    return fail('结束时间已经过去，无法开放投票。请延长结束时间，或先把状态设为「草稿」或「提前结束」。', els.pollEnd);
  }
  return true;
}

async function handlePollSubmit(event) {
  event.preventDefault();
  if (state.pollSaving) return;
  if (!validatePollForm()) return;
  const body = {
    title: els.pollTitle.value.trim(),
    subtitle: els.pollSubtitle.value.trim(),
    description: els.pollDescription.value.trim(),
    notice: els.pollNotice.value.trim(),
    rule: selectedPollRule(),
    status: els.pollStatus.value,
    startAt: fromShanghaiInput(els.pollStart.value),
    endAt: fromShanghaiInput(els.pollEnd.value),
  };
  state.pollSaving = true;
  buttonLoading(els.pollSubmit, true);
  try {
    const editing = Boolean(pollEditId);
    const response = await api(editing ? `/api/admin/polls/${pollEditId}` : '/api/admin/polls', {
      method: editing ? 'PATCH' : 'POST',
      body,
    });
    buttonLoading(els.pollSubmit, false);
    state.pollSaving = false;
    els.pollDialog.close();
    toast(editing ? '投票设置已保存。' : `「${response.poll.title}」已创建，可以开始添加候选专辑了。`, 'success', 3800);
    if (!editing) {
      state.tab = 'polls';
      window.history.replaceState(null, '', '#polls');
      await refreshAll({ selectId: response.poll.id });
    } else {
      await refreshAll();
    }
  } catch (error) {
    buttonLoading(els.pollSubmit, false);
    state.pollSaving = false;
    setPollError(error.message);
    if (error.fields) {
      const map = { title: els.pollTitle, subtitle: els.pollSubtitle, description: els.pollDescription, notice: els.pollNotice, startAt: els.pollStart, endAt: els.pollEnd };
      for (const key of Object.keys(error.fields)) {
        if (map[key]) map[key].closest('.field')?.classList.add('has-error');
      }
    }
    if (error.status === 401 || error.status === 403) await handleAdminError(error);
  }
}

async function featurePoll(id) {
  try {
    await api(`/api/admin/polls/${id}/feature`, { method: 'POST', body: {} });
    toast('已设为首页展示。访客打开首页时会看到这场投票。', 'success', 3200);
    await refreshAll();
  } catch (error) {
    await handleAdminError(error);
  }
}

async function deletePoll(id) {
  const poll = state.polls.find((entry) => entry.id === id);
  if (!poll) return;
  const confirmed = await askConfirm({
    title: '删除这场投票？',
    text: `「${poll.title}」的投票设置与候选专辑都会被删除。只有尚未收到任何选票的投票可以删除，此操作无法撤销。`,
    confirmLabel: '确认删除',
    danger: true,
  });
  if (!confirmed) return;
  try {
    await api(`/api/admin/polls/${id}`, { method: 'DELETE', body: {} });
    toast('投票已删除。', 'info', 2600);
    if (state.pollId === id) state.pollId = null;
    await refreshAll();
  } catch (error) {
    await handleAdminError(error);
    await refreshAll();
  }
}

/* ── 候选专辑编辑 ─────────────────────────────────────── */
function hydrateAccentOptions() {
  const select = $('#candidate-accent');
  if (!select) return;
  select.innerHTML = ACCENTS.map((accent) => `<option value="${esc(accent.key)}">${esc(accent.label)}</option>`).join('');
}

function setCandidateError(message) {
  if (!message) {
    els.candidateError.hidden = true;
    els.candidateError.textContent = '';
    return;
  }
  els.candidateError.textContent = message;
  els.candidateError.hidden = false;
}

function candidatePreviewUrl() {
  const form = state.candidateForm;
  if (form.coverMode === 'custom' && (form.coverDataUrl || form.existingCustomUrl)) {
    return form.coverDataUrl || form.existingCustomUrl;
  }
  const title = els.candidateTitle.value.trim() || '未命名专辑';
  const artist = els.candidateArtist.value.trim() || '未知音乐人';
  const accent = els.candidateAccent.value || 'signal';
  const index = form.id ? state.detail.candidates.findIndex((entry) => entry.id === form.id) : state.detail.candidates.length;
  const number = Math.max(1, index + 1);
  return `/api/covers/preview.svg?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&accent=${encodeURIComponent(accent)}&variant=${form.coverVariant}&number=${number}`;
}

function renderCandidatePreview() {
  els.candidatePreview.src = candidatePreviewUrl();
  const custom = state.candidateForm.coverMode === 'custom';
  els.candidateClearCover.hidden = !custom;
  els.candidateVariantLabel.textContent = `自动样式 ${state.candidateForm.coverVariant + 1} / 8`;
}

function updateCandidateDescCount() {
  els.candidateDescCount.textContent = String(els.candidateDescription.value.length);
}

function openCandidateDialog(id = null) {
  if (!state.poll || !state.detail) return;
  const hasBallots = state.detail.totalBallots > 0;
  const candidate = id ? state.detail.candidates.find((entry) => entry.id === Number(id)) : null;
  if (id && !candidate) {
    toast('没有找到这张候选专辑，请刷新后重试。', 'error');
    return;
  }
  els.candidateForm.reset();
  setCandidateError('');
  $$('.field.has-error', els.candidateForm).forEach((field) => field.classList.remove('has-error'));
  if (candidate) {
    els.candidateTitle.value = candidate.title;
    els.candidateArtist.value = candidate.artist;
    els.candidateRelease.value = candidate.releaseDate || '';
    els.candidateAccent.value = candidate.accent;
    els.candidateTags.value = candidate.genreTags.join(', ');
    els.candidateDescription.value = candidate.description || '';
    els.candidateListen.value = candidate.listenUrl || '';
    state.candidateForm = {
      id: candidate.id,
      coverMode: candidate.isCustomCover ? 'custom' : 'auto',
      coverDataUrl: null,
      existingCustomUrl: candidate.isCustomCover ? candidate.coverUrl : null,
      originalCustom: candidate.isCustomCover,
      coverVariant: candidate.coverVariant,
    };
    $('#candidate-dialog-title').textContent = '编辑候选专辑';
    $('#candidate-dialog-sub').textContent = `${candidate.artist}《${candidate.title}》· 修改后会即时同步到前台。`;
    els.candidateSave.querySelector('.drawer-foot__label').textContent = '保存修改';
  } else {
    const index = state.detail.candidates.length;
    state.candidateForm = {
      id: null,
      coverMode: 'auto',
      coverDataUrl: null,
      existingCustomUrl: null,
      originalCustom: false,
      coverVariant: index % 8,
    };
    els.candidateAccent.value = ACCENTS[index % ACCENTS.length]?.key || 'signal';
    $('#candidate-dialog-title').textContent = '添加候选专辑';
    $('#candidate-dialog-sub').textContent = '完善专辑资料，使它以最好的样子出现在听审面前。';
    els.candidateSave.querySelector('.drawer-foot__label').textContent = '保存候选专辑';
  }
  els.candidateLockNote.hidden = !hasBallots;
  els.candidateLockNote.textContent = hasBallots
    ? '这场投票已收到选票。你仍可新增或删除候选与调整展示顺序；删除候选会重算相关选票，请留意。'
    : '';
  updateCandidateDescCount();
  renderCandidatePreview();
  if (!els.candidateDialog.open) els.candidateDialog.showModal();
  setTimeout(() => els.candidateTitle.focus(), 40);
}

function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片读取失败，请换一张图片后重试。'));
    image.src = url;
  });
}

async function compressCover(file) {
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

async function handleCoverFile(file) {
  if (!file) return;
  try {
    const dataUrl = await compressCover(file);
    state.candidateForm.coverMode = 'custom';
    state.candidateForm.coverDataUrl = dataUrl;
    setCandidateError('');
    renderCandidatePreview();
    toast('封面已就绪，保存专辑后生效。', 'info', 2400);
  } catch (error) {
    setCandidateError(error.message);
  } finally {
    els.candidateCoverFile.value = '';
  }
}

function validateCandidateForm() {
  setCandidateError('');
  $$('.field.has-error', els.candidateForm).forEach((field) => field.classList.remove('has-error'));
  const fail = (message, input) => {
    setCandidateError(message);
    if (input) {
      input.closest('.field')?.classList.add('has-error');
      input.focus();
    }
    return false;
  };
  const title = els.candidateTitle.value.trim();
  const artist = els.candidateArtist.value.trim();
  if (!title || title.length > 80) return fail('请填写专辑名称（不超过 80 个字符）。', els.candidateTitle);
  if (!artist || artist.length > 80) return fail('请填写音乐人或乐队名称（不超过 80 个字符）。', els.candidateArtist);
  const tags = els.candidateTags.value.split(/[,，、]/).map((tag) => tag.trim()).filter(Boolean);
  if (tags.length > 3) return fail('风格标签最多填写 3 个。', els.candidateTags);
  if (tags.some((tag) => tag.length > 16)) return fail('单个风格标签不能超过 16 个字符。', els.candidateTags);
  if (els.candidateDescription.value.trim().length > 3000) return fail('专辑介绍不能超过 3000 个字符。', els.candidateDescription);
  const listen = els.candidateListen.value.trim();
  if (listen) {
    let parsed = null;
    try {
      parsed = new URL(listen);
    } catch {
      parsed = null;
    }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      return fail('试听或详情链接需以 http:// 或 https:// 开头。', els.candidateListen);
    }
  }
  return true;
}

async function handleCandidateSubmit(event) {
  event.preventDefault();
  if (state.candidateSaving) return;
  if (!validateCandidateForm()) return;
  const form = state.candidateForm;
  const body = {
    title: els.candidateTitle.value.trim(),
    artist: els.candidateArtist.value.trim(),
    releaseDate: els.candidateRelease.value || '',
    genreTags: els.candidateTags.value.split(/[,，、]/).map((tag) => tag.trim()).filter(Boolean),
    description: els.candidateDescription.value.trim(),
    listenUrl: els.candidateListen.value.trim(),
    accent: els.candidateAccent.value,
    coverVariant: form.coverVariant,
  };
  if (form.coverMode === 'auto' && form.originalCustom) body.coverDataUrl = null;
  else if (form.coverMode === 'custom' && form.coverDataUrl) body.coverDataUrl = form.coverDataUrl;

  state.candidateSaving = true;
  buttonLoading(els.candidateSave, true);
  setCandidateError('');
  try {
    const editing = Boolean(form.id);
    await api(editing ? `/api/admin/candidates/${form.id}` : `/api/admin/polls/${state.pollId}/candidates`, {
      method: editing ? 'PATCH' : 'POST',
      body,
    });
    buttonLoading(els.candidateSave, false);
    state.candidateSaving = false;
    els.candidateDialog.close();
    toast(editing ? '候选专辑资料已更新。' : `《${body.title}》已加入候选名单。`, 'success', 3000);
    await refreshAll();
  } catch (error) {
    buttonLoading(els.candidateSave, false);
    state.candidateSaving = false;
    setCandidateError(error.message);
    if (error.fields) {
      const map = { title: els.candidateTitle, artist: els.candidateArtist, releaseDate: els.candidateRelease, genreTags: els.candidateTags, description: els.candidateDescription, listenUrl: els.candidateListen };
      for (const key of Object.keys(error.fields)) {
        if (map[key]) map[key].closest('.field')?.classList.add('has-error');
      }
    }
    if (error.status === 401 || error.status === 403) await handleAdminError(error);
  }
}

async function deleteCandidate(id) {
  const candidate = state.detail.candidates.find((entry) => entry.id === id);
  if (!candidate) return;
  const hasBallots = state.detail.totalBallots > 0;
  const confirmed = await askConfirm({
    title: '删除这张候选专辑？',
    text: hasBallots
      ? `即将删除 ${candidate.artist}《${candidate.title}》及其专辑资料与封面。本场已有选票，删除后这些选票中对它的选择会被移除，并按当前规则重新计算其余选择的分数；没有剩余选择的选票会被删除。此操作无法撤销。`
      : `即将删除 ${candidate.artist}《${candidate.title}》及其专辑资料与封面。此操作无法撤销。`,
    confirmLabel: '确认删除',
    danger: true,
  });
  if (!confirmed) return;
  try {
    await api(`/api/admin/candidates/${id}`, { method: 'DELETE', body: {} });
    toast('候选专辑已删除。', 'info', 2600);
    await refreshAll();
  } catch (error) {
    await handleAdminError(error);
    await refreshAll();
  }
}

async function moveCandidate(id, direction) {
  if (state.moveBusy || !direction) return;
  const candidates = [...state.detail.candidates];
  const index = candidates.findIndex((entry) => entry.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= candidates.length) return;
  [candidates[index], candidates[target]] = [candidates[target], candidates[index]];
  state.moveBusy = true;
  try {
    await api(`/api/admin/polls/${state.pollId}/reorder`, {
      method: 'POST',
      body: { ids: candidates.map((entry) => entry.id) },
    });
    await refreshAll();
  } catch (error) {
    await handleAdminError(error);
    await refreshAll();
  } finally {
    state.moveBusy = false;
  }
}

/* ── 二次确认 ─────────────────────────────────────────── */
function askConfirm({ title, text, confirmLabel = '确认', danger = false }) {
  return new Promise((resolve) => {
    state.confirmResolver = resolve;
    els.confirmTitle.textContent = title;
    els.confirmText.textContent = text;
    els.confirmOk.textContent = confirmLabel;
    els.confirmOk.className = `btn ${danger ? 'btn--signal' : 'btn--ink'}`;
    els.confirmPanel.classList.toggle('is-danger', Boolean(danger));
    if (!els.confirmDialog.open) els.confirmDialog.showModal();
    setTimeout(() => els.confirmCancel.focus(), 30);
  });
}

function settleConfirm(value) {
  const resolver = state.confirmResolver;
  state.confirmResolver = null;
  if (els.confirmDialog.open) els.confirmDialog.close();
  if (resolver) resolver(value);
}

/* ── 全局事件 ─────────────────────────────────────────── */
function bindGlobalEvents() {
  $$('.studio-nav__item', els.nav).forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });
  els.menuBtn.addEventListener('click', openSidebar);
  els.sidebarClose.addEventListener('click', closeSidebar);
  els.overlay.addEventListener('click', closeSidebar);
  window.addEventListener('resize', () => {
    if (window.innerWidth > 980) closeSidebar();
  });
  els.newPoll.addEventListener('click', () => openPollDialog(null));
  els.pollSwitcher.addEventListener('change', async () => {
    const nextId = Number(els.pollSwitcher.value) || null;
    if (!nextId) return;
    state.pollId = nextId;
    state.ballots = null;
    await refreshAll();
  });
  els.content.addEventListener('click', handleContentClick);
  els.content.addEventListener('submit', (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.id === 'copy-form') {
      event.preventDefault();
      saveCopyForm(event.target);
    } else if (event.target.id === 'album-import-form') {
      event.preventDefault();
      searchAlbumsForImport(event.target);
    }
  });
  els.userMini.addEventListener('click', (event) => {
    if (event.target.closest('[data-studio-logout]')) logout();
  });
  els.forbiddenSwitch.addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', body: {} });
    } catch {
      // 会话失效时直接去登录页
    }
    window.location.assign('/?login=1&next=/admin');
  });

  window.addEventListener('hashchange', async () => {
    const tab = window.location.hash.replace(/^#/, '');
    if (TABS[tab] && tab !== state.tab) {
      state.tab = tab;
      render();
      if (tab === 'ballots' && state.pollId && (!state.ballots || state.ballots.pollId !== state.pollId)) await loadBallots(0);
    }
  });

  $$('[data-close-drawer]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  });

  for (const dialog of [els.candidateDialog, els.pollDialog]) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
  els.confirmDialog.addEventListener('click', (event) => {
    if (event.target === els.confirmDialog) settleConfirm(false);
  });
  els.confirmOk.addEventListener('click', () => settleConfirm(true));
  els.confirmCancel.addEventListener('click', () => settleConfirm(false));
  els.confirmDialog.addEventListener('close', () => {
    if (state.confirmResolver) {
      const resolver = state.confirmResolver;
      state.confirmResolver = null;
      resolver(false);
    }
  });
  els.pollDialog.addEventListener('close', () => {
    buttonLoading(els.pollSubmit, false);
    state.pollSaving = false;
    pollEditId = null;
  });
  els.candidateDialog.addEventListener('close', () => {
    buttonLoading(els.candidateSave, false);
    state.candidateSaving = false;
  });

  /* 投票设置表单 */
  els.pollForm.addEventListener('submit', handlePollSubmit);
  els.pollForm.addEventListener('input', (event) => {
    updatePollCounters();
    if (event.target instanceof Element) event.target.closest('.field')?.classList.remove('has-error');
  });

  /* 候选表单 */
  els.candidateForm.addEventListener('submit', handleCandidateSubmit);
  els.candidateForm.addEventListener('input', (event) => {
    if (event.target instanceof Element) event.target.closest('.field')?.classList.remove('has-error');
    updateCandidateDescCount();
  });
  let previewTimer = null;
  const refreshPreviewSoon = () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderCandidatePreview, 140);
  };
  els.candidateTitle.addEventListener('input', refreshPreviewSoon);
  els.candidateArtist.addEventListener('input', refreshPreviewSoon);
  els.candidateAccent.addEventListener('change', renderCandidatePreview);
  els.candidateUploadBtn.addEventListener('click', () => els.candidateCoverFile.click());
  els.candidateCoverFile.addEventListener('change', () => {
    const file = els.candidateCoverFile.files?.[0];
    if (file) handleCoverFile(file);
  });
  els.candidateClearCover.addEventListener('click', () => {
    state.candidateForm.coverMode = 'auto';
    state.candidateForm.coverDataUrl = null;
    state.candidateForm.existingCustomUrl = null;
    renderCandidatePreview();
  });
  els.candidateShuffle.addEventListener('click', () => {
    state.candidateForm.coverVariant = (state.candidateForm.coverVariant + 1) % 8;
    state.candidateForm.coverMode = 'auto';
    state.candidateForm.coverDataUrl = null;
    state.candidateForm.existingCustomUrl = null;
    renderCandidatePreview();
  });
  els.candidatePreviewWrap.addEventListener('dragover', (event) => {
    event.preventDefault();
    els.candidatePreviewWrap.classList.add('is-dragover');
  });
  els.candidatePreviewWrap.addEventListener('dragleave', () => {
    els.candidatePreviewWrap.classList.remove('is-dragover');
  });
  els.candidatePreviewWrap.addEventListener('drop', (event) => {
    event.preventDefault();
    els.candidatePreviewWrap.classList.remove('is-dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) handleCoverFile(file);
  });
}

boot();
