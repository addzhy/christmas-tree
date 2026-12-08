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
    sampleCanopyParticle,
    sampleHeartPoint,
} from './treeShape.js';

let starGroup = null;
let starMesh = null;
let starHalo = null;
let starFlareMat = null;
let introFlake = null;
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

    createCanopyParticles(sparkleTex);
    createSpiralStardustRibbon(sparkleTex);
    createHeartOrbitHalo();
    createOrnaments();
    createBaseAccent();

    starGroup = createStar();
    mainGroup.add(starGroup);

    onSceneResize((dpr) => {
        if (canopyPoints) canopyPoints.material.uniforms.uPixelRatio.value = dpr;
        if (garlandPoints) garlandPoints.material.uniforms.uPixelRatio.value = dpr;
    });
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
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio) },
            uMap: { value: sparkleTex },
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
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vec3 basePos = mix(position, aHeartPos, uHeart);
                vec3 pos = mix(basePos, aScatterPos, uScatter);

                // 开场动画：自下而上螺旋旋入点亮波前
                float waveY = mix(-14.5, 15.8, uIntro);
                float reveal = smoothstep(waveY + 2.0, waveY - 3.2, position.y);
                float flash = exp(-pow((position.y - waveY) * 0.52, 2.0)) * (1.0 - smoothstep(0.84, 1.0, uIntro));

                float swirlAngle = (1.0 - reveal) * 1.15;
                float cs = cos(swirlAngle);
                float sn = sin(swirlAngle);
                vec2 swirledXZ = mat2(cs, -sn, sn, cs) * pos.xz;
                pos.xz = mix(pos.xz, swirledXZ * (1.0 + (1.0 - reveal) * 0.28), 1.0 - uScatter);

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
                float slowGlow = 0.74 + 0.26 * sin(uTime * 1.3 + aPhase * 2.1);
                float twinkle = mix(slowGlow, 0.54 + 0.46 * pow(fastTwinkle, 1.5), aSparkle);

                float dist = max(-mvPosition.z, 1.0);
                float introScale = reveal * (1.0 + flash * 0.85);
                gl_PointSize = aSize * twinkle * introScale * uPixelRatio * (255.0 / dist);

                vColor = mix(aColor, vec3(1.0, 0.97, 0.99), flash * 0.62 + aSparkle * pow(fastTwinkle, 3.6) * 0.32);
                vAlpha = (0.62 + 0.38 * twinkle) * mix(1.0, 0.76, uScatter) * reveal;
            }
        `,
        fragmentShader: `
            uniform sampler2D uMap;
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vec4 tex = texture2D(uMap, gl_PointCoord);
                if (tex.a < 0.02) discard;
                gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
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

function createSpiralStardustRibbon(sparkleTex) {
    // 曲线从冰面外圈收拢，紧贴树枝外缘（+0.08 贴合枝梢，绝不悬空割裂）盘旋 7.0 圈向上直达树顶
    const pts = [];
    const floorSteps = 80;
    const treeSteps = 260;
    const loops = 7.0;
    const baseY = -CONFIG.particles.treeHeight / 2 - 0.35;
    const startFloorR = CONFIG.particles.treeRadius + 0.12;

    for (let j = 0; j < floorSteps; j++) {
        const v = 1.0 - j / floorSteps;
        const angle = -v * Math.PI * 2 * 1.5;
        const r = startFloorR + v * 9.0;
        const y = baseY - Math.sin(v * Math.PI) * 0.10;
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    for (let i = 0; i <= treeSteps; i++) {
        const u = i / treeSteps;
        const t = 0.02 + u * 0.95;
        const angle = u * Math.PI * 2 * loops;
        const tierWave = 1.0 + 0.04 * Math.sin(t * Math.PI * 22);
        const r = Math.pow(Math.max(0, 1 - t * 0.97), 1.08) * CONFIG.particles.treeRadius * tierWave + 0.08;
        const y = t * CONFIG.particles.treeHeight - CONFIG.particles.treeHeight / 2;
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }

    garlandCurve = new THREE.CatmullRomCurve3(pts);

    // 纤细柔和、随主题调色的星纱细丝（开场绘线时稍亮，树冠点亮后自然融进枝叶中不割裂）
    const tubeGeo = new THREE.TubeGeometry(garlandCurve, 340, 0.019, 6, false);
    garlandTotalIndices = tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count;
    const ribbonTint = new THREE.Color(CONFIG.colors.blushPink).lerp(new THREE.Color(CONFIG.colors.pearlBlush), 0.55);
    const tubeMat = new THREE.MeshBasicMaterial({
        color: ribbonTint,
        transparent: true,
        opacity: 0.24,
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
        heartPositions[i * 3] = hp.x * 1.02;
        heartPositions[i * 3 + 1] = hp.y;
        heartPositions[i * 3 + 2] = hp.z * 0.45;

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
            uniform float uPixelRatio;

            varying float vPulse;
            varying float vProgress;

            void main() {
                vec3 basePos = mix(position, aHeartPos, uHeart);
                vec3 pos = mix(basePos, aScatterPos, uScatter);
                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;

                float reveal = smoothstep(uIntro + 0.05, uIntro - 0.14, aProgress);
                float wave = 0.5 + 0.5 * sin(aProgress * 18.0 - uTime * 2.6);
                vPulse = (0.42 + 0.48 * wave) * reveal;
                vProgress = aProgress;

                float dist = max(-mvPosition.z, 1.0);
                gl_PointSize = aSize * (0.78 + 0.46 * wave) * reveal * uPixelRatio * (235.0 / dist);
            }
        `,
        fragmentShader: `
            uniform sampler2D uMap;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            uniform float uScatter;

            varying float vPulse;
            varying float vProgress;

            void main() {
                vec4 tex = texture2D(uMap, gl_PointCoord);
                if (tex.a < 0.02) discard;
                vec3 col = mix(uColorA, uColorB, 0.4 + 0.35 * sin(vProgress * 12.0));
                float alpha = tex.a * vPulse * mix(0.56, 0.36, uScatter);
                gl_FragColor = vec4(col * tex.rgb, alpha);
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
        roseGold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.roseGold,
            metalness: 0.92,
            roughness: 0.16,
            envMapIntensity: 1.5,
            emissive: 0x4a192c,
            emissiveIntensity: 0.32,
        }),
        pearl: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.pearlBlush,
            metalness: 0.14,
            roughness: 0.14,
            clearcoat: 0.95,
            emissive: 0x3b1e29,
            emissiveIntensity: 0.24,
        }),
        softRose: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.softRose,
            metalness: 0.26,
            roughness: 0.2,
            clearcoat: 0.88,
            emissive: 0x451428,
            emissiveIntensity: 0.32,
        }),
        berry: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentBerry,
            metalness: 0.25,
            roughness: 0.18,
            clearcoat: 1.0,
            emissive: 0x3b091a,
            emissiveIntensity: 0.28,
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
            // 更精致克制的晶莹微缩水滴装饰，不抢星尘圣诞树的通透仙气
            holder.scale.setScalar(0.19 + Math.random() * 0.22);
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

                // 多层细腻星河涟漪波纹
                float ripple1 = exp(-pow((r - 0.44 - 0.015 * sin(angle * 2.0 + uTime * 0.6)) * 22.0, 2.0));
                float ripple2 = exp(-pow((r - 0.66 - 0.018 * cos(angle * 3.0 - uTime * 0.5)) * 20.0, 2.0));
                float ripple3 = exp(-pow((r - 0.85) * 18.0, 2.0)) * 0.65;
                float centerGlow = pow(1.0 - r, 3.2) * 0.42;

                // 冰面柔和极光倒影
                float auroraRefl = (0.5 + 0.5 * sin(p.x * 4.5 + uTime * 0.35)) * smoothstep(0.95, 0.2, r) * 0.14;
                vec3 col = uColorA * (centerGlow + ripple1 * 0.55 + ripple2 * 0.38 + ripple3 * 0.25);
                col += mix(uColorB, uColorC, 0.5 + 0.5 * sin(angle + uTime * 0.25)) * (auroraRefl + ripple2 * 0.22);

                float alpha = clamp(centerGlow + (ripple1 + ripple2 + ripple3) * 0.36 + auroraRefl, 0.0, 0.85) * uOpacity;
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
    const topperJumpY = introFx ? introFx.topperJumpY : 0;
    const topperScale = introFx ? introFx.topperScale : 1;
    const topperSpin = introFx ? introFx.topperSpin : 0;
    const flakeActive = Boolean(introFx && introFx.flakeActive);

    if (canopyPoints) {
        canopyPoints.material.uniforms.uTime.value = t;
        canopyPoints.material.uniforms.uScatter.value = scatterProgress;
        canopyPoints.material.uniforms.uHeart.value = heartProgress;
        canopyPoints.material.uniforms.uIntro.value = introProgress;
    }

    if (garlandTube) {
        const drawCount = Math.floor(garlandTotalIndices * THREE.MathUtils.clamp(traceProgress, 0, 1));
        garlandTube.geometry.setDrawRange(0, drawCount);
        garlandTube.visible = treeVisibility > 0.01 && drawCount > 0;
        // 开场绘线时稍显清晰，树冠点亮后柔化至 0.23 与枝叶浑然一体不割裂
        const baseAlpha = THREE.MathUtils.lerp(0.42, 0.23, introProgress);
        garlandTube.material.opacity = treeVisibility * (baseAlpha + 0.04 * Math.sin(t * 2.0));
    }

    if (garlandPoints) {
        garlandPoints.material.uniforms.uTime.value = t;
        garlandPoints.material.uniforms.uScatter.value = scatterProgress;
        garlandPoints.material.uniforms.uHeart.value = heartProgress;
        garlandPoints.material.uniforms.uIntro.value = traceProgress;
    }

    // 开场精灵雪花沿螺旋轨迹自下而上飞舞，轨迹化作流光线
    if (introFlake && garlandCurve) {
        introFlake.visible = flakeActive && mode === 'TREE';
        if (introFlake.visible) {
            const u = THREE.MathUtils.clamp(traceProgress, 0.001, 0.999);
            const pt = garlandCurve.getPointAt(u);
            introFlake.position.copy(pt);
            introFlake.lookAt(camera.position);
            introFlake.rotation.z += t * 3.2;
            const s = 0.55 * Math.sin(Math.min(1, u * 6) * Math.PI * 0.5) * (1 - Math.max(0, (u - 0.92) / 0.08));
            introFlake.scale.setScalar(Math.max(0.01, s));
        }
    }

    if (heartOrbitRing) {
        const orbitAlpha = heartProgress * (1.0 - scatterProgress);
        heartOrbitRing.visible = orbitAlpha > 0.01;
        heartOrbitRing.material.opacity = orbitAlpha * (0.24 + 0.06 * Math.sin(t * 2.0));
    }

    if (baseGroup && baseRippleMat) {
        baseGroup.visible = treeVisibility > 0.01 && traceProgress > 0.02;
        const baseGate = THREE.MathUtils.smoothstep(traceProgress, 0.0, 0.25);
        baseRippleMat.uniforms.uTime.value = t;
        baseRippleMat.uniforms.uOpacity.value = treeVisibility * baseGate;
    }

    if (starGroup) {
        const baseY = CONFIG.particles.treeHeight / 2 + 1.15;
        starGroup.position.y = baseY + topperJumpY;
        const desiredStar = targetVis * topperScale;
        const curScale = THREE.MathUtils.lerp(starGroup.scale.x, desiredStar, damp(10.0, dt));
        starGroup.scale.setScalar(Math.max(0.001, curScale));
        starGroup.visible = curScale > 0.02;
        starGroup.userData.extraSpin = topperSpin;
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

/* ---------- 5. 树顶晶莹冰霜雪花冠 ---------- */

export function updateStar() {
    if (!starGroup || !starGroup.visible) return;

    starGroup.lookAt(camera.position);

    const t = clock.elapsedTime;
    if (starMesh) {
        // 雪花绕自身中心优雅缓慢旋舞，开场蹦跳时附加轻快旋转
        starMesh.rotation.z = t * 0.26 + (starGroup.userData.extraSpin || 0);
        starMesh.traverse((child) => {
            if (child.isMesh && child.material?.emissiveIntensity !== undefined) {
                child.material.emissiveIntensity = 0.36 + 0.12 * Math.sin(t * 2.0);
            }
        });
    }
    if (starHalo) {
        const s = 1 + 0.06 * Math.sin(t * 2.1);
        starHalo.scale.setScalar(s);
        starHalo.material.opacity = 0.14 + 0.06 * Math.sin(t * 2.1);
        starHalo.rotation.z = -t * 0.12;
    }
    if (starFlareMat) {
        starFlareMat.uniforms.uTime.value = t;
    }
}

function createStar() {
    const group = new THREE.Group();
    const flake = new THREE.Group();

    // 晶莹冰霜水晶材质：克制自发光，保证六角雪花每一根细枝清晰不糊白
    const crystalMat = new THREE.MeshPhysicalMaterial({
        color: 0xeaf4ff,
        emissive: CONFIG.colors.pearlBlush,
        emissiveIntensity: 0.38,
        metalness: 0.22,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.10,
        transparent: true,
        opacity: 0.92,
    });

    const coreMat = new THREE.MeshPhysicalMaterial({
        color: 0xf4f8ff,
        emissive: CONFIG.colors.blushPink,
        emissiveIntensity: 0.45,
        metalness: 0.28,
        roughness: 0.12,
        clearcoat: 1.0,
    });

    // 中心六角冰晶核
    const centerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.30, 0), coreMat);
    centerCore.scale.set(1, 1, 0.55);
    flake.add(centerCore);

    // 6 条对称主雪花冰棱 + 每条主棱上两对 V 形细羽分叉 + 棱尖小冰晶
    const armGeo = new THREE.CylinderGeometry(0.022, 0.062, 1.38, 6);
    const branchGeoBig = new THREE.CylinderGeometry(0.014, 0.036, 0.52, 5);
    const branchGeoSmall = new THREE.CylinderGeometry(0.012, 0.028, 0.34, 5);
    const tipGemGeo = new THREE.OctahedronGeometry(0.11, 0);

    for (let i = 0; i < 6; i++) {
        const armGroup = new THREE.Group();
        armGroup.rotation.z = (i * Math.PI) / 3;

        const mainArm = new THREE.Mesh(armGeo, crystalMat);
        mainArm.position.y = 0.69;
        armGroup.add(mainArm);

        [-1, 1].forEach((side) => {
            const b1 = new THREE.Mesh(branchGeoBig, crystalMat);
            b1.position.set(side * 0.19, 0.68, 0);
            b1.rotation.z = -side * (Math.PI / 3.2);
            armGroup.add(b1);

            const b2 = new THREE.Mesh(branchGeoSmall, crystalMat);
            b2.position.set(side * 0.13, 1.04, 0);
            b2.rotation.z = -side * (Math.PI / 3.2);
            armGroup.add(b2);
        });

        const tipGem = new THREE.Mesh(tipGemGeo, coreMat);
        tipGem.position.y = 1.38;
        tipGem.scale.set(0.8, 1.2, 0.5);
        armGroup.add(tipGem);

        flake.add(armGroup);
    }

    // 细六边形冰晶内环连接 6 条主棱
    const hexRing = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.47, 6),
        new THREE.MeshBasicMaterial({
            color: CONFIG.colors.pearlBlush,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    flake.add(hexRing);

    // 雪花周围微弱冰霜星尘点缀
    const sparkCount = 20;
    const sparkPos = new Float32Array(sparkCount * 3);
    for (let i = 0; i < sparkCount; i++) {
        const a = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.2;
        const r = 0.65 + Math.random() * 1.15;
        sparkPos[i * 3] = Math.cos(a) * r;
        sparkPos[i * 3 + 1] = Math.sin(a) * r;
        sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.35;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
        color: CONFIG.colors.pearlBlush,
        size: 0.12,
        transparent: true,
        opacity: 0.40,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    flake.add(new THREE.Points(sparkGeo, sparkMat));

    starMesh = flake;
    group.add(flake);

    // 柔和六角冰霜光晕环
    const haloGeo = new THREE.RingGeometry(1.42, 1.54, 6);
    const haloMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.pearlBlush,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    starHalo = new THREE.Mesh(haloGeo, haloMat);
    group.add(starHalo);

    // 精致克制的光学十字星芒镜头光晕（压低中心核心亮度，只留纤细锐利星芒）
    starFlareMat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uColor: { value: new THREE.Color(CONFIG.colors.pearlBlush) },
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
            uniform vec3 uColor;
            varying vec2 vUv;

            void main() {
                vec2 p = (vUv - 0.5) * 2.0;
                float r = length(p);
                if (r > 1.0) discard;
                float pulse = 0.90 + 0.10 * sin(uTime * 2.2);
                float rayH = exp(-abs(p.y) * 32.0) * exp(-abs(p.x) * 2.4) * 0.58;
                float rayV = exp(-abs(p.x) * 32.0) * exp(-abs(p.y) * 2.6) * 0.54;
                vec2 rot = vec2(p.x * 0.707 - p.y * 0.707, p.x * 0.707 + p.y * 0.707);
                float rayD = (exp(-abs(rot.y) * 36.0) * exp(-abs(rot.x) * 4.5) + exp(-abs(rot.x) * 36.0) * exp(-abs(rot.y) * 4.5)) * 0.22;
                float core = exp(-r * r * 18.0) * 0.22;
                float intensity = (rayH + rayV + rayD + core) * pulse;
                gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.45), clamp(intensity, 0.0, 0.54));
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const flareMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 6.6), starFlareMat);
    flareMesh.position.z = -0.15;
    group.add(flareMesh);

    // 克隆一朵轻巧发光的引导雪花精灵，用于开场沿圣诞树螺旋轨道上升绘线
    introFlake = flake.clone();
    introFlake.visible = false;
    mainGroup.add(introFlake);

    group.position.set(0, CONFIG.particles.treeHeight / 2 + 1.15, 0);
    return group;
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
