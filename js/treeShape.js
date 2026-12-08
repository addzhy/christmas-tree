/**
 * 树的几何骨架（通透雪松放射枝叶版）：
 * 告别僵硬的圆锥壳，改为 11 层自然错落放射的雪松枝丫与蓬松针叶簇，
 * 枝干由树心向外舒展并自然下垂、枝梢轻翘，配底部微光树干与 3D 爱心形态。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';

// 11 层自然错落的雪松枝层（底部宽展、中段蓬松、顶端纤巧收尖）
const BRANCH_TIERS = [
    { t: 0.07, branches: 11, len: 1.00, droop: 1.55, spread: 0.32 },
    { t: 0.16, branches: 11, len: 0.91, droop: 1.42, spread: 0.30 },
    { t: 0.25, branches: 10, len: 0.82, droop: 1.28, spread: 0.29 },
    { t: 0.34, branches: 10, len: 0.73, droop: 1.15, spread: 0.28 },
    { t: 0.43, branches: 9,  len: 0.64, droop: 1.00, spread: 0.27 },
    { t: 0.52, branches: 9,  len: 0.55, droop: 0.88, spread: 0.26 },
    { t: 0.61, branches: 8,  len: 0.46, droop: 0.74, spread: 0.25 },
    { t: 0.70, branches: 7,  len: 0.37, droop: 0.60, spread: 0.24 },
    { t: 0.78, branches: 6,  len: 0.28, droop: 0.46, spread: 0.22 },
    { t: 0.86, branches: 5,  len: 0.19, droop: 0.32, spread: 0.20 },
    { t: 0.93, branches: 4,  len: 0.10, droop: 0.18, spread: 0.18 },
];

const TIER_WEIGHTS = BRANCH_TIERS.map((tier) => tier.branches * Math.pow(tier.len, 1.15));
const TIER_TOTAL = TIER_WEIGHTS.reduce((a, b) => a + b, 0);

const lerp = (a, b, t) => a + (b - a) * t;
const yOf = (t) => t * CONFIG.particles.treeHeight - CONFIG.particles.treeHeight / 2;

export function treeOuterRadius(t) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    const profile = Math.pow(Math.max(0, 1 - clamped * 0.97), 1.08);
    // 叠加轻微层叠波浪，让环绕丝带和照片贴合树枝起伏
    const tierWave = 1.0 + 0.06 * Math.sin(clamped * Math.PI * 22);
    return Math.max(profile * CONFIG.particles.treeRadius * tierWave, 0.22);
}

function pickWeightedTier() {
    let r = Math.random() * TIER_TOTAL;
    for (let i = 0; i < BRANCH_TIERS.length; i++) {
        r -= TIER_WEIGHTS[i];
        if (r <= 0) return i;
    }
    return BRANCH_TIERS.length - 1;
}

/**
 * 在第 tierIdx 层的第 branchIdx 根放射状松枝上采样一点（u ∈ [0, 1] 表示从树心到枝尖）：
 * 树枝中段优雅下垂、最末端微微上扬（经典雪松姿态），周围带有次级小枝与蓬松松针分布。
 */
function evalPineBranchPoint(tierIdx, branchIdx, u, sideOffset = 0, tuftNoise = 0) {
    const tier = BRANCH_TIERS[tierIdx];
    const phase = tierIdx * 0.57;
    const baseAngle = phase + (branchIdx / tier.branches) * Math.PI * 2;

    // 每根树枝带一点自然有机偏差，避免机械对称
    const branchHash = Math.sin((tierIdx + 1) * 12.9898 + (branchIdx + 1) * 78.233) * 43758.5453;
    const frac = branchHash - Math.floor(branchHash);
    const angleJitter = (frac - 0.5) * 0.22;
    const lenScale = 0.88 + frac * 0.24;

    const maxLen = tier.len * CONFIG.particles.treeRadius * lenScale;
    const rAlong = u * maxLen;

    // 侧向小枝展开：树枝越靠外，小枝越蓬松如羽翼
    const wingWidth = maxLen * tier.spread * (0.25 + 0.75 * Math.sin(u * Math.PI * 0.88));
    const lateral = sideOffset * wingWidth;

    const angle = baseAngle + angleJitter;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // 切向单位向量
    const tx = -sinA;
    const tz = cosA;

    const x = cosA * rAlong + tx * lateral;
    const z = sinA * rAlong + tz * lateral;

    // 雪松曲线：中后段优雅垂坠，最尖端轻微翘起接住星光
    const droop = tier.droop * Math.pow(u, 1.55) - tier.droop * 0.22 * Math.pow(Math.max(0, u - 0.65) / 0.35, 2.0);
    const y = yOf(tier.t) - droop + tuftNoise;

    return { x, y, z, angle, rAlong };
}

/**
 * 蓬松通透雪松粒子采样：
 * - 4% 树底暖光微粒树干（赋予优雅树形底座，一眼即圣诞树而非圆锥）
 * - 14% 树心柔光暖核（由内而外散发光晕，彻底告别黑圆锥）
 * - 82% 真实放射状雪松枝叶与枝梢霜光星芒
 */
export function sampleCanopyParticle(index, total) {
    const roll = Math.random();

    // 1. 底部精致微光树干（树冠下方一小段）
    if (roll < 0.035) {
        const ty = Math.random();
        const angle = Math.random() * Math.PI * 2;
        const r = (0.35 + Math.random() * 0.62) * (1.15 - ty * 0.35);
        return {
            x: Math.cos(angle) * r,
            y: yOf(-0.02 + ty * 0.14),
            z: Math.sin(angle) * r,
            layer: 0,
            isRim: false,
            isCore: true,
        };
    }

    // 2. 饱满柔光内部树体（30% 粒子填充树心到 72% 半径，让树更实更立体且通透不发黑）
    if (roll < 0.335) {
        const t = Math.pow(Math.random(), 0.88) * 0.96;
        const angle = Math.random() * Math.PI * 2;
        const maxR = treeOuterRadius(t) * 0.74;
        const r = Math.pow(Math.random(), 0.56) * maxR;
        return {
            x: Math.cos(angle) * r,
            y: yOf(t) + (Math.random() - 0.5) * 0.55,
            z: Math.sin(angle) * r,
            layer: 0,
            isRim: false,
            isCore: true,
        };
    }

    // 3. 11 层放射状雪松枝丫与羽状松针簇
    const tierIdx = pickWeightedTier();
    const tier = BRANCH_TIERS[tierIdx];
    const branchIdx = Math.floor(Math.random() * tier.branches);

    // 偏向枝中后段与枝梢，让轮廓蓬松立体、层次分明
    const isTip = Math.random() < 0.36;
    const u = isTip
        ? 0.76 + Math.random() * 0.24
        : 0.16 + Math.pow(Math.random(), 0.72) * 0.82;

    // 侧向羽状松针分布（靠近中心更密，边缘蓬松散开）
    const side = (Math.random() - 0.5) * 2.0 * Math.pow(Math.random(), 0.65);
    const tuftNoise = (Math.random() - 0.5) * (isTip ? 0.42 : 0.68);

    const p = evalPineBranchPoint(tierIdx, branchIdx, u, side, tuftNoise);
    const layer = isTip || u > 0.84 ? 2 : 1;

    return {
        x: p.x,
        y: p.y,
        z: p.z,
        tierIdx,
        layer,
        isRim: layer === 2,
        isCore: false,
    };
}

export function getTreeTopY() {
    return CONFIG.particles.treeHeight / 2 + 1.15;
}

export function getTreeHoverTopY() {
    return getTreeTopY() + 2.35;
}

/**
 * 圣诞树外型螺旋轨迹曲线（大雪花本体开场飞行轨道 + 柔光外型细丝）：
 * 1. 从冰湖近景右前方缓缓滑入树底外缘（给开场特写留出干净空间）
 * 2. 贴合 11 层雪松枝叶轮廓自下而上盘旋 5.5 圈
 * 3. 收拢停在离树尖偏高的悬停位置 (0, getTreeHoverTopY(), 0)，等待最后“往下一坐”落定树尖
 */
export function createGarlandCurve(loops = 5.5, floorSteps = 44, treeSteps = 260, crownSteps = 36) {
    const pts = [];
    const baseY = -CONFIG.particles.treeHeight / 2 - 0.35;
    const startAngle = Math.PI * 0.35;
    const entryTurns = 0.62;
    const entryEndAngle = startAngle + Math.PI * 2 * entryTurns;
    const bottomTreeR = treeOuterRadius(0) + 0.12;
    const startR = CONFIG.particles.treeRadius + 3.2;

    // 1. 底部冰湖滑入段：从底部外侧轻盈旋入树脚
    for (let j = 0; j < floorSteps; j++) {
        const u = j / floorSteps;
        const easeU = u * u * (3 - 2 * u);
        const angle = lerp(startAngle, entryEndAngle, u);
        const r = lerp(startR, bottomTreeR, easeU);
        const y = lerp(baseY + 0.55, yOf(0.0), easeU) - Math.sin(u * Math.PI) * 0.18;
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }

    // 2. 贴合树冠轮廓的自下而上盘旋段
    const topT = 0.96;
    for (let i = 0; i <= treeSteps; i++) {
        const u = i / treeSteps;
        const t = u * topT;
        const angle = entryEndAngle + u * Math.PI * 2 * loops;
        const r = treeOuterRadius(t) + 0.12;
        const y = yOf(t);
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }

    // 3. 树尖上方偏高悬停收拢段：平滑旋入树尖正上方偏高处，留出「往下一坐」的空间
    const spiralEndAngle = entryEndAngle + Math.PI * 2 * loops;
    const endR = treeOuterRadius(topT) + 0.12;
    const startCrownY = yOf(topT);
    const hoverTopY = getTreeHoverTopY();
    for (let k = 1; k <= crownSteps; k++) {
        const c = k / crownSteps;
        const easeC = c * c * (3 - 2 * c);
        const angle = spiralEndAngle + c * Math.PI * 0.9;
        const r = lerp(endR, 0, Math.pow(c, 0.85));
        const y = lerp(startCrownY, hoverTopY, easeC);
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }

    return new THREE.CatmullRomCurve3(pts);
}

/** 装饰物精准挂在放射松枝的中外段与枝梢上，像真的挂在树枝上一样自然。 */
export function sampleTreePoint(type) {
    const tierIdx = pickWeightedTier();
    const tier = BRANCH_TIERS[tierIdx];
    const branchIdx = Math.floor(Math.random() * tier.branches);

    const isRimRole = type === 'GOLD_SPHERE' || type === 'RED' || type === 'CANE';
    const u = isRimRole
        ? 0.72 + Math.random() * 0.26
        : 0.38 + Math.random() * 0.52;
    const side = (Math.random() - 0.5) * 0.85;
    const p = evalPineBranchPoint(tierIdx, branchIdx, u, side, (Math.random() - 0.5) * 0.25);

    const yaw = Math.atan2(p.x, p.z);
    const size = isRimRole
        ? 0.84 + Math.random() * 0.28
        : 0.65 + Math.random() * 0.26;

    return {
        x: p.x,
        y: p.y,
        z: p.z,
        yaw,
        tiltX: isRimRole ? 0 : -0.15,
        size,
        role: isRimRole ? 'rim' : 'face',
    };
}

/* ---------- 3D 爱心形态与立体环绕轨道 ---------- */

export const HEART_SCALE = 0.68;
export const HEART_Y_OFFSET = 1.8;

export const HEART_ORBIT = {
    rx: 12.4,
    rz: 10.6,
    tiltX: 0.22,
    tiltZ: 0.12,
    centerY: HEART_Y_OFFSET,
};

export function evalHeartOrbitPoint(angle, radialOffset = 0, verticalOffset = 0) {
    const x0 = Math.cos(angle) * (HEART_ORBIT.rx + radialOffset);
    const y0 = verticalOffset;
    const z0 = Math.sin(angle) * (HEART_ORBIT.rz + radialOffset);

    const cx = Math.cos(HEART_ORBIT.tiltX);
    const sx = Math.sin(HEART_ORBIT.tiltX);
    const y1 = y0 * cx - z0 * sx;
    const z1 = y0 * sx + z0 * cx;

    const cz = Math.cos(HEART_ORBIT.tiltZ);
    const sz = Math.sin(HEART_ORBIT.tiltZ);
    const x2 = x0 * cz - y1 * sz;
    const y2 = x0 * sz + y1 * cz;

    return {
        x: x2,
        y: y2 + HEART_ORBIT.centerY,
        z: z1,
    };
}

export function createHeartOrbitCurve(steps = 128) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const p = evalHeartOrbitPoint(a);
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    return new THREE.CatmullRomCurve3(pts, true);
}

export function evalHeartContourPoint(u, expand = 1.0, zOffset = 0) {
    const s = Math.sin(u);
    const hx = 16 * s * s * s;
    const hy = 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u);
    return {
        x: hx * HEART_SCALE * expand,
        y: hy * HEART_SCALE * expand + HEART_Y_OFFSET,
        z: zOffset,
    };
}

// 预计算心形轮廓等弧长查找表 + 闭合多边形，彻底消除参数方程在心窝(u=0)与心尖(u=π)驻点处粒子堆叠成竖线的问题
const HEART_LUT_STEPS = 512;
const HEART_ARC_U = new Float32Array(HEART_LUT_STEPS + 1);
const HEART_ARC_LEN = new Float32Array(HEART_LUT_STEPS + 1);
const HEART_POLY_STEPS = 128;
const HEART_POLY_X = new Float32Array(HEART_POLY_STEPS);
const HEART_POLY_Y = new Float32Array(HEART_POLY_STEPS);
let HEART_TOTAL_LEN = 0;

(function initHeartGeometryLUT() {
    let prevX = 0;
    let prevY = 5 * HEART_SCALE;
    HEART_ARC_U[0] = 0;
    HEART_ARC_LEN[0] = 0;
    for (let i = 1; i <= HEART_LUT_STEPS; i++) {
        const u = (i / HEART_LUT_STEPS) * Math.PI * 2;
        const s = Math.sin(u);
        const x = 16 * s * s * s * HEART_SCALE;
        const y = (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) * HEART_SCALE;
        HEART_TOTAL_LEN += Math.hypot(x - prevX, y - prevY);
        HEART_ARC_U[i] = u;
        HEART_ARC_LEN[i] = HEART_TOTAL_LEN;
        prevX = x;
        prevY = y;
    }

    for (let i = 0; i < HEART_POLY_STEPS; i++) {
        const u = (i / HEART_POLY_STEPS) * Math.PI * 2;
        const s = Math.sin(u);
        HEART_POLY_X[i] = 16 * s * s * s * HEART_SCALE;
        HEART_POLY_Y[i] = (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) * HEART_SCALE;
    }
})();

function sampleUniformHeartU(fraction) {
    const target = (((fraction % 1) + 1) % 1) * HEART_TOTAL_LEN;
    let lo = 0;
    let hi = HEART_LUT_STEPS;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (HEART_ARC_LEN[mid] < target) lo = mid + 1;
        else hi = mid;
    }
    const idx = Math.max(1, lo);
    const l0 = HEART_ARC_LEN[idx - 1];
    const l1 = HEART_ARC_LEN[idx];
    const alpha = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
    return lerp(HEART_ARC_U[idx - 1], HEART_ARC_U[idx], alpha);
}

function isInsideHeart2D(x, y) {
    let inside = false;
    for (let i = 0, j = HEART_POLY_STEPS - 1; i < HEART_POLY_STEPS; j = i++) {
        const xi = HEART_POLY_X[i];
        const yi = HEART_POLY_Y[i];
        const xj = HEART_POLY_X[j];
        const yj = HEART_POLY_Y[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

export function sampleHeartPoint(index = 0) {
    const maxThickness = 3.6;

    // 26% 轮廓层：严格按等弧长均匀采样，勾出清晰柔美的心形边线而不聚集在心窝/心尖
    if (Math.random() < 0.26) {
        const frac = ((index * 0.61803398875) % 1) + (Math.random() - 0.5) * 0.02;
        const u = sampleUniformHeartU(frac);
        const sinLat = (Math.random() * 2 - 1) * 0.65;
        const cosLat = Math.sqrt(Math.max(0.1, 1.0 - sinLat * sinLat));
        const expand = 0.90 + 0.10 * cosLat + (Math.random() - 0.5) * 0.04;
        const pt = evalHeartContourPoint(u, expand, sinLat * 1.45);
        return {
            x: pt.x + (Math.random() - 0.5) * 0.20,
            y: pt.y + (Math.random() - 0.5) * 0.20,
            z: pt.z + (Math.random() - 0.5) * 0.20,
            isOutline: true,
        };
    }

    // 74% 内部体量：2D 均匀面积拒绝采样，彻底消除中心竖直亮线与射线汇聚
    const halfW = 16 * HEART_SCALE;
    const minY = -17 * HEART_SCALE;
    const maxY = 12 * HEART_SCALE;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 24; tries++) {
        const cx = (Math.random() * 2 - 1) * halfW;
        const cy = minY + Math.random() * (maxY - minY);
        if (isInsideHeart2D(cx, cy)) {
            x = cx;
            y = cy;
            break;
        }
    }

    // 饱满 3D 枕形厚度：中心厚、向边缘平滑收薄，侧面呈现流畅圆润的立体弧面
    const nx = x / halfW;
    const ny = (y + 2.0 * HEART_SCALE) / (14.5 * HEART_SCALE);
    const r2 = Math.min(0.96, nx * nx + ny * ny);
    const localThickness = maxThickness * Math.sqrt(1.0 - r2 * 0.72);
    const z = (Math.random() * 2 - 1) * localThickness;

    return {
        x: x + (Math.random() - 0.5) * 0.18,
        y: y + HEART_Y_OFFSET + (Math.random() - 0.5) * 0.18,
        z,
        isOutline: false,
    };
}
