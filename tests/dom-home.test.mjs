import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { bootDom, waitUntil, sleep, setValue, click, text } from './dom-helpers.mjs';

test('投票首页 DOM 交互：注册、排序投票、改票、角色区分', { timeout: 30_000 }, async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundwave-dom-home-'));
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
    dom = await bootDom({
      htmlFile: path.resolve('public/index.html'),
      baseUrl,
      appFile: path.resolve('public/js/home.js'),
      appScriptQuery: 'dom-home',
    });
    const d = dom.document;
    const q = (selector) => d.querySelector(selector);
    const qa = (selector) => Array.from(d.querySelectorAll(selector));

    await waitUntil(
      () => qa('.album-card').length === 8 && /\/api\/covers\/candidate-\d+\.svg/.test(q('#hero-cover-img').getAttribute('src') || ''),
      { label: '首页加载 8 张候选专辑与随机展示封面' },
    );

    await t.test('首屏内容与匿名状态', async () => {
      assert.match(d.title, /声浪 SOUNDWAVE/);
      assert.equal(text(d, '#stat-ballots'), '0');
      assert.equal(text(d, '#stat-candidates'), '08');
      assert.equal(text(d, '#hero-poll-title'), '2026最佳中国摇滚评选');
      assert.equal(q('.album-name').textContent.trim(), '夜航西飞');
      assert.match(q('#hero-cover-img').getAttribute('src'), /\/api\/covers\/candidate-\d+\.svg/);
      assert.match(text(d, '#hero-cover-caption'), /《.+》专辑封面|《.+》/);
      assert.equal(q('#hero-status-text').textContent.trim(), '投票进行中');
      assert.equal(q('#poll-notice').hidden, false);
      assert.match(text(d, '#poll-notice-text'), /演示说明/);
      assert.equal(text(d, '[data-vote-label]'), '登录后投票');
      assert.equal(q('#hero-enter-btn').disabled, false);
      assert.ok(qa('[data-creator-only]').length >= 1);
      assert.ok(qa('[data-creator-only]').every((link) => link.hidden), '访客不应看到创作者工作台入口');
      assert.match(text(d, '#results-body'), /第一张选票/);
      assert.equal(q('#album-grid').hidden, false);
      assert.equal(q('#roster-preview').hidden, false);
      assert.match(q('#roster-preview-img').getAttribute('src'), /candidate-1\.svg/);
      assert.match(text(d, '#roster-preview-caption'), /夜航西飞/);
      assert.equal(q('.album-card').classList.contains('is-preview'), true);

      const secondName = qa('.album-name')[1];
      secondName.dispatchEvent(new dom.window.Event('pointerover', { bubbles: true }));
      assert.match(q('#roster-preview-img').getAttribute('src'), /candidate-2\.svg/);
      assert.ok(text(d, '#roster-preview-caption').includes(secondName.textContent.trim()));
      assert.equal(secondName.closest('.album-card').classList.contains('is-preview'), true);
    });

    await t.test('封面与目录：主页只留奖项介绍，功能从目录进入', async () => {
      assert.equal(d.body.dataset.view, 'cover');
      assert.match(text(d, '#hero-about'), /不设唯一的总冠军|独立投票/);
      assert.equal(q('#hero-vote-btn'), null);

      click(d, '#hero-enter-btn');
      await waitUntil(() => !q('#mobile-menu').hidden, { label: '主页进入按钮打开目录' });
      assert.equal(q('#menu-toggle').getAttribute('aria-expanded'), 'true');
      assert.ok(q('[data-index-view="albums"]'));
      assert.ok(q('[data-index-vote]'));

      q('[data-index-view="albums"]').click();
      await waitUntil(() => d.body.dataset.view === 'albums' && q('#mobile-menu').hidden, { label: '目录切换到唱片目录' });
      assert.equal(q('[data-index-view="albums"]').classList.contains('is-active'), true);

      click(d, '.site-header .brand');
      await waitUntil(() => d.body.dataset.view === 'cover', { label: '品牌入口返回封面' });

      q('#hero-cover-btn').click();
      await waitUntil(() => !q('#mobile-menu').hidden, { label: '点击封面翻开目录' });
      q('[data-index-view="cover"]').click();
      await waitUntil(() => q('#mobile-menu').hidden, { label: '从目录返回封面' });
    });

    await t.test('站内搜索：按关键词找到专辑并直接打开', async () => {
      click(d, '#hero-enter-btn');
      await waitUntil(() => !q('#mobile-menu').hidden, { label: '搜索前打开目录' });
      assert.ok(q('[data-index-view="search"]'), '目录里应有搜索专辑入口');
      q('[data-index-view="search"]').click();
      await waitUntil(() => d.body.dataset.view === 'search' && q('#site-search-form'), { label: '打开站内搜索视图' });
      assert.match(text(d, '#search-heading'), /搜一张专辑/);
      setValue(d, '#site-search-input', '后摇');
      click(d, '#site-search-form button[type="submit"]');
      await waitUntil(() => qa('.search-result').length === 1 && text(d, '.search-result').includes('夜航西飞'), { label: '关键词搜索返回匹配专辑' });
      assert.match(text(d, '#site-search-status'), /找到 1 张.*后摇/);
      assert.match(text(d, '.search-result'), /野渡/);
      assert.match(text(d, '.search-result'), /后摇/);
      q('.search-result').click();
      await waitUntil(
        () => d.body.dataset.view === 'albums' && q('#album-dialog').open && text(d, '#album-dialog-title') === '夜航西飞',
        { label: '点击搜索结果打开专辑详情' },
      );
      click(d, '#album-dialog [data-close-dialog]');
      click(d, '.site-header .brand');
      await waitUntil(() => d.body.dataset.view === 'cover', { label: '搜索后返回封面' });
    });

    await t.test('专辑详情、登录拦截与认证方式切换', async () => {
      click(d, '[data-album-open="1"]');
      assert.equal(q('#album-dialog').open, true);
      assert.equal(text(d, '#album-dialog-title'), '夜航西飞');
      assert.equal(text(d, '#album-dialog-artist'), '野渡');
      assert.equal(text(d, '#album-dialog-rank'), '#01');
      assert.equal(q('#album-dialog-pick').disabled, false);
      assert.equal(text(d, '#album-dialog-pick'), '登录后加入选票');

      click(d, '#album-dialog-pick');
      assert.equal(q('#album-dialog').open, false);
      assert.equal(q('#auth-dialog').open, true);
      assert.match(text(d, '#auth-context-text'), /登录或注册/);

      click(d, '[data-auth-channel="phone"]');
      assert.equal(text(d, '#auth-identifier-label'), '手机号');
      assert.equal(q('#auth-identifier').type, 'tel');
      assert.match(text(d, '#auth-register-code-label'), /短信验证码/);
      click(d, '[data-auth-channel="email"]');
      assert.equal(text(d, '#auth-identifier-label'), '邮箱地址');
      assert.equal(q('#auth-identifier').type, 'email');

      click(d, '[data-auth-tab="register"]');
      assert.equal(q('#auth-register-group').hidden, false);
      assert.equal(q('#auth-login-password-group').hidden, true);
      assert.match(text(d, '#auth-heading'), /成为年度听审/);
    });

    await t.test('界面完成邮箱验证码注册并自动进入投票弹窗', async () => {
      setValue(d, '#auth-identifier', 'dom.listener@example.com');
      click(d, '#auth-register-code-btn');
      await waitUntil(() => q('#auth-dev-code strong')?.textContent.trim().length === 6, { label: '演示验证码出现' });
      const devCode = q('#auth-dev-code strong').textContent.trim();
      assert.match(devCode, /^\d{6}$/);
      assert.equal(q('#auth-register-code-btn').disabled, true);
      assert.match(text(d, '#auth-register-code-btn'), /秒后重发/);
      click(d, '#auth-dev-code [data-fill-code="register"]');
      assert.equal(q('#auth-register-code').value, devCode);

      setValue(d, '#auth-register-nickname', '界面听审');
      setValue(d, '#auth-register-password', 'UiVote2026ok');
      assert.equal(q('#auth-strength').dataset.score, '2');
      setValue(d, '#auth-register-confirm', 'UiVote2026ok');
      click(d, '#auth-agree');
      assert.equal(q('#auth-agree').checked, true);
      click(d, '#auth-submit');
      await waitUntil(() => !q('#auth-dialog').open && q('#vote-dialog').open, { label: '注册成功后打开投票弹窗' });
      assert.equal(q('#vote-dialog').open, true);
      assert.match(text(d, '#vote-heading'), /年度前三/);
      const filled = qa('#vote-picks-list .pick-slot:not(.is-empty)');
      assert.equal(filled.length, 1);
      assert.equal(filled[0].dataset.pickId, '1');
      assert.match(filled[0].textContent, /夜航西飞/);
      assert.equal(q('#vote-submit').disabled, false);
      assert.equal(text(d, '#vote-submit-label'), '提交选票');
      assert.match(text(d, '#nav-auth'), /界面听审/);
      assert.equal(q('#account-btn').getAttribute('aria-expanded'), 'false');
      assert.ok(qa('[data-creator-only]').every((link) => link.hidden), '普通听审不应看到创作者工作台入口');
    });

    await t.test('选择三张、上下调整、提交并即时更新榜单', async () => {
      click(d, '[data-vote-toggle="2"]');
      click(d, '[data-vote-toggle="3"]');
      assert.deepEqual(
        qa('#vote-picks-list .pick-slot[data-pick-id]').map((slot) => slot.dataset.pickId),
        ['1', '2', '3'],
      );
      assert.equal(q('[data-vote-toggle="4"]').disabled, true);
      assert.equal(text(d, '[data-vote-toggle="2"] .vote-option__action'), '已选 #2');
      click(d, '#vote-picks-list [data-pick-move="up"][data-index="2"]');
      assert.deepEqual(
        qa('#vote-picks-list .pick-slot[data-pick-id]').map((slot) => slot.dataset.pickId),
        ['1', '3', '2'],
      );
      assert.equal(q('#vote-submit').disabled, false);
      click(d, '#vote-submit');
      await waitUntil(() => !q('#vote-dialog').open && text(d, '#stat-ballots') === '1', { label: '提交后关闭弹窗并刷新数据' });
      await waitUntil(() => qa('#results-body .result-row').length === 8, { label: '声量榜渲染 8 行' });
      assert.equal(qa('#results-body .result-row.is-top').length, 1);
      const titles = qa('#results-body .result-row .result-title').map((node) => node.textContent.trim());
      assert.deepEqual(titles.slice(0, 3), ['夜航西飞', '燧石', '塑料花园']);
      assert.equal(text(d, '#result-total-ballots'), '1');
      assert.equal(text(d, '#result-total-points'), '9');
      assert.equal(text(d, '#result-total-people'), '1');
      assert.equal(text(d, '#stat-participants'), '1');
      assert.match(text(d, '#nav-auth'), /界面听审/);
      assert.equal(text(d, '[data-vote-label]'), '已投票 · 修改选票');
      const pickedLabels = qa('.album-picked').map((node) => node.textContent.replace(/\s+/g, ' ').trim());
      assert.deepEqual(pickedLabels.sort(), ['我的第一选择', '我的第二选择', '我的第三选择'].sort());
      assert.match(q('.album-card [data-album-open="1"]').closest('.album-card').querySelector('.album-picked').textContent, /第一选择/);
      assert.match(q('.album-card [data-album-open="3"]').closest('.album-card').querySelector('.album-picked').textContent, /第二选择/);
      assert.match(q('.album-card [data-album-open="2"]').closest('.album-card').querySelector('.album-picked').textContent, /第三选择/);
    });

    await t.test('专辑详情显示实时统计，账户菜单可再次改票', async () => {
      click(d, '.album-name[data-album-open="1"]');
      assert.equal(q('#album-dialog').open, true);
      assert.equal(text(d, '#album-dialog-rank'), '#01');
      assert.equal(text(d, '#album-dialog-score'), '5');
      assert.equal(text(d, '#album-dialog-first'), '1');
      assert.match(text(d, '#album-dialog-pick'), /调整我的选票/);
      assert.match(text(d, '#album-dialog-pick'), /第一选择/);
      click(d, '#album-dialog [data-close-dialog]');
      assert.equal(q('#album-dialog').open, false);

      click(d, '#account-btn');
      assert.equal(q('#account-menu').hidden, false);
      assert.equal(q('#account-btn').getAttribute('aria-expanded'), 'true');
      assert.match(text(d, '#account-menu'), /我的选票/);
      assert.match(text(d, '#account-menu'), /认证听审/);
      click(d, '#account-menu [data-action="my-ballot"]');
      await waitUntil(() => q('#vote-dialog').open, { label: '从账户菜单打开选票' });
      assert.deepEqual(qa('#vote-picks-list .pick-slot[data-pick-id]').map((slot) => slot.dataset.pickId), ['1', '3', '2']);
      assert.equal(q('#vote-submit').disabled, true);
      assert.equal(text(d, '#vote-submit-label'), '已是提交的选票');

      click(d, '[data-vote-toggle="3"]');
      click(d, '[data-vote-toggle="4"]');
      assert.deepEqual(qa('#vote-picks-list .pick-slot[data-pick-id]').map((slot) => slot.dataset.pickId), ['1', '2', '4']);
      assert.equal(q('#vote-submit').disabled, false);
      assert.equal(text(d, '#vote-submit-label'), '更新我的选票');
      click(d, '#vote-submit');
      await waitUntil(() => !q('#vote-dialog').open && text(d, '#result-total-points') === '9' && text(d, '#stat-ballots') === '1', { label: '改票后不重复计票' });
      await waitUntil(() => q('#results-body .result-title')?.textContent.trim() === '夜航西飞' && qa('#results-body .result-title')[2]?.textContent.trim() === '低空飞行', { label: '改票后榜单重新排序' });
      const titles = qa('#results-body .result-row .result-title').map((node) => node.textContent.trim());
      assert.deepEqual(titles.slice(0, 3), ['夜航西飞', '塑料花园', '低空飞行']);
      assert.equal(text(d, '#result-total-ballots'), '1');
      assert.equal(qa('.album-picked').length, 3);
      assert.equal(q('.album-card [data-album-open="4"]').closest('.album-card').querySelector('.album-picked').textContent.includes('第三选择'), true);
    });

    await t.test('退出、错误密码提示、重新登录与规则弹窗', async () => {
      click(d, '#account-btn');
      click(d, '#account-menu [data-action="logout"]');
      await waitUntil(() => q('.nav-guest') && !q('#account-btn') && text(d, '[data-vote-label]') === '登录后投票', { label: '退出登录' });
      assert.equal(text(d, '[data-vote-label]'), '登录后投票');
      assert.equal(text(d, '#stat-ballots'), '1');

      click(d, '.nav-guest [data-open-auth="login"]');
      await waitUntil(() => q('#auth-dialog').open, { label: '打开登录弹窗' });
      setValue(d, '#auth-identifier', 'dom.listener@example.com');
      setValue(d, '#auth-password', 'DefinitelyWrong1');
      click(d, '#auth-submit');
      await waitUntil(() => !q('#auth-error').hidden && /账号或密码不正确/.test(q('#auth-error').textContent), { label: '错误密码提示' });
      assert.equal(q('#auth-dialog').open, true);
      setValue(d, '#auth-password', 'UiVote2026ok');
      click(d, '#auth-submit');
      await waitUntil(() => !q('#auth-dialog').open && q('#account-btn') && q('#account-btn').textContent.includes('界面听审'), { label: '密码重新登录' });
      await waitUntil(() => text(d, '[data-vote-label]') === '已投票 · 修改选票', { label: '重新登录后恢复已投票状态' });

      const rulesTrigger = qa('[data-open-rules]').find((node) => node.closest('.site-footer'));
      rulesTrigger.click();
      await waitUntil(() => q('#rules-dialog').open, { label: '打开规则与隐私弹窗' });
      assert.match(text(d, '#rules-dialog'), /一人一票，可改不可重/);
      assert.match(text(d, '#rules-dialog'), /隐私与数据/);
      click(d, '#rules-dialog .rules-foot [data-close-dialog]');
      assert.equal(q('#rules-dialog').open, false);
    });

    await t.test('本地演示创作者账号填充、登录与角色限制', async () => {
      click(d, '#account-btn');
      click(d, '#account-menu [data-action="logout"]');
      await waitUntil(() => q('.nav-guest') && text(d, '[data-vote-label]') === '登录后投票', { label: '再次退出登录' });
      click(d, '.nav-guest [data-open-auth="login"]');
      await waitUntil(() => q('#auth-dialog').open, { label: '打开登录弹窗' });
      assert.equal(q('#auth-demo').hidden, false);
      click(d, '[data-fill-demo-admin]');
      assert.equal(q('#auth-identifier').value, 'creator@soundwave.local');
      assert.equal(q('#auth-password').value, 'Soundwave2026!');
      click(d, '#auth-submit');
      await waitUntil(() => !q('#auth-dialog').open && q('#account-btn') && q('#account-btn').textContent.includes('声浪编辑部'), { label: '演示创作者登录' });
      await waitUntil(() => text(d, '[data-vote-label]') === '创作者账号不参与投票', { label: '创作者投票按钮文案' });
      assert.ok(qa('[data-creator-only]').every((link) => !link.hidden), '创作者应看到创作者工作台入口');
      click(d, '#account-btn');
      assert.equal(q('#account-menu a[href="/admin"]') !== null, true);
      assert.match(text(d, '#account-menu'), /创作者/);
      click(d, '#menu-toggle');
      await waitUntil(() => !q('#mobile-menu').hidden, { label: '创作者打开目录' });
      q('[data-index-vote]').click();
      await sleep(50);
      assert.equal(q('#vote-dialog').open, false);
      assert.equal(q('#mobile-menu').hidden, true);
      assert.equal(qa('.toast__text').some((node) => /创作者账号不参与投票/.test(node.textContent)), true);
    });

    assert.deepEqual(dom.errors, [], `页面不应出现脚本错误：\n${dom.errors.join('\n')}`);
  } finally {
    if (dom) dom.window.close();
    await new Promise((resolve) => server.close(resolve));
    app.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* 忽略临时目录清理错误 */ }
  }
});
