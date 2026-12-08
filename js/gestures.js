/**
 * MediaPipe 手势识别（基于指尖与近端指节 PIP 的相对伸展判定，互不冲突）：
 * - ✊ 握拳：四指全部弯曲 → 聚成圣诞树 (TREE)
 * - 🖐️ 张开手掌：四指全部伸直 → 散开成星云 (SCATTER)
 * - ✌️ 剪刀手（比耶）：食指+中指伸直、无名指+小指弯曲 → 先打散再拼成爱心 (HEART)
 * - 🤏 捏合：拇指与食指指尖贴合（且非紧握拳头） → 抓取照片放大 (FOCUS)
 *
 * 隐私保护：隐藏原始摄像头画面，仅在检测到手时于纯黑画布上绘制手部骨架。
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setStatus, setDebug } from './ui.js';

// MediaPipe 的 17MB 资源放在阿里云 OSS（北京），避免 GitHub Pages 国内下载慢。
// 页面其余部分仍在 GitHub Pages；OSS 使用默认域名，不需要备案。
const WASM_PATH = 'https://shengdanadd.oss-cn-beijing.aliyuncs.com/mediapipe/wasm';
const MODEL_PATH = 'https://shengdanadd.oss-cn-beijing.aliyuncs.com/models/hand_landmarker.task';

const MODE_LABEL = {
    TREE: '握拳 · 聚成树',
    SCATTER: '张开 · 星云',
    FOCUS: '捏合 · 看照片',
    HEART: '比耶 · 爱心',
};

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],       // 拇指
    [0, 5], [5, 6], [6, 7], [7, 8],       // 食指
    [0, 9], [9, 10], [10, 11], [11, 12],  // 中指
    [0, 13], [13, 14], [14, 15], [15, 16],// 无名指
    [0, 17], [17, 18], [18, 19], [19, 20],// 小指
    [5, 9], [9, 13], [13, 17],            // 掌骨连接
];

const ERROR_LIMIT = 30;
const STABLE_FRAMES = 3;

let handLandmarker = null;
let video = null;
let handCanvas = null;
let handCtx = null;
let lastVideoTime = -1;
let consecutiveErrors = 0;

let pendingMode = null;
let pendingCount = 0;

/** @returns {Promise<boolean>} 手势是否成功启用 */
export async function initGestures() {
    video = document.getElementById('webcam');
    handCanvas = document.getElementById('hand-canvas');
    handCtx = handCanvas ? handCanvas.getContext('2d') : null;

    if (!navigator.mediaDevices?.getUserMedia) {
        disableWebcamUI('触控 / 鼠标模式可用');
        return false;
    }

    // 先申请摄像头权限：无摄像头或用户拒绝时，直接跳过 12MB 模型下载，首屏秒开
    let stream = null;
    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        });
        video.srcObject = stream;
    } catch (err) {
        console.warn('[tree] 摄像头不可用，已跳过手势模型加载', err);
        disableWebcamUI('触控 / 鼠标模式可用');
        return false;
    }

    setStatus('正在准备手势模型…');

    try {
        const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
        handLandmarker = await createHandLandmarker(vision);
    } catch (err) {
        console.warn('[tree] 手势模型加载失败，仅鼠标/触控可用', err);
        stream.getTracks().forEach((t) => t.stop());
        disableWebcamUI('手势加载失败 · 触控仍可操作');
        return false;
    }

    if (video.readyState >= 2) {
        predictWebcam();
    } else {
        video.addEventListener('loadeddata', predictWebcam, { once: true });
    }
    setStatus('隐私模式 · 伸手显示骨架');
    return true;
}

async function createHandLandmarker(vision) {
    const options = {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
    };

    try {
        return await HandLandmarker.createFromOptions(vision, options);
    } catch (err) {
        console.warn('[tree] GPU 手势后端不可用，改用 CPU', err);
        return HandLandmarker.createFromOptions(vision, {
            ...options,
            baseOptions: { ...options.baseOptions, delegate: 'CPU' },
        });
    }
}

function disableWebcamUI(message) {
    const wrapper = document.getElementById('webcam-wrapper');
    if (wrapper) wrapper.style.display = 'none';
    setStatus(message);
}

function predictWebcam() {
    requestAnimationFrame(predictWebcam);

    if (!handLandmarker || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    try {
        processGestures(handLandmarker.detectForVideo(video, performance.now()));
    } catch (err) {
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn(`[tree] 手势识别连续 ${ERROR_LIMIT} 帧出错，已降级为鼠标操作`, err);
            setStatus('手势识别异常 · 鼠标仍可操作');
        }
        return;
    }

    consecutiveErrors = 0;
}

function clearHandSkeleton() {
    if (!handCanvas || !handCtx) return;
    handCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);
}

function drawHandSkeleton(lm) {
    if (!handCanvas || !handCtx) return;

    const rect = handCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (handCanvas.width !== w || handCanvas.height !== h) {
        handCanvas.width = w;
        handCanvas.height = h;
    }

    handCtx.clearRect(0, 0, w, h);

    // 镜像 x 坐标以符合照镜子直觉
    const px = (i) => (1 - lm[i].x) * w;
    const py = (i) => lm[i].y * h;

    handCtx.save();
    handCtx.lineCap = 'round';
    handCtx.lineJoin = 'round';
    handCtx.shadowColor = 'rgba(255, 198, 217, 0.75)';
    handCtx.shadowBlur = 8 * dpr;

    // 骨骼连线
    handCtx.strokeStyle = 'rgba(255, 224, 236, 0.78)';
    handCtx.lineWidth = 2.0 * dpr;
    handCtx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
        handCtx.moveTo(px(a), py(a));
        handCtx.lineTo(px(b), py(b));
    }
    handCtx.stroke();

    // 21 个关节光点
    for (let i = 0; i < lm.length; i++) {
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        const r = (isTip ? 3.0 : 2.1) * dpr;
        handCtx.fillStyle = isTip ? '#fff0f5' : 'rgba(255, 198, 217, 0.9)';
        handCtx.beginPath();
        handCtx.arc(px(i), py(i), r, 0, Math.PI * 2);
        handCtx.fill();
    }

    handCtx.restore();
}

function applyModeWithDebounce(nextMode) {
    if (nextMode === STATE.mode) {
        pendingMode = null;
        pendingCount = 0;
        return;
    }
    if (pendingMode === nextMode) {
        pendingCount++;
    } else {
        pendingMode = nextMode;
        pendingCount = 1;
    }
    if (pendingCount < STABLE_FRAMES) return;

    pendingMode = null;
    pendingCount = 0;
    STATE.mode = nextMode;

    if (nextMode === 'FOCUS') {
        const photos = particleSystem.filter((p) => p.type === 'PHOTO');
        STATE.focusTarget = photos.length
            ? photos[Math.floor(Math.random() * photos.length)].mesh
            : null;
    } else {
        STATE.focusTarget = null;
    }
}

function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function processGestures(result) {
    if (!result.landmarks?.length) {
        STATE.hand.detected = false;
        pendingMode = null;
        pendingCount = 0;
        clearHandSkeleton();
        setStatus('未检测到手');
        setDebug('—');
        return;
    }

    const lm = result.landmarks[0];
    const wrist = lm[0];
    const middleMCP = lm[9];

    const handSize = dist2D(middleMCP, wrist);
    if (handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        clearHandSkeleton();
        return;
    }

    STATE.hand.detected = true;
    STATE.hand.x = -(middleMCP.x - 0.5) * 2;
    STATE.hand.y = (middleMCP.y - 0.5) * 2;

    drawHandSkeleton(lm);

    // 开场动画播放期间锁定圣诞树形态，避免后台加载完手势后因手掌自然张开打断出场动画
    if (STATE.introPlaying) {
        pendingMode = null;
        pendingCount = 0;
        setStatus('正在点亮圣诞树…');
        return;
    }

    const isExtended = (tipIdx, pipIdx) => dist2D(lm[tipIdx], wrist) > dist2D(lm[pipIdx], wrist) * 1.12;
    const isCurled = (tipIdx, pipIdx) => dist2D(lm[tipIdx], wrist) < dist2D(lm[pipIdx], wrist) * 1.06;

    const idxUp = isExtended(8, 6);
    const midUp = isExtended(12, 10);
    const ringUp = isExtended(16, 14);
    const pinkyUp = isExtended(20, 18);

    const idxDown = isCurled(8, 6);
    const midDown = isCurled(12, 10);
    const ringDown = isCurled(16, 14);
    const pinkyDown = isCurled(20, 18);

    const pinchRatio = dist2D(lm[4], lm[8]) / handSize;

    setDebug(
        `up[${+idxUp}${+midUp}${+ringUp}${+pinkyUp}] dn[${+idxDown}${+midDown}${+ringDown}${+pinkyDown}] pin ${pinchRatio.toFixed(2)}`
    );

    const g = CONFIG.gestures;
    let detectedMode = null;

    if (idxUp && midUp && ringDown && pinkyDown && pinchRatio > 0.45) {
        detectedMode = 'HEART';
    } else if (idxDown && midDown && ringDown && pinkyDown) {
        detectedMode = 'TREE';
    } else if (pinchRatio < g.pinchRatio && (midUp || ringUp || pinkyUp || !idxDown)) {
        detectedMode = 'FOCUS';
    } else if (idxUp && midUp && ringUp && pinkyUp && pinchRatio > 0.42) {
        detectedMode = 'SCATTER';
    }

    if (detectedMode) applyModeWithDebounce(detectedMode);

    setStatus(MODE_LABEL[STATE.mode] ?? STATE.mode);
}
