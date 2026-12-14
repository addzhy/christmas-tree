/**
 * 客户自助 3D 预览 + 扫码支付 + 浏览器端 AES-256-GCM 加密 + 秒级出链
 */
import { ORDER_CONFIG } from './settings.js';

const ENC_MAGIC = new TextEncoder().encode('XG01');
const MAX_EDGE = 1200;
const JPEG_QUALITY = 0.78;

const state = {
    photos: [], // [{ id, name, dataUrl, jpegBytes }]
    title: 'Merry Christmas',
    eyebrow: 'Nocturne Starlight Edition',
    palette: 'pink',
    channel: ORDER_CONFIG.payChannels[0]?.id || 'wechat',
    currentOrder: null,
    pollTimer: null,
    frameReady: false,
};

const els = {
    frame: document.getElementById('preview-frame'),
    brandBadge: document.getElementById('brand-badge'),
    photoInput: document.getElementById('photo-input'),
    folderInput: document.getElementById('folder-input'),
    dropzone: document.getElementById('dropzone'),
    thumbGrid: document.getElementById('thumb-grid'),
    photoCounter: document.getElementById('photo-counter'),
    inputTitle: document.getElementById('input-title'),
    inputEyebrow: document.getElementById('input-eyebrow'),
    codeField: document.getElementById('code-field'),
    inputCode: document.getElementById('input-code'),
    palettePicker: document.getElementById('palette-picker'),
    priceRow: document.getElementById('price-row'),
    priceValue: document.getElementById('price-value'),
    unlockBtn: document.getElementById('unlock-btn'),
    unlockBtnText: document.getElementById('unlock-btn-text'),
    footerTip: document.getElementById('footer-tip'),
    payModal: document.getElementById('pay-modal'),
    payModalClose: document.getElementById('pay-modal-close'),
    channelTabs: document.getElementById('channel-tabs'),
    payQrBox: document.getElementById('pay-qr-box'),
    payAmountLine: document.getElementById('pay-amount-line'),
    payStatusText: document.getElementById('pay-status-text'),
    mockPayBtn: document.getElementById('mock-pay-btn'),
    directPayLink: document.getElementById('direct-pay-link'),
    openWechatBtn: document.getElementById('open-wechat-btn'),
    openWechatInline: document.getElementById('open-wechat-inline'),
    wechatModal: document.getElementById('wechat-modal'),
    wechatModalClose: document.getElementById('wechat-modal-close'),
    wechatQrImg: document.getElementById('wechat-qr-img'),
    saveRemindModal: document.getElementById('save-remind-modal'),
    remindConfirmBtn: document.getElementById('remind-confirm-btn'),
    resultModal: document.getElementById('result-modal'),
    resultModalClose: document.getElementById('result-modal-close'),
    resultQrBox: document.getElementById('result-qr-box'),
    resultLinkInput: document.getElementById('result-link-input'),
    copyLinkBtn: document.getElementById('copy-link-btn'),
    downloadQrBtn: document.getElementById('download-qr-btn'),
    openGiftBtn: document.getElementById('open-gift-btn'),
    toast: document.getElementById('toast'),
};

function showToast(text, duration = 2200) {
    els.toast.textContent = text;
    els.toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
        els.toast.hidden = true;
    }, duration);
}

function initPricingUI() {
    if (ORDER_CONFIG.brandName) {
        els.brandBadge.textContent = ORDER_CONFIG.brandName;
    }
    if (els.codeField) {
        els.codeField.hidden = !ORDER_CONFIG.requireCode;
    }
    const urlCode = new URLSearchParams(location.search).get('code');
    if (urlCode && els.inputCode) {
        els.inputCode.value = urlCode.trim().toUpperCase();
    }
    if (ORDER_CONFIG.freeMode) {
        els.priceRow.hidden = true;
        els.unlockBtnText.textContent = '生成我的专属圣诞树链接';
        return;
    }
    if (typeof ORDER_CONFIG.price === 'number' && ORDER_CONFIG.price > 0) {
        const formatted = `${ORDER_CONFIG.currency || '¥'}${ORDER_CONFIG.price.toFixed(2).replace(/\.00$/, '')}`;
        els.priceRow.hidden = false;
        els.priceValue.textContent = formatted;
        els.unlockBtnText.textContent = `立即解锁永久专属链接 · ${formatted}`;
    } else {
        els.priceRow.hidden = true;
        els.unlockBtnText.textContent = '解锁永久专属链接';
    }
}

/* ---------- 实时 3D 预览通信 ---------- */

function postToPreview(payload) {
    if (!els.frame?.contentWindow) return;
    els.frame.contentWindow.postMessage(payload, location.origin);
}

function syncBrandingToPreview() {
    postToPreview({
        type: 'studio:branding',
        title: state.title,
        eyebrow: state.eyebrow,
    });
}

function syncPhotosToPreview() {
    postToPreview({
        type: 'studio:photos',
        urls: state.photos.map((p) => p.dataUrl),
    });
}

function reloadPreviewPalette(palette) {
    state.palette = palette;
    state.frameReady = false;
    const qs = new URLSearchParams({
        studio: '1',
        palette,
        title: state.title,
        eyebrow: state.eyebrow,
    });
    els.frame.src = `../?${qs.toString()}`;
}

window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return;
    if (event.data?.type === 'studio:ready') {
        state.frameReady = true;
        syncBrandingToPreview();
        if (state.photos.length) syncPhotosToPreview();
    }
});

/* ---------- 照片压缩与管理 ---------- */

async function compressImageToJpeg(file) {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;
    const maxDim = Math.max(width, height);
    if (maxDim > MAX_EDGE) {
        const scale = MAX_EDGE / maxDim;
        width = Math.round(width * scale);
        height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    const buffer = await blob.arrayBuffer();
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return {
        id: crypto.randomUUID(),
        name: file.name || 'photo.jpg',
        dataUrl,
        jpegBytes: new Uint8Array(buffer),
    };
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|jfif|heic|heif)$/i;

function isImageFile(file) {
    if (!file || !file.name) return false;
    const baseName = file.name.split('/').pop() || '';
    if (baseName.startsWith('.')) return false;
    if (file.type && file.type.startsWith('image/')) return true;
    return IMAGE_EXT_RE.test(baseName);
}

function sortFilesNaturally(files) {
    return files.sort((a, b) => {
        const keyA = a.webkitRelativePath || a.name || '';
        const keyB = b.webkitRelativePath || b.name || '';
        return keyA.localeCompare(keyB, 'zh-CN', { numeric: true, sensitivity: 'base' });
    });
}

function readAllDirectoryEntries(reader) {
    return new Promise((resolve) => {
        const all = [];
        const readNext = () => {
            reader.readEntries(
                (batch) => {
                    if (!batch.length) {
                        resolve(all);
                        return;
                    }
                    all.push(...batch);
                    readNext();
                },
                () => resolve(all)
            );
        };
        readNext();
    });
}

async function collectEntryFiles(entry, out) {
    if (!entry) return;
    if (entry.isFile) {
        await new Promise((resolve) => {
            entry.file(
                (file) => {
                    out.push(file);
                    resolve();
                },
                () => resolve()
            );
        });
        return;
    }
    if (entry.isDirectory) {
        const entries = await readAllDirectoryEntries(entry.createReader());
        for (const child of entries) {
            await collectEntryFiles(child, out);
        }
    }
}

async function extractFilesFromDataTransfer(dataTransfer) {
    const items = Array.from(dataTransfer?.items || []);
    const entries = items
        .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
        .filter(Boolean);

    if (entries.length) {
        const collected = [];
        for (const entry of entries) {
            await collectEntryFiles(entry, collected);
        }
        if (collected.length) return collected;
    }
    return Array.from(dataTransfer?.files || []);
}

async function handleFiles(fileList) {
    const incoming = sortFilesNaturally(Array.from(fileList || []).filter(isImageFile));
    if (!incoming.length) {
        showToast('这里面没有找到可导入的图片');
        return;
    }

    const room = ORDER_CONFIG.maxPhotos - state.photos.length;
    if (room <= 0) {
        showToast(`最多上传 ${ORDER_CONFIG.maxPhotos} 张照片`);
        return;
    }

    const batch = incoming.slice(0, room);
    const truncated = incoming.length > room;
    showToast(`正在导入 ${batch.length} 张照片…`, 1500);

    let added = 0;
    for (const file of batch) {
        try {
            const item = await compressImageToJpeg(file);
            state.photos.push(item);
            added++;
        } catch (err) {
            console.warn('[order] 图片处理失败', file.name, err);
        }
    }

    renderThumbs();
    syncPhotosToPreview();

    if (added > 0) {
        showToast(
            truncated
                ? `文件夹里共 ${incoming.length} 张图，已按顺序导入前 ${added} 张（上限 ${ORDER_CONFIG.maxPhotos} 张）`
                : `已导入 ${added} 张照片`,
            2600
        );
    }
}

function renderThumbs() {
    els.photoCounter.textContent = `${state.photos.length} / ${ORDER_CONFIG.maxPhotos}`;
    els.thumbGrid.hidden = state.photos.length === 0;
    els.thumbGrid.innerHTML = '';

    state.photos.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = 'thumb-item';
        div.innerHTML = `
            <img src="${item.dataUrl}" alt="">
            <div class="thumb-actions">
                <button class="thumb-btn" data-act="left" type="button" title="前移">←</button>
                <button class="thumb-btn" data-act="del" type="button" title="删除">×</button>
                <button class="thumb-btn" data-act="right" type="button" title="后移">→</button>
            </div>
        `;
        div.querySelector('[data-act="left"]').onclick = () => {
            if (idx === 0) return;
            [state.photos[idx - 1], state.photos[idx]] = [state.photos[idx], state.photos[idx - 1]];
            renderThumbs();
            syncPhotosToPreview();
        };
        div.querySelector('[data-act="right"]').onclick = () => {
            if (idx === state.photos.length - 1) return;
            [state.photos[idx + 1], state.photos[idx]] = [state.photos[idx], state.photos[idx + 1]];
            renderThumbs();
            syncPhotosToPreview();
        };
        div.querySelector('[data-act="del"]').onclick = () => {
            state.photos.splice(idx, 1);
            renderThumbs();
            syncPhotosToPreview();
        };
        els.thumbGrid.appendChild(div);
    });

    if (els.footerTip) {
        els.footerTip.textContent = state.photos.length
            ? `已放好 ${state.photos.length} 张照片，点上面「✌️ 爱心影片」看看效果`
            : '';
    }
}

/* ---------- 浏览器本地 AES-256-GCM 加密（格式与 js/gift.js 完全一致） ---------- */

function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
}

async function encryptAllPhotosClientSide() {
    const rawKey = crypto.getRandomValues(new Uint8Array(32));
    const keyToken = bytesToBase64Url(rawKey);
    const cryptoKey = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);

    const files = [];
    const names = [];

    for (let i = 0; i < state.photos.length; i++) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipherBuf = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            cryptoKey,
            state.photos[i].jpegBytes
        );
        const cipherBytes = new Uint8Array(cipherBuf);
        const packet = new Uint8Array(ENC_MAGIC.length + iv.length + cipherBytes.length);
        packet.set(ENC_MAGIC, 0);
        packet.set(iv, ENC_MAGIC.length);
        packet.set(cipherBytes, ENC_MAGIC.length + iv.length);

        const filename = `${String(i + 1).padStart(2, '0')}.enc`;
        names.push(filename);
        files.push({
            name: filename,
            base64: bytesToBase64(packet),
        });
    }

    const config = {
        v: 2,
        enc: 'aes-256-gcm',
        title: state.title.trim() || 'For You',
        eyebrow: state.eyebrow.trim(),
        palette: state.palette,
        photos: names,
        generatedAt: new Date().toISOString(),
    };

    return { keyToken, config, files };
}

/* ---------- 二维码渲染 ---------- */

function renderQrCode(container, text) {
    container.innerHTML = '';
    if (typeof window.qrcode !== 'function') {
        container.textContent = text;
        return;
    }

    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();

    const count = qr.getModuleCount();
    const quiet = 2; // 二维码留白边框，微信/iPhone 扫码更稳
    const size = 360;
    const cell = size / (count + quiet * 2);

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#12081a';
    for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
            if (!qr.isDark(r, c)) continue;
            const x = Math.floor((c + quiet) * cell);
            const y = Math.floor((r + quiet) * cell);
            const w = Math.ceil((c + quiet + 1) * cell) - x;
            const h = Math.ceil((r + quiet + 1) * cell) - y;
            ctx.fillRect(x, y, w, h);
        }
    }

    container.appendChild(canvas);
}

/* ---------- 支付与自动出链流程 ---------- */

function stopPolling() {
    if (state.pollTimer) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
    }
}

function renderChannelTabs() {
    els.channelTabs.innerHTML = '';
    ORDER_CONFIG.payChannels.forEach((ch) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `channel-tab ${state.channel === ch.id ? 'active' : ''}`;
        btn.textContent = ch.label;
        btn.onclick = () => {
            if (state.channel === ch.id) return;
            state.channel = ch.id;
            renderChannelTabs();
            createOrderAndShowQr();
        };
        els.channelTabs.appendChild(btn);
    });
}

async function createOrderAndShowQr() {
    stopPolling();
    els.mockPayBtn.hidden = true;
    els.directPayLink.hidden = true;

    if (typeof ORDER_CONFIG.price === 'number' && ORDER_CONFIG.price > 0) {
        els.payAmountLine.hidden = false;
        els.payAmountLine.textContent = `${ORDER_CONFIG.currency || '¥'}${ORDER_CONFIG.price.toFixed(2).replace(/\.00$/, '')}`;
    } else {
        els.payAmountLine.hidden = true;
    }

    // 静态收款码模式：未配置自动回调后端 apiBase 时，直接展示你放进 order/ 的收款码图片
    if (!ORDER_CONFIG.apiBase) {
        const ch = ORDER_CONFIG.payChannels.find((c) => c.id === state.channel) || ORDER_CONFIG.payChannels[0];
        const qrPath = ch?.qrImage || './qr-1.png';
        els.payQrBox.innerHTML = '';
        const img = document.createElement('img');
        img.src = qrPath;
        img.alt = ch?.label || '收款码';
        img.style.objectFit = 'contain';
        img.onerror = () => {
            els.payQrBox.innerHTML = `<div class="qr-loading">请先将收款码图片放到<br><code>order/${qrPath.replace(/^\.\//, '')}</code></div>`;
        };
        els.payQrBox.appendChild(img);
        els.payStatusText.textContent = ORDER_CONFIG.staticPayTip || '扫码付款后联系店主即可领取永久专属链接';
        return;
    }

    els.payQrBox.innerHTML = '<div class="qr-loading">正在创建安全订单…</div>';
    els.payStatusText.textContent = '请稍候，正在拉起收款二维码…';

    try {
        const res = await fetch(`${ORDER_CONFIG.apiBase}/api/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                channel: state.channel,
                photoCount: state.photos.length,
                palette: state.palette,
                amount: ORDER_CONFIG.price,
            }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '创建订单失败');

        state.currentOrder = data;
        renderQrCode(els.payQrBox, data.qrData || data.payUrl);

        if (typeof data.amount === 'number' && data.amount > 0) {
            els.payAmountLine.hidden = false;
            els.payAmountLine.textContent = `${ORDER_CONFIG.currency || '¥'}${data.amount.toFixed(2).replace(/\.00$/, '')}`;
        }

        const ch = ORDER_CONFIG.payChannels.find((c) => c.id === state.channel);
        els.payStatusText.textContent = data.mode === 'mock'
            ? '当前为本地模拟收款模式，可点击下方按钮体验完整加密出链流程'
            : `请使用${ch?.label || '手机'}扫码完成支付，支付成功后自动加密生成永久链接`;

        if (data.mode === 'mock') {
            els.mockPayBtn.hidden = false;
        } else if (data.payUrl && /^https?:\/\//.test(data.payUrl)) {
            els.directPayLink.href = data.payUrl;
            els.directPayLink.hidden = false;
        }

        state.pollTimer = setInterval(pollOrderStatus, 2200);
    } catch (err) {
        els.payQrBox.innerHTML = '<div class="qr-loading">支付服务未启动</div>';
        els.payStatusText.textContent = `无法连接收款服务（${err.message}）。请确认后端已启动或改用静态收款码。`;
    }
}

async function pollOrderStatus() {
    if (!state.currentOrder?.orderId) return;
    try {
        const res = await fetch(`${ORDER_CONFIG.apiBase}/api/orders/${state.currentOrder.orderId}`, {
            cache: 'no-store',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === 'paid') {
            stopPolling();
            await fulfillPaidOrder(data.orderId, data.uploadToken);
        }
    } catch {
        // 网络抖动忽略，继续轮询
    }
}

async function fulfillPaidOrder(orderId, uploadToken) {
    els.mockPayBtn.hidden = true;
    els.payStatusText.textContent = '支付成功！正在你本机加密照片并生成永久专属链接…';

    try {
        const { keyToken, config, files } = await encryptAllPhotosClientSide();
        const res = await fetch(`${ORDER_CONFIG.apiBase}/api/orders/${orderId}/fulfill`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ uploadToken, config, files }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '生成链接失败');

        const base = (data.siteBase || ORDER_CONFIG.siteBase).replace(/\/+$/, '');
        const srcParam = data.storage === 'oss' ? '&src=oss' : '';
        const finalUrl = `${base}/?id=${data.giftId}${srcParam}#k=${keyToken}`;

        els.payModal.hidden = true;
        showResultModal(finalUrl);
    } catch (err) {
        els.payStatusText.textContent = `生成专属链接失败：${err.message}，请重试或联系店主`;
    }
}

let pendingFinalUrl = '';

function showResultModal(finalUrl, withReminder = true) {
    pendingFinalUrl = finalUrl;
    els.resultLinkInput.value = finalUrl;
    els.openGiftBtn.href = finalUrl;
    renderQrCode(els.resultQrBox, finalUrl);
    if (withReminder && els.saveRemindModal) {
        els.saveRemindModal.hidden = false;
    } else {
        els.resultModal.hidden = false;
    }
}

/** 核销兑换码并生成真实专属加密链接（每码严格限次，用完即失效）。 */
async function generateDirectlyInFreeMode() {
    const code = (els.inputCode?.value || '').trim().toUpperCase();
    if (ORDER_CONFIG.requireCode && !code) {
        showToast('还没填核销码哦，点上面「如何获取核销码」看看～', 3200);
        els.inputCode?.focus();
        return;
    }

    const prevText = els.unlockBtnText.textContent;
    els.unlockBtn.disabled = true;
    els.unlockBtnText.textContent = '正在加密生成专属链接…';
    try {
        const { keyToken, config, files } = await encryptAllPhotosClientSide();
        const endpoint = ORDER_CONFIG.apiBase
            ? `${ORDER_CONFIG.apiBase.replace(/\/+$/, '')}/api/local-gift`
            : '/api/local-gift';
        const res = await fetch(endpoint, {
            method: 'POST',
            // 使用 text/plain 触发 CORS 简单请求，跳过 OPTIONS 预检，微信内置浏览器更稳
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: JSON.stringify({ code, config, files }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '核销生成失败');

        const base = (data.siteBase || ORDER_CONFIG.siteBase).replace(/\/+$/, '');
        const srcParam = data.storage === 'oss' ? '&src=oss' : '';
        const finalUrl = `${base}/?id=${data.giftId}${srcParam}#k=${keyToken}`;
        showResultModal(finalUrl);
        if (typeof data.remainingUses === 'number') {
            showToast(
                data.remainingUses > 0
                    ? `生成成功！该兑换码还剩 ${data.remainingUses} 次可用`
                    : '生成成功！该兑换码已核销完毕',
                3200
            );
        }
    } catch (err) {
        showToast(err.message || '生成失败', 3400);
    } finally {
        els.unlockBtn.disabled = false;
        els.unlockBtnText.textContent = prevText;
    }
}

/* ---------- 事件绑定 ---------- */

function bindEvents() {
    document.querySelectorAll('.stage-mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.stage-mode-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            postToPreview({ type: 'studio:mode', mode: btn.dataset.mode });
        });
    });

    els.photoInput.addEventListener('change', (e) => {
        handleFiles(e.target.files);
        e.target.value = '';
    });

    els.folderInput?.addEventListener('change', (e) => {
        handleFiles(e.target.files);
        e.target.value = '';
    });

    els.dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        els.dropzone.classList.add('drag-over');
    });
    els.dropzone.addEventListener('dragleave', () => els.dropzone.classList.remove('drag-over'));
    els.dropzone.addEventListener('drop', async (e) => {
        e.preventDefault();
        els.dropzone.classList.remove('drag-over');
        const files = await extractFilesFromDataTransfer(e.dataTransfer);
        handleFiles(files);
    });

    els.inputTitle.addEventListener('input', () => {
        state.title = els.inputTitle.value;
        syncBrandingToPreview();
    });

    els.inputEyebrow.addEventListener('input', () => {
        state.eyebrow = els.inputEyebrow.value;
        syncBrandingToPreview();
    });

    els.palettePicker.querySelectorAll('.palette-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
            const p = btn.dataset.palette;
            if (!p || p === state.palette) return;
            els.palettePicker.querySelectorAll('.palette-chip').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            reloadPreviewPalette(p);
        });
    });

    els.unlockBtn.addEventListener('click', async () => {
        if (!state.photos.length) {
            showToast('请先上传至少 1 张照片再生成');
            return;
        }
        if (ORDER_CONFIG.freeMode) {
            await generateDirectlyInFreeMode();
            return;
        }
        renderChannelTabs();
        els.payModal.hidden = false;
        createOrderAndShowQr();
    });

    els.payModalClose.addEventListener('click', () => {
        stopPolling();
        els.payModal.hidden = true;
    });

    els.mockPayBtn.addEventListener('click', async () => {
        if (!state.currentOrder?.orderId) return;
        els.mockPayBtn.disabled = true;
        try {
            await fetch(`${ORDER_CONFIG.apiBase}/api/orders/${state.currentOrder.orderId}/mock-pay`, {
                method: 'POST',
            });
            await pollOrderStatus();
        } finally {
            els.mockPayBtn.disabled = false;
        }
    });

    const openWechatModal = () => {
        if (els.wechatModal) els.wechatModal.hidden = false;
    };
    els.openWechatBtn?.addEventListener('click', openWechatModal);
    els.openWechatInline?.addEventListener('click', openWechatModal);
    els.wechatModalClose?.addEventListener('click', () => {
        if (els.wechatModal) els.wechatModal.hidden = true;
    });
    els.wechatModal?.addEventListener('click', (e) => {
        if (e.target === els.wechatModal) els.wechatModal.hidden = true;
    });
    els.wechatQrImg?.addEventListener('error', () => {
        const wrap = els.wechatQrImg.parentElement;
        if (wrap) wrap.innerHTML = '<div class="qr-loading" style="padding:28px 8px">请将店长微信好友码放到<br><code>order/wechat-friend.jpg</code></div>';
    });

    els.remindConfirmBtn?.addEventListener('click', () => {
        if (els.saveRemindModal) els.saveRemindModal.hidden = true;
        if (pendingFinalUrl && els.resultModal) els.resultModal.hidden = false;
    });

    els.resultModalClose?.addEventListener('click', () => {
        if (els.resultModal) els.resultModal.hidden = true;
    });

    els.copyLinkBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(els.resultLinkInput.value);
            showToast('已复制完整专属链接');
        } catch {
            els.resultLinkInput.select();
            document.execCommand('copy');
            showToast('已复制完整专属链接');
        }
    });

    document.getElementById('copy-douyin-btn')?.addEventListener('click', async () => {
        const dyId = '51573939233';
        try {
            await navigator.clipboard.writeText(dyId);
        } catch {
            const ta = document.createElement('textarea');
            ta.value = dyId;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
        showToast('已复制抖音号 51573939233，去抖音搜「努力的小宇」吧～', 2600);
    });

    els.downloadQrBtn.addEventListener('click', () => {
        const canvas = els.resultQrBox.querySelector('canvas');
        const img = els.resultQrBox.querySelector('img');
        const url = canvas ? canvas.toDataURL('image/png') : img?.src;
        if (!url) return;
        const a = document.createElement('a');
        a.href = url;
        a.download = `christmas-tree-gift-qr.png`;
        a.click();
    });
}

initPricingUI();
bindEvents();
