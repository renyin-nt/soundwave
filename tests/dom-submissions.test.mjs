import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { apiClient, bootDom, waitUntil, setValue, click, text } from './dom-helpers.mjs';

test('投稿界面：听众提交、我的投稿状态、工作台通过并加入候选', { timeout: 40_000 }, async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundwave-dom-submissions-'));
  const app = createApp({
    DATA_DIR: tempDir,
    APP_ENV: 'development',
    SEED_DEMO: '1',
    ALLOW_DEV_CODES: '1',
    SHOW_DEMO_HINTS: '1',
    ADMIN_EMAIL: 'creator@soundwave.local',
    ADMIN_PASSWORD: 'Soundwave2026!',
    ADMIN_NICKNAME: '声浪编辑部',
  });
  const server = http.createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const adminApi = await apiClient(baseUrl);
  const listener = await apiClient(baseUrl);
  let home;
  let admin;
  try {
    const login = await adminApi.request('/api/auth/login', {
      method: 'POST',
      body: { channel: 'email', target: 'creator@soundwave.local', password: 'Soundwave2026!' },
    });
    assert.equal(login.status, 200);
    const code = await listener.request('/api/auth/send-code', {
      method: 'POST',
      body: { channel: 'email', target: 'dom.submitter@example.com', purpose: 'register' },
    });
    const registered = await listener.request('/api/auth/register', {
      method: 'POST',
      body: {
        channel: 'email',
        target: 'dom.submitter@example.com',
        nickname: '投稿听审',
        password: 'Submitter2026!',
        code: code.data.devCode,
        agree: true,
      },
    });
    assert.equal(registered.status, 201);

    home = await bootDom({
      htmlFile: path.resolve('public/index.html'),
      baseUrl,
      appFile: path.resolve('public/js/home.js'),
      cookie: listener.getCookie(),
      appScriptQuery: 'dom-submissions-home',
    });
    const hd = home.document;
    const hq = (selector) => hd.querySelector(selector);
    const hqa = (selector) => Array.from(hd.querySelectorAll(selector));
    await waitUntil(
      () => hqa('.album-card').length === 8 && /\/api\/covers\/candidate-\d+\.svg/.test(hq('#hero-cover-img').getAttribute('src') || ''),
      { label: '听众首页加载' },
    );

    click(hd, '#hero-enter-btn');
    await waitUntil(() => !hq('#mobile-menu').hidden, { label: '打开听众目录' });
    hq('[data-index-view="submit"]').click();
    await waitUntil(() => hd.body.dataset.view === 'submit' && hq('#submission-form'), { label: '打开投稿视图' });
    assert.match(text(hd, '#submission-heading'), /把那张专辑/);
    assert.ok(hq('#submission-web-search-form'), '听众投稿页应有网络搜索专辑入口');
    assert.equal(hq('#submission-web-search-source').value, 'netease');
    assert.ok(hq('#submission-web-search-netease'));
    assert.equal(hq('#submission-award').options.length, 1);
    setValue(hd, '#submission-title', '界面投稿专辑');
    setValue(hd, '#submission-artist', '界面投稿人');
    setValue(hd, '#submission-tags', '自赏, 氛围');
    setValue(hd, '#submission-description', '由听众界面提交，等待审核的专辑。');
    setValue(hd, '#submission-listen', 'https://example.com/dom-submission');
    click(hd, '#submission-submit');
    await waitUntil(
      () => hqa('.submission-mine__item').length === 1 && text(hd, '.submission-mine__item').includes('待审核'),
      { label: '投稿提交后出现在我的投稿' },
    );
    assert.equal(hq('#submission-title').value, '');
    const queue = await adminApi.request('/api/admin/submissions');
    const submissionId = queue.data.submissions[0].id;
    assert.equal(queue.data.counts.pending, 1);

    admin = await bootDom({
      htmlFile: path.resolve('public/admin.html'),
      baseUrl,
      appFile: path.resolve('public/js/admin.js'),
      cookie: adminApi.getCookie(),
      appScriptQuery: 'dom-submissions-admin',
    });
    const ad = admin.document;
    const aq = (selector) => ad.querySelector(selector);
    const aqa = (selector) => Array.from(ad.querySelectorAll(selector));
    await waitUntil(() => !aq('#admin-app').hidden && aqa('.stat-card').length === 4, { label: '创作者工作台加载' });
    aq('.studio-nav__item[data-tab="submissions"]').click();
    await waitUntil(() => aqa('.submission-card').length === 1 && text(ad, '.submission-card').includes('界面投稿专辑'), { label: '审核队列出现投稿' });
    assert.ok(text(ad, '.submission-card').includes('投稿听审'));
    assert.ok(text(ad, '.submission-admin-summary').includes('1 条待审核'));

    aq('[data-action="approve-submission"]').click();
    await waitUntil(() => aq('#confirm-dialog').open, { label: '通过投稿前二次确认' });
    click(ad, '#confirm-ok');
    await waitUntil(
      () => aqa('.submission-card.is-history').length === 1 && aqa('.submission-admin-panel .submission-card').length === 0,
      { label: '通过后进入审核记录' },
    );
    assert.match(text(ad, '.submission-admin-summary'), /1 条已通过/);
    const publicPoll = await listener.request('/api/public/poll');
    assert.equal(publicPoll.data.candidates.length, 9);
    assert.ok(publicPoll.data.candidates.some((candidate) => candidate.title === '界面投稿专辑'));
    const mine = await listener.request('/api/submissions/mine');
    assert.equal(mine.data.submissions.find((item) => item.id === submissionId).status, 'approved');
    assert.deepEqual(home.errors, [], `听众页面脚本错误：\n${home.errors.join('\n')}`);
    assert.deepEqual(admin.errors, [], `工作台脚本错误：\n${admin.errors.join('\n')}`);
  } finally {
    if (home) home.window.close();
    if (admin) admin.window.close();
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections?.();
    await closed;
    app.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* 忽略临时目录清理错误 */ }
  }
});
