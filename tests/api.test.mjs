import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

function makeClient(baseUrl) {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    async request(urlPath, { method = 'GET', body, headers = {}, raw = false, noCookie = false } = {}) {
      const requestHeaders = { ...headers };
      if (body !== undefined && !Object.keys(requestHeaders).some((key) => key.toLowerCase() === 'content-type')) {
        requestHeaders['Content-Type'] = 'application/json';
      }
      if (!noCookie && cookie) requestHeaders.Cookie = cookie;
      const response = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        redirect: 'manual',
      });
      const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
      for (const setCookie of setCookies) {
        const first = setCookie.split(';')[0];
        if (first.startsWith('sw_session=')) {
          const value = first.slice('sw_session='.length);
          cookie = value ? first : '';
        }
      }
      const text = await response.text();
      let data = null;
      if ((response.headers.get('content-type') || '').includes('application/json')) {
        try { data = JSON.parse(text); } catch { data = text; }
      }
      return { status: response.status, headers: response.headers, data, text: raw ? text : undefined };
    },
  };
}

test('声浪 SOUNDWAVE 全流程 API', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundwave-test-'));
  const app = createApp({
    DATA_DIR: tempDir,
    APP_ENV: 'development',
    SITE_URL: 'https://vote.example.test',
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
  const anon = makeClient(baseUrl);
  const p1 = makeClient(baseUrl);
  const p2 = makeClient(baseUrl);
  const p3 = makeClient(baseUrl);
  const admin = makeClient(baseUrl);
  let seededPollId;
  let singlePollId;
  let singleCandidateA;
  let singleCandidateB;

  const sendCode = async (client, channel, target, purpose) => {
    const response = await client.request('/api/auth/send-code', { method: 'POST', body: { channel, target, purpose } });
    return response;
  };
  const register = async (client, { channel, target, nickname, password, code }) => client.request('/api/auth/register', {
    method: 'POST',
    body: { channel, target, nickname, password, code, agree: true },
  });

  try {
    await t.test('健康检查、演示配置和初始投票', async () => {
      const health = await anon.request('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.data.ok, true);

      const config = await anon.request('/api/config');
      assert.equal(config.status, 200);
      assert.equal(config.data.delivery.email, 'dev');
      assert.equal(config.data.delivery.phone, 'dev');
      assert.equal(config.data.demoAdminHint.email, 'creator@soundwave.local');
      assert.equal(config.data.demoAdminHint.password, 'Soundwave2026!');

      const publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.status, 200);
      assert.equal(publicPoll.data.poll.title, '2026 中国摇滚年度专辑 · 大众听审');
      assert.equal(publicPoll.data.poll.effectiveStatus, 'open');
      assert.equal(publicPoll.data.candidates.length, 8);
      assert.equal(publicPoll.data.stats.ballots, 0);
      assert.equal(publicPoll.data.candidates[0].coverUrl.includes('/api/covers/candidate-'), true);
      seededPollId = publicPoll.data.poll.id;

      const awards = await anon.request('/api/public/awards');
      assert.equal(awards.status, 200);
      assert.equal(awards.data.project.title, '2026最佳中国摇滚评选');
      assert.equal(awards.data.awards.length, 1);
      assert.equal(awards.data.awards[0].id, seededPollId);
      assert.equal(awards.data.defaultAwardId, seededPollId);
      assert.equal(awards.data.awards[0].candidateCount, 8);
      const oneAward = await anon.request(`/api/public/awards/${seededPollId}`);
      assert.equal(oneAward.status, 200);
      assert.equal(oneAward.data.poll.id, seededPollId);
      assert.equal(oneAward.data.candidates.length, 8);
      const showcase = await anon.request('/api/public/showcase');
      assert.equal(showcase.status, 200);
      assert.equal(Number.isInteger(showcase.data.candidate.id), true);
      assert.equal(showcase.data.candidate.awardId, seededPollId);
      assert.match(showcase.data.candidate.coverUrl, /\/api\/covers\/candidate-\d+\.svg/);
      const searchByGenre = await anon.request(`/api/public/search?q=${encodeURIComponent('后摇')}`);
      assert.equal(searchByGenre.status, 200);
      assert.equal(searchByGenre.data.results.some((candidate) => candidate.title === '夜航西飞' && candidate.artist === '野渡'), true);
      assert.equal(searchByGenre.data.results.some((candidate) => candidate.pollId === seededPollId), true);
      const searchByArtist = await anon.request(`/api/public/search?q=${encodeURIComponent('野渡')}`);
      assert.equal(searchByArtist.data.results[0].title, '夜航西飞');
      const searchByIntro = await anon.request(`/api/public/search?q=${encodeURIComponent('失真吉他')}`);
      assert.equal(searchByIntro.data.results.some((candidate) => candidate.title === '夜航西飞'), true);
      const searchEmpty = await anon.request(`/api/public/search?q=${encodeURIComponent('不存在的专辑xyz')}`);
      assert.deepEqual(searchEmpty.data.results, []);

      const css = await fetch(`${baseUrl}/css/home.css`);
      assert.equal(css.status, 200);
      assert.match(css.headers.get('content-type'), /text\/css/);
      assert.match(css.headers.get('content-security-policy'), /default-src 'self'/);
      const page = await fetch(`${baseUrl}/`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /声浪 SOUNDWAVE/);
      const adminPage = await fetch(`${baseUrl}/admin`);
      assert.equal(adminPage.status, 200);
      assert.match(await adminPage.text(), /创作者工作台/);

      const robots = await anon.request('/robots.txt', { raw: true });
      assert.equal(robots.status, 200);
      assert.match(robots.headers.get('content-type'), /text\/plain/);
      assert.match(robots.text, /Disallow: \/admin/);
      assert.match(robots.text, /Disallow: \/api\//);
      assert.match(robots.text, /Sitemap: https:\/\/vote\.example\.test\/sitemap\.xml/);

      const sitemap = await anon.request('/sitemap.xml', { raw: true });
      assert.equal(sitemap.status, 200);
      assert.match(sitemap.headers.get('content-type'), /application\/xml/);
      assert.match(sitemap.text, /<loc>https:\/\/vote\.example\.test\/<\/loc>/);
      assert.match(sitemap.text, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
      assert.match(sitemap.text, new RegExp(`<loc>https://vote\\.example\\.test/\\?award=${seededPollId}</loc>`));

      const seoHtml = await fetch(`${baseUrl}/`).then((response) => response.text());
      assert.equal(seoHtml.includes('__SITE_URL__'), false);
      assert.match(seoHtml, /<link rel="canonical" href="https:\/\/vote\.example\.test\/">/);
      assert.match(seoHtml, /<meta property="og:image" content="https:\/\/vote\.example\.test\/assets\/og-cover\.png">/);
      assert.match(seoHtml, /<noscript>[\s\S]*?夜航西飞[\s\S]*?<\/noscript>/);
      assert.equal(seoHtml.includes('__SEO_'), false);
      assert.match(seoHtml, /<meta name="keywords" content="声浪 SOUNDWAVE,2026最佳中国摇滚评选,NINJATIGER,Ninjatiger,renyin,壬寅">/);
      assert.match(seoHtml, /<title>2026最佳中国摇滚评选 · 声浪 SOUNDWAVE｜NINJATIGER · renyin<\/title>/);
      assert.match(seoHtml, /<meta name="keywords" content="[^"]*NINJATIGER[^"]*renyin[^"]*">/);
      assert.match(seoHtml, /<meta name="author" content="NINJATIGER（renyin \/ 壬寅）">/);
      assert.match(seoHtml, /由 NINJATIGER（renyin \/ 壬寅）呈现/);
      assert.match(seoHtml, /<script type="application\/ld\+json">[\s\S]*?MusicAlbum[\s\S]*?夜航西飞/);
      assert.match(seoHtml, /"alternateName":\["NINJATIGER","Ninjatiger","renyin","壬寅"\]/);
      const awardSeoHtml = await fetch(`${baseUrl}/?award=${seededPollId}`).then((response) => response.text());
      assert.match(awardSeoHtml, /<title>2026 中国摇滚年度专辑 · 大众听审 · 2026最佳中国摇滚评选｜声浪 SOUNDWAVE · NINJATIGER · renyin<\/title>/);
      assert.match(awardSeoHtml, new RegExp(`<link rel="canonical" href="https://vote\\.example\\.test/\\?award=${seededPollId}">`));
      assert.match(awardSeoHtml, /<meta name="keywords" content="声浪 SOUNDWAVE,2026最佳中国摇滚评选,NINJATIGER,Ninjatiger,renyin,壬寅">/);
      const ogImage = await fetch(`${baseUrl}/assets/og-cover.png`);
      assert.equal(ogImage.status, 200);
      assert.equal(ogImage.headers.get('content-type'), 'image/png');
    });

    await t.test('注册前校验、验证码错误、邮箱注册与登录', async () => {
      const send = await sendCode(p1, 'email', 'Listener.One@Example.com', 'register');
      assert.equal(send.status, 200);
      assert.match(send.data.devCode, /^\d{6}$/);

      const wrongCode = send.data.devCode === '000000' ? '111111' : '000000';
      const bad = await register(p1, {
        channel: 'email', target: 'listener.one@example.com', nickname: '一号听审', password: 'RockVote2026!', code: wrongCode,
      });
      assert.equal(bad.status, 400);
      assert.equal(bad.data.code, 'CODE_INVALID');

      const weak = await register(p1, {
        channel: 'email', target: 'listener.one@example.com', nickname: '一号听审', password: '12345678', code: send.data.devCode,
      });
      assert.equal(weak.status, 400);
      assert.equal(weak.data.fields.password.length > 0, true);

      const created = await register(p1, {
        channel: 'email', target: 'listener.one@example.com', nickname: '一号听审', password: 'RockVote2026!', code: send.data.devCode,
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.user.role, 'participant');
      assert.equal(created.data.user.nickname, '一号听审');
      assert.equal(created.data.user.email, 'listener.one@example.com');
      assert.equal(p1.cookie.length > 0, true);

      const me = await p1.request('/api/auth/me');
      assert.equal(me.status, 200);
      assert.equal(me.data.user.email, 'listener.one@example.com');

      const dup = await sendCode(p1, 'email', 'listener.one@example.com', 'register');
      assert.equal(dup.status, 409);
      assert.equal(dup.data.code, 'ACCOUNT_EXISTS');

      const wrongPassword = await anon.request('/api/auth/login', {
        method: 'POST', body: { channel: 'email', target: 'listener.one@example.com', password: 'WrongPass2026!' },
      });
      assert.equal(wrongPassword.status, 401);

      const relogin = await anon.request('/api/auth/login', {
        method: 'POST', body: { channel: 'email', target: 'listener.one@example.com', password: 'RockVote2026!' },
      });
      assert.equal(relogin.status, 200);
      assert.equal(relogin.data.user.nickname, '一号听审');
    });

    await t.test('手机号规范化和注册、内置冷却限制', async () => {
      const sent = await sendCode(p2, 'phone', '+86 138 0013 8001', 'register');
      assert.equal(sent.status, 200);
      const created = await register(p2, {
        channel: 'phone', target: '+86 138-0013-8001', nickname: '二号听审', password: 'Guitar2026ok', code: sent.data.devCode,
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.user.phone, '13800138001');
      assert.equal(created.data.user.email, null);

      const firstLoginCode = await sendCode(p2, 'phone', '13800138001', 'login');
      assert.equal(firstLoginCode.status, 200);
      const repeated = await sendCode(p2, 'phone', '13800138001', 'login');
      assert.equal(repeated.status, 429);
      assert.equal(repeated.data.code, 'CODE_COOLDOWN');
      assert.equal(repeated.data.retryAfter > 0, true);
    });

    await t.test('验证码可注册第三个听审且未登录访问管理端会被拒绝', async () => {
      const sent = await sendCode(p3, 'email', 'listener.three@example.com', 'register');
      assert.equal(sent.status, 200);
      const created = await register(p3, {
        channel: 'email', target: 'listener.three@example.com', nickname: '三号听审', password: 'Vinyl2026good', code: sent.data.devCode,
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.user.role, 'participant');

      const unauthAdmin = await anon.request('/api/admin/polls', { noCookie: true });
      assert.equal(unauthAdmin.status, 401);
      const participantAdmin = await p1.request('/api/admin/polls');
      assert.equal(participantAdmin.status, 403);
    });

    await t.test('排序投票、改票覆盖、声量与同分规则', async () => {
      const first = await p1.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [2, 1, 6] } });
      assert.equal(first.status, 200);
      assert.deepEqual(first.data.ballot.candidateIds, [2, 1, 6]);
      assert.deepEqual(first.data.ballot.items.map((item) => item.points), [5, 3, 1]);

      const second = await p2.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [1, 2, 4] } });
      assert.equal(second.status, 200);

      let publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.data.stats.ballots, 2);
      assert.equal(publicPoll.data.stats.totalPoints, 18);
      let byId = Object.fromEntries(publicPoll.data.candidates.map((candidate) => [candidate.id, candidate]));
      assert.equal(byId[1].score, 8);
      assert.equal(byId[2].score, 8);
      assert.equal(byId[1].firstChoiceVotes, 1);
      assert.equal(byId[2].firstChoiceVotes, 1);
      assert.equal(byId[1].rank, 1);
      assert.equal(byId[2].rank, 2);
      assert.deepEqual(byId[1].positionVotes, [1, 1, 0]);
      assert.equal(byId[4].score, 1);
      assert.equal(byId[6].score, 1);

      const updated = await p1.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [8, 1, 2] } });
      assert.equal(updated.status, 200);
      assert.deepEqual(updated.data.ballot.candidateIds, [8, 1, 2]);
      publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.data.stats.ballots, 2);
      assert.equal(publicPoll.data.stats.totalPoints, 18);
      byId = Object.fromEntries(publicPoll.data.candidates.map((candidate) => [candidate.id, candidate]));
      assert.equal(byId[1].score, 8);
      assert.equal(byId[8].score, 5);
      assert.equal(byId[2].score, 4);
      assert.equal(byId[4].score, 1);
      assert.deepEqual(publicPoll.data.candidates.slice(0, 4).map((candidate) => candidate.id), [1, 8, 2, 4]);
      assert.equal(byId[8].rank, 2);

      const duplicateChoice = await p3.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [1, 1] } });
      assert.equal(duplicateChoice.status, 400);
      const tooMany = await p3.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [1, 2, 3, 4] } });
      assert.equal(tooMany.status, 400);
      const foreignCandidate = await p3.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [9999] } });
      assert.equal(foreignCandidate.status, 400);
    });

    await t.test('创作者登录、角色权限与已有选票后的完整性锁定', async () => {
      const login = await admin.request('/api/auth/login', {
        method: 'POST', body: { channel: 'email', target: 'creator@soundwave.local', password: 'Soundwave2026!' },
      });
      assert.equal(login.status, 200);
      assert.equal(login.data.user.role, 'creator');

      const polls = await admin.request('/api/admin/polls');
      assert.equal(polls.status, 200);
      assert.equal(polls.data.polls.length, 1);
      assert.equal(polls.data.polls[0].ballotCount, 2);
      assert.equal(polls.data.polls[0].isFeatured, true);

      const creatorVote = await admin.request('/api/ballots', { method: 'POST', body: { pollId: seededPollId, candidateIds: [1] } });
      assert.equal(creatorVote.status, 403);
      assert.equal(creatorVote.data.code, 'CREATOR_CANNOT_VOTE');

      const addAfterBallots = await admin.request(`/api/admin/polls/${seededPollId}/candidates`, {
        method: 'POST', body: { title: '新的专辑', artist: '新的乐队' },
      });
      assert.equal(addAfterBallots.status, 201);
      const addedAfterBallotsId = addAfterBallots.data.candidate.id;
      const deleteAfterBallots = await admin.request(`/api/admin/candidates/${addedAfterBallotsId}`, {
        method: 'DELETE', body: {},
      });
      assert.equal(deleteAfterBallots.status, 200);

      const ruleChange = await admin.request(`/api/admin/polls/${seededPollId}`, {
        method: 'PATCH', body: { rule: 'single' },
      });
      assert.equal(ruleChange.status, 409);

      const deletePoll = await admin.request(`/api/admin/polls/${seededPollId}`, { method: 'DELETE', body: {} });
      assert.equal(deletePoll.status, 409);

      const editMeta = await admin.request(`/api/admin/candidates/1`, {
        method: 'PATCH', body: { description: '更新后的专辑介绍，仍保留原有选票。' },
      });
      assert.equal(editMeta.status, 200);
      assert.match(editMeta.data.candidate.description, /更新后的专辑介绍/);

      const reorderAfterBallots = await admin.request(`/api/admin/polls/${seededPollId}/reorder`, {
        method: 'POST', body: { ids: [8, 7, 6, 5, 4, 3, 2, 1] },
      });
      assert.equal(reorderAfterBallots.status, 200);
      const restoreOrder = await admin.request(`/api/admin/polls/${seededPollId}/reorder`, {
        method: 'POST', body: { ids: [1, 2, 3, 4, 5, 6, 7, 8] },
      });
      assert.equal(restoreOrder.status, 200);
    });

    await t.test('创作者新建单选投票、上传/清除封面、排序与候选增删', async () => {
      const now = Date.now();
      const create = await admin.request('/api/admin/polls', {
        method: 'POST',
        body: {
          title: '测试单选投票 · 年度舞台之作',
          subtitle: '只选一张，看看谁最能留下余震。',
          description: '用于验证单选制与候选管理的临时投票。',
          notice: '这是一场自动化测试投票。',
          rule: 'single',
          status: 'open',
          startAt: new Date(now - 60 * 60 * 1000).toISOString(),
          endAt: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
        },
      });
      assert.equal(create.status, 201);
      assert.equal(create.data.poll.rule, 'single');
      assert.equal(create.data.poll.maxChoices, 1);
      assert.equal(create.data.poll.isFeatured, false);
      singlePollId = create.data.poll.id;

      const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAIAAABt+uBvAAABzUlEQVR4nO3cO04DQRBF0XaLFcAaELUNIsSKCdlGS6wBZ+SkJPhJ7nr9070pyFMcasYjy/bl5e2n0P/VGz8jgHRskAggEUAigEQAiQASASQCSASQCCARQCKARACJABIBJHoos2tPr7d/Ib4/y7wuU15ybQplHazRQO1emllMg4BahssUqbqvTnE+8qANav4/wL1K9QCd4jxWPUDHesR6ho7vuPUYHdPR60k6jhnqYTrpk9TzdHLnqUfqJE7Fyx1+oLbk+mTNVg/WSZmQU0wEkBOoLX9+9c/JBtmA2ibr0zktGyQCSASQB6htdQHqmZkNEgEkAkgE0DLv7nj8+Mp9wOv7c/HHBokAEgEkAkgEkAcopr5vcOTMbNAy90HXIbct6bFBNqDY6jJ097RskBMoNlminjnZIBFAZqBY/izrnDBhg2Jho/7ZOMWGAMWSS5QyVdoGxWJGWfNknmKxjFHiJMnXoFjAKHeG/It0TDVKP7rlWSwmGTmO63qaj+FGpiMa74NioJHvWCM+1Nuc75Vx/xtG3EmH7W8YsKR8bl7ENy8sCfQ3vrtj73i5QwSQCCARQCKARACJABIBJAJIBJAIIBFAIoBEAIkAEgFUbvcL822B9/qBFv4AAAAASUVORK5CYII=';
      const candidateA = await admin.request(`/api/admin/polls/${singlePollId}/candidates`, {
        method: 'POST',
        body: {
          title: '舞台之作 A', artist: '测试乐队甲', releaseDate: '2026-06-01', genreTags: ['独立摇滚', '后朋克'],
          description: '首张测试专辑。', listenUrl: 'https://example.com/album-a', accent: 'cobalt', coverVariant: 2,
          coverDataUrl: tinyPng,
        },
      });
      assert.equal(candidateA.status, 201);
      assert.match(candidateA.data.candidate.coverUrl, /^\/uploads\/[a-f0-9]{24}\.png$/);
      assert.equal(candidateA.data.candidate.isCustomCover, true);
      singleCandidateA = candidateA.data.candidate;
      const uploaded = await fetch(`${baseUrl}${singleCandidateA.coverUrl}`);
      assert.equal(uploaded.status, 200);
      assert.equal(uploaded.headers.get('content-type'), 'image/png');

      const candidateB = await admin.request(`/api/admin/polls/${singlePollId}/candidates`, {
        method: 'POST',
        body: {
          title: '舞台之作 B', artist: '测试乐队乙', releaseDate: '2026-07-15', genreTags: ['车库摇滚'],
          description: '第二张测试专辑。', listenUrl: '', accent: 'signal', coverVariant: 5,
        },
      });
      assert.equal(candidateB.status, 201);
      singleCandidateB = candidateB.data.candidate;
      assert.match(singleCandidateB.coverUrl, /\/api\/covers\/candidate-/);

      const coverPreview = await fetch(`${baseUrl}/api/covers/preview.svg?title=${encodeURIComponent('测试<封面>')}&artist=${encodeURIComponent('乐队')}&accent=rose&variant=4`);
      assert.equal(coverPreview.status, 200);
      const previewSvg = await coverPreview.text();
      assert.match(previewSvg, /<svg/);
      assert.match(previewSvg, /测试&lt;封面&gt;/);

      const invalidListen = await admin.request(`/api/admin/polls/${singlePollId}/candidates`, {
        method: 'POST', body: { title: '链接无效', artist: '测试', listenUrl: 'javascript:alert(1)' },
      });
      assert.equal(invalidListen.status, 400);

      const reorder = await admin.request(`/api/admin/polls/${singlePollId}/reorder`, {
        method: 'POST', body: { ids: [singleCandidateB.id, singleCandidateA.id] },
      });
      assert.equal(reorder.status, 200);
      const sorted = await admin.request(`/api/admin/polls/${singlePollId}/results`);
      assert.deepEqual(sorted.data.candidates.map((candidate) => candidate.id), [singleCandidateB.id, singleCandidateA.id]);

      const edit = await admin.request(`/api/admin/candidates/${singleCandidateA.id}`, {
        method: 'PATCH', body: { title: '舞台之作 A（修订）', coverDataUrl: null },
      });
      assert.equal(edit.status, 200);
      assert.equal(edit.data.candidate.title, '舞台之作 A（修订）');
      assert.equal(edit.data.candidate.isCustomCover, false);

      const feature = await admin.request(`/api/admin/polls/${singlePollId}/feature`, { method: 'POST', body: {} });
      assert.equal(feature.status, 200);
      const publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.data.poll.id, singlePollId);
      assert.equal(publicPoll.data.poll.rule, 'single');
      assert.equal(publicPoll.data.candidates.length, 2);
      assert.equal(publicPoll.data.candidates[0].id, singleCandidateB.id);

      const awardsAfter = await anon.request('/api/public/awards');
      assert.equal(awardsAfter.status, 200);
      assert.equal(awardsAfter.data.awards.some((award) => award.id === seededPollId), true);
      assert.equal(awardsAfter.data.awards.some((award) => award.id === singlePollId), true);
      assert.equal(awardsAfter.data.defaultAwardId, singlePollId);
      const singleAward = await anon.request(`/api/public/awards/${singlePollId}`);
      assert.equal(singleAward.data.poll.id, singlePollId);
      assert.equal(singleAward.data.poll.rule, 'single');
      assert.equal(singleAward.data.candidates.length, 2);
    });

    await t.test('单选制只接受一张、到达时间边界后的状态与草稿隐私', async () => {
      const creatorVote = await admin.request('/api/ballots', { method: 'POST', body: { pollId: singlePollId, candidateIds: [singleCandidateB.id] } });
      assert.equal(creatorVote.status, 403);

      const twoPicks = await p3.request('/api/ballots', { method: 'POST', body: { pollId: singlePollId, candidateIds: [singleCandidateB.id, singleCandidateA.id] } });
      assert.equal(twoPicks.status, 400);

      const onePick = await p3.request('/api/ballots', { method: 'POST', body: { pollId: singlePollId, candidateIds: [singleCandidateB.id] } });
      assert.equal(onePick.status, 200);
      let publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.data.stats.ballots, 1);
      assert.equal(publicPoll.data.stats.totalPoints, 1);
      assert.equal(publicPoll.data.candidates.find((candidate) => candidate.id === singleCandidateB.id).score, 1);
      assert.equal(publicPoll.data.candidates.find((candidate) => candidate.id === singleCandidateA.id).score, 0);

      const lockedEdit = await admin.request(`/api/admin/polls/${singlePollId}`, { method: 'PATCH', body: { rule: 'ranked' } });
      assert.equal(lockedEdit.status, 409);
      const addAfterVote = await admin.request(`/api/admin/polls/${singlePollId}/candidates`, { method: 'POST', body: { title: '后补', artist: '测试' } });
      assert.equal(addAfterVote.status, 201);
      const deleteAfterVote = await admin.request(`/api/admin/candidates/${addAfterVote.data.candidate.id}`, { method: 'DELETE', body: {} });
      assert.equal(deleteAfterVote.status, 200);

      const closed = await admin.request(`/api/admin/polls/${singlePollId}`, { method: 'PATCH', body: { status: 'closed' } });
      assert.equal(closed.status, 200);
      assert.equal(closed.data.poll.effectiveStatus, 'closed');
      publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.data.poll.effectiveStatus, 'closed');
      const closedVote = await p1.request('/api/ballots', { method: 'POST', body: { pollId: singlePollId, candidateIds: [singleCandidateA.id] } });
      assert.equal(closedVote.status, 409);
      assert.equal(closedVote.data.code, 'POLL_NOT_OPEN');

      const draft = await admin.request('/api/admin/polls', {
        method: 'POST',
        body: {
          title: '草稿投票 · 未公开的听审计划', subtitle: '不应向访客泄露候选信息', description: '机密说明', notice: '机密公告',
          rule: 'ranked', status: 'draft',
          startAt: new Date(Date.now() - 3600000).toISOString(), endAt: new Date(Date.now() + 86400000).toISOString(),
        },
      });
      assert.equal(draft.status, 201);
      const awardsWithDraft = await anon.request('/api/public/awards');
      assert.equal(awardsWithDraft.data.awards.some((award) => award.id === draft.data.poll.id), false);
      await admin.request(`/api/admin/polls/${draft.data.poll.id}/feature`, { method: 'POST', body: {} });
      publicPoll = await anon.request('/api/public/poll');
      assert.equal(publicPoll.data.poll.effectiveStatus, 'draft');
      assert.equal(publicPoll.data.candidates.length, 0);
      assert.equal(publicPoll.data.poll.description, '');
      assert.equal(publicPoll.data.poll.notice, '');
      const draftVote = await p1.request('/api/ballots', { method: 'POST', body: { pollId: draft.data.poll.id, candidateIds: [1] } });
      assert.equal(draftVote.status, 409);

      const deleted = await admin.request(`/api/admin/polls/${draft.data.poll.id}`, { method: 'DELETE', body: {} });
      assert.equal(deleted.status, 200);
      publicPoll = await anon.request('/api/public/poll');
      assert.notEqual(publicPoll.data.poll, null);
    });

    await t.test('CSV 导出、脱敏选票明细与分页', async () => {
      const ballots = await admin.request(`/api/admin/polls/${seededPollId}/ballots?limit=1&offset=0`);
      assert.equal(ballots.status, 200);
      assert.equal(ballots.data.total, 2);
      assert.equal(ballots.data.ballots.length, 1);
      assert.equal(ballots.data.ballots[0].items.length, 3);
      const accounts = JSON.stringify(ballots.data.ballots);
      assert.equal(accounts.includes('listener.one@example.com'), false);
      assert.equal(accounts.includes('13800138001'), false);
      assert.match(accounts, /\*\*\*/);

      const rankingCsv = await admin.request(`/api/admin/polls/${seededPollId}/export?type=ranking`, { raw: true });
      assert.equal(rankingCsv.status, 200);
      assert.match(rankingCsv.headers.get('content-disposition'), /attachment; filename=/);
      const rawCsvResponse = await fetch(`${baseUrl}/api/admin/polls/${seededPollId}/export?type=ranking`, { headers: { Cookie: admin.cookie } });
      const rawCsvBytes = new Uint8Array(await rawCsvResponse.arrayBuffer());
      assert.deepEqual(Array.from(rawCsvBytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
      const rankingLines = rankingCsv.text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
      assert.match(rankingLines[0], /排名,专辑,音乐人/);
      assert.match(rankingLines[1], /^1,夜航西飞,野渡,2026-03-14/);
      assert.match(rankingLines[1], /,8,1,2,2$/);

      const ballotCsv = await admin.request(`/api/admin/polls/${seededPollId}/export?type=ballots`, { raw: true });
      assert.equal(ballotCsv.status, 200);
      assert.match(ballotCsv.text, /选票编号,听审昵称,认证账号,第一选择,第二选择,第三选择/);
      assert.match(ballotCsv.text, /一号听审/);
      assert.match(ballotCsv.text, /二号听审/);
      assert.equal(ballotCsv.text.includes('listener.one@example.com'), false);
      assert.match(ballotCsv.text, /\*\*\*@example\.com/);
      assert.match(ballotCsv.text, /138\*\*\*\*8001/);

      const participantExport = await p1.request(`/api/admin/polls/${seededPollId}/export?type=ballots`);
      assert.equal(participantExport.status, 403);
    });

    await t.test('改密码、验证码登录、退出与跨站请求防护', async () => {
      const weakChange = await p1.request('/api/auth/password', { method: 'POST', body: { currentPassword: 'RockVote2026!', newPassword: 'short' } });
      assert.equal(weakChange.status, 400);
      const changed = await p1.request('/api/auth/password', { method: 'POST', body: { currentPassword: 'RockVote2026!', newPassword: 'NewRock2026!ok' } });
      assert.equal(changed.status, 200);

      const logout = await p1.request('/api/auth/logout', { method: 'POST', body: {} });
      assert.equal(logout.status, 200);
      const meAfter = await p1.request('/api/auth/me');
      assert.equal(meAfter.data.user, null);
      const oldPassword = await anon.request('/api/auth/login', { method: 'POST', body: { channel: 'email', target: 'listener.one@example.com', password: 'RockVote2026!' } });
      assert.equal(oldPassword.status, 401);
      const newPassword = await anon.request('/api/auth/login', { method: 'POST', body: { channel: 'email', target: 'listener.one@example.com', password: 'NewRock2026!ok' } });
      assert.equal(newPassword.status, 200);

      const codeLoginSend = await sendCode(p3, 'email', 'listener.three@example.com', 'login');
      assert.equal(codeLoginSend.status, 200);
      const codeLogin = await anon.request('/api/auth/login', { method: 'POST', body: { channel: 'email', target: 'listener.three@example.com', code: codeLoginSend.data.devCode } });
      assert.equal(codeLogin.status, 200);
      assert.equal(codeLogin.data.user.nickname, '三号听审');
      const reusedCode = await anon.request('/api/auth/login', { method: 'POST', body: { channel: 'email', target: 'listener.three@example.com', code: codeLoginSend.data.devCode } });
      assert.equal(reusedCode.status, 400);

      const forgedOrigin = await anon.request('/api/auth/login', {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
        body: { channel: 'email', target: 'listener.one@example.com', password: 'NewRock2026!ok' },
      });
      assert.equal(forgedOrigin.status, 403);
      const wrongType = await anon.request('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ channel: 'email', target: 'x@example.com', password: 'x' }),
      });
      assert.equal(wrongType.status, 415);
      const unknownApi = await anon.request('/api/does-not-exist');
      assert.equal(unknownApi.status, 404);
      const traversal = await fetch(`${baseUrl}/..%2f..%2fsrc%2fapp.js`);
      assert.equal(traversal.status, 404);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    app.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* Windows 下偶尔有 WAL 句柄延迟，可忽略 */ }
  }
});
