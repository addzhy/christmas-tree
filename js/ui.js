/**
 * 界面：加载遮罩、客户形态切换（含看照片轮播）、纯净录屏模式、首次引导、保存纪念图、快捷键、状态条。
 */
import { STATE } from './config.js';
import { extractFilesFromDataTransfer, handleImageUpload, importPhotoFiles } from './photos.js';
import { saveImage } from './capture.js';
import { isDemoMode } from './demo.js';

const SEEN_KEY = 'grand-luxury-tree:onboarded';

let statusEl = null;
let debugEl = null;
let onboardingEl = null;
let restoreUiBtn = null;
let modeButtons = [];
let pickNextPhotoFn = null;

export function initUI(options = {}) {
    pickNextPhotoFn = options.onPickNextPhoto || null;
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    onboardingEl = document.getElementById('onboarding');
    restoreUiBtn = document.getElementById('restore-ui-btn');
    modeButtons = Array.from(document.querySelectorAll('#mode-dock .mode-btn'));

    const onFilesSelected = (e) => {
        const res = handleImageUpload(e);
        if (res.added > 0) {
            setStatus(res.limitHit ? `已导入 ${res.added} 张照片（已达上限）` : `已导入 ${res.added} 张照片`);
        } else if (res.totalFound === 0) {
            setStatus('未找到可导入的图片');
        }
    };
    document.getElementById('file-input')?.addEventListener('change', onFilesSelected);
    document.getElementById('folder-input')?.addEventListener('change', onFilesSelected);
    setupDesktopFolderDrop();
    document.getElementById('save-btn')?.addEventListener('click', onSave);
    document.getElementById('help-btn')?.addEventListener('click', () => toggleOnboarding(true));
    document.getElementById('onboarding-close')?.addEventListener('click', () => toggleOnboarding(false));
    document.getElementById('clean-btn')?.addEventListener('click', () => setCleanMode(true));
    restoreUiBtn?.addEventListener('click', () => setCleanMode(false));

    modeButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            if (isDemoMode()) return;
            const next = btn.dataset.mode;
            if (!next) return;
            if (next === 'FOCUS') {
                const target = pickNextPhotoFn ? pickNextPhotoFn() : null;
                if (target) {
                    STATE.mode = 'FOCUS';
                    STATE.focusTarget = target;
                    syncModeDock('FOCUS');
                }
                return;
            }
            STATE.mode = next;
            STATE.focusTarget = null;
            syncModeDock(next);
        });
    });
    syncModeDock(STATE.mode);

    window.addEventListener('keydown', onKeyDown);

    if (!isDemoMode() && !hasSeenOnboarding()) toggleOnboarding(true);
}

export function setCleanMode(hidden) {
    document.body.classList.toggle('ui-hidden-all', hidden);
    if (restoreUiBtn) restoreUiBtn.hidden = !hidden;
}

export function syncModeDock(mode) {
    for (const btn of modeButtons) {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    }
}

/* ---------- 首次引导 ---------- */

function hasSeenOnboarding() {
    try {
        return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
        return false;
    }
}

function toggleOnboarding(show) {
    if (!onboardingEl) return;
    onboardingEl.hidden = !show;

    if (show) return;
    try {
        localStorage.setItem(SEEN_KEY, '1');
    } catch {
        // 忽略存储异常
    }
}

/* ---------- 保存纪念图 ---------- */

async function onSave(e) {
    const btn = e.currentTarget;
    const labelEl = document.getElementById('save-btn-label') || btn;
    const label = labelEl.textContent;
    btn.disabled = true;
    labelEl.textContent = '生成中…';

    try {
        const ok = await saveImage();
        labelEl.textContent = ok ? '已保存' : '失败';
    } catch (err) {
        console.error('[tree] 保存图片失败', err);
        labelEl.textContent = '失败';
    }

    setTimeout(() => {
        labelEl.textContent = label;
        btn.disabled = false;
    }, 1600);
}

/* ---------- 快捷键 ---------- */

function onKeyDown(e) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isDemoMode()) return;

    if (e.key === 'Escape') {
        toggleOnboarding(false);
        setCleanMode(false);
        return;
    }

    switch (e.key.toLowerCase()) {
        case 'h':
            setCleanMode(!document.body.classList.contains('ui-hidden-all'));
            break;
        case 'd':
            document.body.classList.toggle('debug-visible');
            break;
        case 't':
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            break;
        case 's':
            STATE.mode = 'SCATTER';
            STATE.focusTarget = null;
            break;
        case 'l':
            STATE.mode = 'HEART';
            STATE.focusTarget = null;
            break;
        case 'f':
            if (pickNextPhotoFn) {
                const target = pickNextPhotoFn();
                if (target) {
                    STATE.mode = 'FOCUS';
                    STATE.focusTarget = target;
                    syncModeDock('FOCUS');
                }
            }
            break;
    }
}

/* ---------- 电脑端直接拖拽文件 / 整个文件夹到画布导入 ---------- */

function setupDesktopFolderDrop() {
    if (STATE.isGiftMode || document.body.classList.contains('preview-mode')) return;

    window.addEventListener('dragover', (e) => {
        if (isDemoMode() || STATE.isGiftMode) return;
        e.preventDefault();
    });

    window.addEventListener('drop', async (e) => {
        if (isDemoMode() || STATE.isGiftMode) return;
        e.preventDefault();
        const files = await extractFilesFromDataTransfer(e.dataTransfer);
        const res = importPhotoFiles(files);
        if (res.added > 0) {
            setStatus(res.limitHit ? `已导入 ${res.added} 张照片（已达上限）` : `已导入 ${res.added} 张照片`);
        }
    });
}

/* ---------- 状态显示 ---------- */

export function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
}

export function setDebug(text) {
    if (debugEl) debugEl.textContent = text;
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 800);
}
