/**
 * 全局配置、设备区分（手机 / 电脑 / 微信）与运行时状态。
 */

export const PALETTES = {
    pink: {
        bg: 0x10081c,
        fog: 0x120920,
        blushPink: 0xffd0e1,
        softRose: 0xff9ec0,
        pearlBlush: 0xfff4f8,
        roseGold: 0xfac8d8,
        deepRose: 0xc25482,
        accentBerry: 0xd1386c,
        sky: {
            zenith: 0x090514,
            mid: 0x1d0f33,
            horizon: 0x431c4c,
            nebulaA: 0xe86aa8,
            nebulaB: 0x7b54d6,
            floorGlow: 0xff9bc6,
        },
        css: {
            '--bg-core': '#341640',
            '--bg-mid': '#160a24',
            '--bg-edge': '#080410',
            '--accent': '#ffc6d9',
            '--accent-strong': '#ff9ebb',
            '--accent-rgb': '255, 198, 217',
            '--ink': '#fff2f7',
            '--ink-dim': 'rgba(255, 224, 236, 0.72)',
            '--title-from': '#fff8fb',
            '--title-mid': '#ffd5e4',
            '--title-to': '#e08ca9',
            '--glass-bg': 'rgba(20, 10, 30, 0.56)',
            '--glass-border': 'rgba(255, 198, 217, 0.24)',
        },
    },
    gold: {
        bg: 0x081326,
        fog: 0x091529,
        blushPink: 0xffe08a,
        softRose: 0xfad2b8,
        pearlBlush: 0xfff8eb,
        roseGold: 0xffdc82,
        deepRose: 0x2b8a60,
        accentBerry: 0xb8243a,
        sky: {
            zenith: 0x050b1a,
            mid: 0x0f2242,
            horizon: 0x2a3552,
            nebulaA: 0xe6b45c,
            nebulaB: 0x2d7894,
            floorGlow: 0xffd782,
        },
        css: {
            '--bg-core': '#1a2f52',
            '--bg-mid': '#0a162e',
            '--bg-edge': '#040915',
            '--accent': '#ffd97d',
            '--accent-strong': '#f5be58',
            '--accent-rgb': '255, 217, 125',
            '--ink': '#fff8ea',
            '--ink-dim': 'rgba(255, 238, 200, 0.72)',
            '--title-from': '#fffcf4',
            '--title-mid': '#ffe4a3',
            '--title-to': '#d49d46',
            '--glass-bg': 'rgba(10, 20, 38, 0.58)',
            '--glass-border': 'rgba(255, 217, 125, 0.24)',
        },
    },
    frost: {
        bg: 0x071326,
        fog: 0x08162b,
        blushPink: 0xc2e6ff,
        softRose: 0x8ecaff,
        pearlBlush: 0xf5faff,
        roseGold: 0xdcf0ff,
        deepRose: 0x3b7ab8,
        accentBerry: 0x7ba8f5,
        sky: {
            zenith: 0x040b1a,
            mid: 0x0c2747,
            horizon: 0x1d4b75,
            nebulaA: 0x66c7ff,
            nebulaB: 0x5c6de0,
            floorGlow: 0x99daff,
        },
        css: {
            '--bg-core': '#13355c',
            '--bg-mid': '#081b34',
            '--bg-edge': '#030a16',
            '--accent': '#b8e2ff',
            '--accent-strong': '#7ec4ff',
            '--accent-rgb': '184, 226, 255',
            '--ink': '#f2f9ff',
            '--ink-dim': 'rgba(210, 234, 255, 0.72)',
            '--title-from': '#ffffff',
            '--title-mid': '#c8eaff',
            '--title-to': '#7ab5e8',
            '--glass-bg': 'rgba(8, 20, 36, 0.58)',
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
        high:   { count: 840, canopyCount: 11200, garlandCount: 920, dustCount: 2800, snowCount: 1200, starCount: 1050, pixelRatio: 2 },
        mobile: { count: 600, canopyCount: 7600,  garlandCount: 640, dustCount: 1750, snowCount: 780,  starCount: 720,  pixelRatio: 2 },
        medium: { count: 580, canopyCount: 6800,  garlandCount: 580, dustCount: 1650, snowCount: 720,  starCount: 700,  pixelRatio: 1.75 },
        low:    { count: 400, canopyCount: 4200,  garlandCount: 380, dustCount: 1000, snowCount: 480,  starCount: 500,  pixelRatio: 1.5 },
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
