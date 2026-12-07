/**
 * 专属定制加载器：通过 URL 参数 ?id=xxx 读取 ./gifts/<id>/config.json，
 * 应用专属标题、副标题、主题色系与照片清单。
 *
 * 照片是加密的：发布时后台把每张图压缩后用 AES-256-GCM 加密成 .enc，
 * 密钥放在链接的 #k= 后面（浏览器不会把 # 之后的内容发给服务器）。
 * 这里在浏览器里解密成 blob: URL 再交给 three.js 当纹理，
 * 所以仓库、CDN、爬虫看到的都只是密文。
 */
import { CONFIG, STATE, applyPalette } from './config.js';

const ENC_MAGIC = 'XG01';
const KEY_BYTES = 32;

// 缺密钥 / 解密失败时在标题下面留一行字，客户能看懂而不是一脸问号
function showGiftNotice(text) {
    const host = document.querySelector('#ui-layer .title-header') || document.querySelector('#ui-layer');
    if (!host) return;
    let el = document.getElementById('gift-notice');
    if (!el) {
        el = document.createElement('div');
        el.id = 'gift-notice';
        el.style.cssText =
            'margin-top:10px;font-size:12px;line-height:1.6;letter-spacing:.06em;color:#f0c9cc;opacity:.9';
        host.appendChild(el);
    }
    el.textContent = text;
}

function readKeyToken() {
    const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
    if (!hash) return '';
    return new URLSearchParams(hash).get('k') || '';
}

function base64urlToBytes(token) {
    const base64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

async function importGiftKey(token) {
    const raw = base64urlToBytes(token);
    if (raw.length !== KEY_BYTES) throw new Error('密钥长度不对');
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
}

async function decryptPhoto(url, key) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 32 || String.fromCharCode(...bytes.subarray(0, 4)) !== ENC_MAGIC) {
        throw new Error('不是加密照片');
    }

    const iv = bytes.subarray(4, 16);
    const payload = bytes.subarray(16);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, payload);
    return URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' }));
}

function getRemoteGiftsBase() {
    try {
        const raw = document.querySelector('script[type="importmap"]')?.textContent || '{}';
        const mp = JSON.parse(raw).imports?.['@mediapipe/tasks-vision'];
        if (mp) return `${new URL(mp).origin}/gifts`;
    } catch {
        // 忽略解析异常
    }
    return '';
}

async function decryptGiftPhotos(baseUrl, names, token) {
    if (!globalThis.crypto?.subtle) {
        throw new Error('当前环境不支持 WebCrypto，请用 https 或 localhost 打开');
    }
    const key = await importGiftKey(token);
    const urls = await Promise.all(
        names.map(async (name) => {
            try {
                return await decryptPhoto(`${baseUrl}/photos/${name}`, key);
            } catch (err) {
                console.warn(`[tree] 照片解密失败：${name}`, err);
                return null;
            }
        })
    );
    return urls.filter(Boolean);
}

export async function loadGiftConfig() {
    const params = new URLSearchParams(location.search);
    const rawId = params.get('id');
    if (!rawId) return null;

    // 只允许安全字符，防止路径穿越
    const giftId = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!giftId) return null;

    const remoteBase = getRemoteGiftsBase();
    const preferRemote = params.get('src') === 'oss' && remoteBase;
    const candidates = preferRemote
        ? [`${remoteBase}/${giftId}`, `./gifts/${giftId}`]
        : (remoteBase ? [`./gifts/${giftId}`, `${remoteBase}/${giftId}`] : [`./gifts/${giftId}`]);

    try {
        let res = null;
        let baseUrl = '';
        for (const candidate of candidates) {
            try {
                const attempt = await fetch(`${candidate}/config.json`, { cache: 'no-cache' });
                if (attempt.ok) {
                    res = attempt;
                    baseUrl = candidate;
                    break;
                }
            } catch {
                // 尝试下一个存储源
            }
        }
        if (!res) {
            console.warn(`[tree] 未找到定制礼物配置：${giftId}`);
            return null;
        }

        const data = await res.json();
        if (typeof data.title === 'string' && data.title.trim()) {
            CONFIG.branding.title = data.title.trim();
        }
        if (typeof data.eyebrow === 'string' && data.eyebrow.trim()) {
            CONFIG.branding.eyebrow = data.eyebrow.trim();
        }
        if (typeof data.palette === 'string') {
            applyPalette(data.palette);
        }

        const names = Array.isArray(data.photos)
            ? data.photos.filter((p) => typeof p === 'string' && p.trim())
            : [];

        if (names.length && data.enc) {
            const token = readKeyToken();
            if (!token) {
                console.warn('[tree] 这个链接缺少 #k= 密钥，照片无法解密。请使用带 # 后面的完整链接打开。');
                showGiftNotice('链接不完整：缺少照片密钥，请向发送人索取完整链接');
            } else {
                const urls = await decryptGiftPhotos(baseUrl, names, token);
                CONFIG.preload.giftPhotos = urls.length ? urls : null;
                if (!urls.length) {
                    console.warn('[tree] 所有照片都没能解密，密钥可能不对');
                    showGiftNotice('照片解密失败：链接可能不完整，请向发送人索取完整链接');
                } else if (urls.length !== names.length) {
                    console.warn(`[tree] 有 ${names.length - urls.length} 张照片没能解密，请检查链接是否完整`);
                }
            }
        } else if (names.length) {
            // 老版本礼物没加密，直接按路径加载（兼容之前发出去的链接）
            CONFIG.preload.giftPhotos = names.map((name) => `${baseUrl}/photos/${name}`);
        }

        STATE.isGiftMode = true;
        document.body.classList.add('gift-mode');
        applyBrandingToDOM();
        console.info(`[tree] 已加载定制礼物：${giftId}`);
        return giftId;
    } catch (err) {
        console.warn('[tree] 读取定制配置失败，使用默认展示', err);
        return null;
    }
}

export function applyBrandingToDOM() {
    const h1 = document.querySelector('#ui-layer h1');
    const eyebrow = document.querySelector('#ui-layer .title-eyebrow');
    if (h1) h1.textContent = CONFIG.branding.title;
    if (eyebrow) eyebrow.textContent = CONFIG.branding.eyebrow;
    document.title = `${CONFIG.branding.title} · Grand Luxury Tree`;
}
