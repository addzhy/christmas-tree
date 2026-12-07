/**
 * 把当前画面导出成一张可以直接发出去的高清成品图。
 */
import { CONFIG, PALETTES } from './config.js';
import { composer, renderer } from './scene.js';

const WATERMARK = 'Grand Luxury Tree';

/**
 * @returns {Promise<boolean>} 是否成功触发保存
 */
export async function saveImage() {
    const gl = renderer.domElement;

    // WebGL 默认会在合成后清空绘制缓冲，所以必须在同一个任务里先重绘再取像素
    composer.render();

    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const ctx = canvas.getContext('2d');

    ctx.drawImage(gl, 0, 0);
    drawTitle(ctx, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const filename = `christmas-tree-${stamp}.png`;

    const opened = isIOS() ? window.open(url, '_blank') : clickDownload(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    return Boolean(opened);
}

function clickDownload(url, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.click();
    return true;
}

function isIOS() {
    const ua = navigator.userAgent;
    return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function drawTitle(ctx, width, height) {
    const palette = PALETTES[CONFIG.paletteName] || PALETTES.pink;
    const css = palette.css;
    const base = Math.min(width, height);
    const scale = base / 900;

    ctx.textAlign = 'center';
    ctx.shadowBlur = 0;
    ctx.font = `400 ${Math.round(11 * scale)}px Cinzel, "Times New Roman", serif`;
    ctx.fillStyle = css['--ink-dim'];
    ctx.fillText(CONFIG.branding.eyebrow.toUpperCase(), width / 2, 52 * scale);

    ctx.shadowColor = `rgba(${css['--accent-rgb']}, 0.42)`;
    ctx.shadowBlur = 24 * scale;

    const size = Math.round(40 * scale);
    ctx.font = `500 ${size}px Cinzel, "Times New Roman", serif`;

    const gradient = ctx.createLinearGradient(0, 64 * scale, 0, 64 * scale + size);
    gradient.addColorStop(0, css['--title-from']);
    gradient.addColorStop(0.6, css['--title-mid']);
    gradient.addColorStop(1, css['--title-to']);
    ctx.fillStyle = gradient;
    ctx.fillText(CONFIG.branding.title, width / 2, (64 + 38) * scale);

    ctx.shadowBlur = 0;
    ctx.font = `400 ${Math.round(12 * scale)}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = `rgba(${css['--accent-rgb']}, 0.36)`;
    ctx.textAlign = 'right';
    ctx.fillText(WATERMARK, width - 24 * scale, height - 22 * scale);
}
