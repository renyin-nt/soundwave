import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import test from 'node:test';
import { sendSmtpMail } from '../src/smtp.js';

test('SMTP 发信：EHLO、登录、发件人、收件人和验证码正文', async () => {
  const received = { authUser: '', authPass: '', from: '', to: '', data: '' };
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    let buffer = '';
    let stage = 'command';
    let username = '';
    socket.write('220 localhost ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk;
      while (true) {
        if (stage === 'data') {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          received.data = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          stage = 'command';
          socket.write('250 queued\r\n');
          continue;
        }
        const index = buffer.indexOf('\r\n');
        if (index < 0) return;
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (stage === 'auth-user') {
          username = Buffer.from(line, 'base64').toString('utf8');
          stage = 'auth-pass';
          socket.write('334 UGFzc3dvcmQ6\r\n');
        } else if (stage === 'auth-pass') {
          received.authUser = username;
          received.authPass = Buffer.from(line, 'base64').toString('utf8');
          stage = 'command';
          socket.write('235 authenticated\r\n');
        } else if (line.startsWith('EHLO ')) {
          socket.write('250-localhost\r\n250 AUTH LOGIN\r\n');
        } else if (line === 'AUTH LOGIN') {
          stage = 'auth-user';
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (line.startsWith('MAIL FROM:')) {
          received.from = line;
          socket.write('250 ok\r\n');
        } else if (line.startsWith('RCPT TO:')) {
          received.to = line;
          socket.write('250 ok\r\n');
        } else if (line === 'DATA') {
          stage = 'data';
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (line === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        } else {
          socket.write('250 ok\r\n');
        }
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await sendSmtpMail({
      host: '127.0.0.1',
      port: server.address().port,
      secure: false,
      user: 'sender@example.com',
      pass: 'smtp-auth-code-for-test',
      fromEmail: 'sender@example.com',
      fromName: '声浪编辑部',
      to: 'voter@example.com',
      subject: '声浪 SOUNDWAVE｜注册验证码 654321',
      text: '你的注册验证码是 654321，10 分钟内有效。',
      timeoutMs: 5_000,
    });
    assert.equal(received.authUser, 'sender@example.com');
    assert.equal(received.authPass, 'smtp-auth-code-for-test');
    assert.equal(received.from, 'MAIL FROM:<sender@example.com>');
    assert.equal(received.to, 'RCPT TO:<voter@example.com>');
    const split = received.data.indexOf('\r\n\r\n');
    assert.ok(split > 0, '邮件应包含邮件头与正文');
    const headers = received.data.slice(0, split);
    assert.match(headers, /^From: =\?UTF-8\?B\?/m);
    assert.match(headers, /^Subject: =\?UTF-8\?B\?/m);
    const body = Buffer.from(received.data.slice(split + 4).replace(/\r\n/g, ''), 'base64').toString('utf8');
    assert.match(body, /654321/);
    assert.match(body, /10 分钟内有效/);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
