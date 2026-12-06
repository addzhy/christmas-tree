/**
 * 定制后台的前端逻辑：上传 → 预览 → 发布 → 二维码/海报。
 * 没有框架，纯 DOM。
 */

const $ = (id) => document.getElementById(id);

const state = {
    sessionId: null,
    photos: [],            // { photoId, name, size, previewUrl }
    previewReady: false,
    giftId: null,
    liveUrl: null,
    posterUrl: null,
    busy: false,
    consent: false,
};

const MAX_PHOTOS = 12;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

/* ---------- 通用 ---------- */

function log(text, kind = '') {
    const box = $('log');
    const line = document.createElement('div');
    line.className = 'log-line' + (kind ? ' ' + kind : '');
    const time = document.createElement('time');
    time.textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const span = document.createElement('span');
    span.textContent = text;
    line.append(time, span);
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
}

async function api(path, options = {}) {
    const res = await fetch(path, options);
    let data = {};
    try {
        data = await res.json();
    } catch {
        // 非 JSON
    }
    if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
    return data;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function newGiftId() {
    return 'g-' + Math.random().toString(36).slice(2, 8).padEnd(6, '0');
}

function updateButtons() {
    $('previewBtn').disabled = state.busy;
    $('previewBtn').textContent = state.busy ? '处理中…' : '生成预览';
    $('publishBtn').disabled = state.busy || !state.previewReady || !state.consent;
    $('posterBtn').disabled = state.busy || !state.previewReady;
}

function setBusy(busy) {
    state.busy = busy;
    updateButtons();
}

function invalidatePreview(reason = '内容已修改，请重新生成预览。') {
    if (!state.previewReady) return;
    state.previewReady = false;
    state.liveUrl = null;
    state.posterUrl = null;
    $('result').hidden = true;
    $('posterBox').hidden = true;
    $('previewFrame').src = 'about:blank';
    $('previewHint').hidden = false;
    setBusy(state.busy);
    log(reason, 'error');
}

/* ---------- 照片 ---------- */

function renderPhotos() {
    const list = $('photoList');
    list.textContent = '';
    $('photoEmpty').hidden = state.photos.length > 0;

    state.photos.forEach((photo, index) => {
        const card = document.createElement('div');
        card.className = 'photo';

        const badge = document.createElement('span');
        badge.className = 'index';
        badge.textContent = String(index + 1);

        const img = document.createElement('img');
        img.src = photo.previewUrl;
        img.alt = photo.name;
        img.onerror = () => {
            img.remove();
            const placeholder = document.createElement('div');
            placeholder.className = 'placeholder';
            placeholder.textContent = 'HEIC / 预览不可用';
            card.prepend(placeholder);
        };

        const meta = document.createElement('div');
        meta.className = 'meta';
        meta.textContent = photo.name;

        const tools = document.createElement('div');
        tools.className = 'tools';

        const up = document.createElement('button');
        up.type = 'button';
        up.textContent = '←';
        up.title = '前移';
        up.disabled = index === 0;
        up.addEventListener('click', () => movePhoto(index, -1));

        const down = document.createElement('button');
        down.type = 'button';
        down.textContent = '→';
        down.title = '后移';
        down.disabled = index === state.photos.length - 1;
        down.addEventListener('click', () => movePhoto(index, 1));

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '删除';
        remove.addEventListener('click', () => removePhoto(index));

        tools.append(up, down, remove);
        card.append(badge, img, meta, tools);
        list.appendChild(card);
    });
}

function movePhoto(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.photos.length) return;
    const [photo] = state.photos.splice(index, 1);
    state.photos.splice(target, 0, photo);
    renderPhotos();
    invalidatePreview('照片顺序变了，请重新生成预览。');
}

function removePhoto(index) {
    const [photo] = state.photos.splice(index, 1);
    if (photo) URL.revokeObjectURL(photo.previewUrl);
    renderPhotos();
    invalidatePreview('删除了照片，请重新生成预览。');
}

async function uploadFiles(fileList) {
    if (!state.sessionId) {
        log('后台还没准备好，请刷新页面。', 'error');
        return;
    }

    const files = Array.from(fileList).filter(
        (file) => file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name)
    );
    if (!files.length) {
        log('没有识别到图片文件。', 'error');
        return;
    }

    const room = MAX_PHOTOS - state.photos.length;
    if (room <= 0) {
        log(`最多 ${MAX_PHOTOS} 张照片。`, 'error');
        return;
    }
    if (files.length > room) log(`最多 ${MAX_PHOTOS} 张，已忽略多出的 ${files.length - room} 张。`, 'error');

    for (const [i, file] of files.slice(0, room).entries()) {
        if (file.size > MAX_FILE_BYTES) {
            log(`${file.name} 超过 30MB，已跳过。`, 'error');
            continue;
        }

        log(`正在上传 ${i + 1}/${Math.min(files.length, room)}：${file.name}`);
        try {
            const res = await fetch(
                `/api/session/${state.sessionId}/photo?name=${encodeURIComponent(file.name)}`,
                { method: 'POST', body: file }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '上传失败');
            state.photos.push({
                ...data,
                previewUrl: URL.createObjectURL(file),
            });
            renderPhotos();
            invalidatePreview('照片有更新，请重新生成预览。');
        } catch (err) {
            log(`${file.name} 上传失败：${err.message}`, 'error');
        }
    }

    if (state.photos.length) log(`现在共 ${state.photos.length} 张照片。`, 'ok');
}

/* ---------- 预览 ---------- */

async function generatePreview() {
    if (state.busy) return;

    const title = $('title').value.trim();
    const eyebrow = $('eyebrow').value.trim();
    const palette = $('palette').value;
    const id = $('giftId').value.trim().toLowerCase();

    if (!state.photos.length) return log('先上传至少 1 张照片。', 'error');
    if (!title) return log('请先写一个大标题。', 'error');
    if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(id)) {
        return log('客户 ID 只能用 3–31 位小写字母、数字和短横线。', 'error');
    }

    setBusy(true);
    log('正在处理照片、生成预览…');

    try {
        const data = await api('/api/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sessionId: state.sessionId,
                photoIds: state.photos.map((photo) => photo.photoId),
                id,
                title,
                eyebrow,
                palette,
            }),
        });

        state.previewReady = true;
        state.giftId = data.id;
        state.liveUrl = data.liveUrl;
        // 每次新预览都重新确认授权，避免拿上一个客户的勾选直接发布
        state.consent = false;
        $('consent').checked = false;

        $('previewHint').hidden = true;
        $('previewFrame').src = data.localUrl;
        $('result').hidden = true;
        $('posterBox').hidden = true;

        log(`预览已生成（${data.photos} 张照片）。确认后点「发布到线上」。`, 'ok');
        setBusy(false);
    } catch (err) {
        log(err.message, 'error');
        setBusy(false);
    }
}

/* ---------- 发布 ---------- */

async function pollJob(jobId) {
    let seen = 0;
    while (true) {
        const job = await api(`/api/jobs/${jobId}`);
        for (; seen < job.steps.length; seen++) log(job.steps[seen].text);
        if (job.status === 'done') return job;
        if (job.status === 'error') throw new Error(job.error || '任务失败');
        await sleep(800);
    }
}

async function publish() {
    if (state.busy || !state.previewReady) return;
    if (!state.consent) {
        log('请先勾选「已获得客户同意」再发布。', 'error');
        return;
    }
    if (!window.confirm('发布后客户就能打开这个链接，确定吗？')) return;

    setBusy(true);
    log('开始发布到 GitHub Pages…');

    try {
        const { jobId } = await api('/api/publish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: state.giftId }),
        });
        const job = await pollJob(jobId);

        state.liveUrl = job.result.liveUrl;
        $('result').hidden = false;
        $('liveUrl').value = state.liveUrl;
        drawQr(state.liveUrl);
        log(`已发布：${state.liveUrl}`, 'ok');
    } catch (err) {
        log(err.message, 'error');
    } finally {
        setBusy(false);
    }
}

/* ---------- 海报 ---------- */

async function generatePoster() {
    if (state.busy || !state.previewReady) return;

    setBusy(true);
    log('开始生成海报（1080×1920）…');

    try {
        const { jobId } = await api('/api/poster', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: state.giftId }),
        });
        const job = await pollJob(jobId);

        state.posterUrl = job.result.posterUrl;
        $('posterBox').hidden = false;
        $('posterImg').src = state.posterUrl;
        $('downloadPoster').href = state.posterUrl;
        $('downloadPoster').download = `${state.giftId}-poster.png`;
        log('海报已生成，可以下载了。', 'ok');
    } catch (err) {
        log(err.message, 'error');
    } finally {
        setBusy(false);
    }
}

/* ---------- 二维码 ---------- */

function drawQr(text) {
    const canvas = $('qrCanvas');
    const ctx = canvas.getContext('2d');

    if (typeof qrcode !== 'function') {
        log('二维码组件没有加载，刷新页面重试。', 'error');
        return;
    }

    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();

    const count = qr.getModuleCount();
    const quiet = 4;
    const cell = 6;
    const size = (count + quiet * 2) * cell;
    canvas.width = size;
    canvas.height = size;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#111111';
    for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
            if (qr.isDark(row, col)) {
                ctx.fillRect((col + quiet) * cell, (row + quiet) * cell, cell, cell);
            }
        }
    }
}

function downloadQr() {
    const canvas = $('qrCanvas');
    canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${state.giftId || 'gift'}-qr.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/png');
}

async function copyLiveUrl() {
    if (!state.liveUrl) return;
    try {
        await navigator.clipboard.writeText(state.liveUrl);
        log('链接已复制。', 'ok');
    } catch {
        $('liveUrl').select();
        document.execCommand('copy');
        log('链接已复制。', 'ok');
    }
}

/* ---------- 初始化 ---------- */

function bindEvents() {
    const fileInput = $('fileInput');
    const dropzone = $('dropzone');

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            fileInput.click();
        }
    });
    fileInput.addEventListener('change', () => {
        uploadFiles(fileInput.files);
        fileInput.value = '';
    });

    for (const eventName of ['dragenter', 'dragover']) {
        dropzone.addEventListener(eventName, (event) => {
            event.preventDefault();
            dropzone.classList.add('dragover');
        });
    }
    for (const eventName of ['dragleave', 'drop']) {
        dropzone.addEventListener(eventName, (event) => {
            event.preventDefault();
            dropzone.classList.remove('dragover');
        });
    }
    dropzone.addEventListener('drop', (event) => {
        uploadFiles(event.dataTransfer.files);
    });

    $('regenId').addEventListener('click', () => {
        $('giftId').value = newGiftId();
        invalidatePreview('换了客户 ID，请重新生成预览。');
    });

    $('previewBtn').addEventListener('click', generatePreview);
    $('publishBtn').addEventListener('click', publish);
    $('posterBtn').addEventListener('click', generatePoster);
    $('copyLink').addEventListener('click', copyLiveUrl);
    $('downloadQr').addEventListener('click', downloadQr);

    for (const id of ['giftId', 'title', 'eyebrow']) {
        $(id).addEventListener('input', () => invalidatePreview());
    }
    $('palette').addEventListener('change', () => invalidatePreview('主题色变了，请重新生成预览。'));

    $('consent').addEventListener('change', () => {
        state.consent = $('consent').checked;
        updateButtons();
        log(
            state.consent ? '已确认照片授权。' : '未确认授权，暂时不能发布。',
            state.consent ? 'ok' : 'error'
        );
    });

    $('previewFrame').addEventListener('load', () => {
        // 预览页本身已经用 ?preview=1 隐藏控件；这里只兜底去掉滚动条
        try {
            const doc = $('previewFrame').contentDocument;
            if (!doc) return;
            const style = doc.createElement('style');
            style.textContent = 'html,body{overflow:hidden!important}';
            doc.head.appendChild(style);
        } catch {
            // 同源失败就忽略
        }
    });
}

async function init() {
    $('giftId').value = newGiftId();

    // 这个页面也会被 GitHub Pages 静态托管；在线上打开时只显示提示，不调用接口
    const isLocal = ['127.0.0.1', 'localhost'].includes(location.hostname);
    if (!isLocal) {
        log('这是本地工具，请在电脑上双击「启动后台.command」使用。', 'error');
        $('fileInput').disabled = true;
        $('previewBtn').disabled = true;
        $('publishBtn').disabled = true;
        $('posterBtn').disabled = true;
        return;
    }

    bindEvents();
    log('正在连接本机后台…');

    try {
        const session = await api('/api/session', { method: 'POST' });
        state.sessionId = session.sessionId;
        log('后台就绪。先上传照片，再写标题和祝福。', 'ok');
    } catch (err) {
        log(`后台连接失败：${err.message}`, 'error');
    }
}

init();
