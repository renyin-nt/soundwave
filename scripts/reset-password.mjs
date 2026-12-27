#!/usr/bin/env node
/**
 * 忘记创作者密码时使用（不会清空投票数据）：
 *   node scripts/reset-password.mjs <创作者邮箱> <新密码>
 * 新密码需为 8–72 位，同时包含字母和数字。
 */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../src/config.js';
import { hashPassword, passwordProblem } from '../src/security.js';

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('用法：node scripts/reset-password.mjs <创作者邮箱> <新密码>');
  process.exit(1);
}

const config = loadConfig();
const email = String(args[0]).trim().toLowerCase();
const password = String(args[1]);
const problem = passwordProblem(password);
if (problem) {
  console.error(`无法重置：${problem}`);
  process.exit(1);
}
if (!fs.existsSync(config.dbPath)) {
  console.error(`找不到数据库：${config.dbPath}。请先启动一次网站，再运行本脚本。`);
  process.exit(1);
}

const db = new DatabaseSync(config.dbPath);
try {
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const user = db.prepare("SELECT id, nickname, role FROM users WHERE lower(email) = ? AND role = 'creator'").get(email);
  if (!user) {
    console.error(`没有找到邮箱为 ${email} 的创作者账号。创作者账号由 ADMIN_EMAIL 首次初始化，参与者账号不能用本脚本提权。`);
    process.exitCode = 1;
  } else {
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(password), now, user.id);
    const removed = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    console.log(`已重置创作者「${user.nickname}」(${email}) 的密码，并退出其所有登录会话（${Number(removed.changes)} 个）。`);
  }
} finally {
  db.close();
}
