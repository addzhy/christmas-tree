/**
 * 全局配置、设备区分（手机 / 电脑 / 微信）与运行时状态。
 */

export const PALETTES = {
    pink: {
        bg: 0x090814,
        fog: 0x0b0a18,
        blushPink: 0xffd6e6,
        softRose: 0xffa6c6,
        pearlBlush: 0xfff7fa,
        roseGold: 0xfad2e0,
        deepRose: 0xb85884,
        accentBerry: 0xd1386c,
        sky: {
            zenith: 0x040611,
            mid: 0x10122a,
            horizon: 0x261a3b,
            nebulaA: 0xe65cb4,
            nebulaB: 0x32d6b4,
            floorGlow: 0xffa8cc,
        },
        css: {
            '--bg-core': '#2a1638',
            '--bg-mid': '#100c20',
            '--bg-edge': '#05060f',
            '--accent': '#ffc6d9',
            '--accent-strong': '#ff9ebb',
            '--accent-rgb': '255, 198, 217',
            '--ink': '#fff2f7',
            '--ink-dim': 'rgba(255, 224, 236, 0.72)',
            '--title-from': '#fff8fb',
            '--title-mid': '#ffd5e4',
            '--title-to': '#e08ca9',
            '--glass-bg': 'rgba(16, 10, 28, 0.56)',
            '--glass-border': 'rgba(255, 198, 217, 0.24)',
        },
    },
    gold: {
        bg: 0x060d1c,
        fog: 0x071021,
        blushPink: 0xffe49e,
        softRose: 0xfad7bc,
        pearlBlush: 0xfffaf0,
        roseGold: 0xffdf8c,
        deepRose: 0x2e8a64,
        accentBerry: 0xb8243a,
        sky: {
            zenith: 0x030814,
            mid: 0x0b1a36,
            horizon: 0x1d2d4a,
            nebulaA: 0x30dca8,
            nebulaB: 0xd9a84e,
            floorGlow: 0xffdc8a,
        },
        css: {
            '--bg-core': '#152847',
            '--bg-mid': '#081326',
            '--bg-edge': '#030712',
            '--accent': '#ffd97d',
            '--accent-strong': '#f5be58',
            '--accent-rgb': '255, 217, 125',
            '--ink': '#fff8ea',
            '--ink-dim': 'rgba(255, 238, 200, 0.72)',
            '--title-from': '#fffcf4',
            '--title-mid': '#ffe4a3',
            '--title-to': '#d49d46',
            '--glass-bg': 'rgba(9, 18, 34, 0.58)',
            '--glass-border': 'rgba(255, 217, 125, 0.24)',
        },
    },
    frost: {
        bg: 0x050b17,
        fog: 0x060e1d,
        blushPink: 0xd4eeff,
        softRose: 0x9ed4ff,
        pearlBlush: 0xf7fbff,
        roseGold: 0xe3f3ff,
        deepRose: 0x4b7fb8,
        accentBerry: 0x8cb8ff,
        sky: {
            zenith: 0x030712,
            mid: 0x091930,
            horizon: 0x17324f,
            nebulaA: 0x2de0b0,
            nebulaB: 0xb04ee8,
            floorGlow: 0x99dcff,
        },
        css: {
            '--bg-core': '#112c4d',
            '--bg-mid': '#071529',
            '--bg-edge': '#030712',
            '--accent': '#b8e2ff',
            '--accent-strong': '#7ec4ff',
            '--accent-rgb': '184, 226, 255',
            '--ink': '#f2f9ff',
            '--ink-dim': 'rgba(210, 234, 255, 0.72)',
            '--title-from': '#ffffff',
            '--title-mid': '#c8eaff',
            '--title-to': '#7ab5e8',
            '--glass-bg': 'rgba(7, 17, 32, 0.58)',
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
        high:   { count: 720, canopyCount: 12000, garlandCount: 1450, dustCount: 2800, snowCount: 1250, starCount: 1100, pixelRatio: 2 },
        mobile: { count: 520, canopyCount: 8200,  garlandCount: 980,  dustCount: 1750, snowCount: 800,  starCount: 740,  pixelRatio: 2 },
        medium: { count: 500, canopyCount: 7200,  garlandCount: 860,  dustCount: 1650, snowCount: 720,  starCount: 700,  pixelRatio: 1.75 },
        low:    { count: 360, canopyCount: 4400,  garlandCount: 520,  dustCount: 1000, snowCount: 480,  starCount: 500,  pixelRatio: 1.5 },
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
    introPlaying: false,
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
