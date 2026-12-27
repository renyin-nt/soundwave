import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

function encodeHeaderWord(value) {
  const text = String(value ?? '');
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

function safeHeaderValue(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function base64Lines(buffer, width = 76) {
  const text = buffer.toString('base64');
  const lines = [];
  for (let offset = 0; offset < text.length; offset += width) lines.push(text.slice(offset, offset + width));
  return lines;
}

class SmtpSession {
  constructor(socket, timeoutMs) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.buffer = '';
    this.waiters = [];
    this.failure = null;
    socket.setEncoding('utf8');
    socket.setTimeout(timeoutMs);
    socket.on('data', (chunk) => {
      this.buffer += chunk;
      this.processBuffer();
    });
    socket.on('error', (error) => this.fail(error));
    socket.on('timeout', () => {
      this.fail(new Error('SMTP 请求超时'));
      socket.destroy();
    });
    socket.on('close', () => this.fail(new Error('SMTP 连接已关闭')));
  }

  processBuffer() {
    while (true) {
      const lines = [];
      let rest = this.buffer;
      let complete = false;
      let code = 0;
      while (true) {
        const index = rest.indexOf('\r\n');
        if (index < 0) break;
        const line = rest.slice(0, index);
        rest = rest.slice(index + 2);
        lines.push(line);
        if (/^\d{3} /.test(line)) {
          code = Number(line.slice(0, 3));
          complete = true;
          break;
        }
      }
      if (!complete) return;
      this.buffer = rest;
      const waiter = this.waiters.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.resolve({ code, lines, text: lines.join('\n') });
      }
    }
  }

  read() {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new Error('SMTP 等待响应超时'));
      }, this.timeoutMs);
      this.waiters.push(waiter);
      this.processBuffer();
    });
  }

  fail(error) {
    if (this.failure) return;
    this.failure = error;
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }

  async command(line, expectedCodes) {
    if (this.failure) throw this.failure;
    this.socket.write(`${line}\r\n`);
    const response = await this.read();
    if (!expectedCodes.includes(response.code)) {
      throw new Error(`SMTP 命令失败（${response.code}）：${response.lines.join(' ').slice(0, 300)}`);
    }
    return response;
  }
}

async function openConnection({ host, port, secure, timeoutMs, rejectUnauthorized }) {
  const socket = secure
    ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
    : net.createConnection({ host, port });
  await new Promise((resolve, reject) => {
    const readyEvent = secure ? 'secureConnect' : 'connect';
    const timer = setTimeout(() => {
      cleanup();
      socket.destroy();
      reject(new Error('SMTP 连接超时'));
    }, timeoutMs);
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      clearTimeout(timer);
      socket.removeListener(readyEvent, onReady);
      socket.removeListener('error', onError);
    };
    socket.once(readyEvent, onReady);
    socket.once('error', onError);
  });
  return socket;
}

/**
 * 使用 SMTP 发送纯文本验证码邮件。
 * 默认使用隐式 TLS（通常端口 465）；非 TLS 仅用于本机测试或可信内网中继。
 */
export async function sendSmtpMail({
  host,
  port = 465,
  secure = true,
  user = '',
  pass = '',
  fromEmail,
  fromName = '声浪 SOUNDWAVE',
  to,
  subject,
  text,
  timeoutMs = 15_000,
}) {
  if (!host || !fromEmail || !to) throw new Error('SMTP 配置不完整');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fromEmail)) {
    throw new Error('发件人或收件人邮箱格式不正确');
  }
  const socket = await openConnection({ host, port: Number(port) || 465, secure: Boolean(secure), timeoutMs });
  const session = new SmtpSession(socket, timeoutMs);
  try {
    const greeting = await session.read();
    if (greeting.code !== 220) throw new Error(`SMTP 服务未就绪（${greeting.code}）`);
    await session.command('EHLO soundwave.local', [250]);
    if (user && pass) {
      await session.command('AUTH LOGIN', [334]);
      await session.command(Buffer.from(String(user), 'utf8').toString('base64'), [334]);
      await session.command(Buffer.from(String(pass), 'utf8').toString('base64'), [235]);
    }
    await session.command(`MAIL FROM:<${fromEmail}>`, [250]);
    await session.command(`RCPT TO:<${to}>`, [250, 251]);
    await session.command('DATA', [354]);

    const domain = fromEmail.split('@')[1] || 'soundwave.local';
    const headers = [
      `From: ${encodeHeaderWord(safeHeaderValue(fromName))} <${fromEmail}>`,
      `To: <${to}>`,
      `Subject: ${encodeHeaderWord(safeHeaderValue(subject))}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
    ];
    const message = [...headers, ...base64Lines(Buffer.from(String(text ?? ''), 'utf8'))].join('\r\n');
    const dotStuffed = message.replace(/(^|\r\n)\./g, '$1..');
    socket.write(`${dotStuffed}\r\n.\r\n`);
    const accepted = await session.read();
    if (accepted.code !== 250) throw new Error(`SMTP 拒收邮件（${accepted.code}）：${accepted.lines.join(' ').slice(0, 300)}`);
    await session.command('QUIT', [221]).catch(() => {});
    socket.end();
  } catch (error) {
    socket.destroy();
    throw error;
  }
}
