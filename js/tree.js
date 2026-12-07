/**
 * 树身与爱心形态（高定细腻版）：
 * 1. 三层立体繁星树冠（深层绒感内芯 + 中层柔光枝叶 + 外沿冰霜钻闪，GPU 着色器驱动）
 * 2. 双轨螺旋流光丝带（主发光细丝 + 反向星纱轻带 + 流动光珠）
 * 3. 精致微缩装饰物（InstancedMesh：玫瑰粉金球、珍珠水晶、浆果点缀、粉白拐杖糖）
 * 4. 柔和内芯、底座同心光环与礼盒、树顶宝石星冠、悬浮粉金星尘
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock, onSceneResize } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture, createSparkleTexture, damp } from './utils.js';
import {
    createGarlandCurve,
    createHeartOrbitCurve,
    createTreeBodyGeometry,
    sampleCanopyParticle,
    sampleHeartPoint,
} from './treeShape.js';

let starGroup = null;
let starMesh = null;
let starHalo = null;
let treeBody = null;
let canopyPoints = null;
let garlandTube = null;
let garlandSubTube = null;
let garlandPoints = null;
let heartOrbitRing = null;
let baseGroup = null;
let baseRingOuter = null;
let baseRingInner = null;

let treeVisibility = 0; // 仅在 TREE 态为 1
let scatterProgress = 0; // 1 = SCATTER / FOCUS / HEART-BURST
let heartProgress = 0;   // 1 = HEART（散开后聚拢）

export function createTree() {
    const sparkleTex = createSparkleTexture();

    createCanopyParticles(sparkleTex);
    createSpiralGarland(sparkleTex);
    createHeartOrbitHalo();
    createOrnaments();
    createTreeBody();
    createBaseAccent();

    starGroup = createStar();
    mainGroup.add(starGroup);

    onSceneResize((dpr) => {
        if (canopyPoints) canopyPoints.material.uniforms.uPixelRatio.value = dpr;
        if (garlandPoints) garlandPoints.material.uniforms.uPixelRatio.value = dpr;
    });
}

/* ---------- 1. 三层细腻繁星树冠（GPU 驱动） ---------- */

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

        // 三层细腻明暗分层：内层暗玫立体打底，中层柔粉饱满过渡，外沿珍珠白+碎钻星芒
        const roll = Math.random();
        const isDiamondSpark = p.layer === 2 && Math.random() < 0.14;
        if (p.layer === 2) {
            if (isDiamondSpark) tmpColor.copy(cPearl).lerp(new THREE.Color(0xffffff), 0.45);
            else if (roll < 0.48) tmpColor.copy(cPearl);
            else if (roll < 0.86) tmpColor.copy(cBlush);
            else tmpColor.copy(cRose);
        } else if (p.layer === 1) {
            if (roll < 0.28) tmpColor.copy(cDeep);
            else if (roll < 0.72) tmpColor.copy(cRose);
            else tmpColor.copy(cBlush);
        } else {
            if (roll < 0.65) tmpColor.copy(cDeep);
            else tmpColor.copy(cRose).multiplyScalar(0.85);
        }

        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;

        // 高密度微粒尺度：外沿精致碎钻感，内芯细腻丝绒感，告别粗糙结块
        if (isDiamondSpark) {
            sizes[i] = 0.44 + Math.random() * 0.28;
        } else if (p.layer === 2) {
            sizes[i] = 0.26 + Math.random() * 0.30;
        } else if (p.layer === 1) {
            sizes[i] = 0.20 + Math.random() * 0.26;
        } else {
            sizes[i] = 0.16 + Math.random() * 0.22;
        }

        phases[i] = Math.random() * Math.PI * 2;
        sparkles[i] = isDiamondSpark ? 1.0 : (p.layer === 2 ? 0.55 : 0.25);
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

                // 旋入微偏移：未点亮前带柔和螺旋收拢动势
                float swirlAngle = (1.0 - reveal) * 1.15;
                float cs = cos(swirlAngle);
                float sn = sin(swirlAngle);
                vec2 swirledXZ = mat2(cs, -sn, sn, cs) * pos.xz;
                pos.xz = mix(pos.xz, swirledXZ * (1.0 + (1.0 - reveal) * 0.28), 1.0 - uScatter);

                // 树形微风呼吸 + 爱心柔和脉动
                float treeWeight = (1.0 - uScatter) * (1.0 - uHeart);
                float breeze = sin(uTime * 1.15 + position.y * 0.28 + aPhase) * 0.048 * treeWeight;
                pos.x += breeze * cos(aPhase);
                pos.z += breeze * sin(aPhase);
                pos.y += sin(uTime * 1.45 + aPhase) * 0.055 * (1.0 - uScatter);

                // 爱心形态带极轻微的心跳律动
                float heartBeat = 1.0 + sin(uTime * 2.2) * 0.012 * uHeart * (1.0 - uScatter);
                pos *= heartBeat;

                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;

                // 多频细腻闪烁：外沿碎钻闪烁更灵动，内层平稳柔和
                float fastTwinkle = 0.5 + 0.5 * sin(uTime * (2.6 + aSparkle * 2.4) + aPhase * 4.7);
                float slowGlow = 0.72 + 0.28 * sin(uTime * 1.3 + aPhase * 2.1);
                float twinkle = mix(slowGlow, 0.52 + 0.48 * pow(fastTwinkle, 1.6), aSparkle);

                float dist = max(-mvPosition.z, 1.0);
                float introScale = reveal * (1.0 + flash * 0.85);
                gl_PointSize = aSize * twinkle * introScale * uPixelRatio * (242.0 / dist);

                vColor = mix(aColor, vec3(1.0, 0.96, 0.99), flash * 0.65 + aSparkle * pow(fastTwinkle, 4.0) * 0.28);
                vAlpha = (0.54 + 0.46 * twinkle) * mix(1.0, 0.74, uScatter) * reveal;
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

/* ---------- 2. 双轨螺旋流光丝带 ---------- */

function createSpiralGarland(sparkleTex) {
    const curve = createGarlandCurve(5.4, 240, 0, 0.34);

    const tubeGeo = new THREE.TubeGeometry(curve, 240, 0.044, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.blushPink,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    garlandTube = new THREE.Mesh(tubeGeo, tubeMat);
    garlandTube.frustumCulled = false;
    mainGroup.add(garlandTube);

    // 反向轻盈星纱副丝带，提升近看层次感
    const subCurve = createGarlandCurve(-3.6, 200, Math.PI * 0.7, 0.20);
    const subTubeGeo = new THREE.TubeGeometry(subCurve, 200, 0.024, 6, false);
    const subTubeMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.pearlBlush,
        transparent: true,
        opacity: 0.20,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    garlandSubTube = new THREE.Mesh(subTubeGeo, subTubeMat);
    garlandSubTube.frustumCulled = false;
    mainGroup.add(garlandSubTube);

    const count = CONFIG.particles.garlandCount;
    if (!count) return;

    const positions = new Float32Array(count * 3);
    const scatterPositions = new Float32Array(count * 3);
    const heartPositions = new Float32Array(count * 3);
    const progress = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        const u = i / count;
        const onSub = i % 3 === 0;
        const pt = (onSub ? subCurve : curve).getPointAt(u);
        const jitter = onSub ? 0.10 : 0.12;
        positions[i * 3] = pt.x + (Math.random() - 0.5) * jitter;
        positions[i * 3 + 1] = pt.y + (Math.random() - 0.5) * jitter;
        positions[i * 3 + 2] = pt.z + (Math.random() - 0.5) * jitter;

        const r = 11 + Math.random() * 14;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        scatterPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        scatterPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        scatterPositions[i * 3 + 2] = r * Math.cos(phi);

        // 爱心模式下光珠沿爱心外轮廓分布，勾勒亮粉描边
        const hp = sampleHeartPoint(i * 7);
        heartPositions[i * 3] = hp.x * 1.02;
        heartPositions[i * 3 + 1] = hp.y;
        heartPositions[i * 3 + 2] = hp.z * 0.45;

        progress[i] = u;
        sizes[i] = onSub ? (0.30 + Math.random() * 0.28) : (0.38 + Math.random() * 0.36);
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
            uColorA: { value: new THREE.Color(CONFIG.colors.pearlBlush) },
            uColorB: { value: new THREE.Color(CONFIG.colors.softRose) },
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
                float wave = 0.5 + 0.5 * sin(aProgress * 22.0 - uTime * 3.0);
                vPulse = (0.56 + 0.44 * wave) * reveal;
                vProgress = aProgress;

                float dist = max(-mvPosition.z, 1.0);
                gl_PointSize = aSize * (0.82 + 0.48 * wave) * reveal * uPixelRatio * (245.0 / dist);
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
                vec3 col = mix(uColorA, uColorB, 0.35 + 0.35 * sin(vProgress * 14.0));
                float alpha = tex.a * vPulse * mix(1.0, 0.55, uScatter);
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
            envMapIntensity: 1.45,
            emissive: 0x3b1222,
            emissiveIntensity: 0.25,
        }),
        pearl: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.pearlBlush,
            metalness: 0.14,
            roughness: 0.14,
            clearcoat: 0.95,
            emissive: 0x2b151e,
            emissiveIntensity: 0.2,
        }),
        softRose: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.softRose,
            metalness: 0.26,
            roughness: 0.2,
            clearcoat: 0.88,
            emissive: 0x320d1c,
            emissiveIntensity: 0.28,
        }),
        berry: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentBerry,
            metalness: 0.25,
            roughness: 0.18,
            clearcoat: 1.0,
            emissive: 0x2b0512,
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
            holder.scale.setScalar(0.28 + Math.random() * 0.32);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });
}

/* ---------- 4. 柔和内芯 ---------- */

function createTreeBody() {
    const geometry = createTreeBodyGeometry();
    const material = new THREE.MeshStandardMaterial({
        color: 0x2a0f1f,
        emissive: 0x180711,
        emissiveIntensity: 0.42,
        metalness: 0.06,
        roughness: 0.88,
        envMapIntensity: 0.16,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
    });

    treeBody = new THREE.Mesh(geometry, material);
    treeBody.frustumCulled = false;
    mainGroup.add(treeBody);
}

/* ---------- 5. 底座粉光环与礼盒 ---------- */

function createBaseAccent() {
    baseGroup = new THREE.Group();
    const baseY = -CONFIG.particles.treeHeight / 2 - 0.55;
    baseGroup.position.set(0, baseY, 0);

    const ringGeoOuter = new THREE.RingGeometry(4.2, 8.6, 72);
    ringGeoOuter.rotateX(-Math.PI / 2);
    const ringMatOuter = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.softRose,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    baseRingOuter = new THREE.Mesh(ringGeoOuter, ringMatOuter);
    baseGroup.add(baseRingOuter);

    const ringGeoInner = new THREE.RingGeometry(1.6, 3.8, 72);
    ringGeoInner.rotateX(-Math.PI / 2);
    const ringMatInner = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.pearlBlush,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    baseRingInner = new THREE.Mesh(ringGeoInner, ringMatInner);
    baseRingInner.position.y = 0.02;
    baseGroup.add(baseRingInner);

    const boxMat = new THREE.MeshStandardMaterial({
        color: CONFIG.colors.pearlBlush,
        roughness: 0.35,
        metalness: 0.12,
        transparent: true,
        opacity: 1,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
        color: CONFIG.colors.softRose,
        roughness: 0.22,
        metalness: 0.85,
        emissive: 0x3b1222,
        emissiveIntensity: 0.32,
        transparent: true,
        opacity: 1,
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.25, 1.5), boxMat);
    box.position.y = 0.625;
    const ribbonA = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.29, 0.22), ribbonMat);
    ribbonA.position.y = 0.625;
    const ribbonB = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.29, 1.56), ribbonMat);
    ribbonB.position.y = 0.625;

    baseGroup.add(box, ribbonA, ribbonB);
    mainGroup.add(baseGroup);
}

/* ---------- 每帧更新 ---------- */

/** 树身与形态平滑过渡；heartBursting 为 true 时先打散再聚拢成爱心。 */
export function updateTreeBody(dt, mode, heartBursting = false, introProgress = 1) {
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
    const introEase = THREE.MathUtils.smoothstep(introProgress, 0.15, 0.95);

    if (treeBody) {
        treeBody.visible = treeVisibility > 0.004;
        treeBody.material.opacity = treeVisibility * 0.34 * introEase;
    }

    if (canopyPoints) {
        canopyPoints.material.uniforms.uTime.value = t;
        canopyPoints.material.uniforms.uScatter.value = scatterProgress;
        canopyPoints.material.uniforms.uHeart.value = heartProgress;
        canopyPoints.material.uniforms.uIntro.value = introProgress;
    }

    if (garlandTube) {
        garlandTube.visible = treeVisibility > 0.01 && introProgress > 0.12;
        garlandTube.material.opacity = treeVisibility * (0.28 + 0.08 * Math.sin(t * 1.8)) * introEase;
    }

    if (garlandSubTube) {
        garlandSubTube.visible = treeVisibility > 0.01 && introProgress > 0.18;
        garlandSubTube.material.opacity = treeVisibility * (0.16 + 0.06 * Math.cos(t * 2.1)) * introEase;
    }

    if (garlandPoints) {
        garlandPoints.material.uniforms.uTime.value = t;
        garlandPoints.material.uniforms.uScatter.value = scatterProgress;
        garlandPoints.material.uniforms.uHeart.value = heartProgress;
        garlandPoints.material.uniforms.uIntro.value = introProgress;
    }

    if (heartOrbitRing) {
        const orbitAlpha = heartProgress * (1.0 - scatterProgress);
        heartOrbitRing.visible = orbitAlpha > 0.01;
        heartOrbitRing.material.opacity = orbitAlpha * (0.24 + 0.06 * Math.sin(t * 2.0));
    }

    if (baseGroup) {
        baseGroup.visible = treeVisibility > 0.01;
        const baseGate = THREE.MathUtils.smoothstep(introProgress, 0.0, 0.35);
        baseRingOuter.material.opacity = treeVisibility * (0.14 + 0.04 * Math.sin(t * 1.6)) * baseGate;
        baseRingInner.material.opacity = treeVisibility * (0.22 + 0.06 * Math.cos(t * 2.0)) * baseGate;
        const pulse = 1 + 0.03 * Math.sin(t * 1.5);
        baseRingOuter.scale.set(pulse, 1, pulse);
        baseGroup.traverse((child) => {
            if (child.isMesh && child !== baseRingOuter && child !== baseRingInner) {
                child.material.opacity = treeVisibility * baseGate;
            }
        });
    }

    if (starGroup) {
        const starGate = THREE.MathUtils.smoothstep(introProgress, 0.72, 0.98);
        const desiredStar = targetVis * starGate;
        const starScale = THREE.MathUtils.lerp(starGroup.scale.x, desiredStar, damp(7.0, dt));
        starGroup.scale.setScalar(Math.max(0.001, starScale));
        starGroup.visible = starScale > 0.02;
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

/* ---------- 6. 树顶粉钻星冠 ---------- */

export function updateStar() {
    if (!starGroup || !starGroup.visible) return;

    starGroup.lookAt(camera.position);

    const t = clock.elapsedTime;
    if (starMesh) {
        starMesh.material.emissiveIntensity = 0.88 + 0.25 * Math.sin(t * 1.8);
    }
    if (starHalo) {
        const s = 1 + 0.06 * Math.sin(t * 2.2);
        starHalo.scale.setScalar(s);
        starHalo.material.opacity = 0.35 + 0.15 * Math.sin(t * 2.2);
    }
}

function createStar() {
    const group = new THREE.Group();
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.15;
    const innerRadius = 0.50;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.26,
        bevelEnabled: true,
        bevelThickness: 0.11,
        bevelSize: 0.08,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: CONFIG.colors.pearlBlush,
        emissive: CONFIG.colors.softRose,
        emissiveIntensity: 0.88,
        metalness: 0.9,
        roughness: 0.14,
    });

    starMesh = new THREE.Mesh(geometry, material);
    group.add(starMesh);

    const haloGeo = new THREE.RingGeometry(1.38, 1.46, 56);
    const haloMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.blushPink,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    starHalo = new THREE.Mesh(haloGeo, haloMat);
    group.add(starHalo);

    group.position.set(0, CONFIG.particles.treeHeight / 2 + 1.05, 0);
    return group;
}

/* ---------- 7. 悬浮粉金星尘 ---------- */

export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.066, 0);
    const material = new THREE.MeshBasicMaterial({
        color: 0xffd9e6,
        transparent: true,
        opacity: 0.76,
    });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.36 + Math.random() * 0.80);
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
