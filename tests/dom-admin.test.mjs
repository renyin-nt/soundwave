import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { bootDom, waitUntil, sleep, setValue, click, text, apiClient } from './dom-helpers.mjs';

function shanghaiInput(iso) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
}

test('创作者工作台 DOM 交互：发布投票、管理候选、首页切换、结果与选票明细', { timeout: 40_000 }, async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundwave-dom-admin-'));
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
  const adminApi = await apiClient(baseUrl);
  const anonApi = await apiClient(baseUrl);
  let dom;

  try {
    const login = await adminApi.request('/api/auth/login', {
      method: 'POST', body: { channel: 'email', target: 'creator@soundwave.local', password: 'Soundwave2026!' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.role, 'creator');

    dom = await bootDom({
      htmlFile: path.resolve('public/admin.html'),
      baseUrl,
      appFile: path.resolve('public/js/admin.js'),
      cookie: adminApi.getCookie(),
      appScriptQuery: 'dom-admin',
    });
    const d = dom.document;
    const q = (selector) => d.querySelector(selector);
    const qa = (selector) => Array.from(d.querySelectorAll(selector));
    const pollCards = () => qa('.poll-card');
    const cardByTitle = (title) => pollCards().find((card) => card.querySelector('h2')?.textContent.trim() === title);
    const navTab = (tab) => q(`.studio-nav__item[data-tab="${tab}"]`).click();
    const waitViewTitle = (fragment) => waitUntil(
      () => q('.page-heading h1, .tab-heading h1, .empty-workspace h1')?.textContent.includes(fragment),
      { label: `页面标题包含 ${fragment}` },
    );

    await waitUntil(() => !q('#admin-app').hidden && qa('.stat-card').length === 4, { label: '工作台加载完成' });

    await t.test('概览加载与角色身份', async () => {
      assert.match(d.title, /总览 · 创作者工作台/);
      assert.match(text(d, '#studio-user-mini'), /声浪编辑部/);
      assert.equal(qa('.studio-nav__item').length, 7);
      assert.equal(q('#studio-crumb').textContent.trim(), '总览');
      assert.equal(q('#poll-switcher').options.length, 1);
      assert.equal(text(d, '.poll-control h2'), '2026 中国摇滚年度专辑 · 大众听审');
      assert.equal(qa('.stat-card__value')[0].textContent.trim(), '0');
      assert.equal(text(d, '.panel-empty h3'), '还没有人投出第一票。');
      assert.equal(text(d, '.page-heading h1'), '让热爱，有据可查。');
      assert.equal(q('#studio-forbidden').hidden, true);
    });

    let newPollId;
    await t.test('通过弹窗新建并开放一场投票', async () => {
      click(d, '#studio-new-poll');
      await waitUntil(() => q('#poll-dialog').open, { label: '打开新建投票弹窗' });
      assert.equal(q('#poll-dialog-title').textContent.trim(), '新建投票');
      assert.equal(q('#poll-status').value, 'draft');
      assert.equal(q('#poll-form input[name="poll-rule"]:checked').value, 'ranked');
      setValue(d, '#poll-title', '界面测试听审');
      setValue(d, '#poll-subtitle', '用界面发布的一场投票');
      setValue(d, '#poll-description', '这是一场从创作者工作台创建的测试听审，用来验证候选、规则与统计。');
      setValue(d, '#poll-notice', '界面测试公告：欢迎每一位真实听审。');
      setValue(d, '#poll-start', shanghaiInput(new Date(Date.now() - 3600_000).toISOString()));
      setValue(d, '#poll-end', shanghaiInput(new Date(Date.now() + 3 * 86400_000).toISOString()));
      setValue(d, '#poll-status', 'open');
      assert.equal(text(d, '#poll-desc-count'), String(q('#poll-description').value.length));
      assert.match(text(d, '#poll-notice-count'), /\d+/);
      click(d, '#poll-submit');
      await waitUntil(() => !q('#poll-dialog').open && pollCards().length === 2, { label: '投票创建后回到投票管理' });
      assert.equal(q('#studio-crumb').textContent.trim(), '投票管理');
      assert.equal(cardByTitle('界面测试听审') !== undefined, true);
      assert.equal(q('#poll-switcher').options.length, 2);
      const polls = await adminApi.request('/api/admin/polls');
      newPollId = polls.data.polls.find((poll) => poll.title === '界面测试听审').id;
      const publicBefore = await anonApi.request('/api/public/poll');
      assert.notEqual(publicBefore.data.poll.id, newPollId);
    });

    let candidateB;
    let candidateA;
    await t.test('添加两张候选专辑并调整展示顺序', async () => {
      navTab('candidates');
      await waitViewTitle('这张名单，由你定。');
      await waitUntil(() => q('.studio-empty')?.textContent.includes('还没有候选专辑'), { label: '新投票候选为空' });
      assert.equal(q('.view .inline-note'), null);
      click(d, '[data-action="add-candidate"]');
      await waitUntil(() => q('#candidate-dialog').open, { label: '打开候选专辑编辑器' });
      assert.equal(q('#candidate-dialog-title').textContent.trim(), '添加候选专辑');
      setValue(d, '#candidate-title', '界面之声');
      setValue(d, '#candidate-artist', '测试乐队');
      setValue(d, '#candidate-release', '2026-07-01');
      setValue(d, '#candidate-accent', 'cobalt');
      setValue(d, '#candidate-tags', '独立摇滚, 后摇');
      setValue(d, '#candidate-description', '从界面诞生的第一张测试专辑。');
      setValue(d, '#candidate-listen', 'https://example.com/ui-album');
      assert.match(q('#candidate-cover-preview').src, /\/api\/covers\/preview\.svg/);
      assert.match(decodeURIComponent(q('#candidate-cover-preview').src), /title=界面之声/);
      assert.match(decodeURIComponent(q('#candidate-cover-preview').src), /accent=cobalt/);
      click(d, '#candidate-save');
      await waitUntil(() => !q('#candidate-dialog').open && qa('.candidate-row').length === 1, { label: '保存第一张候选' });
      assert.equal(text(d, '.candidate-row__title'), '界面之声');
      assert.equal(text(d, '.candidate-row__artist'), '测试乐队');
      assert.match(text(d, '.candidate-row__tags'), /独立摇滚/);

      click(d, '[data-action="add-candidate"]');
      await waitUntil(() => q('#candidate-dialog').open, { label: '再次打开候选编辑器' });
      setValue(d, '#candidate-title', '第二张');
      setValue(d, '#candidate-artist', '测试乐队二');
      setValue(d, '#candidate-release', '2026-08-08');
      setValue(d, '#candidate-accent', 'acid');
      setValue(d, '#candidate-tags', '朋克, 车库摇滚');
      setValue(d, '#candidate-description', '第二张界面测试专辑，节奏更快。');
      click(d, '#candidate-save');
      await waitUntil(() => !q('#candidate-dialog').open && qa('.candidate-row').length === 2, { label: '保存第二张候选' });
      assert.deepEqual(qa('.candidate-row__title').map((node) => node.textContent.trim()), ['界面之声', '第二张']);

      click(d, '.candidate-row:first-child [data-action="move-candidate"][data-direction="1"]');
      await waitUntil(() => qa('.candidate-row__title')[0]?.textContent.trim() === '第二张', { label: '候选排序更新' });
      assert.deepEqual(qa('.candidate-row__title').map((node) => node.textContent.trim()), ['第二张', '界面之声']);
      const detail = await adminApi.request(`/api/admin/polls/${newPollId}/results`);
      candidateB = detail.data.candidates.find((candidate) => candidate.title === '第二张');
      candidateA = detail.data.candidates.find((candidate) => candidate.title === '界面之声');
      assert.equal(candidateB.sortOrder, 0);
      assert.equal(candidateA.sortOrder, 1);

      const secondEdit = qa('.candidate-row')[1].querySelector('[data-action="edit-candidate"]');
      secondEdit.click();
      await waitUntil(() => q('#candidate-dialog').open, { label: '打开编辑候选弹窗' });
      assert.equal(q('#candidate-dialog-title').textContent.trim(), '编辑候选专辑');
      assert.equal(q('#candidate-title').value, '界面之声');
      assert.equal(q('#candidate-artist').value, '测试乐队');
      assert.equal(q('#candidate-tags').value, '独立摇滚, 后摇');
      setValue(d, '#candidate-title', '界面之声（修订）');
      click(d, '#candidate-save');
      await waitUntil(() => !q('#candidate-dialog').open && qa('.candidate-row__title')[1]?.textContent.trim() === '界面之声（修订）', { label: '编辑候选保存' });
    });

    await t.test('在投票管理中设为首页并验证公开接口', async () => {
      navTab('polls');
      await waitViewTitle('每一场听审');
      await waitUntil(() => pollCards().length === 2, { label: '投票管理列表' });
      const card = cardByTitle('界面测试听审');
      assert.ok(card);
      assert.equal(card.querySelector('[data-action="feature-poll"]') !== null, true);
      card.querySelector('[data-action="feature-poll"]').click();
      await waitUntil(() => cardByTitle('界面测试听审')?.querySelector('.featured-badge'), { label: '设为首页完成' });
      assert.equal(cardByTitle('界面测试听审').querySelector('[data-action="feature-poll"]'), null);
      const publicPoll = await anonApi.request('/api/public/poll');
      assert.equal(publicPoll.data.poll.id, newPollId);
      assert.equal(publicPoll.data.poll.title, '界面测试听审');
      assert.equal(publicPoll.data.candidates.length, 2);
      assert.equal(publicPoll.data.candidates[0].title, '第二张');
      assert.equal(publicPoll.data.candidates[1].title, '界面之声（修订）');
      assert.equal(publicPoll.data.stats.ballots, 0);
    });

    await t.test('投票前概览正确，模拟听审投票后刷新即时统计', async () => {
      navTab('overview');
      await waitViewTitle('让热爱，有据可查。');
      let values = qa('.stat-card__value').map((node) => node.textContent.replace(/\s+/g, ' ').trim());
      assert.equal(values[0], '0');
      assert.equal(values[1], '2');
      assert.equal(values[2], '0');
      assert.match(text(d, '.poll-control'), /界面测试听审/);
      assert.equal(qa('.admin-rank-row').length, 0);

      const mail = 'dom.admin.voter@example.com';
      const sent = await anonApi.request('/api/auth/send-code', { method: 'POST', body: { channel: 'email', target: mail, purpose: 'register' } });
      assert.equal(sent.status, 200);
      const registered = await anonApi.request('/api/auth/register', {
        method: 'POST',
        body: { channel: 'email', target: mail, nickname: 'DOM听审', password: 'DomVote2026ok', code: sent.data.devCode, agree: true },
      });
      assert.equal(registered.status, 201);
      const voted = await anonApi.request('/api/ballots', { method: 'POST', body: { pollId: newPollId, candidateIds: [candidateB.id, candidateA.id] } });
      assert.equal(voted.status, 200);

      click(d, '[data-action="refresh-all"]');
      await waitUntil(() => qa('.stat-card__value')[0]?.textContent.trim() === '1' && q('.admin-rank-row.is-first'), { label: '概览刷新选票' });
      assert.match(text(d, '.stat-card--ink'), /今日新增 1 张/);
      assert.equal(text(d, '.admin-rank-row.is-first .admin-rank-info strong'), '第二张');
      assert.equal(text(d, '.admin-rank-row.is-first .admin-rank-stats strong'), '5');
      const rows = qa('.admin-rank-row');
      assert.equal(rows.length, 2);
      assert.equal(rows[1].querySelector('.admin-rank-info strong').textContent.trim(), '界面之声（修订）');
      assert.equal(rows[1].querySelector('.admin-rank-stats strong').textContent.trim(), '3');
      assert.equal(qa('.stat-card__value')[2].textContent.trim(), '1');
    });

    await t.test('有选票后仍可增删候选、调整顺序并编辑资料', async () => {
      navTab('candidates');
      await waitViewTitle('这张名单，由你定。');
      await waitUntil(() => q('.view .inline-note') && !q('.view .inline-note').hidden, { label: '候选锁定提示' });
      assert.match(text(d, '.view .inline-note'), /已收到选票/);
      assert.equal(q('[data-action="add-candidate"]').disabled, false);
      assert.equal(q('.candidate-row:first-child [data-action="delete-candidate"]').disabled, false);
      assert.equal(q('.candidate-row:first-child [data-action="move-candidate"][data-direction="1"]').disabled, false);
      assert.equal(q('.candidate-row:first-child [data-action="edit-candidate"]').disabled, false);
      q('.candidate-row:first-child [data-action="edit-candidate"]').click();
      await waitUntil(() => q('#candidate-dialog').open, { label: '已投票后打开编辑候选' });
      assert.equal(q('#candidate-lock-note').hidden, false);
      setValue(d, '#candidate-title', '第二张（现场版）');
      click(d, '#candidate-save');
      await waitUntil(() => !q('#candidate-dialog').open && qa('.candidate-row__title')[0]?.textContent.trim() === '第二张（现场版）', { label: '已投票后编辑候选保存' });
      const detail = await adminApi.request(`/api/admin/polls/${newPollId}/results`);
      assert.equal(detail.data.candidates[0].title, '第二张（现场版）');
      assert.equal(detail.data.candidates[0].score, 5);
    });

    await t.test('实时结果展示票数构成、导出入口与选票明细脱敏', async () => {
      navTab('results');
      await waitViewTitle('实时声量榜。');
      await waitUntil(() => qa('.result-admin-row').length === 2, { label: '实时结果两行' });
      const metricValues = qa('.metric-strip strong').map((node) => node.textContent.trim());
      assert.deepEqual(metricValues, ['1', '8', '1', '+1']);
      assert.equal(text(d, '.result-admin-row.is-top .result-admin-row__info h3'), '第二张（现场版）');
      assert.match(text(d, '.result-admin-row.is-top .result-admin-row__detail'), /首选 1/);
      assert.match(text(d, '.result-admin-row.is-top .result-admin-row__detail'), /第二 0/);
      assert.match(text(d, '.result-admin-row:not(.is-top) .result-admin-row__detail'), /第二 1/);
      assert.equal(q('.result-admin-row:not(.is-top) .result-admin-row__info h3').textContent.trim(), '界面之声（修订）');
      assert.equal(q('a[href*="type=ranking"]').getAttribute('href'), `/api/admin/polls/${newPollId}/export?type=ranking`);
      assert.equal(q('a[href*="type=ballots"]').getAttribute('href'), `/api/admin/polls/${newPollId}/export?type=ballots`);

      navTab('ballots');
      await waitViewTitle('每一票，都有迹可循。');
      await waitUntil(() => qa('.ballots-table tbody tr').length === 1, { label: '选票明细表格加载' });
      const tableText = q('.ballots-table').textContent.replace(/\s+/g, ' ');
      assert.match(tableText, /DOM听审/);
      assert.match(tableText, /do\*\*\*@example\.com/);
      assert.equal(tableText.includes('dom.admin.voter@example.com'), false);
      assert.match(tableText, /第二张（现场版）/);
      assert.match(tableText, /界面之声（修订）/);
      assert.match(text(d, '.table-pagination'), /第 1 \/ 1 页/);
      assert.equal(q('[data-action="ballots-page"][aria-label="上一页"]').disabled, true);
      assert.equal(q('[data-action="ballots-page"][aria-label="下一页"]').disabled, true);
    });

    await t.test('编辑进行中的投票并保留已投票锁定规则', async () => {
      navTab('polls');
      await waitViewTitle('每一场听审');
      await waitUntil(() => cardByTitle('界面测试听审') !== undefined, { label: '返回投票管理' });
      cardByTitle('界面测试听审').querySelector('[data-action="edit-poll"]').click();
      await waitUntil(() => q('#poll-dialog').open, { label: '打开编辑投票设置' });
      assert.equal(q('#poll-dialog-title').textContent.trim(), '编辑投票设置');
      assert.equal(q('#poll-rule-locked-note').hidden, false);
      assert.equal(qa('#poll-form input[name="poll-rule"]').every((input) => input.disabled), true);
      assert.equal(q('#poll-title').value, '界面测试听审');
      assert.equal(q('#poll-status').value, 'open');
      setValue(d, '#poll-title', '界面测试听审（进行中）');
      click(d, '#poll-submit');
      await waitUntil(() => !q('#poll-dialog').open && cardByTitle('界面测试听审（进行中）') !== undefined, { label: '投票设置保存' });
      const publicPoll = await anonApi.request('/api/public/poll');
      assert.equal(publicPoll.data.poll.title, '界面测试听审（进行中）');
      assert.equal(publicPoll.data.poll.rule, 'ranked');
      assert.equal(publicPoll.data.stats.ballots, 1);
      assert.equal(publicPoll.data.stats.totalPoints, 8);
      const feed = await adminApi.request('/api/admin/polls');
      assert.equal(feed.status, 200);
      const newPoll = feed.data.polls.find((poll) => poll.id === newPollId);
      assert.equal(newPoll.candidateCount, 2);
      assert.equal(newPoll.ballotCount, 1);
    });

    await t.test('内容速编：一次保存项目文案与当前分奖文案', async () => {
      navTab('copy');
      await waitViewTitle('把文字，改成你想说的。');
      assert.equal(q('#copy-project-title').value, '2026最佳中国摇滚评选');
      assert.equal(q('#copy-poll-title').value, '界面测试听审（进行中）');
      assert.equal(q('#copy-project-keywords').value, '声浪 SOUNDWAVE,2026最佳中国摇滚评选,NINJATIGER,Ninjatiger,renyin,壬寅');
      assert.equal(qa('.copy-candidate').length, 2);

      setValue(d, '#copy-project-title', '2026 界面摇滚评选');
      setValue(d, '#copy-project-tagline', '听见界面的声音。');
      setValue(d, '#copy-project-description', '这是通过内容速编修改的项目介绍。');
      setValue(d, '#copy-project-keywords', '声浪 SOUNDWAVE,2026 界面摇滚评选,NINJATIGER,Ninjatiger,renyin,壬寅,界面关键词');
      setValue(d, '#copy-poll-title', '界面测试听审 · 速编版');
      setValue(d, '#copy-poll-subtitle', '速编后的副标题');
      setValue(d, '#copy-poll-description', '速编后的分奖说明。');
      setValue(d, '#copy-poll-notice', '速编后的公告。');
      click(d, '#copy-save');
      await waitUntil(
        () => q('#copy-poll-title')?.value === '界面测试听审 · 速编版' && q('#copy-project-title')?.value === '2026 界面摇滚评选',
        { label: '内容速编保存并刷新' },
      );

      const config = await anonApi.request('/api/config');
      assert.equal(config.data.awardTitle, '2026 界面摇滚评选');
      assert.equal(config.data.awardTagline, '听见界面的声音。');
      assert.equal(config.data.awardDescription, '这是通过内容速编修改的项目介绍。');
      assert.equal(config.data.awardKeywords, '声浪 SOUNDWAVE,2026 界面摇滚评选,NINJATIGER,Ninjatiger,renyin,壬寅,界面关键词');
      const homeHtml = await fetch(`${baseUrl}/`).then((response) => response.text());
      assert.match(homeHtml, /<meta name="keywords" content="声浪 SOUNDWAVE,2026 界面摇滚评选,NINJATIGER,Ninjatiger,renyin,壬寅,界面关键词">/);
      const awards = await anonApi.request('/api/public/awards');
      assert.equal(awards.data.project.title, '2026 界面摇滚评选');
      const poll = await anonApi.request(`/api/public/awards/${newPollId}`);
      assert.equal(poll.data.poll.title, '界面测试听审 · 速编版');
      assert.equal(poll.data.poll.subtitle, '速编后的副标题');
      assert.equal(poll.data.poll.description, '速编后的分奖说明。');
      assert.equal(poll.data.poll.notice, '速编后的公告。');
      assert.equal(poll.data.stats.ballots, 1);
    });

    await t.test('网络专辑搜索面板：按关键词导入待审核', async () => {
      navTab('candidates');
      await waitViewTitle('这张名单，由你定。');
      click(d, '[data-action="toggle-album-import"]');
      await waitUntil(() => q('#album-import-panel') && q('#album-import-form'), { label: '打开网络专辑搜索面板' });
      assert.match(text(d, '.album-import-head'), /按关键词找专辑/);
      assert.equal(q('#album-import-source').value, 'itunes');
      assert.equal(Array.from(q('#album-import-source').options).some((option) => option.value === 'netease'), true);
      assert.ok(q('[data-action="search-netease-import"]'));
      assert.equal(q('#album-import-query').value, '');
      click(d, '[data-action="close-album-import"]');
      await waitUntil(() => !q('#album-import-panel'), { label: '关闭网络专辑搜索面板' });
    });

    assert.deepEqual(dom.errors, [], `工作台页面不应出现脚本错误：\n${dom.errors.join('\n')}`);
  } finally {
    if (dom) dom.window.close();
    await new Promise((resolve) => server.close(resolve));
    app.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* 忽略临时目录清理错误 */ }
  }
});
