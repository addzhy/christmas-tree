/**
 * 全局配置与运行时状态。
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
    },
};

export const CONFIG = {
    colors: { ...PALETTES.pink },

    branding: {
        title: 'Merry Christmas',
        eyebrow: 'Nocturne Starlight Edition',
    },

    quality: {
        high:   { count: 780,  canopyCount: 6000, garlandCount: 600, dustCount: 2600, snowCount: 1100, pixelRatio: 2 },
        medium: { count: 520,  canopyCount: 3600, garlandCount: 400, dustCount: 1600, snowCount: 650,  pixelRatio: 1.5 },
        low:    { count: 340,  canopyCount: 2200, garlandCount: 250, dustCount: 900,  snowCount: 400,  pixelRatio: 1 },
    },

    particles: {
        treeHeight: 24.5,
        treeRadius: 8.8,
        snowSize: 1.0,
    },

    render: {},

    camera: {
        z: 50,
        minDistance: 15,
        maxDistance: 120,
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
};

export function applyPalette(name) {
    if (name && Object.prototype.hasOwnProperty.call(PALETTES, name)) {
        Object.assign(CONFIG.colors, PALETTES[name]);
    }
}

export function applyQuality() {
    const forced = new URLSearchParams(location.search).get('quality');
    const valid = forced !== null && Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
    const tier = valid ? forced : detectTier();

    const { count, canopyCount, garlandCount, dustCount, snowCount, pixelRatio } = CONFIG.quality[tier];
    Object.assign(CONFIG.particles, { count, canopyCount, garlandCount, dustCount, snowCount });
    Object.assign(CONFIG.render, { pixelRatio });
    CONFIG.activeQuality = tier;

    return tier;
}

function detectTier() {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    const narrow = Math.min(window.innerWidth, window.innerHeight) < 500;

    if (isTouch && (narrow || cores <= 4)) return 'low';
    if (isTouch || cores <= 4) return 'medium';
    return 'high';
}
