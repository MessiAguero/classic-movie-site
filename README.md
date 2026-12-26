# 经典电影推荐 · 每日一部

> 完整开发文档见 [docs/开发文档.md](docs/开发文档.md)（架构、数据迁移、部署、自动更新、排错经验）

前端 GitHub Pages + 后端 Supabase 的每日经典电影网站。

### 双构建产物说明（重要）

仓库同时保留两套前端入口，`package.json` 中命令区分如下：

| 命令 | 产物 | 说明 |
| --- | --- | --- |
| `npm run build`（CI / Pages 正式线上） | `dist/` 纯静态 HTML 站 | `tools/build-static-site.mjs` 生成：每日原版完整页 + 往期 / 海报 / 台词 / 解析 / 联系 / 后台独立页面；**暖纸朱砂「银幕年鉴」视觉体系**（落地页 `archive.html` 由 design-taste-frontend kit 驱动，其余页面自包含暖纸皮肤），零框架原生 JS 渐进增强 |
| `npm run build:app` / `npm run dev`（React 备用入口） | Vite + React SPA | HashRouter（`#/...`），路由级代码拆分 + 外部 `data/movies.json` 按需加载，保留完整登录/注册与后台编辑体验 |

静态正式站页面与功能：

| 页面 | 路径 | 新增实用能力（原功能全部保留） |
| --- | --- | --- |
| 每日推荐 | `index.html`、`daily/<id>.html` | 完整保留每日原版 HTML 版式与插画；新增统一导航、本章目录弹窗、上一期/下一期切换、收藏本片；重型静态概念海报 SVG 自动转懒加载高清 WebP，首屏外板块 `content-visibility` 跳过重排 |
| 往期总览 | `archive.html` | 搜索、年代筛选、只看收藏、4 种排序、**默认海报墙 / 可切细线索引列表**、分批加载（列表模式零图片请求）、精选片单悬停预览 |
| 海报与下载 | `gallery.html` | WebP 缩略图首屏 + 原图高清灯箱（键盘左右切换）、一键下载原图、片名搜索 |
| 经典台词 | `quotes.html` | 原地关键词过滤、一键复制（带反馈 Toast）、随机换一句 |
| 经典解析 | `analyses.html` | 标题/评语关键词过滤、年份下拉筛选、随机挑选 |
| 联系我们 | `contact.html` | Supabase 公开留言与提交（修复原表单 `.name` 冲突并做 HTML 转义防 XSS）、一键复制邮箱/微信 |
| 后台管理 | `admin.html` | Supabase 密码登录 + `is_admin` 校验、PV/UV 统计卡、14 天趋势（并发分页拉取）、留言审核（通过/归档） |

### 视觉体系（design-taste-frontend / tasteskill 2.5.1）

全站采用 dealt 方案 **flour-terracotta + newsreader**：暖纸底 `#f6f1e7`、纸面 `#ebe3d4`、墨色 `#2b241e`、朱砂强调 `#a3472b`；标题字体 `Newsreader`（`--display-tracking: -0.018em`，大字 `-0.025em`），正文字体 `Hanken Grotesk`（回退 `PingFang SC` / `Microsoft YaHei`）。圆角 `soft`、按钮 `solid`、标记 `arc`、动效 `word-highlight`。

两轨并存，互不污染：

- **落地页 `archive.html`**（`body.cmp-page.cmp-landing`）：按 kit 官方顺序加载 `assets/system.css → ui/cards.css → motion/motion.css → layout/layout.css → site.css`，脚本 `assets/system.js` + `assets/motion/motion.js`（module），不加载 `layout.js`。四个整屏区块：photo hero → 往期档案（2 屏：海报墙默认 + 细线列表切换）→ **每日轮动高分片单** peek-list（按 Asia/Shanghai 日期从 ≥90 分、有海报的 69 部经典中每天滑动 3 位选 5 部，看点/评分/16:10 概念海报同步生成；桌面满宽海报，手机列表下方满列海报）→ 选片宣言 word-highlight（中文连排、负字距抵消分词空格、加宽行距与字距），最后是 `footer.closing.g2m`（桌面 1 屏，手机 2 屏：结尾 CTA 居中一屏 + 页脚链接一屏）。
- **工具页与每日原版页**：不加载任何 kit 样式或 JS，只用 `site.css` + `site.js`(defer)，沿用自包含的暖纸 `cmp-navbar`（粘性、四列片单下拉、右侧目录/搜索/主按钮/汉堡）、`cmp-pager`、`cmp-site-foot`；每日原版页的深色原版视觉与内联 SVG 保持原样。

kit 源文件原样保存在 `vendor/taste-kit/`（不修改、不做补丁），构建时 `prepareKit()` 复制到 `public/assets/` 再进 `dist/assets/`。门禁与检查（本机 Chrome 需 `CHROME_PATH` 可用）：

```bash
SKILL="/Users/admin/Desktop/旺财工作台/skills/design-taste-frontend"
node "$SKILL/assets/layout/check.mjs" --url dist/archive.html --profile .taste-skill/chrome-check --sizes 1440x900,1024x768,820x1180,768x1024,390x844
node "$SKILL/scripts/consistency.mjs" dist/archive.html --widths 1440,1024,820,768,390 --rhythm-widths 1440,768,390 --profile .taste-skill/chrome-check --page service --category "经典电影,电影" --primary "阅读今日推荐"
node "$SKILL/scripts/perf.mjs" dist/archive.html --root dist --profile .taste-skill/chrome-check
node "$SKILL/scripts/copy-lint.mjs" dist/archive.html
node "$SKILL/scripts/gate.mjs" dist/archive.html --profile .taste-skill/chrome-check   # 正式门禁（.taste-skill/ 已 gitignore）
```

> 修改 `dist/` 期间不要同时跑上述检查；性能图用 `art/archive-hero-800/1440.webp` 与 `art/featured-N-{640,960}.webp` 响应式变体（`featured-N` 由 `tools/lib/daily-featured.mjs` 按当日片单增量生成），海报缩略图统一 320×427。

通用交互：任意页面点击「搜索」或按 **`⌘K` / `Ctrl+K` / `/`** 唤起全站懒加载搜索弹窗（↑/↓ 选择、Enter 跳转、Esc 关闭）；收藏保存在浏览器 `localStorage`。

图库使用网上真实电影海报（`src/data/gallery.json`，通过
`npm run data:gallery` 抓取，自动回退到手绘海报）。
留言数据保存在 Supabase `messages` 表（见 `supabase/migrations/0003_messages.sql`）。

## 登录与注册

右上角提供 **登录 / 注册**，支持两种模式（自动切换）：

### 本地演示模式（默认，无需 Supabase）

- 数据保存在浏览器 localStorage，开箱即用；

- 注册的新用户自动登录，普通用户无后台权限；
- 后台修改会立即反映到前台（下线 = 从公开页面隐藏）。

### Supabase 模式（正式上线）

配置 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY` 后自动启用：

1. 执行 `supabase/migrations/0002_auth.sql`（profiles 表 + 注册触发器 + RLS）；
2. 创建管理员：

   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=your-password \
   npm run admin:create
   ```

3. 注册用邮箱 + 密码，登录支持邮箱或用户名；管理员登录后进入 `#/admin`，
   编辑内容会同步写回 Supabase `movies` 表（RLS 仅管理员可写）。

## Django 后台（可选后端）

项目另附一套 Django 4.2 后台管理系统（`backend/`），适合需要更完整的
用户 / 分组 / 权限体系的场景：

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py init_roles --seed   # 角色分组 + 超管 admin/admin123 + 导入 75 部数据
.venv/bin/python manage.py runserver            # http://127.0.0.1:8000/admin/
```

内置三个角色：内容编辑（可写不可发布）、内容审核（可发布/下线）、系统管理员（全部权限），
并提供公开只读 REST API（`/api/movies/` 等）。详见 [backend/README.md](backend/README.md)。

## 本地运行

```bash
npm install
npm run build           # 正式静态站 → dist/（自动先执行 prebuild 补年份与 prepareMedia 缩略图/WebP）
npm run assets:prepare  # 单独增量生成 public/posters/thumb/ 与 public/art/（均 gitignore，不提交二进制）
npm run dev             # React 备用入口开发服务 http://localhost:5173（自动先跑 copy-pages.mjs）
npm run build:app       # React 备用入口生产构建 → dist/
npm run preview         # 预览当前 dist/
```

> 部署到 GitHub Pages 的是 `npm run build` 的纯静态站，路由为目录内 `.html` 文件（如 `/archive.html`、`/daily/20261101-hanabi.html`），子路径可正常访问；仅在使用 `build:app` 时路由才是 `#/gallery` 这类 hash 形式。

## 数据来源

75 份历史页面解析自 `tools/parse-html.mjs`（兼容三代版式），产物为 `src/data/movies.json`。

```bash
npm run data:parse   # 重新解析 HTML → movies.json
npm run data:gallery  # 从 DuckDuckGo 抓取电影海报 → gallery.json
npm run data:sync    # 同步到 Supabase（需配置 SUPABASE_URL / SERVICE_ROLE_KEY）
```

## 部署到 GitHub Pages

1. 推送仓库到 GitHub，分支 `main`；
2. Settings → Pages → Source 选择 **GitHub Actions**；
3. 推送即触发 `.github/workflows/deploy.yml` 自动构建部署；
4. 访问 `https://<username>.github.io/<repo>/`。

> 正式静态站使用真实 `.html` 路径，GitHub Pages 任意子路径均可直接访问；React 备用入口（`build:app`）才使用 hash 路由（`#/gallery`）。

## 接入 Supabase

1. 在 [supabase.com](https://supabase.com) 创建项目；
2. 在 SQL Editor 执行 `supabase/migrations/0001_init.sql`（建表 + RLS + Storage 桶 + 每日发布 cron）；
3. 配置环境变量（参考 `.env.example`），执行 `npm run data:sync` 导入历史数据；
4. 前端默认读取本地 `movies.json`，如需切换为 Supabase 实时数据：
   - 在 `src/lib/store.ts` 中将数据源替换为 `supabase.from('movies').select('*')` 查询；
   - 将 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY` 配置到构建环境。

## 每日更新

- Supabase `pg_cron` 每天 00:00（Asia/Shanghai）自动把当日电影置为 `published`；
- 首页默认展示 `date = 今天` 的已发布电影，无记录时回退到最近一部。

## 每天自动更新（本地 WorkBuddy → 仓库 → 首页）

新电影推荐由 WorkBuddy 在本机生成 HTML，自动更新链路：

```text
WorkBuddy 生成 movie-recommend-YYYYMMDD.html
        ↓  macOS 定时任务（launchd，每天 0/6/12/18 点）
tools/daily-sync.sh
   ├─ 复制新 HTML → source-html/
   ├─ npm run data:parse（生成 movies.json）
   ├─ npm run data:gallery（新电影抓海报）
   └─ git commit + push
        ↓
GitHub Actions（deploy.yml）自动构建部署到 Pages
        ↓
首页按当天日期展示最新推荐
```

### 一次性准备

1. 在 GitHub 创建仓库，然后：

   ```bash
   gh auth login                    # 浏览器授权（仅需一次）
   ./tools/deploy-github.sh          # 自动建仓、推送、启用 Pages、输出公网地址
   ```

   或手动方式：

   ```bash
   git remote add origin <你的仓库地址>
   git push -u origin main
   ```

2. 启用 GitHub Pages：仓库 Settings → Pages → Source 选 **GitHub Actions**。

### Supabase 云端存储（可选增强）

1. 在 [supabase.com](https://supabase.com) 免费创建项目；
2. SQL Editor 依次执行 `supabase/migrations/0001_init.sql` 与 `0002_auth.sql`；
3. 配置环境变量后同步 76 部历史数据：

   ```bash
   export SUPABASE_URL=你的项目URL
   export SUPABASE_SERVICE_ROLE_KEY=你的service_role密钥
   npm run data:sync
   ```

4. `0001_init.sql` 内含 pg_cron，每天零点自动把当日电影置为已发布；
5. 前端如需直连 Supabase，把 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`
   配置到 GitHub Actions 环境变量（Settings → Secrets and variables → Actions）。

### 安装定时任务（macOS）

```bash
npm run automation:install
npm run automation:check
```

每天 00:10 / 06:00 / 12:00 / 18:00 自动检查并同步，日志在
`~/Library/Logs/classic-movie-site/`。安装脚本会按当前仓库路径生成
LaunchAgent；仓库移动后重新运行 `npm run automation:install` 即可。
也可以手动执行：

```bash
./tools/daily-sync.sh           # 同步 + 推送
DRY_RUN=1 ./tools/daily-sync.sh # 只同步不推送
```

说明：首页日期按当天匹配，某天没有新文件时自动显示最近一部，不会报错。

### 自检与自动修复

同步这一步失败过就没人发现，是这条链路最脆的地方。`tools/self-check.sh`
每小时（以及 WorkBuddy 生成新页面时）自检一次：

```bash
npm run self:check                  # 自检 + 自动修复
npm run self:check -- --check-only  # 只自检，不改动任何东西
npm run sync:check                  # 只查同步时效
```

1. **同步时效自检**：沿 WorkBuddy → `source-html/` → `movies.json` → 提交 →
   推送 → 线上站点逐段核对，发现卡住就自动补齐并复核；
2. **海报自检**：检查错误搭配、横版剧照、缩略图、重复图，发现即自动换图并复检。

报告写入 `output/self-check.md`，日志在 `/tmp/classicmovie-selfcheck.log`。
细节见 [docs/自检机制.md](docs/自检机制.md)。

## 海报自检（每天自动校验并纠错）

每天自动检查全站海报有没有错，发现错误就重新抓可信图源替换掉。详细机制见
[docs/海报自检机制.md](docs/海报自检机制.md)。

```bash
npm run poster:qa      # 自检 → 有错就修 → 复检 → 提交推送
npm run poster:check   # 只巡检（有硬错误时退出码 1）
npm run poster:fix     # 自动纠错替换
```

会检查：文件缺失/无法访问、内容不是图片、体积过小、分辨率不足、
**横版剧照被当成竖版海报**、**来源与片名对不上的错图**、
**只对得上年份、片名对不上（疑似配了同年的另一部电影）**、两部电影共用同一张图、
图源可信度、扩展名与真实格式是否一致。

自动纠错优先取 TMDB 官方图（配置 `TMDB_API_KEY` 后启用），
其次 Bing 图片 → 维基百科 → DuckDuckGo；每个候选都要通过
「能下载 + 是竖版 + 够清晰 + **片名对得上**」的严格校验才会被采用，
校验不过就宁可不换，避免越修越错。

站内 `movies.json` 的英文片名常是脏数据，因此用 `src/data/poster-aliases.json`
保存每部电影的可信别名（自动解析 + 人工维护），自检据此要求「海报来源必须出现片名」：

```bash
npm run poster:aliases   # 解析/补充可信片名别名
```

报告写入 `output/poster-audit.json` / `.md` 与 `output/poster-fix-log.json`。

定时巡检（每天 03:30）：

```bash
npm run automation:install
npm run automation:check
```

## 目录结构

```text
vendor/taste-kit/        design-taste-frontend kit 原样副本（仅 archive.html 使用，构建时复制到 dist/assets/）
tools/
  build-static-site.mjs  正式静态站构建（生成 dist/）
  prepare-assets.mjs     缩略图 WebP + 概念海报 SVG → WebP + 外部 movies.json
  lib/page-optimize.mjs  SVG 安全提取、内联样式压缩、海报替换、外部数据写入
  lib/daily-page.mjs     每日原版页增强（导航 / 目录 / 分页 / 延迟埋点）
  static-assets/         静态站共享 site.css / site.js / contact.js / admin.js（密钥占位符，构建时注入）
  copy-pages.mjs         React 入口的 public/daily 与增强资产同步
  parse-html.mjs         HTML → 结构化 JSON 解析器
  check-posters.mjs      海报自检（每天巡检全站海报）
  fix-posters.mjs        海报自动纠错替换
  poster-qa.sh           自检 + 纠错 + 提交的完整流程
src/                     React 备用前端（路由懒加载，store.ts 异步拉取 data/movies.json）
public/posters/          原始高清海报（永久保留供下载）；thumb/ 为本地生成 WebP 缩略图
output/                  仅保留自检/巡检报告；历史验证截图不再入库
supabase/                migrations/0001_init.sql + schema-sync.mjs
.github/workflows/deploy.yml
```
