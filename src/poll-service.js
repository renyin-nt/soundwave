import { maskIdentifier } from './security.js';

export const SCORING = {
  single: [{ rank: 1, points: 1 }],
  ranked: [
    { rank: 1, points: 5 },
    { rank: 2, points: 3 },
    { rank: 3, points: 1 },
  ],
};

export function maxChoicesForRule(rule) {
  return rule === 'single' ? 1 : 3;
}

export function scoringForRule(rule) {
  return SCORING[rule] || SCORING.ranked;
}

export function effectiveStatus(poll, now = Date.now()) {
  if (!poll) return 'closed';
  if (poll.status === 'draft') return 'draft';
  if (poll.status === 'closed') return 'closed';
  const start = Date.parse(poll.start_at);
  const end = Date.parse(poll.end_at);
  if (Number.isFinite(start) && now < start) return 'scheduled';
  if (Number.isFinite(end) && now > end) return 'ended';
  return 'open';
}

function parseTags(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function candidateCoverUrl(candidate) {
  if (candidate.cover_url) return candidate.cover_url;
  const version = Date.parse(candidate.updated_at) || 0;
  return `/api/covers/candidate-${candidate.id}.svg?t=${version}`;
}

/** 首页封面：从所有已发布分奖的候选专辑里随机挑一张。 */
export function getRandomShowcaseCandidate(db) {
  const row = db.prepare(`
    SELECT c.*, p.title AS poll_title
    FROM candidates c
    JOIN polls p ON p.id = c.poll_id
    WHERE p.status <> 'draft'
    ORDER BY RANDOM()
    LIMIT 1
  `).get();
  if (!row) return null;
  return {
    ...serializeCandidate(row),
    awardId: Number(row.poll_id),
    awardTitle: row.poll_title,
  };
}

export function serializeCandidate(candidate) {
  return {
    id: Number(candidate.id),
    pollId: Number(candidate.poll_id),
    artist: candidate.artist,
    title: candidate.title,
    releaseDate: candidate.release_date || null,
    genreTags: parseTags(candidate.genre_tags),
    description: candidate.description || '',
    listenUrl: candidate.listen_url || null,
    coverUrl: candidateCoverUrl(candidate),
    accent: candidate.accent,
    coverVariant: Number(candidate.cover_variant) || 0,
    sortOrder: Number(candidate.sort_order) || 0,
    isCustomCover: Boolean(candidate.cover_url),
    createdAt: candidate.created_at,
    updatedAt: candidate.updated_at,
  };
}

export function serializePollAdmin(poll, now = Date.now()) {
  const candidateCount = poll.candidate_count ?? poll.candidateCount;
  const ballotCount = poll.ballot_count ?? poll.ballotCount;
  return {
    id: Number(poll.id),
    title: poll.title,
    subtitle: poll.subtitle || '',
    description: poll.description || '',
    notice: poll.notice || '',
    rule: poll.rule,
    maxChoices: maxChoicesForRule(poll.rule),
    status: poll.status,
    effectiveStatus: effectiveStatus(poll, now),
    startAt: poll.start_at,
    endAt: poll.end_at,
    isFeatured: Boolean(poll.is_featured),
    candidateCount: candidateCount === undefined ? null : Number(candidateCount),
    ballotCount: ballotCount === undefined ? null : Number(ballotCount),
    createdAt: poll.created_at,
    updatedAt: poll.updated_at,
  };
}

export function getPollRow(db, pollId) {
  return db.prepare('SELECT * FROM polls WHERE id = ?').get(Number(pollId));
}

export function getPollSummary(db, pollOrId, now = Date.now()) {
  const id = typeof pollOrId === 'object' ? pollOrId.id : pollOrId;
  const row = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM candidates c WHERE c.poll_id = p.id) AS candidate_count,
      (SELECT COUNT(*) FROM ballots b WHERE b.poll_id = p.id) AS ballot_count
    FROM polls p WHERE p.id = ?
  `).get(Number(id));
  return row ? serializePollAdmin(row, now) : null;
}

export function listPolls(db, now = Date.now()) {
  const rows = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM candidates c WHERE c.poll_id = p.id) AS candidate_count,
      (SELECT COUNT(*) FROM ballots b WHERE b.poll_id = p.id) AS ballot_count
    FROM polls p
    ORDER BY p.is_featured DESC, p.created_at DESC, p.id DESC
  `).all();
  return rows.map((row) => serializePollAdmin(row, now));
}

/**
 * 对外公开的分奖列表：草稿不出现；同一个项目下的每个分奖都是独立的一场投票。
 * 返回的字段与管理端列表同形，便于目录页显示候选数、选票数和状态。
 */
export function listPublicAwards(db, now = Date.now()) {
  const rows = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM candidates c WHERE c.poll_id = p.id) AS candidate_count,
      (SELECT COUNT(*) FROM ballots b WHERE b.poll_id = p.id) AS ballot_count
    FROM polls p
    WHERE p.status <> 'draft'
    ORDER BY p.is_featured DESC, p.created_at ASC, p.id ASC
  `).all();
  return rows.map((row) => serializePollAdmin(row, now));
}

/** 项目级文案存在 app_meta 中，首次未设置时回落到环境变量默认值。 */
export function getAwardContent(db, config) {
  const rows = db.prepare("SELECT key, value FROM app_meta WHERE key IN ('award_title', 'award_tagline', 'award_description', 'award_keywords')").all();
  const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const title = stored.award_title || config.awardTitle;
  const defaultKeywords = ['声浪 SOUNDWAVE', title, 'NINJATIGER', 'Ninjatiger', 'renyin', '壬寅']
    .filter((value, index, list) => value && list.indexOf(value) === index)
    .join(',');
  return {
    title,
    tagline: stored.award_tagline !== undefined ? stored.award_tagline : config.awardTagline,
    description: stored.award_description !== undefined ? stored.award_description : config.awardDescription,
    keywords: stored.award_keywords !== undefined ? stored.award_keywords : defaultKeywords,
  };
}

export function setAwardContent(db, content) {
  const stmt = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  stmt.run('award_title', content.title);
  stmt.run('award_tagline', content.tagline);
  stmt.run('award_description', content.description);
  stmt.run('award_keywords', content.keywords);
}

function shanghaiDayStartIso(now) {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
  return new Date(`${day}T00:00:00+08:00`).toISOString();
}

export function countParticipants(db) {
  return Number(db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'participant'").get().count);
}

export function getResults(db, poll, now = Date.now()) {
  const scoring = scoringForRule(poll.rule);
  const totalBallots = Number(db.prepare('SELECT COUNT(*) AS count FROM ballots WHERE poll_id = ?').get(poll.id).count);
  const todayBallotCount = Number(
    db.prepare('SELECT COUNT(*) AS count FROM ballots WHERE poll_id = ? AND created_at >= ?').get(poll.id, shanghaiDayStartIso(now)).count,
  );
  const rows = db.prepare('SELECT * FROM candidates WHERE poll_id = ? ORDER BY sort_order ASC, id ASC').all(poll.id);
  const aggregateRows = db.prepare(`
    SELECT bi.candidate_id AS candidate_id,
      COUNT(*) AS votes,
      COALESCE(SUM(bi.points), 0) AS score,
      COALESCE(SUM(CASE WHEN bi.rank = 1 THEN 1 ELSE 0 END), 0) AS rank1,
      COALESCE(SUM(CASE WHEN bi.rank = 2 THEN 1 ELSE 0 END), 0) AS rank2,
      COALESCE(SUM(CASE WHEN bi.rank = 3 THEN 1 ELSE 0 END), 0) AS rank3
    FROM ballot_items bi
    JOIN ballots b ON b.id = bi.ballot_id
    WHERE b.poll_id = ?
    GROUP BY bi.candidate_id
  `).all(poll.id);
  const aggregate = new Map(aggregateRows.map((row) => [Number(row.candidate_id), row]));
  let lastVoteAt = null;
  const lastBallotRow = db.prepare('SELECT MAX(updated_at) AS last_at FROM ballots WHERE poll_id = ?').get(poll.id);
  if (lastBallotRow?.last_at) lastVoteAt = lastBallotRow.last_at;

  const candidates = rows.map((row) => {
    const base = serializeCandidate(row);
    const stats = aggregate.get(Number(row.id));
    const firstChoiceVotes = stats ? Number(stats.rank1) : 0;
    const positionVotes = scoring.map((entry) => (stats ? Number(stats[`rank${entry.rank}`]) || 0 : 0));
    const top3Votes = positionVotes.reduce((sum, value) => sum + value, 0);
    return {
      ...base,
      votes: stats ? Number(stats.votes) : 0,
      score: stats ? Number(stats.score) : 0,
      firstChoiceVotes,
      top3Votes,
      positionVotes,
    };
  });

  candidates.sort((a, b) => (
    b.score - a.score
    || b.firstChoiceVotes - a.firstChoiceVotes
    || b.top3Votes - a.top3Votes
    || a.sortOrder - b.sortOrder
    || a.id - b.id
  ));
  const totalPoints = candidates.reduce((sum, candidate) => sum + candidate.score, 0);
  const maxScore = Math.max(1, ...candidates.map((candidate) => candidate.score));
  candidates.forEach((candidate, index) => {
    candidate.rank = index + 1;
    candidate.pointShare = totalPoints > 0 ? candidate.score / totalPoints : 0;
    candidate.ballotRate = totalBallots > 0 ? candidate.votes / totalBallots : 0;
    candidate.firstChoiceRate = totalBallots > 0 ? candidate.firstChoiceVotes / totalBallots : 0;
    candidate.relativeScore = candidate.score / maxScore;
  });

  let updatedAt = poll.updated_at || null;
  for (const candidate of candidates) {
    if (!updatedAt || candidate.updatedAt > updatedAt) updatedAt = candidate.updatedAt;
  }
  if (lastVoteAt && (!updatedAt || lastVoteAt > updatedAt)) updatedAt = lastVoteAt;

  return {
    candidates,
    scoring,
    totalBallots,
    totalPoints,
    todayBallotCount,
    participantCount: countParticipants(db),
    updatedAt,
  };
}

export function getBallot(db, pollId, userId) {
  const ballot = db.prepare('SELECT * FROM ballots WHERE poll_id = ? AND user_id = ?').get(pollId, userId);
  if (!ballot) return null;
  const items = db.prepare('SELECT candidate_id, rank, points FROM ballot_items WHERE ballot_id = ? ORDER BY rank ASC').all(ballot.id);
  return {
    id: Number(ballot.id),
    pollId: Number(ballot.poll_id),
    candidateIds: items.map((item) => Number(item.candidate_id)),
    items: items.map((item) => ({ candidateId: Number(item.candidate_id), rank: Number(item.rank), points: Number(item.points) })),
    createdAt: ballot.created_at,
    updatedAt: ballot.updated_at,
  };
}

export function getPublicPoll(db, user, now = Date.now(), pollId = null) {
  let poll;
  if (pollId !== null && pollId !== undefined) {
    poll = db.prepare('SELECT * FROM polls WHERE id = ?').get(Number(pollId));
  } else {
    poll = db.prepare('SELECT * FROM polls WHERE is_featured = 1 ORDER BY id DESC LIMIT 1').get();
    if (!poll) poll = db.prepare('SELECT * FROM polls ORDER BY id DESC LIMIT 1').get();
  }
  const serverNow = new Date(now).toISOString();

  if (!poll) {
    return {
      serverNow,
      poll: null,
      candidates: [],
      scoring: SCORING.ranked,
      stats: { ballots: 0, participants: countParticipants(db), candidates: 0, totalPoints: 0, updatedAt: null },
      myBallot: null,
    };
  }

  const status = effectiveStatus(poll, now);
  const basePoll = {
    id: Number(poll.id),
    title: poll.title,
    subtitle: poll.subtitle || '',
    description: poll.description || '',
    notice: poll.notice || '',
    rule: poll.rule,
    maxChoices: maxChoicesForRule(poll.rule),
    rawStatus: poll.status,
    effectiveStatus: status,
    startAt: poll.start_at,
    endAt: poll.end_at,
    isFeatured: Boolean(poll.is_featured),
    createdAt: poll.created_at,
    updatedAt: poll.updated_at,
  };

  if (status === 'draft') {
    return {
      serverNow,
      poll: { ...basePoll, subtitle: '这一场听审正在筹备中。', description: '', notice: '' },
      candidates: [],
      scoring: scoringForRule(poll.rule),
      stats: { ballots: 0, participants: countParticipants(db), candidates: 0, totalPoints: 0, updatedAt: poll.updated_at },
      myBallot: null,
    };
  }

  const results = getResults(db, poll, now);
  let myBallot = null;
  if (user && user.role === 'participant') myBallot = getBallot(db, poll.id, user.id);

  return {
    serverNow,
    poll: basePoll,
    candidates: results.candidates,
    scoring: results.scoring,
    stats: {
      ballots: results.totalBallots,
      participants: results.participantCount,
      candidates: results.candidates.length,
      totalPoints: results.totalPoints,
      updatedAt: results.updatedAt,
    },
    myBallot,
  };
}

export function getAdminBallots(db, pollId, { limit = 20, offset = 0 } = {}) {
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
  const total = Number(db.prepare('SELECT COUNT(*) AS count FROM ballots WHERE poll_id = ?').get(pollId).count);
  const rows = db.prepare(`
    SELECT b.id, b.poll_id, b.created_at, b.updated_at, u.nickname, u.email, u.phone
    FROM ballots b JOIN users u ON u.id = b.user_id
    WHERE b.poll_id = ?
    ORDER BY b.updated_at DESC, b.id DESC
    LIMIT ? OFFSET ?
  `).all(pollId, safeLimit, safeOffset);
  const itemStmt = db.prepare(`
    SELECT bi.rank, bi.points, c.title, c.artist, c.id AS candidate_id
    FROM ballot_items bi JOIN candidates c ON c.id = bi.candidate_id
    WHERE bi.ballot_id = ? ORDER BY bi.rank ASC
  `);
  const ballots = rows.map((row) => {
    const items = itemStmt.all(row.id).map((item) => ({
      rank: Number(item.rank),
      points: Number(item.points),
      candidateId: Number(item.candidate_id),
      artist: item.artist,
      title: item.title,
    }));
    const channel = row.email ? 'email' : 'phone';
    const target = row.email || row.phone;
    return {
      id: Number(row.id),
      nickname: row.nickname,
      channel,
      accountMasked: maskIdentifier(channel, target),
      items,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
  return { total, limit: safeLimit, offset: safeOffset, ballots };
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function csvLine(values) {
  return values.map(csvCell).join(',');
}

function formatShanghai(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

export function buildRankingCsv(poll, results) {
  const lines = [
    csvLine(['排名', '专辑', '音乐人', '发行日期', '风格', '声量分', '首选票', '前三票', '得票数']),
  ];
  for (const candidate of results.candidates) {
    lines.push(csvLine([
      candidate.rank,
      candidate.title,
      candidate.artist,
      candidate.releaseDate || '',
      candidate.genreTags.join(' / '),
      candidate.score,
      candidate.firstChoiceVotes,
      candidate.top3Votes,
      candidate.votes,
    ]));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function buildBallotsCsv(poll, ballots) {
  const maxChoices = maxChoicesForRule(poll.rule);
  const header = ['选票编号', '听审昵称', '认证账号'];
  if (maxChoices >= 1) header.push('第一选择');
  if (maxChoices >= 2) header.push('第二选择');
  if (maxChoices >= 3) header.push('第三选择');
  header.push('提交时间', '更新时间');
  const lines = [csvLine(header)];
  for (const ballot of ballots) {
    const row = [ballot.id, ballot.nickname, ballot.accountMasked];
    for (let rank = 1; rank <= maxChoices; rank += 1) {
      const item = ballot.items.find((entry) => entry.rank === rank);
      row.push(item ? `${item.artist}《${item.title}》` : '');
    }
    row.push(formatShanghai(ballot.createdAt), formatShanghai(ballot.updatedAt));
    lines.push(csvLine(row));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
