/**
 * 主题：同一套几何与动效，只换光色。
 *
 * 设计约束（见 docs/design.md）：单一色相族，靠明度分层；白色只做星点。
 * 想换一套：?theme=rose | frost | aurora
 */

export const THEMES = {
    rose: {
        id: 'rose',
        label: 'Rose Nebula',
        tree: { low: '#ff2f7d', mid: '#ff9ed7', high: '#ffeaf6', spark: '#ffffff' },
        glow: { halo: '#ff4f9e', base: '#ff8fc5', star: '#fff4fb' },
        frame: '#ffd7ea',
        bloom: { threshold: 0.24, strength: 0.92, radius: 0.82 },
        capture: { glow: '#2a0f22', bg: '#070309', titleFrom: '#ffffff', titleTo: '#ff9ad1', mark: 'rgba(255, 154, 209, 0.38)' },
        css: {
            '--bg-core': '#23101f',
            '--bg-mid': '#0a040e',
            '--bg-edge': '#020103',
            '--ink': '#f7eaf3',
            '--ink-dim': '#c9a2bd',
            '--ink-faint': '#81607a',
            '--accent': '#ff9ad1',
            '--accent-soft': 'rgba(255, 154, 209, 0.30)',
            '--line': 'rgba(255, 154, 209, 0.22)',
            '--line-soft': 'rgba(255, 154, 209, 0.10)',
            '--glass': 'rgba(12, 5, 12, 0.68)',
            '--title-top': '#ffffff',
            '--title-bottom': '#ffb9e0',
        },
    },

    frost: {
        id: 'frost',
        label: 'Frost',
        tree: { low: '#2f8fbd', mid: '#a6e9ff', high: '#ffffff', spark: '#ffffff' },
        glow: { halo: '#4fb6e0', base: '#9fe3ff', star: '#ffffff' },
        frame: '#d6f2ff',
        bloom: { threshold: 0.24, strength: 0.88, radius: 0.78 },
        capture: { glow: '#0b1c2a', bg: '#03070b', titleFrom: '#ffffff', titleTo: '#a6e9ff', mark: 'rgba(166, 233, 255, 0.36)' },
        css: {
            '--bg-core': '#0b1f2c',
            '--bg-mid': '#040b12',
            '--bg-edge': '#010306',
            '--ink': '#eef8ff',
            '--ink-dim': '#a5c6d8',
            '--ink-faint': '#5f8296',
            '--accent': '#8fe4ff',
            '--accent-soft': 'rgba(143, 228, 255, 0.30)',
            '--line': 'rgba(143, 228, 255, 0.22)',
            '--line-soft': 'rgba(143, 228, 255, 0.10)',
            '--glass': 'rgba(5, 12, 18, 0.68)',
            '--title-top': '#ffffff',
            '--title-bottom': '#b9ecff',
        },
    },

    aurora: {
        id: 'aurora',
        label: 'Aurora',
        tree: { low: '#14dcab', mid: '#8f7bff', high: '#ffd9f2', spark: '#ffffff' },
        glow: { halo: '#3fe0c0', base: '#5ff2cf', star: '#fff2fb' },
        frame: '#d9fff2',
        bloom: { threshold: 0.22, strength: 0.95, radius: 0.86 },
        capture: { glow: '#0a1d1c', bg: '#030a09', titleFrom: '#ffffff', titleTo: '#7ff0d0', mark: 'rgba(127, 240, 208, 0.36)' },
        css: {
            '--bg-core': '#0a201c',
            '--bg-mid': '#03100d',
            '--bg-edge': '#010403',
            '--ink': '#e9fff8',
            '--ink-dim': '#9fd8c8',
            '--ink-faint': '#5c8b7f',
            '--accent': '#7ff0d0',
            '--accent-soft': 'rgba(127, 240, 208, 0.30)',
            '--line': 'rgba(127, 240, 208, 0.22)',
            '--line-soft': 'rgba(127, 240, 208, 0.10)',
            '--glass': 'rgba(4, 14, 12, 0.68)',
            '--title-top': '#ffffff',
            '--title-bottom': '#a9ffe8',
        },
    },
};

const DEFAULT_THEME = 'rose';

/** 从 URL 读主题；拼错了就静默回退到默认，绝不因为一个参数白屏。 */
export function getTheme() {
    let key = DEFAULT_THEME;
    try {
        const asked = new URLSearchParams(location.search).get('theme');
        if (asked && Object.prototype.hasOwnProperty.call(THEMES, asked)) key = asked;
    } catch {
        // 非浏览器环境（比如 Node 里跑纯逻辑测试）读不到 location，用默认值
    }
    return THEMES[key];
}

/** 把主题写进 CSS 变量，UI 与画布共用一套颜色。 */
export function applyThemeCSS(theme) {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(theme.css)) {
        root.style.setProperty(name, value);
    }
}
