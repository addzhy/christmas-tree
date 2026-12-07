/**
 * 入口：先加载定制配置（若有 ?id=），再按手机/电脑端与画质分档搭好场景跑起渲染循环，最后后台加载手势模型。
 * 包含：
 * - 比耶/切到爱心时：先聚成爱心并快速完整旋转一整圈（easeInOutCubic）→ 精准正对客户定格 → 再平滑恢复温柔慢转
 * - 3D 照片直接点击/轻触放大浏览
 */
import * as THREE from 'three';
import { CONFIG, STATE, applyQuality } from './config.js';
import { loadGiftConfig } from './gift.js';
import { initScene, camera, composer, controls, mainGroup, clock, renderer, updateBackdrop } from './scene.js';
import { createTree, createDust, updateStar, updateTreeBody } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos, photoMeshGroup } from './photos.js';
import { updateParticles, particleSystem } from './particle.js';
import { initGestures } from './gestures.js';
import { initUI, hideLoader, setStatus, syncModeDock } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';

const INTRO_DURATION = 3.2;
const HEART_BURST_DURATION = 0.42;   // 先短暂打散
const HEART_ALIGN_DURATION = 0.68;   // 聚成爱心并快速对齐正面
const HEART_SPIN_DURATION = 1.38;    // 爱心成型后清晰完整地快速旋转一整圈（360°）
const HEART_SETTLE_DURATION = 0.55;  // 转完一圈正对客户短暂定格，再恢复温柔慢转

// ?preview=1：后台预览 / 海报模式，不开摄像头、不显示控件
const IS_PREVIEW = new URLSearchParams(location.search).has('preview');

let lastMode = STATE.mode;
let heartBurstTimer = 0;
let heartModeElapsed = 0;
let heartPhase = 'idle'; // 'align' | 'spin' | 'slow' | 'idle'
let heartStartY = 0;
let heartStartX = 0;
let heartFrontY = 0;

let introElapsed = 0;
let introFinished = false;
let focusIndex = 0;

function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** 顺序抽取下一张照片，方便客户点击「看照片」逐张欣赏。 */
export function pickNextPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return null;
    const mesh = photos[focusIndex % photos.length].mesh;
    focusIndex = (focusIndex + 1) % photos.length;
    return mesh;
}

function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

async function boot() {
    if (IS_PREVIEW) document.body.classList.add('preview-mode');

    await loadGiftConfig();

    const tier = applyQuality();
    console.info(
        `[tree] 设备：${CONFIG.device.type}${CONFIG.device.isWeChat ? ' (WeChat)' : ''} · ` +
        `画质：${tier} (DPR ${CONFIG.render.pixelRatio.toFixed(2)} / 星冠 ${CONFIG.particles.canopyCount} / 装饰 ${CONFIG.particles.count} / 雪花 ${CONFIG.particles.snowCount})` +
        ' · 可用 ?quality=high|mobile|medium|low & ?device=mobile|desktop 调试'
    );

    initDemo(pickRandomPhoto);

    initScene();
    createTree();
    createDust();
    createSnow();
    initPhotos();
    initUI({ onPickNextPhoto: pickNextPhoto });
    setupPhotoTapInteraction();

    if (!isDemoMode() && !IS_PREVIEW) {
        document.body.classList.add('intro-playing');
    } else {
        introFinished = true;
        introElapsed = INTRO_DURATION;
    }

    animate();
    hideLoader();

    loadInitialPhotos();

    if (isDemoMode() || IS_PREVIEW) return;

    setStatus('正在加载手势模型…');
    initGestures().then((ok) => {
        if (ok) return;
        console.info('[tree] 手势不可用，可用鼠标/触控旋转缩放，或点击底部按钮切换形态');
    });
}

/** 允许客户在手机/电脑上直接点击环绕或树上的任意照片放大查看，再点空白处退出。 */
function setupPhotoTapInteraction() {
    if (!renderer?.domElement || IS_PREVIEW) return;
    const dom = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downAt = 0;

    dom.addEventListener('pointerdown', (e) => {
        downX = e.clientX;
        downY = e.clientY;
        downAt = performance.now();
    });

    dom.addEventListener('pointerup', (e) => {
        if (isDemoMode()) return;
        const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
        const elapsed = performance.now() - downAt;
        if (moved > 8 || elapsed > 360) return;

        const rect = dom.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(photoMeshGroup.children, true);

        if (hits.length > 0) {
            let card = hits[0].object;
            while (card && card.parent !== photoMeshGroup) card = card.parent;
            if (card) {
                if (STATE.mode === 'FOCUS' && STATE.focusTarget === card) {
                    STATE.mode = 'HEART';
                    STATE.focusTarget = null;
                } else {
                    STATE.mode = 'FOCUS';
                    STATE.focusTarget = card;
                }
                syncModeDock(STATE.mode);
            }
        } else if (STATE.mode === 'FOCUS') {
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            syncModeDock(STATE.mode);
        }
    });
}

/** 启动爱心入场：先就近对齐客户正面，待爱心成型后再清晰快速地旋转一整圈（2π）回到正面。 */
function startHeartEntranceSpin() {
    heartModeElapsed = 0;
    heartPhase = 'align';
    heartStartY = STATE.rotation.y;
    heartStartX = STATE.rotation.x;

    // 爱心本地正面朝向 +Z，计算当前相机方位角 frontY
    const camFrontY = Math.atan2(camera.position.x, camera.position.z);
    const shortestDelta = Math.atan2(
        Math.sin(camFrontY - heartStartY),
        Math.cos(camFrontY - heartStartY)
    );
    heartFrontY = heartStartY + shortestDelta;
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1);

    updateDemo(dt, pickRandomPhoto);

    let introProgress = 1;
    if (!introFinished) {
        introElapsed += dt;
        const raw = Math.min(1, introElapsed / INTRO_DURATION);
        introProgress = easeOutCubic(raw);

        if (!STATE.userControllingCamera) {
            const targetZ = CONFIG.camera.z;
            const targetY = CONFIG.camera.y;
            camera.position.z = THREE.MathUtils.lerp(targetZ * 1.32, targetZ, introProgress);
            camera.position.y = THREE.MathUtils.lerp(targetY + 5.5, targetY, introProgress);
        }

        if (raw >= 0.62) {
            document.body.classList.remove('intro-playing');
        }
        if (raw >= 1) {
            introFinished = true;
        }
    }

    if (STATE.mode !== lastMode) {
        if (STATE.mode === 'HEART') {
            heartBurstTimer = lastMode === 'SCATTER' ? 0.08 : HEART_BURST_DURATION;
            startHeartEntranceSpin();
        } else {
            heartBurstTimer = 0;
            heartPhase = 'idle';
        }
        lastMode = STATE.mode;
        syncModeDock(STATE.mode);
    }
    if (heartBurstTimer > 0) {
        heartBurstTimer = Math.max(0, heartBurstTimer - dt);
    }
    const heartBursting = STATE.mode === 'HEART' && heartBurstTimer > 0;

    updateRotation(dt, introProgress);

    mainGroup.updateMatrixWorld(true);

    updateBackdrop();
    updateParticles(dt, STATE.mode, STATE.focusTarget, heartBursting, introProgress);
    updateTreeBody(dt, STATE.mode, heartBursting, introProgress);
    updateSnow();
    updateStar();

    controls.update();
    composer.render();
}

function updateRotation(dt, introProgress) {
    if (STATE.mode === 'SCATTER' && STATE.hand.detected) {
        const targetY = STATE.hand.x * Math.PI * 0.9;
        const targetX = STATE.hand.y * Math.PI * 0.25;
        STATE.rotation.y += (targetY - STATE.rotation.y) * 3.0 * dt;
        STATE.rotation.x += (targetX - STATE.rotation.x) * 3.0 * dt;
    } else if (STATE.mode === 'HEART') {
        heartModeElapsed += dt;

        if (STATE.userControllingCamera) {
            heartPhase = 'slow';
        } else if (heartPhase === 'align') {
            // 阶段 1：粒子聚成爱心的同时先回正到正对客户
            const raw = Math.min(1, heartModeElapsed / HEART_ALIGN_DURATION);
            const eased = easeOutCubic(raw);
            STATE.rotation.y = THREE.MathUtils.lerp(heartStartY, heartFrontY, eased);
            STATE.rotation.x = THREE.MathUtils.lerp(heartStartX, 0, eased);
            if (raw >= 1) {
                STATE.rotation.y = heartFrontY;
                STATE.rotation.x = 0;
                heartPhase = 'spin';
            }
        } else if (heartPhase === 'spin') {
            // 阶段 2：爱心已经成型，清晰快速地完整旋转一整圈（2π）再精准停回正对客户
            const spinElapsed = heartModeElapsed - HEART_ALIGN_DURATION;
            const raw = Math.min(1, spinElapsed / HEART_SPIN_DURATION);
            const eased = easeInOutCubic(raw);
            STATE.rotation.y = heartFrontY + Math.PI * 2 * eased;
            STATE.rotation.x = 0;
            if (raw >= 1) {
                STATE.rotation.y = heartFrontY + Math.PI * 2;
                heartPhase = 'slow';
            }
        } else {
            // 阶段 3：正对客户短暂定格后，平滑恢复之前的温柔慢转（0.16 rad/s）
            const afterSpin = heartModeElapsed - (HEART_ALIGN_DURATION + HEART_SPIN_DURATION);
            const settleRamp = THREE.MathUtils.smoothstep(
                afterSpin,
                HEART_SETTLE_DURATION,
                HEART_SETTLE_DURATION + 0.9
            );
            STATE.rotation.y += 0.16 * settleRamp * dt;
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.5 * dt;
        }
    } else if (!STATE.userControllingCamera) {
        const spin = introProgress < 1
            ? THREE.MathUtils.lerp(0.95, 0.3, introProgress)
            : (STATE.mode === 'TREE' ? 0.3 : 0.1);
        STATE.rotation.y += spin * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
