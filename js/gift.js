/**
 * 专属定制加载器：通过 URL 参数 ?id=xxx 读取 ./gifts/<id>/config.json，
 * 应用专属标题、副标题、主题色系与照片清单。
 */
import { CONFIG, applyPalette } from './config.js';

export async function loadGiftConfig() {
    const rawId = new URLSearchParams(location.search).get('id');
    if (!rawId) return null;

    // 只允许安全字符，防止路径穿越
    const giftId = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!giftId) return null;

    try {
        const res = await fetch(`./gifts/${giftId}/config.json`, { cache: 'no-cache' });
        if (!res.ok) {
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
        if (Array.isArray(data.photos) && data.photos.length) {
            CONFIG.preload.giftPhotos = data.photos
                .filter((p) => typeof p === 'string' && p.trim())
                .map((name) => `./gifts/${giftId}/photos/${name}`);
        }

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
