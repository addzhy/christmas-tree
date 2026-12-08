/**
 * 入口：先加载定制配置（若有 ?id=），再按手机/电脑端与画质分档搭好场景跑起渲染循环，最后后台加载手势模型。
 * 包含：
 * - 比耶/切到爱心时：子弹时间无缝运镜——粒子聚集的同时即高速旋转一整圈，成型瞬间丝滑降速正对客户，无缝衔接温柔慢转
 * - 3D 照片直接点击/轻触放大浏览
 */
import * as THREE from 'three';
import { CONFIG, STATE, applyPalette, applyQuality } from './config.js';
import { loadGiftConfig, applyBrandingToDOM } from './gift.js';
import { initScene, camera, composer, controls, mainGroup, clock, renderer, updateBackdrop, updateBloomForMode } from './scene.js';
import { createTree, createDust, updateStar, updateTreeBody } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos, photoMeshGroup, replacePhotosFromUrls } from './photos.js';
import { updateParticles, particleSystem } from './particle.js';
import { initGestures } from './gestures.js';
import { initUI, hideLoader, setStatus, syncModeDock } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';

const INTRO_DURATION = 4.9;          // 电影级三幕开场：特写蹦跳(1.3s) → 拉远雪花环绕上升绘线(2.4s) → 摆正归位(1.2s)
const HEART_BURST_DURATION = 0.28;   // 极短爆发，紧接着在高速旋转中边聚拢边成型
const HEART_BULLET_DURATION = 2.05;  // 子弹时间总时长：聚拢时高速转满一圈，成型后丝滑降速到慢放
const HEART_SLOW_SPEED = 0.16;       // 降速后的温柔慢转角速度（rad/s）

// ?preview=1：后台预览 / 海报模式；?studio=1：客户自助下单实时预览嵌入模式
const URL_PARAMS = new URLSearchParams(location.search);
const IS_PREVIEW = URL_PARAMS.has('preview');
const IS_STUDIO = URL_PARAMS.has('studio');

let lastMode = STATE.mode;
let heartBurstTimer = 0;
let heartModeElapsed = 0;
let heartBulletActive = false;
let heartStartY = 0;
let heartStartX = 0;
let heartTotalDelta = 0;

let introElapsed = 0;
let introFinished = false;
let focusIndex = 0;

function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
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
    if (IS_PREVIEW || IS_STUDIO) document.body.classList.add('preview-mode');

    // 支持下单页通过 URL 参数预选主题色与标题
    if (IS_STUDIO) {
        const p = URL_PARAMS.get('palette');
        if (p) applyPalette(p);
        const t = URL_PARAMS.get('title');
        if (t) CONFIG.branding.title = t.slice(0, 40);
        const e = URL_PARAMS.get('eyebrow');
        if (e !== null) CONFIG.branding.eyebrow = e.slice(0, 60);
        applyBrandingToDOM();
    }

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
    if (IS_STUDIO) setupStudioBridge();

    if (!isDemoMode() && !IS_PREVIEW && !IS_STUDIO) {
        document.body.classList.add('intro-playing');
    } else {
        introFinished = true;
        introElapsed = INTRO_DURATION;
    }

    animate();
    hideLoader();

    loadInitialPhotos();

    if (isDemoMode() || IS_PREVIEW || IS_STUDIO) return;

    setStatus('正在加载手势模型…');
    initGestures().then((ok) => {
        if (ok) return;
        console.info('[tree] 手势不可用，可用鼠标/触控旋转缩放，或点击底部按钮切换形态');
    });
}

/** 接收客户自助下单页 (/order/) 的 postMessage，实现零刷新实时预览。 */
function setupStudioBridge() {
    window.addEventListener('message', (event) => {
        if (event.origin !== location.origin) return;
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'studio:branding') {
            if (typeof msg.title === 'string') CONFIG.branding.title = msg.title.trim() || 'For You';
            if (typeof msg.eyebrow === 'string') CONFIG.branding.eyebrow = msg.eyebrow.trim();
            applyBrandingToDOM();
        } else if (msg.type === 'studio:mode' && typeof msg.mode === 'string') {
            STATE.mode = msg.mode;
            STATE.focusTarget = msg.mode === 'FOCUS' ? pickNextPhoto() : null;
            syncModeDock(STATE.mode);
        } else if (msg.type === 'studio:photos' && Array.isArray(msg.urls)) {
            replacePhotosFromUrls(msg.urls);
        }
    });
    window.parent?.postMessage({ type: 'studio:ready' }, location.origin);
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

/**
 * 启动子弹时间爱心入场：
 * 从切换瞬间起即带着高初速旋转，粒子在旋转过程中聚拢成爱心，
 * 转完一整圈时角速度 C¹ 连续平滑降到 HEART_SLOW_SPEED，且恰好正对客户。
 */
function startHeartBulletSpin() {
    const TWO_PI = Math.PI * 2;
    heartModeElapsed = 0;
    heartBulletActive = true;
    heartStartY = STATE.rotation.y;
    heartStartX = STATE.rotation.x;

    // 爱心本地正面朝向 +Z，计算当前相机方位角 frontY
    const camFrontY = Math.atan2(camera.position.x, camera.position.z);
    const signedDelta = Math.atan2(
        Math.sin(camFrontY - heartStartY),
        Math.cos(camFrontY - heartStartY)
    );
    // 保证至少完整旋转约一整圈，结束瞬间 100% 精准正对客户
    let total = TWO_PI + signedDelta;
    if (total < TWO_PI * 0.9) total += TWO_PI;
    heartTotalDelta = total;
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1);

    updateDemo(dt, pickRandomPhoto);

    let introProgress = 1;
    let introFx = null;
    if (!introFinished) {
        introElapsed += dt;
        const tIntro = introElapsed;
        const starY = CONFIG.particles.treeHeight / 2 + 1.15;
        const baseZ = CONFIG.camera.z;
        const baseY = CONFIG.camera.y;
        const baseTargetY = CONFIG.camera.targetY;

        // 第 1 幕 (0 ~ 1.30s)：树尖小雪花特写 → 0.55s~1.22s 轻快蹦一下
        // 第 2 幕 (1.30 ~ 3.70s)：镜头拉远，小雪花沿圣诞树外型螺旋环绕上升并绘出流光线，繁星紧随点亮
        // 第 3 幕 (3.70 ~ 4.90s)：视角缓缓摆正回归基础位置，UI 优雅淡入
        const bounceU = THREE.MathUtils.clamp((tIntro - 0.50) / 0.72, 0, 1);
        const topperJumpY = Math.sin(bounceU * Math.PI) * 1.15;
        const topperScale = 1.0 + Math.sin(bounceU * Math.PI) * 0.28;
        const topperSpin = easeOutCubic(bounceU) * Math.PI * 1.5;

        const traceRaw = THREE.MathUtils.clamp((tIntro - 1.28) / 2.40, 0, 1);
        const traceProgress = traceRaw < 0.5
            ? 2 * traceRaw * traceRaw
            : 1 - Math.pow(-2 * traceRaw + 2, 2) / 2;

        // 树冠繁星与照片紧随雪花轨迹自下而上点亮
        const treeRaw = THREE.MathUtils.clamp((tIntro - 1.65) / 2.35, 0, 1);
        introProgress = easeOutCubic(treeRaw);

        introFx = {
            traceProgress,
            topperJumpY,
            topperScale,
            topperSpin,
            flakeActive: tIntro >= 1.25 && tIntro <= 3.75,
        };

        if (!STATE.userControllingCamera) {
            if (tIntro < 1.30) {
                // 第 1 幕：雪花特写近景，随雪花蹦跳微微仰视呼吸
                const closeU = easeOutCubic(Math.min(1, tIntro / 0.8));
                camera.position.set(0, starY + 0.35 + topperJumpY * 0.25, THREE.MathUtils.lerp(11.5, 8.2, closeU));
                controls.target.set(0, starY + topperJumpY * 0.35, 0);
            } else if (tIntro < 3.70) {
                // 第 2 幕：镜头优雅拉远并微带侧仰弧度，俯瞰雪花盘旋上升绘出树形
                const pullU = (tIntro - 1.30) / 2.40;
                const pullEase = easeOutCubic(pullU);
                const orbitAngle = Math.sin(pullU * Math.PI) * 0.42;
                const dist = THREE.MathUtils.lerp(8.2, baseZ * 1.08, pullEase);
                const camY = THREE.MathUtils.lerp(starY + 0.35, baseY + 6.5, pullEase);
                camera.position.set(Math.sin(orbitAngle) * dist, camY, Math.cos(orbitAngle) * dist);
                controls.target.set(0, THREE.MathUtils.lerp(starY, baseTargetY, pullEase), 0);
            } else {
                // 第 3 幕：视角缓缓摆正、平稳落回基础位置
                const settleU = Math.min(1, (tIntro - 3.70) / (INTRO_DURATION - 3.70));
                const s = 1 - Math.pow(1 - settleU, 3);
                const startDist = baseZ * 1.08;
                camera.position.set(
                    THREE.MathUtils.lerp(camera.position.x, 0, Math.min(1, dt * 4.5 + s * 0.15)),
                    THREE.MathUtils.lerp(baseY + 6.5, baseY, s),
                    THREE.MathUtils.lerp(startDist, baseZ, s)
                );
                controls.target.set(0, baseTargetY, 0);
            }
        }

        if (tIntro >= 3.85) {
            document.body.classList.remove('intro-playing');
        }
        if (tIntro >= INTRO_DURATION) {
            introFinished = true;
            if (!STATE.userControllingCamera) {
                camera.position.set(0, baseY, baseZ);
                controls.target.set(0, baseTargetY, 0);
            }
        }
    }

    if (STATE.mode !== lastMode) {
        if (STATE.mode === 'HEART') {
            heartBurstTimer = lastMode === 'SCATTER' ? 0.0 : HEART_BURST_DURATION;
            startHeartBulletSpin();
        } else {
            heartBurstTimer = 0;
            heartBulletActive = false;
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
    updateBloomForMode(dt, STATE.mode);
    updateParticles(dt, STATE.mode, STATE.focusTarget, heartBursting, introProgress);
    updateTreeBody(dt, STATE.mode, heartBursting, introProgress, introFx);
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
            heartBulletActive = false;
        } else if (heartBulletActive) {
            const u = Math.min(1, heartModeElapsed / HEART_BULLET_DURATION);
            // C¹ 连续子弹时间缓动：初速高、聚拢时有强烈旋转感，结尾丝滑无缝衔接 HEART_SLOW_SPEED
            const slowDrift = HEART_SLOW_SPEED * (u * HEART_BULLET_DURATION);
            const extraSpin = heartTotalDelta - HEART_SLOW_SPEED * HEART_BULLET_DURATION;
            const bulletEase = 1 - Math.pow(1 - u, 2.6);

            STATE.rotation.y = heartStartY + slowDrift + extraSpin * bulletEase;
            STATE.rotation.x = THREE.MathUtils.lerp(heartStartX, 0, easeOutCubic(u));

            if (u >= 1) {
                STATE.rotation.y = heartStartY + heartTotalDelta;
                STATE.rotation.x = 0;
                heartBulletActive = false;
            }
        } else {
            // 无缝衔接温柔慢放，无任何顿挫
            STATE.rotation.y += HEART_SLOW_SPEED * dt;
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
