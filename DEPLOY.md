# 部署说明 · Grand Luxury Tree

本目录是 [Timo8848/gesture-Christmas_tree-3d_with_photo](https://github.com/Timo8848/gesture-Christmas_tree-3d_with_photo)
的本地部署版，已做「离线可用 + 本地相册」改造。

## 打开方式

```bash
cd christmas-tree
python3 serve.py            # 访问 http://localhost:8000
```

或者直接双击本目录里的 **`启动.command`**（会自动开浏览器）。

> 必须用 HTTP 打开，不能双击 `index.html`：ES Modules 会被 `file://` 拦掉，
> 摄像头也只在 localhost / https 这类安全上下文里可用。

## 视频演示的操作

| 动作 | 效果 |
| --- | --- |
| ✊ 握拳 | 粒子聚合成圣诞树 |
| 🖐️ 张开手掌 | 炸裂成星云，左右移手转视角 |
| 🤏 拇指与食指捏合 | 随机抓一张照片放大到镜头前 |
| 鼠标拖拽 / 滚轮 | 旋转 / 缩放（没有摄像头也能玩） |
| `T` / `S` | 手动聚树 / 散开 |
| `D` | 显示手势原始数值（调阈值时用） |
| `H` | 隐藏界面 |

浏览器第一次会弹摄像头授权，点「允许」。**拒绝也不影响**树的显示，只是没有手势。

## 换成自己的照片

两种方式，任选：

1. **页面内上传（最快）**：右上角 `Select Files` 选图，或 `Select Folder` 选整个文件夹。
   照片只在浏览器内存里，不会写入服务器。
2. **放进目录（持久）**：把图片放进 `images/`，编辑 `images/manifest.json`
   列出文件名（相对 `images/` 的路径）：

   ```json
   ["samples/sample-01.jpg", "my-photo-01.jpg", "my-photo-02.png"]
   ```

   刷新页面即可。`images/` 已被 `.gitignore` 忽略，不会被误提交。

支持 JPG / PNG / WebP；HEIC 需要先转成 JPG。

## 与上游的差异

| 改动 | 原因 |
| --- | --- |
| `vendor/` 内置 three.js 0.160、MediaPipe Tasks Vision 0.10.3、wasm、手势模型、Cinzel 字体 | 原版依赖 jsdelivr / Google Fonts / Google 存储；国内网络下模型经常拉不下来，手势会整个失效。现在断网也能跑 |
| `index.html` 的 importmap 改为 `./vendor/` 相对路径 | 本地加载 |
| `js/gestures.js` 用 `import.meta.url` 解析 vendor 路径 | 换端口 / 换子目录不用改代码 |
| `js/gestures.js` GPU 初始化失败时回退 CPU | 少数机器（含无头浏览器）GPU 后端不可用，回退后手势仍可用，只是慢几毫秒 |
| `images/manifest.json` + `images/samples/` | 示例照片本地化，消除启动时 `manifest.json` 的 404 |
| `css/fonts.css` + `vendor/fonts/` | 字体本地化，断网不退回 Times New Roman |
| `serve.py` / `启动.command` | 一条命令起服务，并修正 `.wasm` 的 MIME（MIME 错了 MediaPipe 无法流式编译） |
| favicon（内联 SVG） | 消除 `/favicon.ico` 的 404 |

手势阈值仍集中在 `js/config.js` 的 `gestures`：

```js
fistExtensionRatio: 1.5,   // 低于它 → 握拳
openExtensionRatio: 1.7,   // 高于它 → 张开
pinchRatio: 0.35,          // 低于它 → 捏合
minHandSize: 0.02,         // 手太远时忽略
```

按 `D` 可以实时看到 `size / ext / pinch` 三个原始值，再按需微调。

## 自动化验证

```bash
node ../_verify/run.cjs
```

21 项检查：

- 真实链路：WebGL 画布、真实 MediaPipe 模型与 wasm 下载、摄像头流、3 张照片、页面内上传、无 4xx、所有资源来自本地。
- 手势链路：拦截 MediaPipe 模块注入合成的 21 点手部关键点，走**真实的** `processGestures`，
  验证 张开→SCATTER、握拳→TREE、捏合→FOCUS（照片 scale 4.5、世界坐标落到镜头前 (0,2,35)）、
  撤回握拳→重新聚树。

> 说明：验证用的是合成关键点，不是真人手势。真实模型能加载、推理循环在跑，
> 但「真手在摄像头前」这一步需要人来完成。

截图产物在同级 `_verify/`：

- `01-real-tree.png` 真实链路首屏
- `02-gesture-scatter.png` 张开
- `03-gesture-fist-tree.png` 握拳
- `04-gesture-pinch-photo.png` 捏合放大照片

## 阿里云 OSS（大文件）与自动同步

`vendor/mediapipe/wasm`、`vendor/models/hand_landmarker.task` 这 17MB 不在 GitHub Pages 上，
而是放在阿里云 OSS 桶 `shengdanadd`（北京），页面仍由 GitHub Pages 托管。

改完这些文件后不必再手动打开 OSS 控制台：push 到 `main` 会自动触发
`.github/workflows/deploy-oss.yml` 上传并校验 ETag / Content-Type / CORS。

首次配置（建 RAM 子账号、填 Secrets）见 **[OSS自动化.md](OSS自动化.md)**。

## 许可

上游为 MIT，可商用。照片素材仅作占位示例，请替换为自己的图片。
