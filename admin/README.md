# Admin Studio（本地生成后台）

只在本机 `127.0.0.1` 运行的定制后台。面向使用者的说明见项目根目录 `后台使用说明.md`。

## 运行

```bash
cd christmas-tree
node admin/server.mjs
# 打开 http://127.0.0.1:8787/admin/
```

或双击根目录的 `启动后台.command`。

## 依赖

- Node.js 18+（本项目在 Node 24 上验证）
- macOS 的 `sips`（照片转 JPG / 缩放）
- Google Chrome（海报截图）
- `playwright-core`：已放在 `admin/node_modules` 供本机使用；如果换电脑或清理了 node_modules：

```bash
cd admin
npm install
```

## 目录

```
admin/
  server.mjs          本地服务器 + API
  config.json         siteBase / branch / remote / port
  public/             后台页面（index.html / app.js / style.css / vendor/qrcode.js）
  out/                生成的海报（gitignored）
  .tmp/               上传临时文件（gitignored）
  node_modules/       playwright-core（gitignored）
```

## API

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| POST | `/api/session` | 创建上传会话 |
| POST | `/api/session/:id/photo?name=` | 原始文件上传 |
| POST | `/api/preview` | 处理照片、写 `gifts/<id>/config.json`、返回本地预览地址 |
| POST | `/api/publish` | `git add/commit/push` + 等 GitHub Pages，返回 jobId |
| POST | `/api/poster` | Playwright 1080×1920 截图，返回 jobId |
| GET | `/api/jobs/:id` | 查询任务进度 |
| GET | `/api/info` | siteBase / 端口 / 海报可用性 |

## 安全

- 只监听 `127.0.0.1`，没有登录；不要改成 `0.0.0.0` 或暴露到公网。
- `/admin/` 静态页也会被 GitHub Pages 托管，但 `app.js` 检测到非本机域名会直接禁用，不会调用 API。
- 客户照片一旦发布就进入公开仓库；页面里有授权勾选，但真正的隐私方案需要私有对象存储 + 后端签名链接。
