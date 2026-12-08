/**
 * 树身与爱心形态（通透发光雪松版）：
 * 1. 彻底移除僵硬的黑色实心圆锥与生硬塑料灯管
 * 2. 11 层放射状雪松枝叶繁星树冠（内暖光核 + 蓬松枝叶 + 枝梢冰霜碎钻，GPU 着色器驱动）
 * 3. 轻盈飘逸的双轨星河碎钻流光粒子带（不再是硬管）
 * 4. 挂在枝丫间的精致装饰物、底座星辉光环与礼盒、树顶宝石星冠、悬浮星尘
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock, onSceneResize } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture, createSparkleTexture, damp } from './utils.js';
import {
    createGarlandCurve,
    createHeartOrbitCurve,
    getTreeTopY,
    sampleCanopyParticle,
    sampleHeartPoint,
} from './treeShape.js';

const _tmpFlakePos = new THREE.Vector3();
const _tmpFlakeTan = new THREE.Vector3();

let starGroup = null;
let starMesh = null;
let starFlying = false;
let crownRingGroup = null;
let crownRingMat = null;
let crownRingOuterMat = null;
let crownOrbitDots = null;
let crownShockwave = null;
let ambientMotes = null;
let velvetCore = null;
let velvetCoreMat = null;
let canopyPoints = null;
let garlandCurve = null;
let garlandTube = null;
let garlandTotalIndices = 0;
let garlandPoints = null;
let heartOrbitRing = null;
let baseGroup = null;
let baseRippleMat = null;

let treeVisibility = 0; // 仅在 TREE 态为 1
let scatterProgress = 0; // 1 = SCATTER / FOCUS / HEART-BURST
let heartProgress = 0;   // 1 = HEART（散开后聚拢）

export function createTree() {
    const sparkleTex = createSparkleTexture();

    createVelvetCore();
    createCanopyParticles(sparkleTex);
    createSpiralStardustRibbon(sparkleTex);
    createHeartOrbitHalo();
    createOrnaments();
    createBaseAccent();
    createAmbientMotes(sparkleTex);

    starGroup = createStar();
    mainGroup.add(starGroup);

    onSceneResize((dpr) => {
        const sizeScale = getPointSizeScale();
        if (canopyPoints) {
            canopyPoints.material.uniforms.uPixelRatio.value = dpr;
            canopyPoints.material.uniforms.uSizeScale.value = sizeScale;
        }
        if (garlandPoints) {
            garlandPoints.material.uniforms.uPixelRatio.value = dpr;
            garlandPoints.material.uniforms.uSizeScale.value = sizeScale;
        }
    });
}

function getPointSizeScale() {
    if (CONFIG.device.isMobile && CONFIG.device.isPortrait) return 1.12;
    if (CONFIG.device.isMobile) return 1.06;
    return 1.0;
}

/* ---------- 1. 通透发光放射雪松树冠（GPU 驱动） ---------- */

function createCanopyParticles(sparkleTex) {
    const count = CONFIG.particles.canopyCount;
    if (!count) return;

    const positions = new Float32Array(count * 3);
    const scatterPositions = new Float32Array(count * 3);
    const heartPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const sparkles = new Float32Array(count);

    const cPearl = new THREE.Color(CONFIG.colors.pearlBlush);
    const cBlush = new THREE.Color(CONFIG.colors.blushPink);
    const cRose = new THREE.Color(CONFIG.colors.softRose);
    const cDeep = new THREE.Color(CONFIG.colors.deepRose);
    const cWarmGold = new THREE.Color(0xffe6b8);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
        const p = sampleCanopyParticle(i, count);
        positions[i * 3] = p.x;
        positions[i * 3 + 1] = p.y;
        positions[i * 3 + 2] = p.z;

        // 散开位置
        const r = 10 + Math.random() * 19;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        scatterPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        scatterPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        scatterPositions[i * 3 + 2] = r * Math.cos(phi);

        // 爱心位置
        const hp = sampleHeartPoint(i);
        heartPositions[i * 3] = hp.x;
        heartPositions[i * 3 + 1] = hp.y;
        heartPositions[i * 3 + 2] = hp.z;

        // 由内而外通透发光的色彩层次：内芯温暖金粉光，中层柔粉饱满，枝梢霜白碎钻
        const roll = Math.random();
        const isDiamondSpark = p.layer === 2 && Math.random() < 0.16;
        if (p.isCore) {
            if (roll < 0.45) tmpColor.copy(cRose).lerp(cWarmGold, 0.32);
            else if (roll < 0.80) tmpColor.copy(cDeep).lerp(cBlush, 0.35);
            else tmpColor.copy(cWarmGold);
        } else if (p.layer === 2) {
            if (isDiamondSpark) tmpColor.copy(cPearl).lerp(new THREE.Color(0xffffff), 0.55);
            else if (roll < 0.52) tmpColor.copy(cPearl);
            else if (roll < 0.88) tmpColor.copy(cBlush);
            else tmpColor.copy(cWarmGold);
        } else {
            if (roll < 0.25) tmpColor.copy(cDeep).lerp(cRose, 0.45);
            else if (roll < 0.68) tmpColor.copy(cRose);
            else tmpColor.copy(cBlush);
        }

        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;

        // 蓬松柔光微粒尺寸：内部体量粒子更饱满柔和，枝梢点缀精致碎钻光点
        if (isDiamondSpark) {
            sizes[i] = 0.56 + Math.random() * 0.34;
        } else if (p.isCore) {
            sizes[i] = 0.54 + Math.random() * 0.42;
        } else if (p.layer === 2) {
            sizes[i] = 0.34 + Math.random() * 0.34;
        } else {
            sizes[i] = 0.30 + Math.random() * 0.32;
        }

        phases[i] = Math.random() * Math.PI * 2;
        sparkles[i] = isDiamondSpark ? 1.0 : (p.layer === 2 ? 0.58 : 0.28);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPositions, 3));
    geometry.setAttribute('aHeartPos', new THREE.BufferAttribute(heartPositions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uScatter: { value: 0 },
            uHeart: { value: 0 },
            uIntro: { value: 0 },
            uGrowY: { value: 30.0 },
            uFlakePos: { value: new THREE.Vector3(0, 30, 0) },
            uFlying: { value: 0 },
            uSizeScale: { value: getPointSizeScale() },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio) },
        },
        vertexShader: `
            attribute vec3 aScatterPos;
            attribute vec3 aHeartPos;
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aPhase;
            attribute float aSparkle;

            uniform float uTime;
            uniform float uScatter;
            uniform float uHeart;
            uniform float uIntro;
            uniform float uGrowY;
            uniform vec3 uFlakePos;
            uniform float uFlying;
            uniform float uSizeScale;
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vAlpha;
            varying float vStarWeight;

            void main() {
                vec3 basePos = mix(position, aHeartPos, uHeart);
                vec3 pos = mix(basePos, aScatterPos, uScatter);

                // 开场动画：带有机错落扰动，紧跟大雪花高度自下而上逐簇点亮（严格保持 edge0 < edge1）
                float yJitter = sin(aPhase * 5.7) * 0.85 + cos(aPhase * 2.3) * 0.45;
                float reveal = 1.0 - smoothstep(uGrowY - 2.2, uGrowY + 1.2, position.y + yJitter);
                reveal = mix(reveal, 1.0, smoothstep(0.98, 1.0, uIntro));

                // 仅在刚点亮的一瞬间（reveal ≈ 0.40）清脆闪一下，随后立刻衰减归零恢复树本身柔美亮度
                float introActive = smoothstep(0.01, 0.06, uIntro) * (1.0 - smoothstep(0.90, 1.0, uIntro));
                float sparkFlicker = 0.70 + 0.30 * sin(uTime * 14.0 + aPhase * 11.3);
                float burst = exp(-pow((reveal - 0.40) * 6.5, 2.0)) * introActive * sparkFlicker * (1.0 - smoothstep(0.76, 0.92, reveal));

                float swirlAngle = (1.0 - reveal) * 0.42;
                float cs = cos(swirlAngle);
                float sn = sin(swirlAngle);
                vec2 swirledXZ = mat2(cs, -sn, sn, cs) * pos.xz;
                pos.xz = mix(pos.xz, swirledXZ * (1.0 + (1.0 - reveal) * 0.14), 1.0 - uScatter);

                // 雪松枝叶微风轻拂 + 呼吸起伏
                float treeWeight = (1.0 - uScatter) * (1.0 - uHeart);
                float breeze = sin(uTime * 1.15 + position.y * 0.26 + aPhase) * 0.06 * treeWeight;
                pos.x += breeze * cos(aPhase);
                pos.z += breeze * sin(aPhase);
                pos.y += sin(uTime * 1.45 + aPhase) * 0.06 * (1.0 - uScatter);

                // 爱心形态带柔和心跳律动
                float heartBeat = 1.0 + sin(uTime * 2.2) * 0.012 * uHeart * (1.0 - uScatter);
                pos *= heartBeat;

                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;

                float fastTwinkle = 0.5 + 0.5 * sin(uTime * (2.5 + aSparkle * 2.4) + aPhase * 4.7);
                float slowGlow = 0.76 + 0.24 * sin(uTime * 1.2 + aPhase * 2.1);
                float twinkle = mix(slowGlow, 0.58 + 0.42 * pow(fastTwinkle, 1.5), aSparkle);

                // 严防粒子贴近相机时点精灵爆成整屏白块：近距离平滑淡出 + 严格限制最大屏幕像素尺寸
                float eyeDist = -mvPosition.z;
                float nearFade = smoothstep(2.2, 6.5, eyeDist);
                float dist = max(eyeDist, 3.0);
                float introScale = reveal * (1.0 + burst * (0.55 + 0.30 * aSparkle));
                float rawSize = aSize * twinkle * introScale * uSizeScale * uPixelRatio * (275.0 / dist);
                gl_PointSize = clamp(rawSize, 0.0, 38.0 * uPixelRatio) * nearFade;

                // 仅 15% 枝梢碎钻与点亮瞬间带细星芒，其余 85% 为纯柔焦光晕球
                vStarWeight = clamp(smoothstep(0.72, 1.0, aSparkle) + burst * 0.65, 0.0, 1.0);

                // 手机端粒子在屏幕空间更密集，同步平衡加法混合亮度，对齐电脑端通透观感
                float mobileDim = mix(1.0, 0.70, clamp((uSizeScale - 1.0) / 0.12, 0.0, 1.0));
                vec3 flashTint = mix(vec3(1.0, 0.97, 0.92), vec3(1.0, 1.0, 1.0), aSparkle);
                vColor = mix(aColor, flashTint * 1.16, clamp(burst * 0.65 + aSparkle * pow(fastTwinkle, 3.6) * 0.28, 0.0, 1.0));
                float revealGate = smoothstep(0.02, 0.18, reveal);
                vAlpha = clamp((0.56 + 0.36 * twinkle) * reveal + burst * 0.32 * revealGate, 0.0, 0.92) * mix(1.0, 0.76, uScatter) * nearFade * mobileDim;
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            varying float vAlpha;
            varying float vStarWeight;

            void main() {
                vec2 p = (gl_PointCoord - 0.5) * 2.0;
                float r = length(p);
                if (r > 1.0) discard;

                // 柔焦绒面散景光斑主体：中心温润、边缘羽化，像电影大光圈下的圣诞灯火
                float core = exp(-r * r * 5.6);
                float halo = pow(1.0 - r, 2.3) * 0.50;

                // 仅枝梢碎钻与点亮闪光叠加纤细星芒
                float rayH = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
                float rayV = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6);
                float star = (rayH + rayV) * 0.42 * vStarWeight;

                float shape = clamp(core + halo + star, 0.0, 1.35);
                gl_FragColor = vec4(vColor * (0.86 + 0.32 * core + 0.28 * star), shape * vAlpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    canopyPoints = new THREE.Points(geometry, material);
    canopyPoints.frustumCulled = false;
    mainGroup.add(canopyPoints);
}

/* ---------- 2. 与树枝自然融合的柔光螺旋细丝（自下而上绘制轨迹） + 地面星河涟漪 ---------- */

export function getIntroFlakePosition(traceProgress, out = new THREE.Vector3()) {
    if (!garlandCurve) return out.set(0, getTreeTopY(), 0);
    return garlandCurve.getPointAt(THREE.MathUtils.clamp(traceProgress, 0, 1), out);
}

function createSpiralStardustRibbon(sparkleTex) {
    // 统一使用 treeShape.js 中的螺旋外型曲线，确保大雪花飞行轨迹与圣诞树外型光丝 100% 重合
    garlandCurve = createGarlandCurve();

    // 用着色器按 vUv.x 连续顺滑揭示光丝，彻底告别 setDrawRange 截断三角形引起的闪烁
    const tubeGeo = new THREE.TubeGeometry(garlandCurve, 360, 0.036, 6, false);
    const ribbonTint = new THREE.Color(CONFIG.colors.blushPink).lerp(new THREE.Color(0xffffff), 0.58);
    const tubeMat = new THREE.ShaderMaterial({
        uniforms: {
            uColor: { value: ribbonTint },
            uTrace: { value: 1 },
            uTreeIntro: { value: 1 },
            uOpacity: { value: 0.72 },
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform vec3 uColor;
            uniform float uTrace;
            uniform float uTreeIntro;
            uniform float uOpacity;
            varying vec2 vUv;

            void main() {
                float u = vUv.x;
                float reveal = 1.0 - smoothstep(uTrace - 0.015, uTrace, u);
                reveal *= smoothstep(0.0, 0.006, uTrace);
                // 地面半圈滑入引导段在树冠长成后顺滑淡出，只保留树身完整螺旋光丝
                float floorFade = mix(1.0 - smoothstep(0.55, 0.98, uTreeIntro), 1.0, smoothstep(0.09, 0.14, u));
                // 头部一点轻柔的衔接渐变，尾部止于 0.978 不穿模树尖大雪花
                float topTrim = 1.0 - smoothstep(0.972, 0.982, u);
                float alpha = uOpacity * reveal * floorFade * topTrim;
                if (alpha < 0.004) discard;
                gl_FragColor = vec4(uColor, alpha);
            }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    garlandTube = new THREE.Mesh(tubeGeo, tubeMat);
    garlandTube.frustumCulled = false;
    mainGroup.add(garlandTube);

    const count = CONFIG.particles.garlandCount;
    if (!count) return;

    const positions = new Float32Array(count * 3);
    const scatterPositions = new Float32Array(count * 3);
    const heartPositions = new Float32Array(count * 3);
    const progress = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        const u = i / count;
        const pt = garlandCurve.getPointAt(u);
        const spread = u < 0.24 ? 0.50 : 0.34;
        positions[i * 3] = pt.x + (Math.random() - 0.5) * spread;
        positions[i * 3 + 1] = pt.y + (Math.random() - 0.5) * (u < 0.24 ? 0.12 : spread * 0.85);
        positions[i * 3 + 2] = pt.z + (Math.random() - 0.5) * spread;

        const r = 11 + Math.random() * 14;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        scatterPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        scatterPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        scatterPositions[i * 3 + 2] = r * Math.cos(phi);

        const hp = sampleHeartPoint(i * 7);
        heartPositions[i * 3] = hp.x;
        heartPositions[i * 3 + 1] = hp.y;
        heartPositions[i * 3 + 2] = hp.z;

        progress[i] = u;
        sizes[i] = 0.24 + Math.random() * 0.30;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPositions, 3));
    geo.setAttribute('aHeartPos', new THREE.BufferAttribute(heartPositions, 3));
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uScatter: { value: 0 },
            uHeart: { value: 0 },
            uIntro: { value: 0 },
            uTreeIntro: { value: 0 },
            uSizeScale: { value: getPointSizeScale() },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio) },
            uMap: { value: sparkleTex },
            uColorA: { value: new THREE.Color(0xfff6e5) },
            uColorB: { value: new THREE.Color(CONFIG.colors.blushPink) },
        },
        vertexShader: `
            attribute vec3 aScatterPos;
            attribute vec3 aHeartPos;
            attribute float aProgress;
            attribute float aSize;

            uniform float uTime;
            uniform float uScatter;
            uniform float uHeart;
            uniform float uIntro;
            uniform float uTreeIntro;
            uniform float uSizeScale;
            uniform float uPixelRatio;

            varying float vPulse;
            varying float vProgress;
            varying float vFlash;

            void main() {
                vec3 basePos = mix(position, aHeartPos, uHeart);
                vec3 pos = mix(basePos, aScatterPos, uScatter);
                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;

                float reveal = 1.0 - smoothstep(uIntro - 0.10, uIntro + 0.015, aProgress);
                reveal = mix(reveal, 1.0, smoothstep(0.96, 1.0, uIntro));
                reveal *= smoothstep(0.0, 0.02, uIntro);

                // 地面半圈滑入引导段（aProgress < 0.13）在树成后自然淡出，避免底座出现半截残缺圆弧
                float floorMask = mix(1.0 - smoothstep(0.55, 0.96, uTreeIntro), 1.0, smoothstep(0.09, 0.15, aProgress));
                float activeMask = mix(floorMask, 1.0, max(uScatter, uHeart));

                // 紧贴大雪花身后的柔光尾迹：平滑过渡、去掉高频频闪
                float active = smoothstep(0.01, 0.05, uIntro) * (1.0 - smoothstep(0.93, 1.0, uIntro));
                float headFlash = exp(-pow((uIntro - aProgress) * 26.0, 2.0)) * step(aProgress, uIntro + 0.012) * active;
                float shimmer = 0.88 + 0.12 * sin(uTime * 2.4 + aProgress * 28.0);
                vFlash = headFlash * shimmer;

                float eyeDist = -mvPosition.z;
                float nearFade = smoothstep(2.2, 6.5, eyeDist);
                float mobileDim = mix(1.0, 0.72, clamp((uSizeScale - 1.0) / 0.12, 0.0, 1.0));
                float wave = 0.5 + 0.5 * sin(aProgress * 14.0 - uTime * 1.8);
                vPulse = clamp((0.52 + 0.46 * wave) * reveal + vFlash * 0.55, 0.0, 1.15) * nearFade * activeMask * mobileDim;
                vProgress = aProgress;

                float dist = max(eyeDist, 3.0);
                float rawSize = aSize * (0.88 + 0.44 * wave + vFlash * 0.75) * reveal * uSizeScale * uPixelRatio * (255.0 / dist);
                gl_PointSize = clamp(rawSize, 0.0, 34.0 * uPixelRatio) * nearFade * activeMask;
            }
        `,
        fragmentShader: `
            uniform sampler2D uMap;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            uniform float uScatter;

            varying float vPulse;
            varying float vProgress;
            varying float vFlash;

            void main() {
                vec4 tex = texture2D(uMap, gl_PointCoord);
                if (tex.a < 0.02) discard;
                vec3 col = mix(uColorA, uColorB, 0.4 + 0.35 * sin(vProgress * 12.0));
                col = mix(col, vec3(1.36, 1.32, 1.26), clamp(vFlash * 0.80, 0.0, 1.0));
                float alpha = tex.a * vPulse * mix(0.56, 0.36, uScatter);
                gl_FragColor = vec4(col * tex.rgb, clamp(alpha, 0.0, 1.0));
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    garlandPoints = new THREE.Points(geo, mat);
    garlandPoints.frustumCulled = false;
    mainGroup.add(garlandPoints);
}

/* ---------- 2.5 爱心周围照片环绕细光轨（仅在 HEART 态渐显） ---------- */

function createHeartOrbitHalo() {
    const curve = createHeartOrbitCurve(140);
    const geo = new THREE.TubeGeometry(curve, 140, 0.036, 8, true);
    const mat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.blushPink,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    heartOrbitRing = new THREE.Mesh(geo, mat);
    heartOrbitRing.frustumCulled = false;
    heartOrbitRing.visible = false;
    mainGroup.add(heartOrbitRing);
}

/* ---------- 3. 精致微缩装饰物（InstancedMesh） ---------- */

function createOrnaments() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.32, 24, 24),
        crystal: new THREE.OctahedronGeometry(0.35, 0),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.065, 8, false),
    };

    const mat = {
        roseGold: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.roseGold,
            metalness: 0.62,
            roughness: 0.24,
            clearcoat: 0.85,
            envMapIntensity: 1.35,
            emissive: 0x3b1826,
            emissiveIntensity: 0.22,
        }),
        pearl: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.pearlBlush,
            metalness: 0.14,
            roughness: 0.22,
            clearcoat: 0.85,
            clearcoatRoughness: 0.16,
            emissive: 0x3b1e29,
            emissiveIntensity: 0.22,
        }),
        softRose: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.softRose,
            metalness: 0.24,
            roughness: 0.24,
            clearcoat: 0.80,
            clearcoatRoughness: 0.16,
            emissive: 0x451428,
            emissiveIntensity: 0.28,
        }),
        berry: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentBerry,
            metalness: 0.22,
            roughness: 0.22,
            clearcoat: 0.85,
            clearcoatRoughness: 0.16,
            emissive: 0x3b091a,
            emissiveIntensity: 0.24,
        }),
        cane: new THREE.MeshStandardMaterial({
            map: createCaneTexture(),
            roughness: 0.35,
            metalness: 0.1,
        }),
    };

    const kinds = [
        { type: 'GOLD_SPHERE', geo: geo.sphere,  mat: mat.roseGold, weight: 0.34 },
        { type: 'GOLD_BOX',    geo: geo.crystal, mat: mat.pearl,    weight: 0.26 },
        { type: 'BOX',         geo: geo.crystal, mat: mat.softRose, weight: 0.26 },
        { type: 'RED',         geo: geo.sphere,  mat: mat.berry,    weight: 0.09 },
        { type: 'CANE',        geo: geo.cane,    mat: mat.cane,     weight: 0.05 },
    ];

    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            // 找回高级珠宝雕塑感：适度饱满的玫瑰金球与水晶八面体，与黑丝绒内芯形成精致光泽对比
            holder.scale.setScalar(0.24 + Math.random() * 0.24);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });
}

/* ---------- 4. 冰湖极光倒影与星河涟漪底座 ---------- */

function createBaseAccent() {
    baseGroup = new THREE.Group();
    const baseY = -CONFIG.particles.treeHeight / 2 - 0.52;
    baseGroup.position.set(0, baseY, 0);

    // 冰湖星河同心涟漪 + 极光柔和倒影着色器
    const planeGeo = new THREE.PlaneGeometry(42, 42);
    planeGeo.rotateX(-Math.PI / 2);
    baseRippleMat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 1 },
            uColorA: { value: new THREE.Color(CONFIG.colors.pearlBlush) },
            uColorB: { value: new THREE.Color(CONFIG.colors.sky?.nebulaA || CONFIG.colors.softRose) },
            uColorC: { value: new THREE.Color(CONFIG.colors.sky?.nebulaB || CONFIG.colors.blushPink) },
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uTime;
            uniform float uOpacity;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            uniform vec3 uColorC;
            varying vec2 vUv;

            void main() {
                vec2 p = (vUv - 0.5) * 2.0;
                float r = length(p);
                if (r > 1.0) discard;
                float angle = atan(p.y, p.x);

                // 完整 360° 梦幻冰湖星阵底座：柔和中心星辉 + 双层流光晕环 + 冰面极光星屑闪烁
                float centerMist = exp(-r * r * 4.5) * 0.44;
                float outerFade = pow(1.0 - r, 2.4);
                float innerHalo = exp(-pow((r - 0.38) * 14.0, 2.0)) * (0.20 + 0.06 * sin(angle * 4.0 + uTime * 0.9));
                float outerHalo = exp(-pow((r - 0.58) * 11.0, 2.0)) * (0.14 + 0.05 * cos(angle * 3.0 - uTime * 0.7));
                float glint = pow(max(0.0, sin(angle * 12.0 + uTime * 0.5) * cos(r * 24.0 - uTime * 0.4)), 4.0)
                            * exp(-pow((r - 0.48) * 4.2, 2.0)) * 0.16;
                float auroraRefl = (0.5 + 0.5 * sin(p.x * 2.5 + uTime * 0.25)) * outerFade * 0.14;

                vec3 col = uColorA * (centerMist + outerFade * 0.14 + innerHalo + glint);
                col += mix(uColorB, uColorC, 0.5 + 0.5 * sin(angle * 2.0 + uTime * 0.22)) * (outerHalo + auroraRefl);

                float alpha = clamp(centerMist + outerFade * 0.16 + innerHalo + outerHalo + glint + auroraRefl, 0.0, 0.68) * uOpacity;
                gl_FragColor = vec4(col, alpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const rippleMesh = new THREE.Mesh(planeGeo, baseRippleMat);
    baseGroup.add(rippleMesh);
    mainGroup.add(baseGroup);
}

/* ---------- 每帧更新 ---------- */

export function updateTreeBody(dt, mode, heartBursting = false, introProgress = 1, introFx = null) {
    const targetVis = mode === 'TREE' ? 1 : 0;
    treeVisibility = THREE.MathUtils.lerp(treeVisibility, targetVis, damp(6.5, dt));
    if (Math.abs(treeVisibility - targetVis) < 0.004) treeVisibility = targetVis;

    const targetScatter =
        mode === 'SCATTER' || mode === 'FOCUS' || (mode === 'HEART' && heartBursting) ? 1 : 0;
    const targetHeart = mode === 'HEART' && !heartBursting ? 1 : 0;

    const scatterRate = mode === 'HEART' && heartBursting ? 6.0 : 3.6;
    scatterProgress = THREE.MathUtils.lerp(scatterProgress, targetScatter, damp(scatterRate, dt));
    if (Math.abs(scatterProgress - targetScatter) < 0.003) scatterProgress = targetScatter;

    heartProgress = THREE.MathUtils.lerp(heartProgress, targetHeart, damp(4.2, dt));
    if (Math.abs(heartProgress - targetHeart) < 0.003) heartProgress = targetHeart;

    const t = clock.elapsedTime;
    const traceProgress = introFx ? introFx.traceProgress : 1;
    const growY = introFx ? introFx.growY : 30.0;
    const isFlying = Boolean(introFx && introFx.isFlying);
    const hoverBob = introFx ? (introFx.hoverBob || 0) : 0;
    const settleScale = introFx ? (introFx.settleScale || 1) : 1;
    const finaleProgress = introFx ? (introFx.finaleProgress ?? 0) : 1;

    if (velvetCore && velvetCoreMat) {
        const coreAlpha = treeVisibility * THREE.MathUtils.smoothstep(introProgress, 0.05, 0.92);
        velvetCore.visible = coreAlpha > 0.01;
        velvetCoreMat.uniforms.uGrowY.value = growY;
        velvetCoreMat.uniforms.uOpacity.value = coreAlpha;
    }

    if (canopyPoints) {
        const flyingNow = isFlying && mode === 'TREE' && traceProgress > 0.005;
        if (flyingNow && garlandCurve) {
            garlandCurve.getPointAt(THREE.MathUtils.clamp(traceProgress, 0, 1), _tmpFlakePos);
            _tmpFlakePos.y += hoverBob;
            canopyPoints.material.uniforms.uFlakePos.value.copy(_tmpFlakePos);
        }
        canopyPoints.material.uniforms.uTime.value = t;
        canopyPoints.material.uniforms.uScatter.value = scatterProgress;
        canopyPoints.material.uniforms.uHeart.value = heartProgress;
        canopyPoints.material.uniforms.uIntro.value = introProgress;
        canopyPoints.material.uniforms.uGrowY.value = growY;
        canopyPoints.material.uniforms.uFlying.value = flyingNow ? 1.0 : 0.0;
    }

    if (garlandTube) {
        const tubeProgress = Math.min(THREE.MathUtils.clamp(traceProgress, 0, 1), 0.985);
        garlandTube.visible = treeVisibility > 0.01 && tubeProgress > 0.001;
        garlandTube.material.uniforms.uTrace.value = tubeProgress;
        garlandTube.material.uniforms.uTreeIntro.value = introProgress;
        const baseAlpha = THREE.MathUtils.lerp(0.74, 0.24, introProgress);
        garlandTube.material.uniforms.uOpacity.value = treeVisibility * baseAlpha;
    }

    if (garlandPoints) {
        garlandPoints.material.uniforms.uTime.value = t;
        garlandPoints.material.uniforms.uScatter.value = scatterProgress;
        garlandPoints.material.uniforms.uHeart.value = heartProgress;
        garlandPoints.material.uniforms.uIntro.value = traceProgress;
        garlandPoints.material.uniforms.uTreeIntro.value = introProgress;
    }

    if (heartOrbitRing) {
        const orbitAlpha = heartProgress * (1.0 - scatterProgress);
        heartOrbitRing.visible = orbitAlpha > 0.01;
        heartOrbitRing.material.opacity = orbitAlpha * (0.13 + 0.03 * Math.sin(t * 2.0));
    }

    if (baseGroup && baseRippleMat) {
        baseGroup.visible = treeVisibility > 0.01 && traceProgress > 0.005;
        const baseGate = THREE.MathUtils.smoothstep(traceProgress, 0.0, 0.16);
        baseRippleMat.uniforms.uTime.value = t;
        baseRippleMat.uniforms.uOpacity.value = treeVisibility * baseGate;
    }

    // 树顶大雪花本体：开场亲自从底部盘旋上升绘出树形，最后稳稳落位树尖
    if (starGroup) {
        starFlying = isFlying && mode === 'TREE';
        if (starFlying && garlandCurve) {
            const u = THREE.MathUtils.clamp(traceProgress, 0, 1);
            garlandCurve.getPointAt(u, _tmpFlakePos);
            _tmpFlakePos.y += hoverBob;
            starGroup.position.copy(_tmpFlakePos);

            garlandCurve.getTangentAt(u, _tmpFlakeTan);
            starGroup.lookAt(camera.position);
            // 飞行中随切线轻微侧倾与呼吸摆动，让立体冰晶切面自然折射光影
            const bankAmt = Math.sin(Math.min(1, u * 4.5) * Math.PI * 0.5) * (1 - Math.max(0, (u - 0.88) / 0.12));
            starGroup.rotateY((_tmpFlakeTan.x * 0.34 + Math.sin(t * 1.35) * 0.16) * bankAmt + Math.sin(t * 0.85) * 0.22 * (1 - bankAmt));
            starGroup.rotateX((-_tmpFlakeTan.y * 0.30 + 0.10) * bankAmt);
        } else {
            starGroup.position.set(0, getTreeTopY(), 0);
        }

        const desiredStar = targetVis * settleScale;
        const curScale = THREE.MathUtils.lerp(starGroup.scale.x, desiredStar, damp(9.0, dt));
        starGroup.scale.setScalar(Math.max(0.001, curScale));
        starGroup.visible = curScale > 0.02;
    }

    // 出场动画结束常驻特效：树尖皇冠双环 + 落位礼赞光波 + 树身缓缓升空的微星尘
    const finaleVis = treeVisibility * finaleProgress;
    if (crownRingGroup) {
        crownRingGroup.visible = finaleVis > 0.01;
        if (crownRingGroup.visible) {
            const ringScale = THREE.MathUtils.lerp(0.68, 1.0, finaleProgress);
            crownRingGroup.scale.setScalar(ringScale);
            if (crownRingMat) crownRingMat.opacity = finaleVis * (0.46 + 0.08 * Math.sin(t * 2.1));
            if (crownRingOuterMat) crownRingOuterMat.opacity = finaleVis * (0.22 + 0.06 * Math.cos(t * 1.7));
            if (crownOrbitDots) {
                crownOrbitDots.rotation.z = t * 0.48;
                crownOrbitDots.material.opacity = finaleVis * 0.85;
            }
        }
    }
    if (crownShockwave) {
        const wavePhase = introFx ? THREE.MathUtils.clamp(finaleProgress, 0, 1) : 0;
        const activeWave = introFx && wavePhase > 0.01 && wavePhase < 0.98 && treeVisibility > 0.05;
        crownShockwave.visible = activeWave;
        if (activeWave) {
            const s = 1.0 + wavePhase * 3.8;
            crownShockwave.scale.setScalar(s);
            crownShockwave.material.opacity = (1.0 - wavePhase) * 0.58 * treeVisibility;
        }
    }
    if (ambientMotes) {
        ambientMotes.visible = finaleVis > 0.01;
        ambientMotes.material.uniforms.uTime.value = t;
        ambientMotes.material.uniforms.uOpacity.value = finaleVis;
        ambientMotes.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio);
    }
}

function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);
    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }
    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/* ---------- 5. 树顶晶莹立体冰晶雪花冠（纯净切面质感，无厚重光晕贴图） ---------- */

export function updateStar() {
    if (!starGroup || !starGroup.visible) return;

    const t = clock.elapsedTime;
    if (!starFlying) {
        // 落位树尖后朝向镜头并带细微立体摆动，让多面冰晶持续折射星光
        starGroup.lookAt(camera.position);
        starGroup.rotateY(Math.sin(t * 0.72) * 0.26);
        starGroup.rotateX(Math.cos(t * 0.54) * 0.12);
    }

    if (starMesh) {
        starMesh.rotation.z = t * (starFlying ? 0.85 : 0.24);
        const shimmer = Math.sin(t * 1.9);
        starMesh.traverse((child) => {
            if (child.isMesh && child.material?.emissiveIntensity !== undefined) {
                const base = child.userData.baseEmissive ?? 0.20;
                child.material.emissiveIntensity = base + 0.06 * shimmer;
            }
        });
    }
}

function createStar() {
    const group = new THREE.Group();
    const flake = new THREE.Group();

    // 纯净通透的立体冰晶切面材质：柔和粗糙度控制镜面高光峰值，彻底避免微信 WebGL 低精度下除零产生 NaN 白块
    const crystalMat = new THREE.MeshPhysicalMaterial({
        color: 0xf4f9ff,
        emissive: new THREE.Color(CONFIG.colors.pearlBlush),
        emissiveIntensity: 0.16,
        metalness: 0.12,
        roughness: 0.24,
        clearcoat: 0.78,
        clearcoatRoughness: 0.20,
        ior: 1.46,
        reflectivity: 0.72,
        envMapIntensity: 1.25,
        transparent: true,
        opacity: 0.88,
        flatShading: true,
    });

    const coreMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(CONFIG.colors.blushPink).lerp(new THREE.Color(0xffffff), 0.45),
        emissiveIntensity: 0.26,
        metalness: 0.16,
        roughness: 0.22,
        clearcoat: 0.82,
        clearcoatRoughness: 0.18,
        ior: 1.48,
        reflectivity: 0.78,
        envMapIntensity: 1.35,
        transparent: true,
        opacity: 0.94,
        flatShading: true,
    });

    // 双层错位多面体中心冰晶核，营造钻石般的立体折射感
    const centerOuter = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), coreMat);
    centerOuter.scale.set(1, 1, 0.58);
    centerOuter.userData.baseEmissive = 0.30;
    flake.add(centerOuter);

    const centerInner = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), crystalMat);
    centerInner.scale.set(1, 1, 0.72);
    centerInner.rotation.z = Math.PI / 6;
    centerInner.userData.baseEmissive = 0.20;
    flake.add(centerInner);

    // 6 条纤细六棱冰晶主枝 + 三级对称羽状分叉 + 多面菱形冰晶尖端 + 立体六边形冰晶连桥
    const armGeo = new THREE.CylinderGeometry(0.018, 0.054, 1.44, 6);
    const branchGeoBig = new THREE.CylinderGeometry(0.012, 0.033, 0.54, 6);
    const branchGeoMid = new THREE.CylinderGeometry(0.010, 0.025, 0.36, 6);
    const branchGeoTip = new THREE.CylinderGeometry(0.008, 0.018, 0.20, 6);
    const tipGemGeo = new THREE.OctahedronGeometry(0.115, 0);
    const strutGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.45, 6);

    for (let i = 0; i < 6; i++) {
        const armGroup = new THREE.Group();
        armGroup.rotation.z = (i * Math.PI) / 3;

        const mainArm = new THREE.Mesh(armGeo, crystalMat);
        mainArm.position.y = 0.72;
        mainArm.userData.baseEmissive = 0.18;
        armGroup.add(mainArm);

        [-1, 1].forEach((side) => {
            const b1 = new THREE.Mesh(branchGeoBig, crystalMat);
            b1.position.set(side * 0.19, 0.62, 0);
            b1.rotation.z = -side * (Math.PI / 3.2);
            b1.userData.baseEmissive = 0.18;
            armGroup.add(b1);

            const b2 = new THREE.Mesh(branchGeoMid, crystalMat);
            b2.position.set(side * 0.14, 0.98, 0);
            b2.rotation.z = -side * (Math.PI / 3.2);
            b2.userData.baseEmissive = 0.18;
            armGroup.add(b2);

            const b3 = new THREE.Mesh(branchGeoTip, crystalMat);
            b3.position.set(side * 0.085, 1.24, 0);
            b3.rotation.z = -side * (Math.PI / 3.4);
            b3.userData.baseEmissive = 0.18;
            armGroup.add(b3);
        });

        const tipGem = new THREE.Mesh(tipGemGeo, coreMat);
        tipGem.position.y = 1.44;
        tipGem.scale.set(0.72, 1.32, 0.56);
        tipGem.userData.baseEmissive = 0.30;
        armGroup.add(tipGem);

        // 3D 冰晶内环连桥（替代生硬的平面圆环贴片）
        const strut = new THREE.Mesh(strutGeo, crystalMat);
        const midAngle = Math.PI / 6;
        const ringR = 0.44;
        strut.position.set(Math.sin(midAngle) * ringR * 0.866, Math.cos(midAngle) * ringR * 0.866, 0);
        strut.rotation.z = Math.PI / 3;
        strut.userData.baseEmissive = 0.18;
        armGroup.add(strut);

        flake.add(armGroup);
    }

    starMesh = flake;
    group.add(flake);

    // 结束常驻特效 1：树尖皇冠双层玫瑰粉金星环 + 12 颗缓缓公转星芒
    crownRingGroup = new THREE.Group();
    crownRingGroup.visible = false;
    crownRingMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.pearlBlush,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    crownRingGroup.add(new THREE.Mesh(new THREE.RingGeometry(1.70, 1.75, 64), crownRingMat));

    crownRingOuterMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.blushPink,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    crownRingGroup.add(new THREE.Mesh(new THREE.RingGeometry(2.04, 2.08, 64), crownRingOuterMat));

    const dotCount = 12;
    const dotPos = new Float32Array(dotCount * 3);
    for (let i = 0; i < dotCount; i++) {
        const a = (i / dotCount) * Math.PI * 2;
        const r = i % 2 === 0 ? 1.725 : 2.06;
        dotPos[i * 3] = Math.cos(a) * r;
        dotPos[i * 3 + 1] = Math.sin(a) * r;
        dotPos[i * 3 + 2] = 0;
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
    crownOrbitDots = new THREE.Points(
        dotGeo,
        new THREE.PointsMaterial({
            color: CONFIG.colors.pearlBlush,
            size: 0.22,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    crownRingGroup.add(crownOrbitDots);
    group.add(crownRingGroup);

    // 结束瞬间向外扩开的礼赞星环光波
    crownShockwave = new THREE.Mesh(
        new THREE.RingGeometry(1.45, 1.66, 64),
        new THREE.MeshBasicMaterial({
            color: CONFIG.colors.pearlBlush,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    crownShockwave.visible = false;
    group.add(crownShockwave);

    group.position.set(0, getTreeTopY(), 0);
    return group;
}

/* ---------- 5.5 深丝绒暗夜内芯（恢复高级珠宝雕塑对比度） & 常驻升空星尘 ---------- */

function createVelvetCore() {
    const h = CONFIG.particles.treeHeight * 0.94;
    const r = CONFIG.particles.treeRadius * 0.72;
    const geo = new THREE.ConeGeometry(r, h, 40, 24, true);
    const tintDeep = new THREE.Color(CONFIG.colors.bg).lerp(new THREE.Color(CONFIG.colors.deepRose), 0.22);
    const tintRim = new THREE.Color(CONFIG.colors.deepRose).lerp(new THREE.Color(CONFIG.colors.softRose), 0.28);

    velvetCoreMat = new THREE.ShaderMaterial({
        uniforms: {
            uColorCore: { value: tintDeep },
            uColorRim: { value: tintRim },
            uGrowY: { value: 30.0 },
            uOpacity: { value: 1.0 },
        },
        vertexShader: `
            varying vec3 vNormalV;
            varying vec3 vViewDir;
            varying float vLocalY;
            varying float vNormH;
            void main() {
                vLocalY = position.y;
                vNormH = clamp((position.y + ${(h / 2).toFixed(2)}) / ${h.toFixed(2)}, 0.0, 1.0);
                vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
                vNormalV = normalize(normalMatrix * normal);
                vViewDir = normalize(-mvPos.xyz);
                gl_Position = projectionMatrix * mvPos;
            }
        `,
        fragmentShader: `
            uniform vec3 uColorCore;
            uniform vec3 uColorRim;
            uniform float uGrowY;
            uniform float uOpacity;
            varying vec3 vNormalV;
            varying vec3 vViewDir;
            varying float vLocalY;
            varying float vNormH;
            void main() {
                float reveal = 1.0 - smoothstep(uGrowY - 3.0, uGrowY + 1.0, vLocalY);
                float edgeFade = smoothstep(0.0, 0.14, vNormH) * (1.0 - smoothstep(0.84, 1.0, vNormH));
                float fresnel = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.2);
                vec3 col = mix(uColorCore, uColorRim, fresnel * 0.35);
                float alpha = (0.78 - fresnel * 0.28) * edgeFade * reveal * uOpacity;
                if (alpha < 0.01) discard;
                gl_FragColor = vec4(col, alpha);
            }
        `,
        transparent: true,
        depthWrite: true,
    });
    velvetCore = new THREE.Mesh(geo, velvetCoreMat);
    velvetCore.position.y = -0.35;
    mainGroup.add(velvetCore);
}

function createAmbientMotes(sparkleTex) {
    const count = 48;
    const seed = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        seed[i * 3] = Math.random(); // 相位 0~1
        seed[i * 3 + 1] = Math.random() * Math.PI * 2; // 初始角
        seed[i * 3 + 2] = 0.6 + Math.random() * 0.8; // 速度倍率
        sizes[i] = 0.42 + Math.random() * 0.36;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio) },
            uMap: { value: sparkleTex },
            uColor: { value: new THREE.Color(CONFIG.colors.pearlBlush) },
        },
        vertexShader: `
            attribute float aSize;
            uniform float uTime;
            uniform float uPixelRatio;
            varying float vAlpha;
            void main() {
                float life = fract(position.x + uTime * 0.065 * position.z);
                float t = life * 0.96;
                float angle = position.y + life * 9.5;
                float r = (1.0 - t * 0.92) * 9.4 + 0.5;
                float y = t * 24.5 - 12.2;
                vec3 p = vec3(cos(angle) * r, y, sin(angle) * r);
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * mv;
                float fade = smoothstep(0.0, 0.16, life) * (1.0 - smoothstep(0.75, 1.0, life));
                vAlpha = fade * (0.65 + 0.35 * sin(uTime * 3.0 + position.y * 5.0));
                float dist = max(-mv.z, 3.0);
                gl_PointSize = clamp(aSize * uPixelRatio * (220.0 / dist), 0.0, 28.0 * uPixelRatio);
            }
        `,
        fragmentShader: `
            uniform sampler2D uMap;
            uniform vec3 uColor;
            uniform float uOpacity;
            varying float vAlpha;
            void main() {
                vec4 tex = texture2D(uMap, gl_PointCoord);
                if (tex.a < 0.02) discard;
                gl_FragColor = vec4(uColor * tex.rgb, tex.a * vAlpha * uOpacity * 0.85);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    ambientMotes = new THREE.Points(geo, mat);
    ambientMotes.frustumCulled = false;
    ambientMotes.visible = false;
    mainGroup.add(ambientMotes);
}

/* ---------- 6. 悬浮粉金星尘 ---------- */

export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.066, 0);
    const material = new THREE.MeshBasicMaterial({
        color: 0xffd9e6,
        transparent: true,
        opacity: 0.78,
    });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.36 + Math.random() * 0.80);
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
