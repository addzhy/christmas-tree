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
import { createTree, createDust, getIntroFlakePosition, updateStar, updateTreeBody } from './tree.js';
import { getTreeHoverTopY, getTreeTopY } from './treeShape.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos, photoMeshGroup, replacePhotosFromUrls } from './photos.js';
import { updateParticles, particleSystem } from './particle.js';
import { initGestures } from './gestures.js';
import { initUI, hideLoader, setStatus, syncModeDock } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';
import { damp } from './utils.js';

const INTRO_DURATION = 8.1;          // 漆黑雪花特写 → 盘旋绘树 → 后半段先慢后快蓄势快转下砸 → 砸中瞬间停顿止转 → 先慢后快拉远铺开背景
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
let introCameraPrimed = false;
let focusIndex = 0;

const _flakeLocal = new THREE.Vector3();
const _flakeWorld = new THREE.Vector3();
const _impactOriginWorld = new THREE.Vector3();
const _closeCamPos = new THREE.Vector3();
const _craneCamPos = new THREE.Vector3();
const _topCloseCamPos = new THREE.Vector3();
const _topCloseTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _treeAxisTarget = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

/** C² 连续五次缓动：起止速度与加速度均为 0，消除任何生硬切段感。 */
function smootherstep(t) {
    const x = THREE.MathUtils.clamp(t, 0, 1);
    return x * x * x * (x * (x * 6 - 15) + 10);
}

/** 先慢后快缓动：前段蓄势缓慢推进，后段迅速加速并在终点丝滑收住。 */
function easeSlowThenFast(t, power = 1.55) {
    const x = THREE.MathUtils.clamp(t, 0, 1);
    return smootherstep(Math.pow(x, power));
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
        STATE.introPlaying = true;
        document.body.classList.add('intro-playing');
    } else {
        STATE.introPlaying = false;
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
    let introGrowY = 30;
    let introFx = null;
    let useIntroCamera = false;
    let bgReveal = 1;
    let impactOriginWorld = null;
    if (!introFinished) {
        introElapsed += dt;
        const tIntro = introElapsed;
        const baseZ = CONFIG.camera.z;
        const baseY = CONFIG.camera.y;
        const baseTargetY = CONFIG.camera.targetY;

        // 连续单镜头开场调度（后半段整体呈「先慢后快」节奏）：
        // 0.00~1.15s：一片漆黑中特写大雪花本体
        // 1.15~6.40s：大雪花本体从底部盘旋上升绘出圣诞树，悬停在树尖偏高位置
        // 5.80~6.72s：先慢后快高速旋转蓄势，紧接重力加速下砸落定树尖
        // 6.72~7.90s：落座微震后，背景与镜头先慢后快加速铺开并拉远到正常全景
        const traceRaw = THREE.MathUtils.clamp((tIntro - 1.15) / 5.25, 0, 1);
        const traceProgress = smootherstep(traceRaw);
        const isFlying = tIntro < 6.40;

        const hoverFade = 1 - smootherstep((tIntro - 0.85) / 0.65);
        const hoverBob = Math.sin(tIntro * 2.1) * 0.14 * hoverFade;

        // 旋转先慢后快：前段缓缓加速蓄力，砸中树尖瞬间（6.72s）完全止转并停顿一下
        const spinIn = Math.pow(THREE.MathUtils.clamp((tIntro - 5.80) / 0.78, 0, 1), 1.9);
        const spinOut = 1 - smootherstep((tIntro - 6.56) / 0.16);
        const spinBoost = spinIn * spinOut * 15.0;
        const freezeSpin = tIntro >= 6.70 && tIntro < 6.92;

        // 蓄势微抬后先慢后快重力加速下砸，落地瞬间产生顿挫回弹与短暂定格停顿
        const preLift = Math.sin(THREE.MathUtils.clamp((tIntro - 6.24) / 0.18, 0, 1) * Math.PI) * -0.10;
        const sitU = THREE.MathUtils.clamp((tIntro - 6.42) / 0.30, 0, 1);
        const sitProgress = tIntro < 6.42 ? preLift : Math.pow(sitU, 2.6);
        const impactDt = Math.max(0, tIntro - 6.72);
        const quakeEnv = tIntro >= 6.72 ? Math.exp(-impactDt * 9.5) : 0;
        const quakeY = -quakeEnv * Math.sin(impactDt * 34.0) * 0.42;
        const settleScale = 1.0 + quakeEnv * Math.sin(impactDt * 26.0) * 0.15;

        bgReveal = easeSlowThenFast((tIntro - 6.84) / 0.90, 1.50);
        const finaleProgress = easeSlowThenFast((tIntro - 6.72) / 0.95, 1.45);

        // 读取大雪花本体的实时坐标，让树体生长波前与跟拍镜头严格同步
        getIntroFlakePosition(traceProgress, _flakeLocal);
        _flakeLocal.y += hoverBob;

        const wakeFactor = smootherstep(traceProgress / 0.14);
        const finishBoost = smootherstep((tIntro - 5.65) / 0.75) * 6.5;
        introGrowY = THREE.MathUtils.lerp(-16.5, _flakeLocal.y - 1.0, wakeFactor) + finishBoost;
        introProgress = smootherstep((tIntro - 1.15) / 5.25);

        _impactOriginWorld.set(0, getTreeTopY(), 0).applyAxisAngle(_upAxis, STATE.rotation.y);
        impactOriginWorld = _impactOriginWorld;

        introFx = {
            traceProgress,
            growY: introGrowY,
            isFlying,
            hoverBob,
            spinBoost,
            freezeSpin,
            sitProgress,
            quakeY,
            settleScale,
            finaleProgress,
        };

        if (!STATE.userControllingCamera) {
            useIntroCamera = true;
            _flakeWorld.copy(_flakeLocal).applyAxisAngle(_upAxis, STATE.rotation.y);

            // 近景特写机位：低角度凝视大雪花冰晶切面，轻微缓推与侧移
            const openDrift = smootherstep(tIntro / 1.8);
            _closeCamPos.set(
                _flakeWorld.x + THREE.MathUtils.lerp(3.4, 2.2, openDrift),
                _flakeWorld.y + THREE.MathUtils.lerp(1.2, 1.8, openDrift),
                _flakeWorld.z + THREE.MathUtils.lerp(9.2, 7.8, openDrift)
            );

            // 摇臂拉远 + 平滑弧线环绕 + 俯仰过渡机位
            const pullU = smootherstep((tIntro - 0.60) / 7.00);
            const elevU = smootherstep((tIntro - 0.85) / 6.75);
            const orbitAz = (1 - pullU) * 0.38 - Math.sin(pullU * Math.PI) * 0.64;
            const orbitR = THREE.MathUtils.lerp(22.0, baseZ, pullU) + Math.sin(pullU * Math.PI) * (baseZ * 0.07);
            const orbitY = THREE.MathUtils.lerp(-7.5, baseY, elevU) + Math.sin(pullU * Math.PI) * 3.8;
            _craneCamPos.set(Math.sin(orbitAz) * orbitR, orbitY, Math.cos(orbitAz) * orbitR);

            // 从近景跟拍丝滑过渡到全景摇臂环绕
            const wideBlend = smootherstep((tIntro - 0.90) / 3.10);
            _desiredCamPos.lerpVectors(_closeCamPos, _craneCamPos, wideBlend);

            // 树顶悬停特写 → 砸中瞬间短暂定格停顿（6.72~6.88s）→ 先慢后快加速拉远到正常全景
            const topCloseIn = smootherstep((tIntro - 4.60) / 1.40);
            const pullBack = easeSlowThenFast((tIntro - 6.88) / 0.92, 1.55);
            const topCloseWeight = topCloseIn * (1.0 - pullBack);
            _topCloseCamPos.set(3.2, getTreeHoverTopY() - 1.1, 14.2);
            _desiredCamPos.lerp(_topCloseCamPos, topCloseWeight);

            // 轻微呼吸感 + 落位瞬间微微一震的相机余震
            const breathFade = 1.0 - smootherstep((tIntro - 6.45) / 0.95);
            _desiredCamPos.y += Math.sin(tIntro * 1.15) * 0.22 * breathFade;
            _desiredCamPos.x += Math.cos(tIntro * 0.85) * 0.16 * breathFade;
            if (quakeEnv > 0.005) {
                _desiredCamPos.y -= quakeEnv * Math.sin(impactDt * 40.0) * 0.34;
                _desiredCamPos.x += quakeEnv * Math.cos(impactDt * 32.0) * 0.14;
                _desiredCamPos.z -= quakeEnv * Math.sin(Math.min(impactDt * 18.0, Math.PI)) * 0.42;
            }

            // 视线焦点：前期紧跟大雪花本体，中后期自然收拢到随树冠抬升的中轴，并在树顶特写时聚焦雪花
            const axisY = THREE.MathUtils.lerp(
                Math.max(-9.5, _flakeWorld.y * 0.58),
                baseTargetY,
                smootherstep((tIntro - 4.75) / 2.65)
            );
            _treeAxisTarget.set(0, axisY, 0);
            const trackAxisBlend = smootherstep((tIntro - 1.45) / 4.20);
            _desiredTarget.lerpVectors(_flakeWorld, _treeAxisTarget, trackAxisBlend);

            const finalSettle = easeSlowThenFast((tIntro - 6.88) / 0.95, 1.55);
            _treeAxisTarget.set(0, baseTargetY, 0);
            _desiredTarget.lerp(_treeAxisTarget, finalSettle);

            _topCloseTarget.set(
                0,
                THREE.MathUtils.lerp(getTreeHoverTopY(), getTreeTopY(), sitProgress) - 0.35 + quakeY,
                0
            );
            _desiredTarget.lerp(_topCloseTarget, topCloseWeight);

            if (!introCameraPrimed) {
                camera.position.copy(_desiredCamPos);
                controls.target.copy(_desiredTarget);
                introCameraPrimed = true;
            } else {
                const camFollow = THREE.MathUtils.lerp(5.2, 15.0, Math.max(pullBack, finalSettle));
                camera.position.lerp(_desiredCamPos, damp(camFollow, dt));
                controls.target.lerp(_desiredTarget, damp(camFollow + 1.0, dt));
            }
            camera.lookAt(controls.target);
        }

        if (tIntro >= 7.30) {
            document.body.classList.remove('intro-playing');
        }
        if (tIntro >= INTRO_DURATION) {
            STATE.introPlaying = false;
            introFinished = true;
            mainGroup.position.y = 0;
            if (!STATE.userControllingCamera) {
                camera.position.set(0, baseY, baseZ);
                controls.target.set(0, baseTargetY, 0);
            }
        } else {
            mainGroup.position.y = -quakeEnv * Math.sin(impactDt * 34.0) * 0.18;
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

    updateBackdrop(bgReveal, impactOriginWorld);
    updateBloomForMode(dt, STATE.mode);
    updateParticles(dt, STATE.mode, STATE.focusTarget, heartBursting, introProgress, introGrowY);
    updateTreeBody(dt, STATE.mode, heartBursting, introProgress, introFx);
    updateSnow(bgReveal);
    updateStar(dt, introFx);

    if (!useIntroCamera) {
        controls.update();
    }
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
        const freezeTreeSpin = !introFinished && introElapsed >= 6.70 && introElapsed < 6.92;
        const spin = !introFinished
            ? (freezeTreeSpin ? 0 : THREE.MathUtils.lerp(0.04, 0.3, smootherstep((introElapsed - 6.92) / 1.15)))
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
