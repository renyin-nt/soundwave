import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './security.js';

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL DEFAULT 'participant' CHECK (role IN ('participant', 'creator')),
    nickname TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    email_verified_at TEXT,
    phone_verified_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ip_hash TEXT,
    user_agent TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS verification_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL CHECK (channel IN ('email', 'phone')),
    target TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login')),
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    ip_hash TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_codes_lookup ON verification_codes(channel, target, purpose, created_at);

  CREATE TABLE IF NOT EXISTS polls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    notice TEXT NOT NULL DEFAULT '',
    rule TEXT NOT NULL DEFAULT 'ranked' CHECK (rule IN ('single', 'ranked')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    artist TEXT NOT NULL,
    title TEXT NOT NULL,
    release_date TEXT,
    genre_tags TEXT NOT NULL DEFAULT '[]',
    description TEXT NOT NULL DEFAULT '',
    listen_url TEXT,
    cover_url TEXT,
    accent TEXT NOT NULL DEFAULT 'signal',
    cover_variant INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_candidates_poll ON candidates(poll_id, sort_order);

  CREATE TABLE IF NOT EXISTS album_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    artist TEXT NOT NULL,
    title TEXT NOT NULL,
    release_date TEXT,
    genre_tags TEXT NOT NULL DEFAULT '[]',
    description TEXT NOT NULL DEFAULT '',
    listen_url TEXT,
    cover_url TEXT,
    accent TEXT NOT NULL DEFAULT 'signal',
    cover_variant INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    candidate_id INTEGER REFERENCES candidates(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_submissions_status ON album_submissions(status, created_at);
  CREATE INDEX IF NOT EXISTS idx_submissions_user ON album_submissions(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_submissions_poll ON album_submissions(poll_id, status);

  CREATE TABLE IF NOT EXISTS ballots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    ip_hash TEXT,
    user_agent_hash TEXT,
    UNIQUE (poll_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_ballots_poll ON ballots(poll_id, created_at);

  CREATE TABLE IF NOT EXISTS ballot_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ballot_id INTEGER NOT NULL REFERENCES ballots(id) ON DELETE CASCADE,
    candidate_id INTEGER NOT NULL REFERENCES candidates(id) ON DELETE RESTRICT,
    rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 5),
    points INTEGER NOT NULL CHECK (points > 0),
    UNIQUE (ballot_id, candidate_id),
    UNIQUE (ballot_id, rank)
  );
  CREATE INDEX IF NOT EXISTS idx_ballot_items_candidate ON ballot_items(candidate_id);
  CREATE INDEX IF NOT EXISTS idx_ballot_items_ballot ON ballot_items(ballot_id);
`;

const DEMO_POLL = {
  title: '2026 中国摇滚年度专辑 · 大众听审',
  subtitle: '把年度唱片，交给每一双耳朵。',
  description: '2026 年，失真、合成器、方言与长夜，仍在为中国摇滚打开新的出口。我们邀请每一位真实听众，从本年公开发行的华语摇滚专辑中，选出你心中的年度前三。你的选择，将与所有听审一起，组成一份属于大众的年度唱片档案。',
  notice: '演示说明：当前候选为示例内容，并非真实发行信息。创作者可登录工作台，将候选与设置替换为正式投票内容。',
  rule: 'ranked',
  status: 'open',
  start_at: '2026-11-30T16:00:00.000Z',
  end_at: '2027-01-15T15:59:59.000Z',
};

const DEMO_ALBUMS = [
  {
    artist: '野渡',
    title: '夜航西飞',
    release_date: '2026-03-14',
    genre_tags: ['另类摇滚', '后摇'],
    description: '在失真吉他与长夜之间，写下城市边缘的迁徙笔记。',
    accent: 'cobalt',
  },
  {
    artist: '白噪诗',
    title: '塑料花园',
    release_date: '2026-05-09',
    genre_tags: ['独立摇滚', '朋克'],
    description: '三分钟一记的重击，把消费时代的假花全部砸碎。',
    accent: 'acid',
  },
  {
    artist: '北纬四十',
    title: '燧石',
    release_date: '2026-02-21',
    genre_tags: ['车库摇滚', '布鲁斯摇滚'],
    description: '粗粝的布鲁斯吉他，像冬夜里擦亮的第一簇火。',
    accent: 'ochre',
  },
  {
    artist: '雾港电台',
    title: '低空飞行',
    release_date: '2026-07-18',
    genre_tags: ['自赏', '梦幻流行'],
    description: '层层吉他噪音墙里，藏着最柔软的城市失眠曲。',
    accent: 'teal',
  },
  {
    artist: '铁皮月亮',
    title: '生锈的迪斯科',
    release_date: '2026-09-05',
    genre_tags: ['后朋克', '舞曲摇滚'],
    description: '机械贝斯与冷峻中文念白，为旧工业区按下重播键。',
    accent: 'rose',
  },
  {
    artist: '小满与候鸟',
    title: '出走记',
    release_date: '2026-04-11',
    genre_tags: ['民谣摇滚', '公路摇滚'],
    description: '手风琴、木吉他与公路电影般的鼓点，一路向西。',
    accent: 'mono',
  },
  {
    artist: '灰蓝',
    title: '静默广播',
    release_date: '2026-08-22',
    genre_tags: ['数学摇滚', '器乐摇滚'],
    description: '不断变拍的吉他对位，像一段被干扰的深夜电台。',
    accent: 'signal',
  },
  {
    artist: '南回归线',
    title: '潮汐手册',
    release_date: '2026-10-30',
    genre_tags: ['噪音摇滚', '艺术摇滚'],
    description: '从潮间带采样出发，一场关于涨落与告别的声音仪式。',
    accent: 'violet',
  },
];

export function createDatabase(config) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const db = new DatabaseSync(config.dbPath);
  db.exec(SCHEMA);
  seedDatabase(db, config);
  return db;
}

function seedDatabase(db, config) {
  const now = new Date().toISOString();
  let creator = db.prepare("SELECT * FROM users WHERE role = 'creator' ORDER BY id ASC LIMIT 1").get();
  let adminJustCreated = false;

  if (!creator) {
    const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(config.adminEmail);
    if (existing) {
      db.prepare("UPDATE users SET role = 'creator', updated_at = ? WHERE id = ?").run(now, existing.id);
      creator = db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
    } else {
      const result = db.prepare(`
        INSERT INTO users (role, nickname, email, phone, password_hash, email_verified_at, phone_verified_at, created_at, updated_at)
        VALUES ('creator', ?, ?, NULL, ?, ?, NULL, ?, ?)
      `).run(
        config.adminNickname,
        config.adminEmail,
        hashPassword(config.adminPassword),
        now,
        now,
        now,
      );
      creator = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
      adminJustCreated = true;
    }
  }

  const demoSeeded = db.prepare("SELECT value FROM app_meta WHERE key = 'demo_seeded'").get();
  const pollCount = db.prepare('SELECT COUNT(*) AS count FROM polls').get().count;

  if (config.seedDemo && !demoSeeded && pollCount === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const pollResult = db.prepare(`
        INSERT INTO polls (title, subtitle, description, notice, rule, status, start_at, end_at, is_featured, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `).run(
        DEMO_POLL.title,
        DEMO_POLL.subtitle,
        DEMO_POLL.description,
        DEMO_POLL.notice,
        DEMO_POLL.rule,
        DEMO_POLL.status,
        DEMO_POLL.start_at,
        DEMO_POLL.end_at,
        creator.id,
        now,
        now,
      );
      const pollId = Number(pollResult.lastInsertRowid);
      const insertCandidate = db.prepare(`
        INSERT INTO candidates (poll_id, artist, title, release_date, genre_tags, description, listen_url, cover_url, accent, cover_variant, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)
      `);
      DEMO_ALBUMS.forEach((album, index) => {
        insertCandidate.run(
          pollId,
          album.artist,
          album.title,
          album.release_date,
          JSON.stringify(album.genre_tags),
          album.description,
          album.accent,
          index % 8,
          index,
          now,
          now,
        );
      });
      db.prepare("INSERT INTO app_meta (key, value) VALUES ('demo_seeded', ?)").run(now);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return { creator, adminJustCreated };
}

export function closeDatabase(db) {
  try {
    db.close();
  } catch {
    // 已经关闭时忽略
  }
}
