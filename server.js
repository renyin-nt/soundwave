import http from 'node:http';
import { createApp } from './src/app.js';

const app = createApp();
const { config } = app;
const server = http.createServer(app.handler);
server.requestTimeout = 30_000;
server.headersTimeout = 35_000;
server.keepAliveTimeout = 5_000;

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n端口 ${config.port} 已被其他程序占用。请修改 .env 中的 PORT 后重新启动。\n`);
  } else {
    console.error('服务器启动失败：', error);
  }
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  const shownHost = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host;
  const base = `http://${shownHost}:${config.port}`;
  console.log('');
  console.log('  ┌──────────────────────────────────────────────────────┐');
  console.log('  │   声浪 SOUNDWAVE · 2026 中国摇滚年度专辑大众听审     │');
  console.log('  └──────────────────────────────────────────────────────┘');
  console.log(`  投票首页   ${base}`);
  console.log(`  创作者端   ${base}/admin`);
  console.log(`  数据目录   ${config.dataDir}`);
  console.log(`  运行模式   ${config.appEnv}`);
  const emailMode = config.resendApiKey && config.mailFrom
    ? '真实邮件（Resend）'
    : config.brevoApiKey && config.brevoSenderEmail
      ? `真实邮件（Brevo · ${config.brevoSenderEmail}）`
      : config.smtpHost && config.smtpFromEmail && config.smtpUser && config.smtpPass
        ? `真实邮件（SMTP · ${config.smtpFromEmail}）`
      : config.allowDevCodes ? '本机演示' : '未配置';
  const phoneMode = config.smsWebhookUrl ? '真实短信（Webhook）' : config.allowDevCodes ? '本机演示' : '未配置';
  console.log(`  验证方式   邮箱：${emailMode}；手机号：${phoneMode}`);
  console.log(`  创作者账号 ${config.adminEmail}（初始密码见 .env 或 README）`);
  if (config.isProduction && config.adminPassword === 'Soundwave2026!') {
    console.warn('  ⚠ 安全提醒：正式环境仍在使用默认管理员密码，请立即修改 ADMIN_PASSWORD。');
  }
  if (config.isProduction && config.allowDevCodes) {
    console.warn('  ⚠ 安全提醒：正式环境开启了 ALLOW_DEV_CODES，请确保这不是面向公众的部署。');
  }
  console.log('');
  console.log('  按 Ctrl+C 停止服务。');
  console.log('');
});

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n收到 ${signal}，正在关闭服务…`);
  server.close(() => {
    app.close();
    process.exit(0);
  });
  setTimeout(() => {
    app.close();
    process.exit(0);
  }, 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
