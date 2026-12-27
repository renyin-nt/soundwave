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
    async request(urlPath, { method = 'GET', body } = {}) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const response = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const setCookie of response.headers.getSetCookie?.() || []) {
        const first = setCookie.split(';')[0];
        if (first.startsWith('sw_session=')) cookie = first;
      }
      const text = await response.text();
      let data = null;
      try { data = JSON.parse(text); } catch { data = text; }
      return { status: response.status, data };
    },
  };
}

test('听众投稿与创作者审核：待审核、通过入列、拒绝、投票后仍可增删候选', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soundwave-submissions-'));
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
  const anon = makeClient(baseUrl);
  const admin = makeClient(baseUrl);
  const listener = makeClient(baseUrl);
  try {
    await t.test('注册听众并准备管理员会话', async () => {
      await admin.request('/api/auth/login', {
        method: 'POST',
        body: { channel: 'email', target: 'creator@soundwave.local', password: 'Soundwave2026!' },
      });
      const code = await anon.request('/api/auth/send-code', {
        method: 'POST',
        body: { channel: 'email', target: 'submitter@example.com', purpose: 'register' },
      });
      const registered = await listener.request('/api/auth/register', {
        method: 'POST',
        body: {
          channel: 'email',
          target: 'submitter@example.com',
          nickname: '投稿听审',
          password: 'Submitter2026!',
          code: code.data.devCode,
          agree: true,
        },
      });
      assert.equal(registered.status, 201);
      assert.equal(registered.data.user.role, 'participant');
    });

    let pollId;
    let approvedCandidateId;
    let firstSubmissionId;
    let secondSubmissionId;

    await t.test('未登录不能投稿，登录听众可以提交待审核专辑', async () => {
      const publicPoll = await anon.request('/api/public/poll');
      pollId = publicPoll.data.poll.id;
      assert.equal(publicPoll.data.candidates.length, 8);
      const denied = await anon.request('/api/submissions', {
        method: 'POST',
        body: { pollId, title: '未登录投稿', artist: '访客' },
      });
      assert.equal(denied.status, 401);
      const mineDenied = await anon.request('/api/submissions/mine');
      assert.equal(mineDenied.status, 401);

      const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(180),
      ]);
      const longDescription = '这是一张由听众提交、等待创作者审核的测试专辑。'.repeat(100);
      assert.ok(longDescription.length > 800 && longDescription.length <= 3000);
      const submitted = await listener.request('/api/submissions', {
        method: 'POST',
        body: {
          pollId,
          title: '投稿测试专辑',
          artist: '投稿乐队',
          releaseDate: '2026-06-01',
          genreTags: ['自赏', '噪音摇滚'],
          description: longDescription,
          listenUrl: 'https://example.com/submission-album',
          coverDataUrl: `data:image/png;base64,${png.toString('base64')}`,
        },
      });
      assert.equal(submitted.status, 201);
      assert.equal(submitted.data.submission.status, 'pending');
      assert.equal(submitted.data.submission.pollId, pollId);
      assert.equal(submitted.data.submission.title, '投稿测试专辑');
      assert.equal(submitted.data.submission.description, longDescription);
      assert.match(submitted.data.submission.coverUrl, /^\/uploads\/[a-f0-9]+\.png$/);
      firstSubmissionId = submitted.data.submission.id;

      const stillEight = await anon.request('/api/public/poll');
      assert.equal(stillEight.data.candidates.length, 8, '待审核投稿不能提前出现在公开候选里');
      const mine = await listener.request('/api/submissions/mine');
      assert.equal(mine.status, 200);
      assert.equal(mine.data.submissions.length, 1);
      assert.equal(mine.data.submissions[0].status, 'pending');

      const duplicate = await listener.request('/api/submissions', {
        method: 'POST',
        body: { pollId, title: '投稿测试专辑', artist: '投稿乐队' },
      });
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.data.code, 'SUBMISSION_EXISTS');
    });

    await t.test('审核队列仅创作者可见，并包含投稿人与分奖信息', async () => {
      const guest = await anon.request('/api/admin/submissions');
      assert.equal(guest.status, 401);
      const participant = await listener.request('/api/admin/submissions');
      assert.equal(participant.status, 403);
      const guestSearch = await anon.request('/api/submissions/album-search?q=test');
      assert.equal(guestSearch.status, 401);
      const creatorSearch = await admin.request('/api/submissions/album-search?q=test');
      assert.equal(creatorSearch.status, 403);
      const creatorCannotSubmit = await admin.request('/api/submissions', {
        method: 'POST',
        body: { pollId, title: '创作者不该投稿', artist: '创作者' },
      });
      assert.equal(creatorCannotSubmit.status, 403);

      const queue = await admin.request('/api/admin/submissions');
      assert.equal(queue.status, 200);
      assert.equal(queue.data.submissions.length, 1);
      assert.equal(queue.data.counts.pending, 1);
      const item = queue.data.submissions[0];
      assert.equal(item.status, 'pending');
      assert.equal(item.pollTitle, '2026 中国摇滚年度专辑 · 大众听审');
      assert.equal(item.submitter.nickname, '投稿听审');
      assert.equal(item.submitter.accountMasked.includes('submitter@example.com'), false);
      assert.match(item.submitter.accountMasked, /\*/);
    });

    await t.test('通过后才加入候选列表；投票后仍可新增候选', async () => {
      const approved = await admin.request(`/api/admin/submissions/${firstSubmissionId}/approve`, {
        method: 'POST',
        body: {},
      });
      assert.equal(approved.status, 200);
      assert.equal(approved.data.submission.status, 'approved');
      assert.equal(approved.data.candidate.title, '投稿测试专辑');
      assert.equal(approved.data.candidate.artist, '投稿乐队');
      approvedCandidateId = approved.data.candidate.id;
      assert.equal(approved.data.submission.candidateId, approvedCandidateId);

      const publicAfter = await anon.request('/api/public/poll');
      assert.equal(publicAfter.data.candidates.length, 9);
      const approvedCandidate = publicAfter.data.candidates.find((candidate) => candidate.id === approvedCandidateId);
      assert.equal(approvedCandidate.title, '投稿测试专辑');
      assert.equal(approvedCandidate.coverUrl, approved.data.submission.coverUrl);
      const mine = await listener.request('/api/submissions/mine');
      assert.equal(mine.data.submissions[0].status, 'approved');
      assert.equal(mine.data.submissions[0].candidateId, approvedCandidateId);

      const second = await listener.request('/api/submissions', {
        method: 'POST',
        body: { pollId, title: '第二张投稿', artist: '另一位音乐人', description: '待审核后再投票。' },
      });
      assert.equal(second.status, 201);
      secondSubmissionId = second.data.submission.id;

      const voted = await listener.request('/api/ballots', {
        method: 'POST',
        body: { pollId, candidateIds: [approvedCandidateId] },
      });
      assert.equal(voted.status, 200);

      const submissionAfterVote = await listener.request('/api/submissions', {
        method: 'POST',
        body: { pollId, title: '投票后的新投稿', artist: '可入列乐队' },
      });
      assert.equal(submissionAfterVote.status, 201);
      const afterVoteApproved = await admin.request(`/api/admin/submissions/${submissionAfterVote.data.submission.id}/approve`, {
        method: 'POST',
        body: {},
      });
      assert.equal(afterVoteApproved.status, 200);
      assert.equal(afterVoteApproved.data.candidate.title, '投票后的新投稿');
      const afterVoteCandidateId = afterVoteApproved.data.candidate.id;
      const afterSecondApproval = await anon.request('/api/public/poll');
      assert.equal(afterSecondApproval.data.candidates.length, 10);
      assert.equal(afterSecondApproval.data.stats.ballots, 1);

      const directAdd = await admin.request(`/api/admin/polls/${pollId}/candidates`, {
        method: 'POST',
        body: { title: '创作者后补', artist: '测试乐队' },
      });
      assert.equal(directAdd.status, 201);
      const directDelete = await admin.request(`/api/admin/candidates/${directAdd.data.candidate.id}`, {
        method: 'DELETE',
        body: {},
      });
      assert.equal(directDelete.status, 200);

      const voteAgain = await listener.request('/api/ballots', {
        method: 'POST',
        body: { pollId, candidateIds: [afterVoteCandidateId, approvedCandidateId] },
      });
      assert.equal(voteAgain.status, 200);
      assert.deepEqual(voteAgain.data.ballot.candidateIds, [afterVoteCandidateId, approvedCandidateId]);

      const deleteVoted = await admin.request(`/api/admin/candidates/${afterVoteCandidateId}`, {
        method: 'DELETE',
        body: {},
      });
      assert.equal(deleteVoted.status, 200);
      const afterRecalc = await listener.request('/api/public/poll');
      assert.equal(afterRecalc.data.candidates.length, 9);
      assert.equal(afterRecalc.data.candidates.find((candidate) => candidate.id === approvedCandidateId).score, 5);
      assert.deepEqual(afterRecalc.data.myBallot.candidateIds, [approvedCandidateId]);
      assert.equal(afterRecalc.data.myBallot.items[0].points, 5);
      assert.equal(afterRecalc.data.stats.ballots, 1);

      const deleteLastChoice = await admin.request(`/api/admin/candidates/${approvedCandidateId}`, {
        method: 'DELETE',
        body: {},
      });
      assert.equal(deleteLastChoice.status, 200);
      const afterEmptyBallot = await anon.request('/api/public/poll');
      assert.equal(afterEmptyBallot.data.candidates.length, 8);
      assert.equal(afterEmptyBallot.data.stats.ballots, 0);
    });

    await t.test('不通过保留状态，不进入候选；审核统计可查', async () => {
      const rejected = await admin.request(`/api/admin/submissions/${secondSubmissionId}/reject`, {
        method: 'POST',
        body: {},
      });
      assert.equal(rejected.status, 200);
      assert.equal(rejected.data.submission.status, 'rejected');
      const again = await admin.request(`/api/admin/submissions/${secondSubmissionId}/approve`, {
        method: 'POST',
        body: {},
      });
      assert.equal(again.status, 409);
      assert.equal(again.data.code, 'SUBMISSION_ALREADY_REVIEWED');
      const mine = await listener.request('/api/submissions/mine');
      assert.equal(mine.data.submissions.find((item) => item.id === secondSubmissionId).status, 'rejected');
      const publicAfter = await anon.request('/api/public/poll');
      assert.equal(publicAfter.data.candidates.length, 8);
      const queue = await admin.request('/api/admin/submissions');
      assert.equal(queue.data.counts.pending, 0);
      assert.equal(queue.data.counts.approved, 2);
      assert.equal(queue.data.counts.rejected, 1);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    app.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* 忽略临时目录清理错误 */ }
  }
});
