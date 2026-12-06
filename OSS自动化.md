# 阿里云 OSS × GitHub 自动同步

一句话：以后改 `vendor/mediapipe` 或 `vendor/models` 里的文件，push 到 GitHub，GitHub Actions 自动把它们传到阿里云 OSS。**不用再打开阿里云控制台手动传。**

---

## 一、现在谁管什么

| 东西 | 放在哪 | 由谁托管 |
| --- | --- | --- |
| 页面：HTML / CSS / JS / 照片 / 礼物 | GitHub 仓库 | GitHub Pages |
| 手势大文件：wasm + 模型（约 17MB） | OSS 桶 `shengdanadd`（北京） | 阿里云 OSS |
| 代码 | GitHub 仓库 | GitHub |

**为什么不整站放 OSS：** OSS 默认域名会给 `.html` 强制加「下载」响应头，网页打不开；要用自己的域名访问还得先备案。所以页面继续留在 GitHub Pages，只把 17MB 的二进制文件放 OSS——国内下载快很多，也不用备案。

**注意：** OSS 上的路径必须保持下面这样，因为 `index.html` 和 `js/gestures.js` 里写死了这些 URL：

```
mediapipe/vision_bundle.mjs
mediapipe/wasm/vision_wasm_internal.js
mediapipe/wasm/vision_wasm_nosimd_internal.js
mediapipe/wasm/vision_wasm_internal.wasm
mediapipe/wasm/vision_wasm_nosimd_internal.wasm
models/hand_landmarker.task
```

---

## 二、一次性配置（约 10 分钟）

### 第 1 步 · 建一个「只会传文件」的子账号

1. 打开 [RAM 访问控制](https://ram.console.aliyun.com/users)。
2. **用户 → 创建用户**。
3. 登录名填 `github-actions`，勾选 **「使用永久 AccessKey 访问」**。
   - 不要勾选「控制台访问」，这个账号只给机器人用，不需要登录控制台。

### 第 2 步 · 给它一条只针对这个桶的权限

1. 左侧 **权限策略 → 创建策略**。
2. 选 **脚本编辑**，把下面整段贴进去（策略名称填 `oss-christmas-tree-sync`）：

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "oss:PutObject",
        "oss:GetObject"
      ],
      "Resource": [
        "acs:oss:*:*:shengdanadd/*"
      ]
    }
  ]
}
```

这条策略的意思是：**只能往 `shengdanadd` 这个桶里读写对象，别的桶、别的云产品一律碰不到。**

> 以后如果改成 `ossutil sync --delete`，还需要加 `oss:ListObjects`（Resource 写桶名本身 `acs:oss:*:*:shengdanadd`）和 `oss:DeleteObject`。现在的脚本用 `cp`，不需要。

### 第 3 步 · 把策略授权给子账号

**用户 → github-actions → 权限管理 → 新增授权**，选上面创建的 `oss-christmas-tree-sync`。

### 第 4 步 · 拿 AccessKey

**用户 → github-actions → 认证管理 → AccessKey → 创建 AccessKey**。

会得到两个值：

- `AccessKey ID`（形如 `LTAI5t...`）
- `AccessKey Secret`（**只显示这一次**，关掉就看不到了）

> Secret 只存在你本机和 GitHub Secrets 里。不要写进代码、不要发群里、不要贴进聊天窗口。

### 第 5 步 · 填进 GitHub

打开仓库 **Settings → Secrets and variables → Actions → New repository secret**，加两条：

| Name | Secret |
| --- | --- |
| `OSS_ACCESS_KEY_ID` | 第 4 步的 AccessKey ID |
| `OSS_ACCESS_KEY_SECRET` | 第 4 步的 AccessKey Secret |

名字必须一模一样（全大写、下划线）。填完 `git push` 一次或手动跑一次，就生效了。

---

## 三、平时怎么用

**正常情况下什么都不用做。** 只要 push 的改动碰到了这两个目录，Actions 自己会跑：

- `vendor/mediapipe/**`
- `vendor/models/**`

改页面、改文案、发礼物都不会触发（省额度、也避免误传）。

### 第一次：先演练

1. 仓库 **Actions → 同步资源到阿里云 OSS → Run workflow**。
2. `dry_run` **保持勾选**，点绿色的 **Run workflow**。
3. 看日志：应该打印 6 个 `→ ...`，最后 `演练完成：6 个对象，未写入。`

确认没报错后，再跑一次并**取消勾选** `dry_run`，就会真正上传并自动校验。

---

## 四、跑完怎么确认

workflow 最后一步 `线上校验` 会拿 **线上 ETag 和本地文件 MD5** 逐个比对，同时检查 Content-Type 和 CORS。6 个都打 `✓` 才算成功：

```
✓ mediapipe/vision_bundle.mjs  application/javascript  b8f8efdc…
✓ models/hand_landmarker.task  application/octet-stream  15318430…
校验通过：6 个对象与仓库一致，Content-Type 和 CORS 都正常。
```

也可以自己在浏览器里开一个看看：

<https://shengdanadd.oss-cn-beijing.aliyuncs.com/mediapipe/wasm/vision_wasm_internal.js>

能下载到 201KB 的 js 就说明桶是通的，浏览器直接打开会「下载」而不是显示，这是 OSS 默认域名的正常行为，不影响网页里 `fetch` 加载。

---

## 五、本地手动跑（可选）

只有想不经过 GitHub 直接传的时候才用：

```bash
# 1. 装 ossutil（macOS Apple 芯片）
curl -o /tmp/ossutil.zip https://gosspublic.alicdn.com/ossutil/v2/2.3.0/ossutil-2.3.0-mac-arm64.zip
unzip -o /tmp/ossutil.zip -d /tmp/ossutil
sudo install -m 755 /tmp/ossutil/ossutil-2.3.0-mac-arm64/ossutil /usr/local/bin/ossutil

# 2. 传（在当前终端里 export，命令历史里不要留 Secret）
cd ~/Desktop/一些项目的尝试/christmas-tree
export OSS_ACCESS_KEY_ID=...
export OSS_ACCESS_KEY_SECRET=...
bash scripts/oss-sync.sh            # 真传
DRY_RUN=true bash scripts/oss-sync.sh   # 只演练
bash scripts/oss-verify.sh          # 校验线上
```

---

## 六、出问题看这里

| 日志里的报错 | 原因 | 怎么修 |
| --- | --- | --- |
| `AccessDenied` / `You do not have write permission` | 策略没授权、Resource 写错桶名 | 回第 2、3 步检查，Resource 结尾要有 `/*` |
| `InvalidAccessKeyId` | AK 复制错，或被禁用/删除 | RAM 里确认状态，重新复制 |
| `SignatureDoesNotMatch` | Secret 复制时多了空格/换行 | 删掉 GitHub Secret 重建，粘贴时别带空格 |
| `还没有配置 OSS_ACCESS_KEY_ID` | Secrets 名字不对或没加 | 第 5 步，注意大小写和下划线 |
| 上传成功但网页还是旧文件 | 浏览器缓存（默认 1 小时） | 强制刷新；急着生效就把 `CACHE_CONTROL` 改成 `no-cache` 再跑，或给 URL 加 `?v=2` |
| `校验失败 ... ETag=... 本地 MD5=...` | OSS 上不是这一版，或上传中断 | 重跑 workflow；仍失败就看上传步骤有没有报错 |
| `Connection reset` / 请求超时 | 跨境网络抖动 | 脚本带 3 次重试，直接重跑 |

---

## 七、安全守则

1. AccessKey 只放 **GitHub Secrets**，不进仓库、不进截图、不进聊天。
2. 子账号只给这一个桶的 `PutObject` / `GetObject`。万一泄露，别人最多能改这 6 个文件，碰不到你的服务器和账号。
3. 怀疑泄露：RAM → 用户 → 禁用或删除该 AccessKey，**再建一个新的**，更新 GitHub Secret。旧的立刻失效。
4. 想更安全可以之后升级成 OIDC 免密钥（GitHub 临时凭证换 STS），但配置更绕，现在这套够用。

---

## 八、涉及的文件

| 文件 | 作用 |
| --- | --- |
| `.github/workflows/deploy-oss.yml` | 触发条件、安装 ossutil、上传、校验 |
| `scripts/oss-sync.sh` | 6 个文件 → OSS 的映射，显式设置 Content-Type 和缓存头 |
| `scripts/oss-verify.sh` | 线上 ETag / Content-Type / CORS 校验（只读） |

改桶名或地域：改 `.github/workflows/deploy-oss.yml` 顶部的 `OSS_BUCKET` / `OSS_ENDPOINT` / `OSS_REGION`，以及两个脚本里的默认值；同时要改 `index.html`、`js/gestures.js` 里的 URL。
