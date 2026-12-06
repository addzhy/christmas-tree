/**
 * 入口：先加载定制配置（若有 ?id=），再搭好场景跑起渲染循环，最后后台加载手势模型。
 */
import * as THREE from 'three';
import { CONFIG, STATE, applyQuality } from './config.js';
import { loadGiftConfig } from './gift.js';
import { initScene, camera, composer, controls, mainGroup, clock } from './scene.js';
import { createTree, createDust, updateStar, updateTreeBody } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos } from './photos.js';
import { updateParticles } from './particle.js';
import { initGestures } from './gestures.js';
import { initUI, hideLoader, setStatus, syncModeDock } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';
import { particleSystem } from './particle.js';

const INTRO_DURATION = 3.2;
// ?preview=1：后台预览 / 海报模式，不开摄像头、不显示控件
const IS_PREVIEW = new URLSearchParams(location.search).has('preview');

let lastMode = STATE.mode;
let heartBurstTimer = 0;
let introElapsed = 0;
let introFinished = false;

function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

async function boot() {
    await loadGiftConfig();

    const tier = applyQuality();
    console.info(
        `[tree] 画质档位：${tier}（星冠 ${CONFIG.particles.canopyCount} / 装饰 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）` +
        ' · 可用 ?quality=high|medium|low 强制指定'
    );

    initDemo(pickRandomPhoto);

    initScene();
    createTree();
    createDust();
    createSnow();
    initPhotos();
    initUI();

    if (IS_PREVIEW) document.body.classList.add('preview-mode');

    if (!isDemoMode()) {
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
        console.info('[tree] 手势不可用，可用鼠标拖拽旋转、滚轮缩放，或点击底部按钮切换形态');
    });
}

function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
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
            camera.position.z = THREE.MathUtils.lerp(68, CONFIG.camera.z, introProgress);
            camera.position.y = THREE.MathUtils.lerp(7.5, 1.8, introProgress);
        }

        if (raw >= 0.62) {
            document.body.classList.remove('intro-playing');
        }
        if (raw >= 1) {
            introFinished = true;
        }
    }

    if (STATE.mode !== lastMode) {
        if (STATE.mode === 'HEART' && lastMode !== 'SCATTER') {
            heartBurstTimer = 0.72;
        } else if (STATE.mode !== 'HEART') {
            heartBurstTimer = 0;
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
    } else if (!STATE.userControllingCamera) {
        const spin = introProgress < 1
            ? THREE.MathUtils.lerp(0.95, 0.3, introProgress)
            : (STATE.mode === 'TREE' ? 0.3 : STATE.mode === 'HEART' ? 0.16 : 0.1);
        STATE.rotation.y += spin * dt;
        if (STATE.mode === 'TREE' || STATE.mode === 'HEART') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
