# 公网部署：24 小时在线 + 可被搜索引擎收录

> 第一次部署、希望按步骤照做？请先看更详细的 **[保姆级部署教程](保姆级部署教程.md)**；本文是精简版与配置参考。

现在的 `http://127.0.0.1:4173` 只在这台电脑上运行，搜索引擎访问不到，关机或断网就停止。要对外 24 小时开放并被搜索到，需要：

1. 一台一直开机的**公网服务器**；
2. 一个**域名**，解析到这台服务器；
3. 一层 HTTPS（下面用 Caddy 自动申请 Let's Encrypt 证书）；
4. 用 Docker 让服务崩溃 / 重启后自动拉起，并把投票数据库放进持久化卷；
5. 把网址提交到搜索引擎。

推荐架构：

```text
访客 / 搜索引擎
      │  https://vote.example.com
      ▼
DNS  ──►  Caddy（80 / 443，自动 HTTPS）
              │  http://app:4173（只在 Docker 内网）
              ▼
         Node 应用（重启自动拉起）
              │
              ▼
         Docker 卷 soundwave_data（SQLite + 上传封面）
```

---

## 1. 先准备两样东西

### 服务器

推荐一台小型云服务器（VPS）：Ubuntu 24.04 LTS、1–2 核、1–2 GB 内存即可。阿里云 / 腾讯云轻量应用服务器、其他云厂商的轻量 VPS 都可以。**免费 PaaS 的休眠实例不适合 24 小时不断线**；需要选择始终在线的付费 VPS 或不会休眠的实例。

**地区与备案：**

- 服务器在中国大陆：网站绑定域名对外提供 80/443 服务，通常需要完成 **ICP 备案**（按云厂商流程办理），耗时数天到数周。
- 香港 / 新加坡等境外服务器：一般不需要 ICP 备案，购买后可较快上线；中国大陆访客的延迟 / 稳定性取决于线路，百度收录通常也不如已备案的大陆站点。
- 先决定面向谁、是否愿意备案，再购买服务器和域名。

### 域名

在域名注册商购买，例如 `example.com`，用它的 DNS 控制台添加：

| 类型 | 主机记录 | 值 |
| --- | --- | --- |
| A | `@` | 服务器公网 IPv4 |
| A | `www` | 服务器公网 IPv4 |
| AAAA（可选） | `@` / `www` | 服务器公网 IPv6 |

用 `ping vote.example.com` 或在 DNS 查询网站确认已经解析到服务器。DNS 生效前不要急着启动 Caddy，否则证书申请会失败。

服务器防火墙 / 云安全组只放行：`22`（SSH，最好限制来源 IP）、`80`、`443`。**不要放行 4173**，Node 应用只让 Caddy 在 Docker 内网访问。

---

## 2. 安装 Docker

在 Ubuntu 上按 Docker 官方文档安装 Docker Engine 和 Compose 插件（`docker compose version` 能输出信息即可）。把下面命令里的 `你的用户名` 换成实际运维用户后加入 docker 组，重新登录生效：

```bash
sudo usermod -aG docker "$USER"
```

如果不想用 Docker，也可以直接在服务器用 Node 24 + 系统 Caddy / Nginx，但需要自己配置进程守护，下面以 Docker Compose 为准。

---

## 3. 上传项目

把本项目目录上传到服务器，例如 `/opt/soundwave`：

```bash
sudo mkdir -p /opt/soundwave
sudo chown "$USER":"$USER" /opt/soundwave

# 在你自己的电脑上执行（把用户名、IP 换成你的）
scp -r soundwave 你的用户名@服务器IP:/opt/soundwave
```

用 Git 上传也可以。不要上传本机的 `data/`、`node_modules/`、`.env`：服务器会创建自己的数据与配置。

---

## 4. 配置 `.env`

在服务器的项目目录：

```bash
cd /opt/soundwave
cp .env.example .env
nano .env
```

至少修改这些值：

```dotenv
DOMAIN=vote.example.com
ADMIN_EMAIL=你的邮箱@example.com
ADMIN_PASSWORD=一个足够长的强密码-至少包含字母和数字
ADMIN_NICKNAME=你的主办方名称
SEED_DEMO=0

# 至少配置一个真实验证通道，否则正式环境下无法注册：
RESEND_API_KEY=re_你的ResendKey
MAIL_FROM=声浪 SOUNDWAVE <vote@你的已验证域名>

# 或用短信 Webhook（详见 README）：
# SMS_WEBHOOK_URL=https://你的短信网关/...
# SMS_WEBHOOK_TOKEN=可选的调用令牌
```

说明：

- `DOMAIN` 只写域名，不写 `https://`。Docker Compose 会据此生成 `SITE_URL=https://你的域名`，并自动设置 `TRUST_PROXY=1`、`COOKIE_SECURE=1` 和持久化目录 `/app/data`。
- `APP_ENV=production` 会被 Compose 强制覆盖；演示验证码和演示账号提示在正式环境自动关闭。
- 如果 Resend 和短信都没有配置，正式模式会把对应的认证通道标记为不可用，参与者不能注册。**上线前至少让一个真实通道完成收件测试。**
- `SEED_DEMO=0` 适合从空白开始：首页会显示“先发布第一场听审”的引导，创作者登录后在工作台创建真实投票。
- 不要把 `.env` 上传到公开的 Git 仓库。

---

## 5. 启动并启用 HTTPS

在项目根目录执行：

```bash
cd /opt/soundwave
docker compose --env-file .env -f deploy/docker-compose.yml up -d --build
docker compose --env-file .env -f deploy/docker-compose.yml ps
docker compose --env-file .env -f deploy/docker-compose.yml logs -f app
```

第一次构建会拉取 `node:24-bookworm-slim` 与 `caddy:2` 镜像。启动后 Caddy 会通过 80/443 自动申请证书；如果证书申请失败，优先检查 DNS 是否生效、80/443 是否放行，以及 `DOMAIN` 是否写对。

检查：

```bash
curl -I https://vote.example.com/
curl -s https://vote.example.com/api/health
curl -s https://vote.example.com/robots.txt
curl -s https://vote.example.com/sitemap.xml
```

浏览器打开 `https://vote.example.com/` 和 `https://vote.example.com/admin`，用 `.env` 里的创作者账号登录，创建一场真实投票、添加候选并设为首页。

**24 小时在线的机制：**

- Docker Compose 为 `app` 和 `caddy` 都设置了 `restart: unless-stopped`，进程异常退出或服务器重启后会自动启动；
- 数据写在命名卷 `soundwave_data` 中，重新构建 / 升级容器不会丢投票；
- 还要确保云服务器本身没有到期、欠费或被关机，并建议加一个免费的 Uptime 监控（如 UptimeRobot）定时访问 `/api/health`，异常时邮件提醒。

---

## 6. 更新网站

上传新代码后重新构建即可，数据卷会保留：

```bash
cd /opt/soundwave
docker compose --env-file .env -f deploy/docker-compose.yml up -d --build
```

**不要执行 `docker compose down -v`**，`-v` 会删除数据库卷。只执行 `up -d --build`、`restart` 或 `logs` 都是安全的。

---

## 7. 备份与恢复投票数据

数据实际保存在 Docker 卷 `soundwave_data` 里。备份命令示例（先创建备份目录）：

```bash
mkdir -p ~/soundwave-backups
docker run --rm \
  -v soundwave_data:/data:ro \
  -v ~/soundwave-backups:/backup \
  alpine sh -c 'tar czf /backup/soundwave-data-$(date +%Y%m%d-%H%M%S).tgz -C /data .'
```

把生成的 `.tgz` 下载 / 同步到另一台机器。恢复时先停应用，再清空并解包到数据卷（谨慎，先备份当前数据）：

```bash
cd /opt/soundwave
docker compose --env-file .env -f deploy/docker-compose.yml stop app
docker run --rm \
  -v soundwave_data:/data \
  -v ~/soundwave-backups:/backup \
  alpine sh -c 'rm -rf /data/* /data/..?* /data/.[!.]* 2>/dev/null; tar xzf /backup/你的备份文件.tgz -C /data'
docker compose --env-file .env -f deploy/docker-compose.yml start app
```

建议每天自动备份并保留 7–30 天；参加公投期间尤其要保证备份。

---

## 8. 让 Google、Bing、百度能搜到

本项目已经补好基础 SEO：

- 首页有 `title`、`description`、`robots`、`canonical`、Open Graph / Twitter 分享卡片；
- `/robots.txt` 允许抓取首页，禁止抓取 `/admin` 与 `/api/`，并指向 sitemap；
- `/sitemap.xml` 自动包含首页与投票最近更新时间；
- 首页 HTML 中有 `<noscript>` 静态索引内容，由服务端注入当前投票标题、说明和候选专辑名称；
- 登录后的创作者工作台带 `noindex,nofollow`，不会出现在搜索结果里。

部署后先确认 SEO 地址已经变成你的域名（不是 `127.0.0.1`）：

```bash
curl -s https://vote.example.com/robots.txt
curl -s https://vote.example.com/sitemap.xml
```

然后逐个提交（都免费）：

1. **Google Search Console**：添加“网域”资源 → 按提示在 DNS 添加 TXT 验证 → “站点地图”提交 `https://vote.example.com/sitemap.xml` → “网址检查”输入首页 → 请求编入索引。
2. **Bing Webmaster Tools**：添加站点并验证（可直接从 Google Search Console 导入）→ 提交 sitemap → 请求抓取。
3. **百度搜索资源平台**：添加站点、验证所有权 → 提交 `https://vote.example.com/sitemap.xml` → 使用“普通收录 / API 推送”加快收录。若服务器在中国大陆，需先完成 ICP 备案；百度对只靠 JavaScript 渲染的内容收录较慢，若主攻百度，建议后续再加服务端渲染的专辑 / 投票详情页。

**关于收录与排名，需有合理预期：**提交后通常要几天到几周才会逐步收录，不是立刻第一名。新域名权重低，需要通过真实内容、其他网站链接、社交媒体传播等逐步积累。可以做的内容优化：

- 为每场投票写清楚“年份 + 中国摇滚 + 专辑 + 大众投票”等主题词和一段完整说明；
- 票选结束后保留公开结果页，并发布获奖 / 排名结果文章，让搜索引擎有长期可索引的页面；
- 分享到微博、小红书、豆瓣、微信群等，链接回官网（搜索引擎会参考外部链接）；
- 若要长期运营多个投票，建议下一步增加“服务端渲染的独立投票页 / 专辑页”，每个页面有独立标题、描述与 URL，比单页 JS 应用更容易被百度收录。

---

## 9. 公网操作的额外安全项

- 把 `.env` 权限设为 `600`：`chmod 600 .env`；
- SSH 使用密钥登录、禁用密码登录，限制 22 端口来源；
- 开启系统自动安全更新和云厂商快照；
- 创作者账号使用强密码，不在公开渠道发布后台账号；
- 邮件 / 短信服务商处设置消费上限，避免被刷验证码产生费用；
- 若预计访问量较大，Cloudflare / 云厂商 CDN 可缓存静态资源，但需要注意保留真实 Host 与 `X-Forwarded-Proto`，并让 `/api/` 与 `/admin` 不缓存。使用本项目的 Caddy 方案时，先直接用源站验证，稳定后再加 CDN；
- 如果要换服务器或重新部署，先把 `soundwave_data` 卷备份下来，不要只复制代码。

---

## 10. 上线检查清单

- [ ] 域名 A 记录指向服务器，`https://域名/` 可访问且有有效 HTTPS
- [ ] `http://服务器IP:4173` 无法从外网访问（只暴露 80/443）
- [ ] `.env` 使用 `production`、强管理员密码和至少一个已完成实收测试的验证通道
- [ ] `ADMIN_EMAIL` / `ADMIN_PASSWORD` 只让主办方知道；默认演示账号无法登录
- [ ] `SEED_DEMO=0` 或已在后台替换所有演示内容
- [ ] 在工作台完成“新建投票 → 候选 → 设为首页 → 复制前台链接”
- [ ] 自己用另一个邮箱 / 手机号注册并投一票，确认结果与选票明细正常
- [ ] `/robots.txt`、`/sitemap.xml` 显示的是正式域名
- [ ] 已提交 Google / Bing / 百度的站点地图与首页收录请求
- [ ] 已设置数据卷备份、监控与短信 / 邮件费用上限
