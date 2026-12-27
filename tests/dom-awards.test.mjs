import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { apiClient, bootDom, waitUntil, click, text } from './dom-helpers.mjs';

test('多分奖首页：分奖总览、切换独立分奖、各自候选与榜单上下文', { timeout: 30_000 }, async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundwave-dom-awards-'));
  const app = createApp({
    DATA_DIR: tempDir,
    APP_ENV: 'development',
    SEED_DEMO: '1',
    ALLOW_DEV_CODES: '1',
    SHOW_DEMO_HINTS: '1',
    ADMIN_EMAIL: 'creator@soundwave.local',
    ADMIN_PASSWORD: 'Soundwave2026!',
  });
  const server = http.createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let dom;
  try {
    const admin = await apiClient(baseUrl);
    const login = await admin.request('/api/auth/login', {
      method: 'POST',
      body: { channel: 'email', target: 'creator@soundwave.local', password: 'Soundwave2026!' },
    });
    assert.equal(login.status, 200);
    const now = Date.now();
    const created = await admin.request('/api/admin/polls', {
      method: 'POST',
      body: {
        title: '最佳现场专辑',
        subtitle: '2026最佳中国摇滚评选',
        description: '现场的声音只属于那一晚。',
        notice: '',
        rule: 'single',
        status: 'open',
        startAt: new Date(now - 60 * 60 * 1000).toISOString(),
        endAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    assert.equal(created.status, 201);
    const secondId = created.data.poll.id;
    for (const input of [
      { title: '现场一号', artist: '现场乐队甲' },
      { title: '现场二号', artist: '现场乐队乙' },
    ]) {
      const added = await admin.request(`/api/admin/polls/${secondId}/candidates`, { method: 'POST', body: input });
      assert.equal(added.status, 201);
    }
    const seededPoll = await admin.request('/api/admin/polls');
    const seededId = seededPoll.data.polls.find((poll) => poll.title === '2026 中国摇滚年度专辑 · 大众听审').id;

    dom = await bootDom({
      htmlFile: path.resolve('public/index.html'),
      baseUrl,
      appFile: path.resolve('public/js/home.js'),
      appScriptQuery: 'dom-awards',
    });
    const d = dom.document;
    const q = (selector) => d.querySelector(selector);
    const qa = (selector) => Array.from(d.querySelectorAll(selector));

    await waitUntil(() => qa('.album-card').length === 8 && qa('.award-row').length === 2, { label: '首页加载项目与两个独立分奖' });
    assert.equal(text(d, '#hero-poll-title'), '2026最佳中国摇滚评选');
    assert.equal(text(d, '#award-context-title'), '2026 中国摇滚年度专辑 · 大众听审');

    click(d, '#hero-enter-btn');
    await waitUntil(() => !q('#mobile-menu').hidden, { label: '打开目录' });
    q('[data-index-view="awards"]').click();
    await waitUntil(() => d.body.dataset.view === 'awards', { label: '切换到分奖总览' });
    assert.equal(qa('.award-row').length, 2);
    assert.ok(text(d, '#awards-list').includes('最佳现场专辑'));
    assert.ok(text(d, '#awards-list').includes('2026 中国摇滚年度专辑 · 大众听审'));

    q(`[data-award-select="${secondId}"]`).click();
    await waitUntil(
      () => d.body.dataset.view === 'albums' && qa('.album-card').length === 2 && text(d, '#award-context-title') === '最佳现场专辑',
      { label: '切换后只展示第二座分奖的独立候选' },
    );
    assert.equal(text(d, '.album-name'), '现场一号');
    assert.equal(text(d, '#hero-poll-title'), '2026最佳中国摇滚评选');
    assert.match(text(d, '#award-context-meta'), /2 张候选/);
    assert.ok(text(d, '#index-current-award').includes('最佳现场专辑'));

    q('#award-context [data-index-view="awards"]').click();
    await waitUntil(() => d.body.dataset.view === 'awards', { label: '从当前分奖返回总览' });
    q(`[data-award-select="${seededId}"]`).click();
    await waitUntil(
      () => d.body.dataset.view === 'albums' && qa('.album-card').length === 8 && text(d, '.album-name') === '夜航西飞',
      { label: '切回原分奖时恢复八张独立候选' },
    );
    assert.equal(text(d, '#award-context-title'), '2026 中国摇滚年度专辑 · 大众听审');
    assert.equal(text(d, '#candidate-count'), '08 张候选专辑');
    assert.deepEqual(dom.errors, [], `页面不应出现脚本错误：\n${dom.errors.join('\n')}`);
  } finally {
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections?.();
    await closed;
    app.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* Windows 句柄延迟时忽略 */ }
  }
});
