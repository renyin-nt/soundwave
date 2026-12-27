import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return value === '1' || value === 'true' || value === 'on';
}

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig(overrides = {}) {
  const envFile = path.join(APP_ROOT, '.env');
  if (fs.existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile);
    } catch (error) {
      console.warn(`[config] 无法读取 .env：${error.message}`);
    }
  }

  const env = { ...process.env, ...overrides };
  const appEnv = env.APP_ENV || 'development';
  const isProduction = appEnv === 'production';
  const dataDir = path.resolve(APP_ROOT, env.DATA_DIR || 'data');
  const port = Number(env.PORT || 4173);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT 必须是 1–65535 之间的整数');
  }

  const host = env.HOST || '127.0.0.1';
  // 对外的规范网址，用于 canonical、Open Graph、robots.txt 与 sitemap.xml。
  // 没配置时退回本机地址；正式上线后应设为已解析的 https 域名。
  const defaultSiteHost = ['0.0.0.0', '::', '[::]'].includes(host) ? '127.0.0.1' : host;
  let siteUrl;
  try {
    const parsedSite = new URL(String(env.SITE_URL || `http://${defaultSiteHost}:${port}`));
    if (!['http:', 'https:'].includes(parsedSite.protocol)) throw new Error('协议只能是 http 或 https');
    siteUrl = parsedSite.origin;
  } catch (error) {
    throw new Error(`SITE_URL 配置不正确：${error.message}`);
  }

  const cookieSecureRaw = env.COOKIE_SECURE;
  const cookieSecure = cookieSecureRaw === '1' || cookieSecureRaw === 'true'
    ? true
    : cookieSecureRaw === '0' || cookieSecureRaw === 'false'
      ? false
      : null;

  return {
    appEnv,
    isProduction,
    root: APP_ROOT,
    host,
    port,
    siteUrl,
    dataDir,
    dbPath: path.join(dataDir, 'soundwave.db'),
    uploadsDir: path.join(dataDir, 'uploads'),
    secretPath: path.join(dataDir, '.secret'),
    publicDir: path.join(APP_ROOT, 'public'),
    adminEmail: normalizeEmail(env.ADMIN_EMAIL || 'creator@soundwave.local'),
    adminPassword: env.ADMIN_PASSWORD || 'Soundwave2026!',
    adminNickname: String(env.ADMIN_NICKNAME || '声浪编辑部').trim().slice(0, 20) || '声浪编辑部',
    awardTitle: String(env.AWARD_TITLE || '2026最佳中国摇滚评选').trim().slice(0, 100) || '2026最佳中国摇滚评选',
    awardTagline: String(env.AWARD_TAGLINE || '把年度唱片，交给每一双耳朵。').trim().slice(0, 160) || '把年度唱片，交给每一双耳朵。',
  awardDescription: String(env.AWARD_DESCRIPTION || '不设唯一的总冠军。每一个分奖独立提名、独立投票，让同一张唱片可以在不同的坐标里，被听见不止一次。').trim().slice(0, 3000),
    seedDemo: parseBoolean(env.SEED_DEMO, true),
    // 无论环境变量如何配置，正式环境都不会在接口中返回验证码。
    allowDevCodes: !isProduction && parseBoolean(env.ALLOW_DEV_CODES, true),
    showDemoHints: parseBoolean(env.SHOW_DEMO_HINTS, !isProduction),
    trustProxy: parseBoolean(env.TRUST_PROXY, false),
    cookieSecure,
    resendApiKey: String(env.RESEND_API_KEY || '').trim(),
    mailFrom: String(env.MAIL_FROM || '').trim(),
    brevoApiKey: String(env.BREVO_API_KEY || '').trim(),
    brevoSenderEmail: normalizeEmail(env.BREVO_SENDER_EMAIL || ''),
    brevoSenderName: String(env.BREVO_SENDER_NAME || '声浪 SOUNDWAVE').trim().slice(0, 60) || '声浪 SOUNDWAVE',
    smtpHost: String(env.SMTP_HOST || '').trim(),
    smtpPort: Number(env.SMTP_PORT || 465),
    smtpSecure: parseBoolean(env.SMTP_SECURE, true),
    smtpUser: String(env.SMTP_USER || '').trim(),
    smtpPass: String(env.SMTP_PASS || ''),
    smtpFromEmail: normalizeEmail(env.SMTP_FROM_EMAIL || (String(env.SMTP_USER || '').includes('@') ? env.SMTP_USER : '')),
    smtpFromName: String(env.SMTP_FROM_NAME || '声浪 SOUNDWAVE').trim().slice(0, 60) || '声浪 SOUNDWAVE',
    smsWebhookUrl: String(env.SMS_WEBHOOK_URL || '').trim(),
    smsWebhookToken: String(env.SMS_WEBHOOK_TOKEN || '').trim(),
    maxUploadBytes: 2_500_000,
    sessionDays: 30,
    codeTtlSeconds: 600,
    codeCooldownSeconds: 60,
  };
}

export function validateConfig(config) {
  if (config.adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.adminEmail)) {
    throw new Error('ADMIN_EMAIL 格式不正确');
  }
  if (String(config.adminPassword).length < 8) {
    throw new Error('ADMIN_PASSWORD 至少需要 8 位');
  }
  if (config.brevoSenderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.brevoSenderEmail)) {
    throw new Error('BREVO_SENDER_EMAIL 格式不正确');
  }
  if (!Number.isInteger(config.smtpPort) || config.smtpPort < 1 || config.smtpPort > 65535) {
    throw new Error('SMTP_PORT 必须是 1–65535 之间的整数');
  }
  if (config.smtpFromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.smtpFromEmail)) {
    throw new Error('SMTP_FROM_EMAIL 格式不正确');
  }
}
