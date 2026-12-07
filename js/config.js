/**
 * 全局配置、设备区分（手机 / 电脑 / 微信）与运行时状态。
 */

export const PALETTES = {
    pink: {
        bg: 0x0b0510,
        fog: 0x0c0612,
        blushPink: 0xffc6d9,
        softRose: 0xff9ebb,
        pearlBlush: 0xfff0f5,
        roseGold: 0xf7bfd0,
        deepRose: 0x9e3b63,
        accentBerry: 0xb82956,
        sky: {
            zenith: 0x05020a,
            mid: 0x160922,
            horizon: 0x2d1132,
            nebulaA: 0xc24b85,
            nebulaB: 0x62369c,
            floorGlow: 0xff8ebb,
        },
        css: {
            '--bg-core': '#26102c',
            '--bg-mid': '#0f0616',
            '--bg-edge': '#050208',
            '--accent': '#ffc6d9',
            '--accent-strong': '#ff9ebb',
            '--accent-rgb': '255, 198, 217',
            '--ink': '#fff2f7',
            '--ink-dim': 'rgba(255, 224, 236, 0.72)',
            '--title-from': '#fff8fb',
            '--title-mid': '#ffd5e4',
            '--title-to': '#e08ca9',
            '--glass-bg': 'rgba(18, 9, 25, 0.56)',
            '--glass-border': 'rgba(255, 198, 217, 0.24)',
        },
    },
    gold: {
        bg: 0x050d1a,
        fog: 0x050d1a,
        blushPink: 0xffd97d,
        softRose: 0xf7cbb2,
        pearlBlush: 0xfff6e5,
        roseGold: 0xffd97d,
        deepRose: 0x1e6f4c,
        accentBerry: 0x991b2e,
        sky: {
            zenith: 0x02060f,
            mid: 0x08162c,
            horizon: 0x1b263d,
            nebulaA: 0xd4a24c,
            nebulaB: 0x1e4d6b,
            floorGlow: 0xffd275,
        },
        css: {
            '--bg-core': '#13223b',
            '--bg-mid': '#071122',
            '--bg-edge': '#02060f',
            '--accent': '#ffd97d',
            '--accent-strong': '#f5be58',
            '--accent-rgb': '255, 217, 125',
            '--ink': '#fff8ea',
            '--ink-dim': 'rgba(255, 238, 200, 0.72)',
            '--title-from': '#fffcf4',
            '--title-mid': '#ffe4a3',
            '--title-to': '#d49d46',
            '--glass-bg': 'rgba(9, 17, 32, 0.58)',
            '--glass-border': 'rgba(255, 217, 125, 0.24)',
        },
    },
    frost: {
        bg: 0x040b16,
        fog: 0x050e1c,
        blushPink: 0xb8e2ff,
        softRose: 0x89c4ff,
        pearlBlush: 0xf2f8ff,
        roseGold: 0xd6ecff,
        deepRose: 0x2a5a8a,
        accentBerry: 0x6f9ceb,
        sky: {
            zenith: 0x02060e,
            mid: 0x071a30,
            horizon: 0x123254,
            nebulaA: 0x58b8ff,
            nebulaB: 0x3b4fa8,
            floorGlow: 0x8fd4ff,
        },
        css: {
            '--bg-core': '#0d2540',
            '--bg-mid': '#061224',
            '--bg-edge': '#02060e',
            '--accent': '#b8e2ff',
            '--accent-strong': '#7ec4ff',
            '--accent-rgb': '184, 226, 255',
            '--ink': '#f2f9ff',
            '--ink-dim': 'rgba(210, 234, 255, 0.72)',
            '--title-from': '#ffffff',
            '--title-mid': '#c8eaff',
            '--title-to': '#7ab5e8',
            '--glass-bg': 'rgba(7, 17, 31, 0.58)',
            '--glass-border': 'rgba(184, 226, 255, 0.24)',
        },
    },
};

export const CONFIG = {
    paletteName: 'pink',
    colors: { ...PALETTES.pink },

    branding: {
        title: 'Merry Christmas',
        eyebrow: 'Nocturne Starlight Edition',
    },

    device: {
        type: 'desktop', // 'mobile' | 'desktop'
        isMobile: false,
        isTouch: false,
        isWeChat: false,
        isPortrait: false,
    },

    quality: {
        high:   { count: 820, canopyCount: 9600, garlandCount: 920, dustCount: 2800, snowCount: 1200, starCount: 1050, pixelRatio: 2 },
        mobile: { count: 580, canopyCount: 6600, garlandCount: 640, dustCount: 1750, snowCount: 780,  starCount: 720,  pixelRatio: 2 },
        medium: { count: 560, canopyCount: 6000, garlandCount: 580, dustCount: 1650, snowCount: 720,  starCount: 700,  pixelRatio: 1.75 },
        low:    { count: 380, canopyCount: 3600, garlandCount: 380, dustCount: 1000, snowCount: 480,  starCount: 500,  pixelRatio: 1.5 },
    },

    particles: {
        treeHeight: 24.5,
        treeRadius: 8.8,
        snowSize: 1.0,
    },

    render: {
        pixelRatio: 2,
    },

    camera: {
        z: 50,
        y: 1.8,
        targetY: 1.0,
        minDistance: 15,
        maxDistance: 135,
    },

    photos: {
        maxCount: 120,
        loops: 3,
        placeholderCount: 5,
    },

    preload: {
        manifest: './images/manifest.json',
        giftPhotos: null,
        fallbackImages: [
            './images/samples/sample-01.jpg',
            './images/samples/sample-02.jpg',
            './images/samples/sample-03.jpg',
        ],
    },

    gestures: {
        fistExtensionRatio: 1.38,
        openExtensionRatio: 1.68,
        pinchRatio: 0.38,
        heartPinchRatio: 0.44,
        minHandSize: 0.02,
    },
};

export const STATE = {
    mode: 'TREE',                  // TREE | SCATTER | FOCUS | HEART
    focusTarget: null,
    hand: { detected: false, x: 0, y: 0 },
    rotation: { x: 0, y: 0 },
    userControllingCamera: false,
    isGiftMode: false,
};

/** 区分手机端 / 电脑端 / 微信内置浏览器，并同步到 <html> data 属性供 CSS 与相机使用。 */
export function detectDevice() {
    const params = new URLSearchParams(location.search);
    const forced = params.get('device');
    const ua = navigator.userAgent || '';

    const isWeChat = /MicroMessenger/i.test(ua);
    const isTouch = Boolean(window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPortrait = vh > vw;

    let isMobile;
    if (forced === 'mobile') {
        isMobile = true;
    } else if (forced === 'desktop') {
        isMobile = false;
    } else {
        const mobileUA = /Android|iPhone|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua) && !/iPad/i.test(ua);
        isMobile = mobileUA || (isTouch && Math.min(vw, vh) <= 768) || vw <= 768;
    }

    const type = isMobile ? 'mobile' : 'desktop';
    Object.assign(CONFIG.device, { type, isMobile, isTouch, isWeChat, isPortrait });

    const root = document.documentElement;
    root.dataset.device = type;
    root.dataset.orientation = isPortrait ? 'portrait' : 'landscape';
    root.dataset.wechat = isWeChat ? '1' : '0';

    return CONFIG.device;
}

export function applyPalette(name) {
    if (name && Object.prototype.hasOwnProperty.call(PALETTES, name)) {
        CONFIG.paletteName = name;
        Object.assign(CONFIG.colors, PALETTES[name]);
        applyPaletteToDOM();
    }
}

export function applyPaletteToDOM() {
    const palette = PALETTES[CONFIG.paletteName] || PALETTES.pink;
    if (!palette.css || typeof document === 'undefined') return;
    const root = document.documentElement;
    for (const [key, val] of Object.entries(palette.css)) {
        root.style.setProperty(key, val);
    }
}

export function applyQuality() {
    detectDevice();
    applyPaletteToDOM();

    const forced = new URLSearchParams(location.search).get('quality');
    const valid = forced !== null && Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
    const tier = valid ? forced : detectTier();

    const { count, canopyCount, garlandCount, dustCount, snowCount, starCount, pixelRatio } = CONFIG.quality[tier];
    Object.assign(CONFIG.particles, { count, canopyCount, garlandCount, dustCount, snowCount, starCount });

    // 手机端与微信内置浏览器不再压到 pixelRatio=1，保持 Retina 清晰度（上限 2 兼顾帧率）
    const nativeDpr = window.devicePixelRatio || 1;
    const effectiveDpr = Math.min(Math.max(nativeDpr, 1), pixelRatio);
    Object.assign(CONFIG.render, { pixelRatio: effectiveDpr, maxPixelRatio: pixelRatio });
    CONFIG.activeQuality = tier;

    return tier;
}

function detectTier() {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;

    if (CONFIG.device.isMobile) {
        // 仅极端老旧低配机降级到 low；现代手机与微信默认走高清 mobile 档
        if (mem <= 2 && cores <= 2) return 'low';
        return 'mobile';
    }

    if (cores <= 2 || mem <= 2) return 'medium';
    return 'high';
}
