/**
 * 圣诞树定制后台（本地）
 *
 * 只做三件事：
 *   1. 收照片、压缩成统一尺寸；
 *   2. 写 gifts/<id>/config.json + photos/；
 *   3. 可选：git add/commit/push，等 GitHub Pages 更新，生成海报。
 *
 * 只监听 127.0.0.1，不对外网开放；不需要登录。
 * 启动：双击「启动后台.command」，或 node admin/server.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const TMP_DIR = path.join(__dirname, '.tmp');
const OUT_DIR = path.join(__dirname, 'out');
const KEYS_DIR = path.join(__dirname, 'keys');
const CONFIG_FILE = path.join(__dirname, 'config.json');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const DEFAULTS = {
    port: 8787,
    siteBase: 'https://addzhy.github.io/christmas-tree',
    branch: 'main',
    remote: 'origin',
};

let settings = { ...DEFAULTS };
try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
} catch {
    // 没有配置文件就用默认值
}
settings.siteBase = String(settings.siteBase || '').replace(/\/+$/, '');

let PORT = settings.port;

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.task': 'application/octet-stream',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
};

const ALLOWED_PALETTES = new Set(['pink', 'gold', 'frost']);
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);

/* ---------- 小工具 ---------- */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function json(res, status, data) {
    const body = JSON.stringify(data);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
}

function fail(res, status, message) {
    json(res, status, { error: message });
}

function readBody(req, maxBytes = 30 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > maxBytes) {
                reject(new Error('文件太大（单张上限 30MB）'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

async function readJson(req) {
    const raw = await readBody(req, 1024 * 1024);
    if (!raw.length) return {};
    try {
        return JSON.parse(raw.toString('utf8'));
    } catch {
        throw new Error('请求格式不是合法 JSON');
    }
}

function safeJoin(base, relative) {
    const target = path.normalize(path.join(base, relative));
    if (target !== base && !target.startsWith(base + path.sep)) return null;
    return target;
}

function safeId(id) {
    return typeof id === 'string' && /^[a-z0-9][a-z0-9-]{2,30}$/.test(id);
}

function cleanText(value, max) {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, max);
}

function newGiftId() {
    return 'g-' + crypto.randomBytes(4).toString('hex');
}

/* ---------- 照片加密 ---------- */

// 客户照片在仓库里只存密文：AES-256-GCM，每张图独立 IV。
// 密钥只放进客户链接的 # 后面（浏览器不会把 # 之后的内容发给服务器），
// 所以翻仓库、爬虫、搜索引擎拿到的都只是乱码。
const ENC_MAGIC = Buffer.from('XG01');   // 文件头，认格式用
const ENC_ALGO = 'aes-256-gcm';
const KEY_BYTES = 32;

function encryptPhoto(plain, key) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ENC_ALGO, key, iv);
    const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    return Buffer.concat([ENC_MAGIC, iv, body]);
}

// 密钥单独存在 admin/keys/，已 gitignore；丢了就无法为旧图片生成链接
async function writeGiftKey(id, keyToken) {
    await fsp.mkdir(KEYS_DIR, { recursive: true });
    await fsp.writeFile(
        path.join(KEYS_DIR, `${id}.json`),
        JSON.stringify({ id, key: keyToken, createdAt: new Date().toISOString() }, null, 2) + '\n',
        { mode: 0o600 }
    );
}

async function readGiftKey(id) {
    try {
        const data = JSON.parse(await fsp.readFile(path.join(KEYS_DIR, `${id}.json`), 'utf8'));
        return typeof data.key === 'string' && data.key ? data.key : null;
    } catch {
        return null;
    }
}

async function ensureDirs() {
    await fsp.mkdir(TMP_DIR, { recursive: true });
    await fsp.mkdir(OUT_DIR, { recursive: true });
}

async function serveFile(res, filePath) {
    if (!filePath) return fail(res, 404, 'Not found');
    let stat;
    try {
        stat = await fsp.stat(filePath);
    } catch {
        return fail(res, 404, 'Not found');
    }
    if (!stat.isFile()) return fail(res, 404, 'Not found');

    const ext = path.extname(filePath).toLowerCase();
    const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
    };
    if (ext === '.html') {
        // 后台页面不索引
        headers['X-Robots-Tag'] = 'noindex, nofollow';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
}

async function serveStatic(req, res, url) {
    let pathname;
    try {
        pathname = decodeURIComponent(url.pathname);
    } catch {
        return fail(res, 400, 'Bad path');
    }

    if (pathname === '/admin') {
        // 带斜杠，页面里的相对资源（style.css / app.js）才能正确解析
        res.writeHead(301, { Location: '/admin/' });
        return res.end();
    }
    if (pathname === '/admin/') {
        return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }
    if (pathname.startsWith('/admin/out/')) {
        return serveFile(res, safeJoin(OUT_DIR, pathname.slice('/admin/out/'.length)));
    }
    if (pathname.startsWith('/admin/')) {
        return serveFile(res, safeJoin(PUBLIC_DIR, pathname.slice('/admin/'.length)));
    }

    if (pathname === '/') pathname = '/index.html';
    const top = pathname.split('/')[1];
    const allowed = new Set(['index.html', 'js', 'css', 'vendor', 'images', 'gifts', 'assets']);
    if (!allowed.has(top)) return fail(res, 404, 'Not found');

    return serveFile(res, safeJoin(ROOT, pathname));
}

/* ---------- 任务 ---------- */

const jobs = new Map();

function startJob(fn) {
    const id = 'j-' + crypto.randomBytes(5).toString('hex');
    const job = { id, status: 'running', steps: [], result: null, error: null, createdAt: Date.now() };
    jobs.set(id, job);

    // 顺手清掉一小时前的任务
    for (const [key, value] of jobs) {
        if (Date.now() - value.createdAt > 60 * 60 * 1000) jobs.delete(key);
    }

    (async () => {
        const step = (text) => job.steps.push({ text, at: Date.now() });
        try {
            job.result = await fn(step);
            job.status = 'done';
        } catch (err) {
            job.status = 'error';
            job.error = err?.message || String(err);
            console.error('[admin] job failed:', job.error);
        }
    })();

    return id;
}

/* ---------- 照片 / 预览 ---------- */

async function sessionDir(sessionId) {
    if (typeof sessionId !== 'string' || !/^[a-f0-9-]{36}$/.test(sessionId)) return null;
    return path.join(TMP_DIR, sessionId);
}

async function readSession(sessionId) {
    const dir = await sessionDir(sessionId);
    if (!dir) throw new Error('上传会话不存在，请刷新页面重试');
    try {
        return JSON.parse(await fsp.readFile(path.join(dir, 'session.json'), 'utf8'));
    } catch {
        throw new Error('上传会话不存在，请刷新页面重试');
    }
}

async function writeSession(sessionId, data) {
    const dir = await sessionDir(sessionId);
    await fsp.writeFile(path.join(dir, 'session.json'), JSON.stringify(data, null, 2));
}

async function createSession() {
    const sessionId = crypto.randomUUID();
    const dir = path.join(TMP_DIR, sessionId);
    await fsp.mkdir(dir, { recursive: true });
    await writeSession(sessionId, { photos: [] });
    return sessionId;
}

async function addPhoto(sessionId, name, buffer) {
    const session = await readSession(sessionId);
    if (session.photos.length >= 12) throw new Error('最多 12 张照片');

    const ext = path.extname(name || '').toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
        throw new Error('只支持 JPG / PNG / WebP / HEIC');
    }
    if (!buffer.length) throw new Error('空文件');

    const photoId = crypto.randomBytes(8).toString('hex');
    const file = photoId + ext;
    const dir = path.join(TMP_DIR, sessionId);
    await fsp.writeFile(path.join(dir, file), buffer);

    session.photos.push({ id: photoId, file, name: name || file, size: buffer.length });
    await writeSession(sessionId, session);
    return { photoId, name: name || file, size: buffer.length };
}

async function buildGift(body) {
    const id = cleanText(body.id, 32).toLowerCase();
    if (!safeId(id)) throw new Error('客户 ID 只能用 3–31 位小写字母、数字和短横线');
    if (fs.existsSync(path.join(ROOT, 'gifts', id))) {
        // 允许覆盖上一次预览；发布后再次覆盖会更新客户看到的页面
        await fsp.rm(path.join(ROOT, 'gifts', id), { recursive: true, force: true });
    }

    const title = cleanText(body.title, 40) || 'For You';
    const eyebrow = cleanText(body.eyebrow, 60);
    const palette = ALLOWED_PALETTES.has(body.palette) ? body.palette : 'pink';

    const session = await readSession(body.sessionId);
    const byId = new Map(session.photos.map((p) => [p.id, p]));
    const ids = Array.isArray(body.photoIds) ? body.photoIds : [];
    if (!ids.length) throw new Error('至少上传 1 张照片');
    if (ids.length > 12) throw new Error('最多 12 张照片');

    const photos = [];
    for (const photoId of ids) {
        const meta = byId.get(photoId);
        if (!meta) throw new Error('有一张照片找不到，请重新上传');
        photos.push(meta);
    }

    const giftDir = path.join(ROOT, 'gifts', id);
    const photosDir = path.join(giftDir, 'photos');
    await fsp.mkdir(photosDir, { recursive: true });

    const key = crypto.randomBytes(KEY_BYTES);
    const keyToken = key.toString('base64url');

    const names = [];
    for (let i = 0; i < photos.length; i++) {
        const input = path.join(TMP_DIR, body.sessionId, photos[i].file);
        const baseName = String(i + 1).padStart(2, '0');
        const plainPath = path.join(photosDir, baseName + '.jpg');
        const encPath = path.join(photosDir, baseName + '.enc');

        try {
            // 只缩小、不放大：小图保持原尺寸，大图长边压到 1600
            let resize = ['-Z', '1600'];
            try {
                const probe = await execFileAsync(
                    'sips',
                    ['-g', 'pixelWidth', '-g', 'pixelHeight', input],
                    { timeout: 15000 }
                );
                const w = Number((probe.stdout.match(/pixelWidth:\s*(\d+)/) || [])[1] || 0);
                const h = Number((probe.stdout.match(/pixelHeight:\s*(\d+)/) || [])[1] || 0);
                if (w && h && Math.max(w, h) <= 1600) resize = [];
            } catch {
                // 读不到尺寸就按大图处理
            }

            await execFileAsync('sips', [
                '-s', 'format', 'jpeg',
                ...resize,
                '-s', 'formatOptions', '82',
                input,
                '--out', plainPath,
            ], { timeout: 30000 });
        } catch (err) {
            const reason = (err.stderr || err.message || '').toString().trim().split('\n')[0];
            throw new Error(`照片处理失败：${photos[i].name}${reason ? '（' + reason + '）' : ''}`);
        }

        const stat = await fsp.stat(plainPath).catch(() => null);
        if (!stat || stat.size < 500) throw new Error(`照片处理失败：${photos[i].name}`);

        // 压缩后的 JPEG 立刻加密成 .enc，明文不落进 gifts/（也就不会进 git）
        const plain = await fsp.readFile(plainPath);
        await fsp.writeFile(encPath, encryptPhoto(plain, key));
        await fsp.rm(plainPath, { force: true });
        names.push(baseName + '.enc');
    }

    const generatedAt = new Date().toISOString();
    const config = { v: 2, enc: ENC_ALGO, title, eyebrow, palette, photos: names, generatedAt };
    await fsp.writeFile(path.join(giftDir, 'config.json'), JSON.stringify(config, null, 2) + '\n');
    await writeGiftKey(id, keyToken);

    return {
        id,
        title,
        eyebrow,
        palette,
        photos: names.length,
        encrypted: true,
        generatedAt,
        localUrl: `http://127.0.0.1:${PORT}/?id=${id}&preview=1#k=${keyToken}`,
        liveUrl: `${settings.siteBase}/?id=${id}#k=${keyToken}`,
    };
}

/* ---------- 发布 ---------- */

async function git(args, timeout = 180000) {
    try {
        const { stdout, stderr } = await execFileAsync('git', args, {
            cwd: ROOT,
            timeout,
            env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
            maxBuffer: 4 * 1024 * 1024,
        });
        return { stdout, stderr };
    } catch (err) {
        const detail = (err.stderr || err.stdout || err.message || '').toString().trim();
        throw new Error(detail.split('\n').slice(-3).join('\n'));
    }
}

async function waitForPages(id, generatedAt, step) {
    step('等待 GitHub Pages 部署（通常 30–90 秒）…');
    const deadline = Date.now() + 150000;
    while (Date.now() < deadline) {
        try {
            const res = await fetch(
                `${settings.siteBase}/gifts/${id}/config.json?ts=${Date.now()}`,
                { cache: 'no-store', signal: AbortSignal.timeout(10000) }
            );
            if (res.ok) {
                const data = await res.json();
                if (data.generatedAt === generatedAt) return;
            }
        } catch {
            // 页面还在部署 / 网络抖动，继续等
        }
        await sleep(3000);
    }
    throw new Error('已经推送，但 GitHub Pages 还没更新。通常再等 30–60 秒刷新客户链接即可。');
}

async function publishGift(id, step) {
    if (!safeId(id)) throw new Error('客户 ID 不合法');
    const giftDir = path.join(ROOT, 'gifts', id);
    if (!fs.existsSync(path.join(giftDir, 'config.json'))) throw new Error('本地没有这个礼物，请先生成预览');

    // 先确认密钥还在，避免推完才发现链接拼不出来
    const keyToken = await readGiftKey(id);
    if (!keyToken) {
        throw new Error('找不到这个礼物的照片密钥，请重新生成预览再发布（密钥只保存在本机 admin/keys/）');
    }

    step('提交到本机 git…');
    await git(['add', `gifts/${id}`]);

    try {
        await git(['commit', '-m', `gift: ${id}`]);
    } catch (err) {
        // 没有变化时不阻断，继续推送
        if (!/nothing to commit|no changes added/i.test(err.message)) throw err;
        step('内容没有变化，跳过 commit');
    }

    step('推送到 GitHub…');
    await git(['push', settings.remote, settings.branch]);

    const config = JSON.parse(await fsp.readFile(path.join(giftDir, 'config.json'), 'utf8'));
    await waitForPages(id, config.generatedAt, step);

    return { id, liveUrl: `${settings.siteBase}/?id=${id}#k=${keyToken}` };
}

/* ---------- 海报 ---------- */

async function renderPoster(id, step) {
    if (!safeId(id)) throw new Error('客户 ID 不合法');
    if (!fs.existsSync(path.join(ROOT, 'gifts', id, 'config.json'))) {
        throw new Error('本地没有这个礼物，请先生成预览');
    }
    if (!fs.existsSync(CHROME)) {
        throw new Error('没有找到 Google Chrome，暂时不能自动生成海报');
    }

    let chromium;
    try {
        ({ chromium } = await import('playwright-core'));
    } catch {
        throw new Error('海报组件没有安装，请让开发者补一下 playwright-core');
    }

    step('启动浏览器…');
    const browser = await chromium.launch({
        executablePath: CHROME,
        headless: true,
        args: ['--enable-unsafe-swiftshader', '--no-first-run', '--disable-background-timer-throttling'],
    });

    try {
        const context = await browser.newContext({
            viewport: { width: 1080, height: 1920 },
            deviceScaleFactor: 1,
            locale: 'zh-CN',
        });
        const page = await context.newPage();

        // 预览模式不碰摄像头
        await page.addInitScript(() => {
            if (navigator.mediaDevices) {
                navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('poster mode'));
            }
        });

        step('打开礼物页面…');
        const keyToken = await readGiftKey(id);
        const url = `http://127.0.0.1:${PORT}/?id=${id}&preview=1${keyToken ? `#k=${keyToken}` : ''}`;
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForFunction(() => !document.querySelector('#loader'), { timeout: 30000 });

        step('等待照片和动画就位…');
        await page.waitForTimeout(6500);

        await page.addStyleTag({
            content: '#webcam-wrapper,#onboarding,.controls-wrapper,#mode-dock{display:none!important}',
        });
        await page.evaluate(() => document.getElementById('onboarding')?.setAttribute('hidden', ''));

        step('截图…');
        const outPath = path.join(OUT_DIR, `${id}-poster.png`);
        await page.screenshot({ path: outPath, type: 'png' });

        return { posterUrl: `/admin/out/${id}-poster.png?t=${Date.now()}` };
    } finally {
        await browser.close();
    }
}

/* ---------- HTTP ---------- */

async function handleApi(req, res, url) {
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/api/info') {
        return json(res, 200, {
            siteBase: settings.siteBase,
            port: PORT,
            root: ROOT,
            hasPoster: fs.existsSync(CHROME),
        });
    }

    if (req.method === 'POST' && pathname === '/api/session') {
        const sessionId = await createSession();
        return json(res, 200, { sessionId });
    }

    const photoMatch = pathname.match(/^\/api\/session\/([a-f0-9-]{36})\/photo$/);
    if (req.method === 'POST' && photoMatch) {
        const sessionId = photoMatch[1];
        const name = url.searchParams.get('name') || 'photo.jpg';
        const buffer = await readBody(req);
        return json(res, 200, await addPhoto(sessionId, name, buffer));
    }

    if (req.method === 'POST' && pathname === '/api/preview') {
        const body = await readJson(req);
        const result = await buildGift(body);
        return json(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/publish') {
        const body = await readJson(req);
        const id = cleanText(body.id, 32).toLowerCase();
        const jobId = startJob((step) => publishGift(id, step));
        return json(res, 200, { jobId });
    }

    if (req.method === 'POST' && pathname === '/api/poster') {
        const body = await readJson(req);
        const id = cleanText(body.id, 32).toLowerCase();
        const jobId = startJob((step) => renderPoster(id, step));
        return json(res, 200, { jobId });
    }

    const jobMatch = pathname.match(/^\/api\/jobs\/(j-[a-f0-9]+)$/);
    if (req.method === 'GET' && jobMatch) {
        const job = jobs.get(jobMatch[1]);
        if (!job) return fail(res, 404, '任务不存在或已过期');
        return json(res, 200, job);
    }

    return fail(res, 404, '接口不存在');
}

async function handle(req, res) {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    try {
        if (url.pathname.startsWith('/api/')) {
            return await handleApi(req, res, url);
        }
        return await serveStatic(req, res, url);
    } catch (err) {
        console.error('[admin]', err.message);
        if (!res.headersSent) fail(res, 500, err.message || '服务器错误');
    }
}

/* ---------- 启动 ---------- */

async function listenOn(port) {
    const server = http.createServer(handle);
    await new Promise((resolve, reject) => {
        const onError = (err) => {
            server.off('listening', onListening);
            reject(err);
        };
        const onListening = () => {
            server.off('error', onError);
            resolve();
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
    });
    return server;
}

async function main() {
    await fsp.mkdir(TMP_DIR, { recursive: true });
    await fsp.mkdir(OUT_DIR, { recursive: true });
    await fsp.mkdir(KEYS_DIR, { recursive: true });

    // 清掉上次残留的上传临时文件
    for (const name of await fsp.readdir(TMP_DIR).catch(() => [])) {
        await fsp.rm(path.join(TMP_DIR, name), { recursive: true, force: true }).catch(() => {});
    }

    let server = null;
    for (let port = settings.port; port < settings.port + 20; port++) {
        try {
            server = await listenOn(port);
            PORT = port;
            break;
        } catch (err) {
            if (err.code !== 'EADDRINUSE') throw err;
        }
    }
    if (!server) throw new Error(`端口 ${settings.port}–${settings.port + 19} 都被占用了`);

    const url = `http://127.0.0.1:${PORT}/admin/`;
    console.log('');
    console.log('  🎄  圣诞树定制后台已启动');
    console.log('  ─────────────────────────────');
    console.log(`  打开：${url}`);
    console.log(`  项目：${ROOT}`);
    console.log('');
    console.log('  只在本机运行。关闭：Control + C');
    console.log('');

    if (process.platform === 'darwin') {
        execFile('open', [url], () => {});
    }

    const stop = () => {
        console.log('\n  已停止。');
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 1000);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
}

main().catch((err) => {
    console.error('启动失败：', err.message);
    process.exit(1);
});
