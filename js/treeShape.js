/**
 * 树的几何骨架：9 层精细垂坠花边（Scalloped Boughs + 次级细枝微起伏）的高定锥形轮廓 + 3D 爱心形态。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';

const LOBES = 12;
const STEP = (Math.PI * 2) / LOBES;

// 9 层错落叠层，裙摆舒展、中段饱满、顶端纤巧收尖
const TIERS = [
    { t0: 0.00, t1: 0.18, rTop: 0.66, rBottom: 1.02 },
    { t0: 0.11, t1: 0.29, rTop: 0.57, rBottom: 0.91 },
    { t0: 0.22, t1: 0.40, rTop: 0.48, rBottom: 0.80 },
    { t0: 0.33, t1: 0.51, rTop: 0.40, rBottom: 0.69 },
    { t0: 0.44, t1: 0.61, rTop: 0.32, rBottom: 0.58 },
    { t0: 0.54, t1: 0.71, rTop: 0.24, rBottom: 0.47 },
    { t0: 0.64, t1: 0.80, rTop: 0.17, rBottom: 0.36 },
    { t0: 0.73, t1: 0.89, rTop: 0.10, rBottom: 0.25 },
    { t0: 0.82, t1: 0.98, rTop: 0.02, rBottom: 0.14 },
];

const TIER_WEIGHTS = TIERS.map((t) => ((t.rTop + t.rBottom) * 0.5) * (t.t1 - t.t0));
const TIER_TOTAL = TIER_WEIGHTS.reduce((a, b) => a + b, 0);

const lerp = (a, b, t) => a + (b - a) * t;
const yOf = (t) => t * CONFIG.particles.treeHeight - CONFIG.particles.treeHeight / 2;

function tierRadius(tier, f) {
    const curved = Math.pow(f, 0.82);
    return lerp(tier.rTop, tier.rBottom, curved) * CONFIG.particles.treeRadius;
}

export function treeOuterRadius(t) {
    let r = 0;
    for (const tier of TIERS) {
        if (t >= tier.t0 && t <= tier.t1) {
            const f = 1 - (t - tier.t0) / (tier.t1 - tier.t0);
            r = Math.max(r, tierRadius(tier, f));
        }
    }
    if (t > 0.98) {
        r = Math.max(r, lerp(0.02, 0.0, (t - 0.98) / 0.02) * CONFIG.particles.treeRadius);
    }
    return Math.max(r * 1.04, 0.18);
}

function pickWeightedTier() {
    let r = Math.random() * TIER_TOTAL;
    for (let i = 0; i < TIERS.length; i++) {
        r -= TIER_WEIGHTS[i];
        if (r <= 0) return i;
    }
    return TIERS.length - 1;
}

function evalBoughPoint(tierIdx, angle, f, radialJitter = 0) {
    const tier = TIERS[tierIdx];
    const phaseOffset = tierIdx * (STEP * 0.52);
    const primaryLobe = 0.5 + 0.5 * Math.cos((angle - phaseOffset) * LOBES);
    // 次级细枝波纹，让每一片枝叶边缘更具绒感与层次
    const subTwig = 0.5 + 0.5 * Math.cos((angle + phaseOffset * 0.7) * LOBES * 2.0);

    const hemWeight = Math.pow(f, 1.3);
    const radialScallop = 1.0 + hemWeight * (primaryLobe * 0.13 + subTwig * 0.035 - 0.095);
    const verticalDroop = hemWeight * (primaryLobe * 0.48 + subTwig * 0.10 - 0.14);

    const baseR = Math.max(0.05, tierRadius(tier, f) * radialScallop + radialJitter);
    const t = lerp(tier.t1, tier.t0, f);
    const y = yOf(t) - verticalDroop;

    return {
        x: Math.cos(angle) * baseR,
        y,
        z: Math.sin(angle) * baseR,
        lobeWave: primaryLobe,
    };
}

/**
 * 三层细腻树冠采样：
 * - layer 0: 深层内芯针叶（增加体积厚重感与明暗对比）
 * - layer 1: 中层繁星枝叶（柔和过渡）
 * - layer 2: 外沿冰霜星芒（沿每层花边精准勾勒细腻发光轮廓）
 */
export function sampleCanopyParticle(index, total) {
    const tierIdx = pickWeightedTier();
    const golden = (index * 2.39996323) % (Math.PI * 2);
    const angle = golden + (Math.random() - 0.5) * 0.28;

    const roll = Math.random();
    let layer = 1;
    if (roll < 0.24) layer = 0;
    else if (roll > 0.56) layer = 2;

    let f;
    let radialJitter;
    if (layer === 2) {
        f = 0.78 + Math.random() * 0.22;
        radialJitter = (Math.random() - 0.30) * 0.26;
    } else if (layer === 1) {
        f = Math.pow(Math.random(), 0.72);
        radialJitter = (Math.random() - 0.55) * 0.55;
    } else {
        f = Math.pow(Math.random(), 0.85) * 0.88;
        radialJitter = -0.35 - Math.random() * 0.95;
    }

    const p = evalBoughPoint(tierIdx, angle, f, radialJitter);
    const yJitter = (Math.random() - 0.5) * (layer === 2 ? 0.18 : 0.28);

    return {
        x: p.x,
        y: p.y + yJitter,
        z: p.z,
        tierIdx,
        layer,
        isRim: layer === 2 || f > 0.82,
        f,
    };
}

export function createGarlandCurve(loops = 5.4, steps = 240, phaseShift = 0, radiusPad = 0.36) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const t = lerp(0.025, 0.955, u);
        const angle = phaseShift + u * Math.PI * 2 * loops;
        const r = treeOuterRadius(t) + radiusPad;
        const y = yOf(t);
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    return new THREE.CatmullRomCurve3(pts);
}

export function sampleTreePoint(type) {
    const tierIdx = pickWeightedTier();
    const angle = Math.random() * Math.PI * 2;

    const isRimRole = type === 'GOLD_SPHERE' || type === 'RED' || type === 'CANE';
    const f = isRimRole
        ? 0.80 + Math.random() * 0.20
        : 0.28 + Math.random() * 0.72;

    const radialJitter = isRimRole
        ? 0.06 + Math.random() * 0.18
        : (Math.random() - 0.42) * 0.28;

    const p = evalBoughPoint(tierIdx, angle, f, radialJitter);
    const yaw = Math.atan2(p.x, p.z);

    const size = isRimRole
        ? 0.82 + Math.random() * 0.26
        : 0.64 + Math.random() * 0.26;

    return {
        x: p.x,
        y: p.y + (Math.random() - 0.5) * 0.14,
        z: p.z,
        yaw,
        tiltX: isRimRole ? 0 : -0.18,
        size,
        role: isRimRole ? 'rim' : 'face',
    };
}

export function createTreeBodyGeometry() {
    const positions = [];
    const segs = 48;
    const inset = 0.84;

    const tri = (a, b, c) => positions.push(...a, ...b, ...c);

    TIERS.forEach((tier, tierIdx) => {
        const yTop = yOf(tier.t1);
        const yBot = yOf(tier.t0);
        const rTop = tier.rTop * CONFIG.particles.treeRadius * inset;
        const rBot = tier.rBottom * CONFIG.particles.treeRadius * inset;

        const topRing = [];
        const botRing = [];
        const phaseOffset = tierIdx * (STEP * 0.52);

        for (let k = 0; k < segs; k++) {
            const a = (k / segs) * Math.PI * 2;
            const lobe = 0.5 + 0.5 * Math.cos((a - phaseOffset) * LOBES);
            const rB = rBot * (1.0 + lobe * 0.08 - 0.04);
            const yB = yBot - lobe * 0.28;
            topRing.push([Math.cos(a) * rTop, yTop, Math.sin(a) * rTop]);
            botRing.push([Math.cos(a) * rB, yB, Math.sin(a) * rB]);
        }

        const topCenter = [0, yTop, 0];
        const botCenter = [0, yBot, 0];

        for (let k = 0; k < segs; k++) {
            const n = (k + 1) % segs;
            tri(topRing[k], botRing[k], botRing[n]);
            tri(topRing[k], botRing[n], topRing[n]);
            tri(topCenter, topRing[n], topRing[k]);
            tri(botCenter, botRing[k], botRing[n]);
        }
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
}

/* ---------- 3D 爱心形态（比耶手势触发） ---------- */

export const HEART_SCALE = 0.68;
export const HEART_Y_OFFSET = 1.8;

/** 爱心模式下照片环绕轨道参数（立体倾斜椭圆，兼顾桌面与手机竖屏视野）。 */
export const HEART_ORBIT = {
    rx: 12.4,
    rz: 10.6,
    tiltX: 0.22,
    tiltZ: 0.12,
    centerY: HEART_Y_OFFSET,
};

/**
 * 计算爱心周围 3D 倾斜环绕轨道上角度 angle 处的精确坐标。
 */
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

/**
 * 生成爱心周围电影胶片环绕轨道的闭合曲线，供细光环渲染使用。
 */
export function createHeartOrbitCurve(steps = 128) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const p = evalHeartOrbitPoint(a);
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    return new THREE.CatmullRomCurve3(pts, true);
}

/**
 * 计算参数 u (0..2π) 处爱心轮廓的 3D 坐标。
 */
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

/**
 * 在 3D 饱满爱心体积/轮廓上采样粒子落点。
 */
export function sampleHeartPoint(index = 0) {
    const u = ((index * 2.39996323) % (Math.PI * 2)) + (Math.random() - 0.5) * 0.10;
    const isOutline = Math.random() < 0.48;
    const shell = isOutline
        ? 0.91 + Math.random() * 0.11
        : Math.pow(Math.random(), 0.48) * 0.92;

    const maxZ = 4.2 * Math.sqrt(Math.max(0.05, 1.0 - shell * shell * 0.78));
    const zSign = Math.random() < 0.5 ? -1 : 1;
    const z = isOutline
        ? (Math.random() - 0.5) * 1.25
        : zSign * Math.pow(Math.random(), 0.6) * maxZ;

    const pt = evalHeartContourPoint(u, shell, z);
    return {
        x: pt.x + (Math.random() - 0.5) * 0.20,
        y: pt.y + (Math.random() - 0.5) * 0.20,
        z: pt.z,
        isOutline,
    };
}
