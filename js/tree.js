/**
 * 树身与爱心形态：
 * 1. 细腻饱满的淡粉色繁星树冠（GPU 着色器 Points，支持 树形 ↔ 散开 ↔ 爱心 三态）
 * 2. 螺旋流光丝带（发光细管 + 流动光珠，比心时同步散开再聚成爱心）
 * 3. 精选装饰物（InstancedMesh：玫瑰粉金球、珍珠粉水晶、浆果红点缀、粉白拐杖糖）
 * 4. 柔和暗梅粉内芯、底座同心光环与礼盒、树顶宝石星冠、悬浮粉金星尘
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture, createSparkleTexture, damp } from './utils.js';
import {
    createGarlandCurve,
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
let garlandPoints = null;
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
    createOrnaments();
    createTreeBody();
    createBaseAccent();

    starGroup = createStar();
    mainGroup.add(starGroup);
}

/* ---------- 1. 细腻饱满的淡粉色繁星树冠（GPU 驱动） ---------- */

function createCanopyParticles(sparkleTex) {
    const count = CONFIG.particles.canopyCount;
    if (!count) return;

    const positions = new Float32Array(count * 3);
    const scatterPositions = new Float32Array(count * 3);
    const heartPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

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

        // 淡粉色分层配色：外沿偏珍珠粉白与柔嫩淡粉，内层偏浅玫瑰与深莓粉提升立体感
        const roll = Math.random();
        if (p.isRim) {
            if (roll < 0.44) tmpColor.copy(cPearl);
            else if (roll < 0.84) tmpColor.copy(cBlush);
            else tmpColor.copy(cRose);
        } else {
            if (roll < 0.36) tmpColor.copy(cDeep);
            else if (roll < 0.76) tmpColor.copy(cRose);
            else tmpColor.copy(cBlush);
        }

        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;

        // 更细腻的颗粒尺度，高密度下丝滑饱满不结块
        sizes[i] = p.isRim
            ? 0.36 + Math.random() * 0.44
            : 0.24 + Math.random() * 0.36;
        phases[i] = Math.random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPositions, 3));
    geometry.setAttribute('aHeartPos', new THREE.BufferAttribute(heartPositions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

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

                // 开场动画：自下而上螺旋点亮波前
                float waveY = mix(-14.5, 15.5, uIntro);
                float reveal = smoothstep(waveY + 1.8, waveY - 3.0, position.y);
                float flash = exp(-pow((position.y - waveY) * 0.55, 2.0)) * (1.0 - smoothstep(0.85, 1.0, uIntro));

                // 未点亮前略微向外散开并缩为 0
                pos += normalize(vec3(pos.x, 0.2, pos.z) + 0.001) * (1.0 - reveal) * 2.5;

                // 轻微呼吸起伏
                float breath = sin(uTime * 1.45 + aPhase) * 0.065 * (1.0 - uScatter);
                pos.y += breath;

                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;

                float twinkle = 0.68 + 0.32 * sin(uTime * 2.5 + aPhase * 3.1);
                float dist = max(-mvPosition.z, 1.0);
                float introScale = reveal * (1.0 + flash * 0.9);
                gl_PointSize = aSize * twinkle * introScale * uPixelRatio * (245.0 / dist);

                vColor = mix(aColor, vec3(1.0, 0.95, 0.98), flash * 0.65);
                vAlpha = (0.58 + 0.42 * twinkle) * mix(1.0, 0.72, uScatter) * reveal;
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

/* ---------- 2. 淡粉螺旋流光丝带 ---------- */

function createSpiralGarland(sparkleTex) {
    const curve = createGarlandCurve(4.6, 180);

    const tubeGeo = new THREE.TubeGeometry(curve, 180, 0.068, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.blushPink,
        transparent: true,
        opacity: 0.36,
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
        const pt = curve.getPointAt(u);
        const jitter = 0.14;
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
        heartPositions[i * 3 + 2] = hp.z * 0.5;

        progress[i] = u;
        sizes[i] = 0.48 + Math.random() * 0.48;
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
                float wave = 0.5 + 0.5 * sin(aProgress * 18.0 - uTime * 2.8);
                vPulse = (0.58 + 0.42 * wave) * reveal;
                vProgress = aProgress;

                float dist = max(-mvPosition.z, 1.0);
                gl_PointSize = aSize * (0.85 + 0.45 * wave) * reveal * uPixelRatio * (250.0 / dist);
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
                vec3 col = mix(uColorA, uColorB, 0.35 + 0.35 * sin(vProgress * 12.0));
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

/* ---------- 3. 淡粉色精选装饰物（InstancedMesh） ---------- */

function createOrnaments() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.34, 24, 24),
        crystal: new THREE.OctahedronGeometry(0.38, 0),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.07, 8, false),
    };

    const mat = {
        roseGold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.roseGold,
            metalness: 0.9,
            roughness: 0.18,
            envMapIntensity: 1.4,
            emissive: 0x3b1222,
            emissiveIntensity: 0.25,
        }),
        pearl: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.pearlBlush,
            metalness: 0.12,
            roughness: 0.16,
            clearcoat: 0.9,
            emissive: 0x2b151e,
            emissiveIntensity: 0.18,
        }),
        softRose: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.softRose,
            metalness: 0.25,
            roughness: 0.22,
            clearcoat: 0.85,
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
            holder.scale.setScalar(0.35 + Math.random() * 0.38);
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

    const ringGeoOuter = new THREE.RingGeometry(4.2, 8.6, 64);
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

    const ringGeoInner = new THREE.RingGeometry(1.6, 3.8, 64);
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

    const scatterRate = mode === 'HEART' && heartBursting ? 4.8 : 3.0;
    scatterProgress = THREE.MathUtils.lerp(scatterProgress, targetScatter, damp(scatterRate, dt));
    if (Math.abs(scatterProgress - targetScatter) < 0.003) scatterProgress = targetScatter;

    heartProgress = THREE.MathUtils.lerp(heartProgress, targetHeart, damp(2.8, dt));
    if (Math.abs(heartProgress - targetHeart) < 0.003) heartProgress = targetHeart;

    const t = clock.elapsedTime;
    const introEase = THREE.MathUtils.smoothstep(introProgress, 0.15, 0.95);

    if (treeBody) {
        treeBody.visible = treeVisibility > 0.004;
        treeBody.material.opacity = treeVisibility * 0.36 * introEase;
    }

    if (canopyPoints) {
        canopyPoints.material.uniforms.uTime.value = t;
        canopyPoints.material.uniforms.uScatter.value = scatterProgress;
        canopyPoints.material.uniforms.uHeart.value = heartProgress;
        canopyPoints.material.uniforms.uIntro.value = introProgress;
    }

    if (garlandTube) {
        garlandTube.visible = treeVisibility > 0.01 && introProgress > 0.12;
        garlandTube.material.opacity = treeVisibility * (0.30 + 0.08 * Math.sin(t * 1.8)) * introEase;
    }

    if (garlandPoints) {
        garlandPoints.material.uniforms.uTime.value = t;
        garlandPoints.material.uniforms.uScatter.value = scatterProgress;
        garlandPoints.material.uniforms.uHeart.value = heartProgress;
        garlandPoints.material.uniforms.uIntro.value = introProgress;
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
        // 开场波前到达树顶时点亮星冠；树形之外缩小隐去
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
        starMesh.material.emissiveIntensity = 0.85 + 0.25 * Math.sin(t * 1.8);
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

    const haloGeo = new THREE.RingGeometry(1.38, 1.46, 48);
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

    const geometry = new THREE.TetrahedronGeometry(0.072, 0);
    const material = new THREE.MeshBasicMaterial({
        color: 0xffd9e6,
        transparent: true,
        opacity: 0.76,
    });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.4 + Math.random() * 0.85);
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
