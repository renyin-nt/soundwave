# 声浪 SOUNDWAVE

**线上站点：<https://renyin.art>**

**2026最佳中国摇滚评选**  
一个总项目下包含多个独立分奖的公众投票网站：访客用邮箱或手机号认证后，为自己关心的分奖投票；创作者在工作台分别发布分奖、上传候选专辑并查看实时统计。

运行时**零第三方依赖**，只需要 Node.js（内置 `node:sqlite`、`node:crypto`、`node:http`），数据保存在本机 SQLite 文件中。

> **奖项结构（2026-12 起）**：项目名默认是「2026最佳中国摇滚评选」，不设唯一的总冠军。每个「最佳……」都是独立分奖——各自拥有候选名单、计分规则、起止时间、选票和实时榜单。同一账号可以在不同分奖各投一票；同一张专辑可以出现在多个分奖，并同时获得多个奖。后台的「新建投票」创建的就是一个新的独立分奖。首页只保留项目介绍与进入按钮，分奖总览、唱片目录、实时声量、听审手记和投票均收在「目录 / INDEX」里；项目级文案可在 `.env` 用 `AWARD_TITLE`、`AWARD_TAGLINE`、`AWARD_DESCRIPTION` 修改。

> **随机封面**：首页封面会从所有已发布分奖的候选专辑中随机抽取一张，并在刷新页面、登录或退出后重新抽取；没有候选专辑时回落到占位封面。

> **听众投稿审核**：登录的听众可以在「目录 / INDEX → 投稿专辑」提交专辑资料、可选封面和试听链接。投稿页也支持**从网络搜索专辑并推荐**：按关键词搜索网易云音乐、Apple Music / iTunes 或 MusicBrainz，点「推荐这张」后由服务端自动补全豆瓣简介、细分类曲风、网易云链接和封面，再进入待审核。创作者在工作台「投稿审核」通过后，才会成为对应分奖的候选专辑，不通过则保留为未通过记录供投稿人查看。**当前为测试投票阶段，分奖收到选票后仍可新增/删除候选和审核通过投稿**；删除候选时，相关选票中的该选择会被移除，其余选择按当前计分规则重算，若没有剩余选择则删除该张选票。

> **搜索与收录**：首页目录新增「搜索专辑」，可以跨所有已发布分奖按专辑名、音乐人、风格标签和专辑介绍关键词检索。服务端还会动态输出标题、描述、关键词、canonical、Open Graph、JSON-LD（MusicAlbum）和包含全部分奖的 `<noscript>` 索引；`sitemap.xml` 同时收录首页与每个已发布分奖的 `?award=ID` 页面。页面标题、作者、结构化数据与可见主办署名还会关联 **NINJATIGER / renyin / 壬寅**；其中 meta keywords 只保留品牌「声浪 SOUNDWAVE」、项目名与这三个别名，不自动放入分奖、候选专辑或风格标签，并可在工作台「内容速编 → 项目首页文案 → 搜索关键词」直接编辑。上线后可在 Google Search Console、Bing Webmaster Tools 或百度搜索资源平台提交 `/sitemap.xml`。

> **自动导入专辑**：工作台「候选专辑 → 从网络搜索导入」可按关键词搜索 Apple Music / iTunes、MusicBrainz 或网易云音乐的公开专辑资料，也可直接点「从网易云搜索」。导入时会自动补全：**专辑简介从豆瓣同名专辑页抓取，曲风根据豆瓣流派与简介关键词分析输出，网址填写网易云音乐专辑链接**；同时带入专辑名、音乐人、发行日期和封面。导入后先成为一条待审核投稿，必须到「投稿审核」通过后才会加入当前分奖的候选列表；不会上传音频文件。

| 投票首页 | 登录 / 注册 |
| --- | --- |
| ![投票首页](docs/screenshots/home.png) | ![登录注册弹窗](docs/screenshots/auth-modal.png) |
| **创作者总览** | **排序投票** |
| ![创作者工作台总览](docs/screenshots/admin-overview.png) | ![排序投票弹窗](docs/screenshots/ballot-modal.png) |
| **候选专辑编辑** | **候选管理** |
| ![候选专辑编辑抽屉](docs/screenshots/admin-editor.png) | ![候选专辑列表](docs/screenshots/admin-candidates.png) |

> 截图里的候选专辑是随项目提供的**演示内容**（8 张虚构专辑与文案），不代表真实发行信息。页面公告和后续的创作者工作台都可以替换它们。

---

## 立即运行

### Windows 一键启动

双击项目根目录的 [`start.cmd`](start.cmd)。

- 默认打开地址：<http://127.0.0.1:4173/>
- 创作者工作台：<http://127.0.0.1:4173/admin>
- 在装有 Node.js 的电脑上优先使用系统 Node；本机没有配置 `node` 命令时，会自动使用 DSH 运行时目录中的 Node。
- 需要 Node.js **22.13 或更高版本**（建议 24 LTS）。首次启动会自动创建 `data/` 数据库并写入演示内容。

### 命令行启动

```powershell
# 在项目目录中；不需要先 npm install，运行时没有第三方依赖
node server.js

# 或者
npm start
```

停止服务：在启动窗口按 `Ctrl+C`，或关闭运行服务的窗口。

### 首次进入

1. 打开 <http://127.0.0.1:4173/>，点击右上角「注册投票」或「登录」。
2. 本机开发模式不接第三方短信/邮件通道：点击「获取验证码」后，页面会直接显示一个 6 位「本地演示验证码」，点击「填入验证码」即可。
3. **本地演示创作者账号**（首次启动的默认值）：
   - 邮箱：`creator@soundwave.local`
   - 密码：`Soundwave2026!`
   - 开发模式下，登录弹窗底部有「填入演示账号」快捷按钮。
4. 创作者登录后，首页右上角账号菜单会多出「创作者工作台」；也可以直接访问 `/admin`。参与者账号无法进入工作台，接口层也会返回 403。

> 正式上线前请在 `.env` 修改 `ADMIN_PASSWORD`，再把账号和真实邮件/短信通道一起配置好。默认值只适合本机体验。

### 公网 24 小时在线与搜索收录

本机地址 `127.0.0.1:4173` 只有你自己能访问，搜索引擎也抓不到。要让公众和搜索引擎访问，需要购买一台始终在线的云服务器与域名，并按步骤部署。项目已经准备好：

- [`Dockerfile`](Dockerfile) 与 [`deploy/docker-compose.yml`](deploy/docker-compose.yml)：应用 + Caddy 自动 HTTPS，`restart: unless-stopped`；
- [`deploy/Caddyfile`](deploy/Caddyfile)：自动申请证书并反向代理；
- `robots.txt`、`sitemap.xml`、canonical、Open Graph 分享图与 `<noscript>` 静态索引；
- 完整步骤见 **[公网部署与搜索收录指南](docs/DEPLOY.md)**（服务器选择、备案、DNS、上线、备份、提交 Google / Bing / 百度）。
- 完全没做过运维？看 **[保姆级部署教程](docs/保姆级部署教程.md)**：从买服务器、解析域名、SSH 登录、安装 Docker、配置 Resend 邮件验证码，到上线、备份和搜索提交，每一步都有可复制命令。

简版流程：买好 VPS 和域名 → 把域名 A 记录指向服务器 → 上传项目 → 填好 `.env` → 执行：

```bash
docker compose --env-file .env -f deploy/docker-compose.yml up -d --build
```

然后到 Google Search Console、Bing Webmaster Tools、百度搜索资源平台验证网址并提交 `https://你的域名/sitemap.xml`。

---

## 已经实现的功能

### 投票前台

- 深色 Hero 首屏、倒计时、有效选票 / 候选专辑 / 认证听审三个实时数字。
- 候选专辑封面墙：支持点击查看详情、加入选票、查看当前排名 / 声量 / 首选票。
- 实时声量榜：显示总票数、总声量、认证听审数，逐张更新，无票时展示友好引导。
- 排序投票弹窗：第一选择 +5、第二选择 +3、第三选择 +1；可选 1–3 张，支持上移 / 下移 / 移出。单选制候选为 1 张、每票 +1。
- 截止前可修改选票，每次修改覆盖旧排名，不重复计票；截止后拒绝新票与改票。
- 邮箱 / 手机号两个认证通道；注册、密码登录、验证码登录、修改密码、退出登录。
- 投票规则与隐私说明弹窗、移动端导航、响应式布局、键盘焦点样式、减弱动效偏好适配。
- 搜索与分享基础：规范网址 canonical、Open Graph / Twitter 卡片与分享封面、`robots.txt`、`sitemap.xml`；未启用 JavaScript 的抓取环境也能从 `<noscript>` 读到当前投票和候选专辑的静态文字。

### 账号与认证

- 邮箱格式与 11 位中国大陆手机号校验，手机号自动去掉空格、短横线、`+86` 前缀。
- 6 位验证码 10 分钟有效、最多尝试 5 次、同用途 60 秒发送冷却；验证码只存 HMAC 摘要。
- 注册时必须同意规则；密码 8–72 位且同时含字母和数字，用 **scrypt** 哈希保存。
- 登录状态使用随机 256 位令牌写入 `HttpOnly; SameSite=Lax` Cookie，服务端只保存令牌的 SHA-256 摘要；默认 30 天有效。
- 改密码后自动退出其他设备上的会话。
- 登录 / 注册 / 发码 / 投票都有内存级频率限制；表单校验在浏览器和服务端各做一遍。

### 防刷票与数据完整性

- **一个认证账号在同一场投票中只有一张选票**：数据库 `ballots` 表对 `(poll_id, user_id)` 设置唯一约束，写选票使用事务。
- **邮箱、手机号各自唯一**：同一个邮箱或手机号不能重复注册。
- **已有选票后的规则**：仍可新增 / 删除候选专辑、调整展示顺序和审核新投稿；删除候选会重算受影响选票（没有剩余选择的选票会被移除）。**更换计分方式和删除整场投票仍然锁定**；专辑资料、封面与收听链接始终可改。
- 创作者账号不参与投票，服务端接口同样拒绝。
- 写操作需要 `application/json`，并校验 `Origin` 与请求 Host、协议一致；会话 Cookie 为 `HttpOnly` + `SameSite=Lax`。
- 个人资料、账号、票数都不会出现在公开接口：公开页面只返回汇总结果；工作台选票明细里的邮箱 / 手机号已脱敏。
- 为安全复核，选票会保存 IP 与浏览器 User-Agent 的 HMAC 摘要，不保存可逆明文。

**边界说明**：这是一套“认证账号一人一票”的投票系统，不是实名制身份核验。系统能阻止同一账号重复投票，但不能绝对阻止同一个人用不同邮箱 / 手机号注册多个账号；正式公投应结合真实短信 / 邮箱认证、频率限制、人工复核和必要的门槛（如更强身份认证或设备风控）。工作台提供的 IP/UA 摘要仅作异常排查辅助，不应单独作为处罚依据。

### 创作者工作台

- 独占的 `/admin` 后台，深色侧栏 + 纸张工作台视觉，与前台同属一套设计语言。
- 总览：有效选票、候选数量、认证听审数、截止倒计时、今日新增、当前 Top 5、投票状态与规则卡片。
- 投票管理：新建投票、编辑标题 / 副标题 / 说明 / 前台公告 / 开始与结束时间 / 状态 / 规则；支持草稿、定时开始、开放中、提前结束；可把任意一场投票「设为首页」。
- 候选专辑：添加、编辑、删除（收到选票后也可以）、上下移动排序；删除带选票的候选会重算相关选票。支持日期、最多 3 个风格标签、最多 3000 字的专辑介绍、试听 / 详情链接。
- **内容速编**：在一个页面里同时修改项目名称、标语、介绍，以及当前分奖的标题、副标题、说明与公告，点一次保存即更新前台；此处还提供候选专辑的快捷编辑入口。
- **投稿审核**：查看听众的待审核投稿（专辑资料、封面、投稿人和目标分奖），可以「通过并加入候选」或「不通过」；通过时写入对应分奖的候选列表并保留审核记录。
- **网络专辑搜索**：在候选管理里打开「从网络搜索导入」，或在听众「投稿专辑」页使用「网络搜索推荐」，输入专辑名或音乐人，选择网易云音乐、Apple Music / iTunes 或 MusicBrainz 搜索公开专辑，补全资料后进入待审核。
- 封面：支持上传 JPG / PNG / WebP（自动居中裁成 1:1、限制在 1000px 内并压缩为 WebP），也支持 8 套配色 × 8 种自动生成的原创封面样式，可一键切换。
- 实时结果：声量榜、首选 / 第二 / 第三票数构成、声量占比、今日新增；支持排名 CSV 与全部选票 CSV 导出。
- 选票明细：分页查看提交时间、最近更新、昵称、脱敏认证账号和排序选择；仅创作者可见。
- 修改密码、退出登录、复制前台链接、移动端侧栏抽屉。

---

## 计分与排名

| 规则 | 每张选票怎么选 | 声量 |
| --- | --- | --- |
| 排序制（默认） | 选 1–3 张并排序 | 第 1 选择 +5；第 2 选择 +3；第 3 选择 +1 |
| 单选制 | 只选 1 张 | +1 |

榜单按**总声量**从高到低排列。同分时依次比较：首选票数 → 前三票数 → 创作者设置的展示顺序 → 候选编号。测试投票阶段，候选人收到选票后仍可增删与调整展示顺序；删除候选时会同步重算受影响选票。投票结束后保留最终榜单，不再接受新票或改票。

---

## 创作者操作流程

1. 用创作者账号登录，进入「创作者工作台」。
2. 在「投票管理」点击「新建投票」，填写标题、说明、周期与计分方式。草稿状态不会在公开首页展示候选内容。
3. 进入「候选专辑」添加专辑，填好音乐人、日期、标签、介绍、链接与封面。
4. 设置开始 / 结束时间，把状态设为「开放投票」。到达开始时间后自动可以投票；未到时间会显示「即将开始」。
5. 在「投票管理」把这场投票「设为首页」，然后点「复制前台链接」分享给听审。
6. 在「实时结果」查看榜单、导出 CSV；在「选票明细」复核脱敏后的选票。

一旦收到第一张选票，系统会锁定计分规则；测试投票阶段仍可增删候选、调整展示顺序和审核新投稿，删除候选会重算相关选票。专辑文案、封面和链接始终可改。

---

## 正式上线配置

复制 `.env.example` 为 `.env` 后编辑。常用配置：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `APP_ENV` | `development` | 正式上线设为 `production`。正式环境会自动关闭演示验证码与演示账号提示 |
| `HOST` | `127.0.0.1` | 只让本机 / 反向代理访问；需要局域网访问可设 `0.0.0.0` |
| `PORT` | `4173` | 监听端口；端口被占用时改这里 |
| `DATA_DIR` | `./data` | SQLite、上传封面与会话密钥所在目录 |
| `SITE_URL` | `http://127.0.0.1:4173` | 对外正式网址（无尾部斜杠），用于 canonical、分享图、robots 与 sitemap；上线后改成 `https://你的域名`。Docker Compose 会自动用 `DOMAIN` 生成它 |
| `DOMAIN` | 无 | 仅 Docker Compose 使用：你的裸域名（如 `vote.example.com`），Caddy 借此申请 HTTPS 证书 |
| `ADMIN_EMAIL` | `creator@soundwave.local` | 首次初始化创作者账号的邮箱 |
| `ADMIN_PASSWORD` | `Soundwave2026!` | 首次初始化创作者账号的密码，**正式环境务必修改** |
| `ADMIN_NICKNAME` | `声浪编辑部` | 创作者显示名称 |
| `SEED_DEMO` | `1` | 首次启动且还没有任何投票时是否写入演示投票与 8 张示例专辑 |
| `ALLOW_DEV_CODES` | 开发环境 `1` | 是否把验证码直接返回给页面。生产环境强制关闭 |
| `SHOW_DEMO_HINTS` | 开发环境 `1` | 是否显示创作者演示账号快捷填充；生产环境不显示 |
| `RESEND_API_KEY` | 空 | Resend 邮件 API Key；与 `MAIL_FROM` 同时配置后发送真实邮件验证码 |
| `MAIL_FROM` | 示例发件人 | 已在 Resend 验证的发件人，如 `声浪 SOUNDWAVE <vote@your-domain.com>` |
| `BREVO_API_KEY` | 空 | Brevo 邮件 API Key（免费额度，零成本起步推荐） |
| `BREVO_SENDER_EMAIL` | 空 | 已在 Brevo 验证的发件邮箱；不必拥有自己的域名 |
| `BREVO_SENDER_NAME` | `声浪 SOUNDWAVE` | Brevo 发件人显示名称 |
| `SMTP_HOST` | 空 | 现有邮箱的 SMTP 服务器，如 `smtp.qq.com`、`smtp.163.com`、`smtp.gmail.com` |
| `SMTP_PORT` | `465` | SMTP 端口，默认 465（隐式 TLS） |
| `SMTP_SECURE` | `1` | 是否使用隐式 TLS；`1` 为是，`0` 仅用于本机测试或可信内网中继 |
| `SMTP_USER` | 空 | SMTP 登录用户名，通常是完整邮箱地址 |
| `SMTP_PASS` | 空 | SMTP **授权码**（不是邮箱登录密码） |
| `SMTP_FROM_EMAIL` | 同 `SMTP_USER` | 发件邮箱，需与开启 SMTP 的邮箱一致 |
| `SMTP_FROM_NAME` | `声浪 SOUNDWAVE` | 收件人看到的发件人称呼，可改成「声浪编辑部」等 |
| `SMS_WEBHOOK_URL` | 空 | 短信服务 Webhook；配置后发送真实短信验证码 |
| `SMS_WEBHOOK_TOKEN` | 空 | 调用短信 Webhook 时附带 `Authorization: Bearer <token>` |
| `TRUST_PROXY` | `0` | 在受信任的 HTTPS 反向代理后面设为 `1` |
| `COOKIE_SECURE` | 留空自动 | 可设 `1` 强制 Secure Cookie，或 `0` 强制关闭 |

### 真实邮件验证码（Resend）

设置 `RESEND_API_KEY` 和 `MAIL_FROM` 后，邮箱验证码会由服务端调用 Resend API 发出，不再返回给页面；发件域名需要在 Resend 完成验证。发送失败会返回「验证邮件发送失败」，不会退回到页面显示验证码。

### 零成本邮件验证码（Brevo）

如果暂时没有自己的域名或不想先付费，可以用 **Brevo** 的免费额度：在 Brevo 注册账号（无需信用卡），在 Sender 设置中添加并验证你的常用邮箱（Brevo 会向该邮箱发送 6 位验证码），然后在 API 设置生成 API Key，填入：

```dotenv
BREVO_API_KEY=xkeysib-你的密钥
BREVO_SENDER_EMAIL=你已验证的发件邮箱
BREVO_SENDER_NAME=声浪 SOUNDWAVE
```

Brevo 免费计划每天可发送 300 封邮件；具体额度与界面以 Brevo 官网为准。发件邮箱未做域名认证时可能会被对方邮箱提示非认证发件人，建议参与者查看垃圾邮件箱。Resend 和 Brevo 同时配置时优先使用 Resend。任何邮件发送失败都不会把验证码暴露在页面上。

### 用现有邮箱 SMTP 发验证码（无需第三方发信平台）

如果不想注册 Brevo，也可以直接使用你现有的 QQ 邮箱 / 163 邮箱 / Gmail：

```dotenv
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=你的QQ号@qq.com
SMTP_PASS=16位SMTP授权码
SMTP_FROM_EMAIL=你的QQ号@qq.com
SMTP_FROM_NAME=声浪编辑部
```

- **QQ 邮箱**：网页邮箱 → 设置 → 账号 → 开启「IMAP/SMTP 服务」→ 短信验证后获取 16 位授权码；服务器 `smtp.qq.com`。
- **163 邮箱**：网页邮箱 → 设置 → POP3/SMTP/IMAP → 开启 SMTP → 获取授权码；服务器 `smtp.163.com`。
- **Gmail**：先开启两步验证，再在 Google 账号安全设置中创建「应用专用密码」；服务器 `smtp.gmail.com`。

`SMTP_PASS` 必须填写**授权码**，不要填邮箱登录密码。同时配置 Resend、Brevo、SMTP 时优先级为 Resend > Brevo > SMTP。

### 真实手机短信验证码

短信通道采用通用 Webhook，方便接阿里云、腾讯云或自有网关。设置 `SMS_WEBHOOK_URL` 后，服务端会 POST JSON：

```json
{
  "phone": "13800138000",
  "code": "123456",
  "purpose": "register",
  "expiresInMinutes": 10
}
```

`purpose` 为 `register` 或 `login`。如设置了 `SMS_WEBHOOK_TOKEN`，会带 `Authorization: Bearer <token>`。Webhook 需在 12 秒内返回 2xx；短信网关模板和签名合规由接入的短信服务负责。短信发送失败不会在页面暴露验证码。

### HTTPS 反向代理

使用上面的 Docker Compose 时，Caddy 会自动处理 HTTPS，无需手工配置本节。若选择不用 Docker，可用 Nginx / Caddy 自行反代。

建议只监听 `127.0.0.1:4173`，由 Nginx / Caddy 负责 HTTPS。反代需要保留 Host 并传递真实协议与客户端地址：

```nginx
location / {
    proxy_pass http://127.0.0.1:4173;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

在 `.env` 里设 `TRUST_PROXY=1`、`COOKIE_SECURE=1`，否则跨站来源校验或 Secure Cookie 可能不生效。**只在你自己的受信任代理后面开启 `TRUST_PROXY`**，否则客户端可伪造转发的 IP / 协议。

### 首次正式上线建议

1. 在干净的目录里把 `.env` 的 `APP_ENV` 设为 `production`、设置强 `ADMIN_PASSWORD`、`SEED_DEMO=0`。
2. 配置真实验证通道与 HTTPS 反向代理后启动。
3. 若之前已经用演示模式启动过，修改 `SEED_DEMO` 不会清掉已有演示内容：可以停服后删除 `data/` 目录（会清空全部数据），或用创作者账号登录删除演示投票并替换真实候选。
4. 准备 SQLite 文件的定期备份，检查服务器时间和日志。

### 数据与备份

`data/` 目录包含：

- `soundwave.db`：SQLite 主数据库（含 `users / sessions / verification_codes / polls / candidates / ballots / ballot_items / app_meta`）；
- `.secret`：用于验证码摘要、IP/UA 摘要的随机密钥，请勿泄露。丢失它会使已签发会话和验证码失效（需要重新登录 / 发送验证码），不会丢投票；
- `uploads/`：上传的自定义封面。

备份：停服后复制整个 `data/` 目录；或在 SQLite 运行时使用 `sqlite3 data/soundwave.db ".backup 'backup.db'"`。恢复时停服替换 `data/` 后重启。

### 忘记创作者密码

不需要清空投票数据，在项目目录运行：

```powershell
node scripts/reset-password.mjs creator@soundwave.local "新的安全密码2026"
```

脚本只接受已有创作者邮箱，并会让该账号的旧会话全部退出。注意：通过 `ADMIN_PASSWORD` 修改 `.env` 不会改掉数据库中已创建账号的密码——环境变量只用于首次初始化。也可以用登录弹窗里的「修改密码」在已登录时修改。

### 频率限制与多实例

当前的发码、注册、登录、投票频率限制存放在单进程内存里，重启后会清空；SQLite 数据库适合单机部署。如果要在负载均衡后运行多个实例，需要改用共享存储的限流和共享上传目录，否则用户可能在不同实例上绕过频率限制。大规模公开投票建议在前面再加 WAF、验证码或真实身份核验。

---

## 测试

运行时没有第三方依赖；只有自动化 UI 测试需要 `jsdom`（在 `devDependencies` 中）。

```powershell
# 可选：安装测试依赖（pnpm-workspace.yaml 已设为 hoisted 布局）
pnpm install

# 运行全部测试
pnpm test

# 或分别运行
node tests/api.test.mjs
node tests/submissions.test.mjs
node tests/dom-home.test.mjs
node tests/dom-admin.test.mjs
node --test-force-exit tests/dom-awards.test.mjs
node --test-force-exit tests/dom-submissions.test.mjs
node tests/smtp.test.mjs
```

测试在当前 Node 24.22.3 下的结果：

- `api.test.mjs`：11 项子测试，覆盖注册 / 登录 / 验证码 / 改密码、排序与单选投票、改票不重复计票、同分规则、各类 403/409、投票后候选增删、封面校验、草稿隐私、CSV 导出脱敏、CSRF、路径穿越，以及 `robots.txt`、`sitemap.xml`、canonical 和 `<noscript>` 静态索引；
- `submissions.test.mjs`：6 项子测试，覆盖听众投稿权限与待审核状态、审核队列与投稿人脱敏、通过后加入候选、拒绝、重复投稿，以及分奖已有选票后仍可审核通过、增删候选并重算选票；
- `dom-home.test.mjs`：10 项子测试，在 JSDOM 中加载新首页与脚本，覆盖封面 / 目录视图切换、悬停显影唱片封面、站内关键词搜索并打开专辑，以及界面注册 → 选三张 → 调序 → 提交 → 改票 → 退出 → 错密码 / 正确密码登录 → 演示创作者登录与角色提示；
- `dom-admin.test.mjs`：11 项子测试，在 JSDOM 中加载工作台，走一遍新建投票 → 添加候选（含封面预览 URL）→ 调整顺序 → 编辑 → 设置首页 → 听审投票 → 刷新统计 → 选票后仍可增删候选 → 查看声量构成 → 查看脱敏明细 → 编辑进行中的投票 → 内容速编保存项目及分奖文案 → 打开网络专辑搜索面板。
- `dom-awards.test.mjs`：1 项子测试，创建第二个独立分奖，验证首页分奖总览、切换到不同分奖时只展示它自己的候选与上下文，再切回原分奖仍保留原候选。
- `dom-submissions.test.mjs`：1 项子测试，在 JSDOM 中从听众首页投稿，验证「我的投稿」待审核状态，再在创作者工作台通过投稿并确认候选入列。
- `smtp.test.mjs`：1 项子测试，用本机模拟 SMTP 服务器验证 EHLO、登录、发件人 / 收件人、中文标题编码与验证码正文。

本机环境没有真实 Resend 凭证或短信网关，因此**真实邮件 / 短信发送未作实网联调**；本地演示、验证码校验与失败回退逻辑已测试。上线前请用一个真实收件邮箱 / 手机号做一次发送与接收验收。

---

## 目录结构

```text
soundwave/
├── server.js                 启动 HTTP 服务
├── start.cmd                 Windows 双击启动脚本
├── .env.example              正式部署配置模板
├── Dockerfile                公网部署镜像（应用 + 持久化卷）
├── deploy/
│   ├── docker-compose.yml    app + Caddy 自动 HTTPS
│   └── Caddyfile
├── pnpm-workspace.yaml       测试依赖的扁平化安装配置
├── src/
│   ├── app.js                HTTP API、认证、管理、上传、静态资源
│   ├── config.js             环境变量与默认值
│   ├── db.js                 SQLite 表结构、创作者与演示内容种子
│   ├── covers.js             8 套配色 × 8 种原创自动封面 SVG
│   ├── poll-service.js       排名、票数统计、导出 CSV、社交数据脱敏
│   └── security.js           密码 / 验证码 / 会话 / 限流 / 输入规范化
├── public/
│   ├── index.html            投票首页
│   ├── admin.html            创作者工作台
│   ├── css/                  shared.css / home.css / admin.css
│   ├── js/                   shared.js / home.js / admin.js
│   └── assets/               favicon、占位封面、1200×630 分享封面
├── scripts/reset-password.mjs  重置创作者密码
├── tests/                    API 与 JSDOM 界面交互测试
└── docs/
    ├── DEPLOY.md             公网部署、HTTPS、24 小时运行与搜索收录步骤
    └── screenshots/          实机视觉验收截图
```

运行时首次启动后生成 `data/soundwave.db`、`data/.secret` 与 `data/uploads/`（已在 `.gitignore` 中忽略）。

---

## 常见问题

**为什么页面上的验证码直接显示了？**  
因为还没有配置真实邮件 / 短信通道，且 `APP_ENV=development`。这适合本机演示。设置 `APP_ENV=production` 后演示验证码强制关闭；必须配置 `RESEND_*` 或 `SMS_WEBHOOK_URL`，否则相应的认证通道会被禁用。

**收到选票后还能添加或删除候选吗？**  
可以。当前测试阶段仍可在工作台增删候选与调整展示顺序。删除候选时，相关选票中的这个选择会被移除，其余选择按当前规则重算；没有剩余选择的选票会被删除。更换计分方式和删除整场投票仍然会被锁定。

**一个参与者可以改票吗？**  
可以。截止前再次打开选票弹窗、调整并提交，数据库会覆盖原选票；总票数不变。截止后服务端拒绝改票。

**怎样换首页显示的投票？**  
在「投票管理」里对目标投票点击「设为首页」。同一时间只有一场投票在访客首页展示。

**端口被占用怎么办？**  
在 `.env` 设置新的 `PORT`，或关闭占用端口的程序后重启。

**怎样清空演示数据重来？**  
先停止服务，确认删除的是项目下的 `data/` 目录（不要在保留真实投票时操作），再重新启动即可重新初始化。如果要彻底从空白开始，在首次启动前把 `.env` 的 `SEED_DEMO` 设为 `0`。
