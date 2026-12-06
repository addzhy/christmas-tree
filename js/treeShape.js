/**
 * 树的几何骨架：7 层垂坠花边（Scalloped Boughs）的优雅锥形轮廓 + 3D 爱心形态。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';

const LOBES = 10;
const STEP = (Math.PI * 2) / LOBES;

const TIERS = [
    { t0: 0.00, t1: 0.21, rTop: 0.62, rBottom: 1.00 },
    { t0: 0.14, t1: 0.35, rTop: 0.50, rBottom: 0.87 },
    { t0: 0.28, t1: 0.49, rTop: 0.40, rBottom: 0.74 },
    { t0: 0.42, t1: 0.62, rTop: 0.31, rBottom: 0.61 },
    { t0: 0.55, t1: 0.74, rTop: 0.22, rBottom: 0.48 },
    { t0: 0.67, t1: 0.85, rTop: 0.14, rBottom: 0.36 },
    { t0: 0.78, t1: 0.96, rTop: 0.04, rBottom: 0.23 },
];

const TIER_WEIGHTS = TIERS.map((t) => ((t.rTop + t.rBottom) * 0.5) * (t.t1 - t.t0));
const TIER_TOTAL = TIER_WEIGHTS.reduce((a, b) => a + b, 0);

const lerp = (a, b, t) => a + (b - a) * t;
const yOf = (t) => t * CONFIG.particles.treeHeight - CONFIG.particles.treeHeight / 2;

function tierRadius(tier, f) {
    const curved = Math.pow(f, 0.85);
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
    if (t > 0.96) {
        r = Math.max(r, lerp(0.04, 0.0, (t - 0.96) / 0.04) * CONFIG.particles.treeRadius);
    }
    return Math.max(r * 1.04, 0.2);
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
    const phaseOffset = tierIdx * (STEP * 0.5);
    const lobeWave = 0.5 + 0.5 * Math.cos((angle - phaseOffset) * LOBES);

    const hemWeight = Math.pow(f, 1.35);
    const radialScallop = 1.0 + hemWeight * (lobeWave * 0.14 - 0.09);
    const verticalDroop = hemWeight * (lobeWave * 0.52 - 0.14);

    const baseR = tierRadius(tier, f) * radialScallop + radialJitter;
    const t = lerp(tier.t1, tier.t0, f);
    const y = yOf(t) - verticalDroop;

    return {
        x: Math.cos(angle) * baseR,
        y,
        z: Math.sin(angle) * baseR,
        lobeWave,
    };
}

export function sampleCanopyParticle(index, total) {
    const tierIdx = pickWeightedTier();
    const golden = (index * 2.39996323) % (Math.PI * 2);
    const angle = golden + (Math.random() - 0.5) * 0.35;

    const isRim = Math.random() < 0.45;
    const f = isRim
        ? 0.72 + Math.random() * 0.28
        : Math.pow(Math.random(), 0.75);

    const radialJitter = isRim
        ? (Math.random() - 0.35) * 0.42
        : (Math.random() - 0.75) * 0.85;

    const p = evalBoughPoint(tierIdx, angle, f, radialJitter);
    const yJitter = (Math.random() - 0.5) * 0.32;

    return {
        x: p.x,
        y: p.y + yJitter,
        z: p.z,
        tierIdx,
        isRim: isRim || f > 0.78,
        f,
    };
}

export function createGarlandCurve(loops = 4.6, steps = 180) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const t = lerp(0.03, 0.94, u);
        const angle = u * Math.PI * 2 * loops;
        const r = treeOuterRadius(t) + 0.42;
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
        ? 0.76 + Math.random() * 0.24
        : 0.25 + Math.random() * 0.75;

    const radialJitter = isRimRole
        ? 0.08 + Math.random() * 0.22
        : (Math.random() - 0.4) * 0.32;

    const p = evalBoughPoint(tierIdx, angle, f, radialJitter);
    const yaw = Math.atan2(p.x, p.z);

    const size = isRimRole
        ? 0.88 + Math.random() * 0.30
        : 0.68 + Math.random() * 0.28;

    return {
        x: p.x,
        y: p.y + (Math.random() - 0.5) * 0.16,
        z: p.z,
        yaw,
        tiltX: isRimRole ? 0 : -0.18,
        size,
        role: isRimRole ? 'rim' : 'face',
    };
}

export function createTreeBodyGeometry() {
    const positions = [];
    const segs = 32;
    const inset = 0.84;

    const tri = (a, b, c) => positions.push(...a, ...b, ...c);

    TIERS.forEach((tier, tierIdx) => {
        const yTop = yOf(tier.t1);
        const yBot = yOf(tier.t0);
        const rTop = tier.rTop * CONFIG.particles.treeRadius * inset;
        const rBot = tier.rBottom * CONFIG.particles.treeRadius * inset;

        const topRing = [];
        const botRing = [];
        const phaseOffset = tierIdx * (STEP * 0.5);

        for (let k = 0; k < segs; k++) {
            const a = (k / segs) * Math.PI * 2;
            const lobe = 0.5 + 0.5 * Math.cos((a - phaseOffset) * LOBES);
            const rB = rBot * (1.0 + lobe * 0.08 - 0.04);
            const yB = yBot - lobe * 0.32;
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

/* ---------- 3D 爱心形态（比心手势触发） ---------- */

const HEART_SCALE = 0.68;
const HEART_Y_OFFSET = 1.8;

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
    const u = ((index * 2.39996323) % (Math.PI * 2)) + (Math.random() - 0.5) * 0.12;
    const isOutline = Math.random() < 0.45;
    const shell = isOutline
        ? 0.90 + Math.random() * 0.12
        : Math.pow(Math.random(), 0.48) * 0.92;

    const maxZ = 4.2 * Math.sqrt(Math.max(0.05, 1.0 - shell * shell * 0.78));
    const zSign = Math.random() < 0.5 ? -1 : 1;
    const z = isOutline
        ? (Math.random() - 0.5) * 1.4
        : zSign * Math.pow(Math.random(), 0.6) * maxZ;

    const pt = evalHeartContourPoint(u, shell, z);
    return {
        x: pt.x + (Math.random() - 0.5) * 0.24,
        y: pt.y + (Math.random() - 0.5) * 0.24,
        z: pt.z,
        isOutline,
    };
}
