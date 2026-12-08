/**
 * Three.js 场景搭建：渲染器、响应式相机构图、灯光、环境贴图、
 * 极光夜空背景穹顶、多层闪烁星空、地面光晕、MSAA + Bloom 后期、鼠标/触控轨道控制。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE, detectDevice } from './config.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
export let mainGroup;

export const clock = new THREE.Clock();

let skyMaterial = null;
let starMaterial = null;
let bokehMaterial = null;
let floorGlowMaterial = null;
let bloomPass = null;
let resizeCallbacks = [];
const _blackBg = new THREE.Color(0x000000);
const _targetBg = new THREE.Color();
const _originDirTmp = new THREE.Vector3(0, 0.42, -1).normalize();

export function onSceneResize(cb) {
    resizeCallbacks.push(cb);
}

/**
 * 按当前视口宽高比与设备类型计算最佳相机距离与观察中心：
 * - 电脑端：树完整居中于标题与底部模式条之间；
 * - 手机竖屏 / 微信：同时满足垂直与水平视野，保证树身及环绕照片绝不裁切，
 *   且整体略微上移，避开底部操作栏。
 */
export function computeCameraFraming() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = Math.max(0.32, w / Math.max(1, h));
    const isPreview = document.body.classList.contains('preview-mode');
    const isMobile = CONFIG.device.isMobile;
    const isPortrait = aspect < 0.92;

    const fov = isMobile && isPortrait ? 45 : 42;
    const vFovRad = THREE.MathUtils.degToRad(fov);
    const tanHalfV = Math.tan(vFovRad / 2);
    const tanHalfH = tanHalfV * aspect;

    // 树体视觉包围：高约 27.6（底座 -13.0 到星冠 +14.6），含环绕拍立得半宽约 11.8
    const treeSpanH = 27.6;
    const treeHalfW = 11.8;

    let verticalFill;
    let horizontalFill;
    let targetY;
    let camY;

    if (isPreview) {
        verticalFill = isPortrait ? 0.66 : 0.74;
        horizontalFill = 0.86;
        targetY = isPortrait ? -0.4 : 0.8;
        camY = isPortrait ? 1.2 : 1.8;
    } else if (isMobile && isPortrait) {
        // 手机竖屏：上方标题 + 下方双层悬浮条，留足呼吸感
        verticalFill = 0.60;
        horizontalFill = 0.86;
        // targetY 略偏下，树在视觉上自然上浮到中间安全区
        targetY = -1.6;
        camY = 0.6;
    } else if (isMobile) {
        // 手机横屏
        verticalFill = 0.68;
        horizontalFill = 0.82;
        targetY = 0.2;
        camY = 1.4;
    } else {
        // 电脑端（含分屏窄窗与超宽屏）
        verticalFill = 0.71;
        horizontalFill = 0.80;
        targetY = 0.4;
        camY = 1.6;
    }

    const zForHeight = (treeSpanH / 2) / (tanHalfV * verticalFill);
    const zForWidth = treeHalfW / (tanHalfH * horizontalFill);
    const z = THREE.MathUtils.clamp(Math.max(zForHeight, zForWidth), 36, 98);

    return { fov, z, y: camY, targetY };
}

export function initScene() {
    const container = document.getElementById('canvas-container');
    const framing = computeCameraFraming();

    CONFIG.camera.z = framing.z;
    CONFIG.camera.y = framing.y;
    CONFIG.camera.targetY = framing.targetY;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.0045);

    camera = new THREE.PerspectiveCamera(
        framing.fov,
        window.innerWidth / Math.max(1, window.innerHeight),
        0.1,
        1000
    );
    camera.position.set(0, framing.y, framing.z);

    renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
    });
    const dpr = getEffectivePixelRatio();
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    setupEnvironment();
    setupLights();
    setupSkyBackdrop();
    setupBackdropStars();
    setupBokehOrbs();
    setupFloorGlow();
    setupControls(framing);
    setupPostProcessing(dpr);

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
    window.visualViewport?.addEventListener('resize', onResize);
}

function getEffectivePixelRatio() {
    const maxDpr = CONFIG.render.maxPixelRatio || CONFIG.render.pixelRatio || 2;
    return Math.min(Math.max(window.devicePixelRatio || 1, 1), maxDpr);
}

function setupEnvironment() {
    if (CONFIG.device.isWeChat) {
        // 微信内置浏览器跳过 HalfFloat PMREM 环境贴图，改用半球柔光补足金属/冰晶光泽
        scene.add(new THREE.HemisphereLight(CONFIG.colors.pearlBlush, CONFIG.colors.sky?.mid || 0x160922, 0.72));
        return;
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    const c = CONFIG.colors;
    scene.add(new THREE.AmbientLight(c.pearlBlush, 0.46));

    // 树内柔光核心
    const innerLight = new THREE.PointLight(c.blushPink, 2.35, 26);
    innerLight.position.set(0, 2, 0);
    mainGroup.add(innerLight);

    // 树底暖光晕
    const baseLight = new THREE.PointLight(c.pearlBlush, 1.85, 16);
    baseLight.position.set(0, -CONFIG.particles.treeHeight / 2 + 1.2, 2);
    mainGroup.add(baseLight);

    // 主聚光灯
    const spotMain = new THREE.SpotLight(c.blushPink, 640);
    spotMain.position.set(28, 38, 36);
    spotMain.angle = 0.55;
    spotMain.penumbra = 0.65;
    scene.add(spotMain);

    // 轮廓背光
    const spotRim = new THREE.SpotLight(c.sky?.nebulaB || 0x9a8cff, 460);
    spotRim.position.set(-32, 22, -30);
    spotRim.angle = 0.6;
    spotRim.penumbra = 0.7;
    scene.add(spotRim);

    const fill = new THREE.DirectionalLight(c.pearlBlush, 0.52);
    fill.position.set(0, 4, 48);
    scene.add(fill);
}

/**
 * 极光星云夜空穹顶：替代扁平纯色背景，
 * 带有天顶-中空-地平线柔美渐变、树后柔光气场与缓缓流动的极光云纱。
 */
function setupSkyBackdrop() {
    const sky = CONFIG.colors.sky || {
        zenith: 0x05020a,
        mid: 0x160922,
        horizon: 0x2d1132,
        nebulaA: 0xc24b85,
        nebulaB: 0x62369c,
    };

    const geo = new THREE.SphereGeometry(280, 40, 28);
    skyMaterial = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
            uTime: { value: 0 },
            uReveal: { value: 1 },
            uOriginDir: { value: new THREE.Vector3(0, 0.42, -1).normalize() },
            uZenith: { value: new THREE.Color(sky.zenith) },
            uMid: { value: new THREE.Color(sky.mid) },
            uHorizon: { value: new THREE.Color(sky.horizon) },
            uNebulaA: { value: new THREE.Color(sky.nebulaA) },
            uNebulaB: { value: new THREE.Color(sky.nebulaB) },
        },
        vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() {
                vDir = normalize(position);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uReveal;
            uniform vec3 uOriginDir;
            uniform vec3 uZenith;
            uniform vec3 uMid;
            uniform vec3 uHorizon;
            uniform vec3 uNebulaA;
            uniform vec3 uNebulaB;

            varying vec3 vDir;

            void main() {
                if (uReveal <= 0.001) {
                    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
                    return;
                }

                vec3 d = normalize(vDir);
                float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);

                // 深邃冬夜黑丝绒天幕渐变
                vec3 col = mix(uHorizon, uMid, smoothstep(0.10, 0.50, h));
                col = mix(col, uZenith, smoothstep(0.46, 0.90, h));

                // 流动极光帷幕（az 倍率严格使用整数，彻底消除 360° 穹顶接缝竖线）
                float az = atan(d.x, d.z);
                float waveA = sin(az * 2.0 + uTime * 0.12) * 0.13 + sin(az * 4.0 - uTime * 0.15) * 0.055;
                float waveB = cos(az * 2.0 - uTime * 0.11 + 1.4) * 0.14 + sin(az * 3.0 + uTime * 0.13) * 0.055;

                float bandA = exp(-pow((d.y - 0.34 - waveA) * 3.2, 2.0));
                float bandB = exp(-pow((d.y - 0.45 - waveB) * 3.0, 2.0));
                // 极光纵向丝缕褶皱光幕
                float curtainA = 0.58 + 0.42 * sin(az * 8.0 + sin(d.y * 5.0 + uTime * 0.24) * 1.6 + uTime * 0.28);
                float curtainB = 0.58 + 0.42 * cos(az * 7.0 - sin(d.y * 4.5 - uTime * 0.20) * 1.5 - uTime * 0.24);
                float shimmerA = 0.78 + 0.22 * sin(az * 14.0 - uTime * 0.42 + d.y * 3.0);

                float mask = smoothstep(0.04, 0.22, d.y) * (1.0 - smoothstep(0.68, 0.93, d.y));
                col += uNebulaA * bandA * curtainA * shimmerA * mask * 0.30;
                col += uNebulaB * bandB * curtainB * mask * 0.24;

                // 远景微光暗夜轮廓
                float ridge = 0.012
                    + 0.030 * pow(max(0.0, sin(az * 3.0 + 0.6)), 2.0)
                    + 0.016 * pow(max(0.0, sin(az * 6.0 - 1.2)), 2.0);
                float mountainMask = 1.0 - smoothstep(ridge - 0.036, ridge + 0.036, d.y);
                col = mix(col, uZenith, mountainMask * 0.26 * smoothstep(-0.18, 0.04, d.y));

                // 地平线微光
                float horizonGlow = exp(-pow((d.y - 0.01) * 4.5, 2.0));
                col += uNebulaA * horizonGlow * 0.09;

                // 从雪花落位方向往四周与后方快速铺开背景
                float ang = acos(clamp(dot(d, normalize(uOriginDir)), -1.0, 1.0)) / 3.14159265;
                float front = uReveal * 1.18;
                float revealMask = (1.0 - smoothstep(front - 0.18, front + 0.02, ang)) * smoothstep(0.0, 0.015, uReveal);
                float waveEdge = exp(-pow((ang - front + 0.08) * 14.0, 2.0))
                    * smoothstep(0.01, 0.10, uReveal) * (1.0 - smoothstep(0.82, 1.0, uReveal));

                col = col * revealMask + (uNebulaA * 0.55 + uNebulaB * 0.45) * waveEdge * 0.42;
                gl_FragColor = vec4(col, 1.0);
            }
        `,
    });

    const dome = new THREE.Mesh(geo, skyMaterial);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    scene.add(dome);
}

/**
 * 多层闪烁星空：GPU 着色器驱动，带微弱色温变化与自然呼吸闪烁。
 */
function setupBackdropStars() {
    const starCount = CONFIG.particles.starCount || 720;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);

    const cPearl = new THREE.Color(CONFIG.colors.pearlBlush);
    const cTint = new THREE.Color(CONFIG.colors.blushPink);
    const cCool = new THREE.Color(0xdbe8ff);
    const tmp = new THREE.Color();

    for (let i = 0; i < starCount; i++) {
        const r = 88 + Math.random() * 145;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);

        const roll = Math.random();
        if (roll < 0.55) tmp.copy(cPearl);
        else if (roll < 0.82) tmp.copy(cTint);
        else tmp.copy(cCool);

        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;

        // 8% 亮星，其余为细密远星
        sizes[i] = Math.random() < 0.08 ? 2.0 + Math.random() * 1.5 : 0.65 + Math.random() * 1.05;
        phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    starMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uReveal: { value: 1 },
            uOriginDir: { value: new THREE.Vector3(0, 0.42, -1).normalize() },
            uPixelRatio: { value: renderer.getPixelRatio() },
        },
        vertexShader: /* glsl */ `
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aPhase;

            uniform float uTime;
            uniform float uReveal;
            uniform vec3 uOriginDir;
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mv;

                vec3 dir = normalize(position);
                float ang = acos(clamp(dot(dir, normalize(uOriginDir)), -1.0, 1.0)) / 3.14159265;
                float front = uReveal * 1.18;
                float revealMask = (1.0 - smoothstep(front - 0.18, front + 0.02, ang)) * smoothstep(0.0, 0.015, uReveal);

                float twinkle = 0.52 + 0.48 * sin(uTime * (0.9 + fract(aPhase) * 1.8) + aPhase * 6.28);
                vColor = aColor;
                vAlpha = twinkle * 0.72 * revealMask;

                float dist = max(-mv.z, 1.0);
                gl_PointSize = clamp(aSize * uPixelRatio * (190.0 / dist), 1.0, 7.5);
            }
        `,
        fragmentShader: /* glsl */ `
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vec2 uv = gl_PointCoord - 0.5;
                float d = length(uv);
                if (d > 0.5) discard;
                float core = exp(-d * d * 26.0);
                float glow = pow(smoothstep(0.5, 0.0, d), 2.4) * 0.45;
                float a = clamp(core + glow, 0.0, 1.0) * vAlpha;
                gl_FragColor = vec4(vColor, a);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
    });

    const stars = new THREE.Points(geo, starMaterial);
    stars.frustumCulled = false;
    scene.add(stars);
}

/**
 * 远景梦幻散景光斑（Floating Bokeh Orbs）：模拟大光圈镜头下的柔焦圣诞灯火背景。
 */
function setupBokehOrbs() {
    const count = CONFIG.device.isMobile ? 42 : 68;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const cA = new THREE.Color(CONFIG.colors.blushPink);
    const cB = new THREE.Color(CONFIG.colors.sky?.nebulaA || CONFIG.colors.softRose);
    const cC = new THREE.Color(0xffe8c2);
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
        const r = 48 + Math.random() * 68;
        const theta = Math.random() * Math.PI * 2;
        const y = (Math.random() - 0.42) * 58;
        positions[i * 3] = Math.cos(theta) * r;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = Math.sin(theta) * r;

        const roll = Math.random();
        if (roll < 0.45) tmp.copy(cA);
        else if (roll < 0.78) tmp.copy(cB);
        else tmp.copy(cC);

        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;

        sizes[i] = 10.0 + Math.random() * 18.0;
        phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    bokehMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uReveal: { value: 1 },
            uOriginDir: { value: new THREE.Vector3(0, 0.42, -1).normalize() },
            uPixelRatio: { value: renderer.getPixelRatio() },
        },
        vertexShader: /* glsl */ `
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aPhase;

            uniform float uTime;
            uniform float uReveal;
            uniform vec3 uOriginDir;
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vec3 p = position;
                p.y += sin(uTime * 0.28 + aPhase) * 2.2;
                p.x += cos(uTime * 0.22 + aPhase * 1.3) * 1.4;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * mv;

                vec3 dir = normalize(p);
                float ang = acos(clamp(dot(dir, normalize(uOriginDir)), -1.0, 1.0)) / 3.14159265;
                float front = uReveal * 1.18;
                float revealMask = (1.0 - smoothstep(front - 0.18, front + 0.02, ang)) * smoothstep(0.0, 0.015, uReveal);

                float breathe = 0.55 + 0.45 * sin(uTime * 0.7 + aPhase * 3.0);
                vColor = aColor;
                vAlpha = breathe * 0.14 * revealMask;

                float dist = max(-mv.z, 1.0);
                gl_PointSize = clamp(aSize * uPixelRatio * (180.0 / dist), 6.0, 96.0);
            }
        `,
        fragmentShader: /* glsl */ `
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                if (d > 1.0) discard;
                // 真实大光圈散景光斑：柔焦中心 + 微微发亮的边缘环
                float disc = smoothstep(1.0, 0.18, d);
                float rim = exp(-pow((d - 0.78) * 6.0, 2.0)) * 0.42;
                gl_FragColor = vec4(vColor, (disc * 0.65 + rim) * vAlpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
    });

    const bokeh = new THREE.Points(geo, bokehMaterial);
    bokeh.frustumCulled = false;
    scene.add(bokeh);
}

/**
 * 树底柔和地面光晕，让圣诞树稳稳浮于星光舞台之上，不再悬在纯黑虚空中。
 */
function setupFloorGlow() {
    const floorColor = CONFIG.colors.sky?.floorGlow || CONFIG.colors.softRose;
    const geo = new THREE.PlaneGeometry(46, 46);
    geo.rotateX(-Math.PI / 2);

    floorGlowMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uReveal: { value: 1 },
            uColor: { value: new THREE.Color(floorColor) },
        },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uReveal;
            uniform vec3 uColor;
            varying vec2 vUv;

            void main() {
                float d = length(vUv - 0.5) * 2.0;
                if (d > 1.0) discard;
                float pulse = 0.92 + 0.08 * sin(uTime * 1.4);
                float glow = pow(1.0 - d, 2.8) * 0.22 * pulse;
                float ring = exp(-pow((d - 0.48) * 9.0, 2.0)) * 0.06 * pulse;
                gl_FragColor = vec4(uColor, (glow + ring) * uReveal);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    const floorMesh = new THREE.Mesh(geo, floorGlowMaterial);
    floorMesh.position.set(0, -CONFIG.particles.treeHeight / 2 - 0.65, 0);
    floorMesh.frustumCulled = false;
    scene.add(floorMesh);
}

export function updateBackdrop(bgReveal = 1, originWorld = null) {
    const t = clock.elapsedTime;
    const r = THREE.MathUtils.clamp(bgReveal, 0, 1);

    if (originWorld) {
        _originDirTmp.copy(originWorld).sub(camera.position);
        if (_originDirTmp.lengthSq() < 0.0001) _originDirTmp.set(0, 0.42, -1);
        _originDirTmp.normalize();
    } else {
        _originDirTmp.set(0, 0.42, -1).normalize();
    }

    if (scene.background) {
        _targetBg.setHex(CONFIG.colors.bg);
        scene.background.copy(_blackBg).lerp(_targetBg, r);
    }
    if (scene.fog) {
        _targetBg.setHex(CONFIG.colors.fog);
        scene.fog.color.copy(_blackBg).lerp(_targetBg, r);
    }

    if (skyMaterial) {
        skyMaterial.uniforms.uTime.value = t;
        skyMaterial.uniforms.uReveal.value = r;
        skyMaterial.uniforms.uOriginDir.value.copy(_originDirTmp);
    }
    if (starMaterial) {
        starMaterial.uniforms.uTime.value = t;
        starMaterial.uniforms.uReveal.value = r;
        starMaterial.uniforms.uOriginDir.value.copy(_originDirTmp);
    }
    if (bokehMaterial) {
        bokehMaterial.uniforms.uTime.value = t;
        bokehMaterial.uniforms.uReveal.value = r;
        bokehMaterial.uniforms.uOriginDir.value.copy(_originDirTmp);
    }
    if (floorGlowMaterial) {
        floorGlowMaterial.uniforms.uTime.value = t;
        floorGlowMaterial.uniforms.uReveal.value = r;
    }
}

/** 按当前形态动态平滑调节泛光强度：看照片与爱心环绕时自动压低泛光，避免照片高光过曝。 */
export function updateBloomForMode(dt, mode) {
    if (!bloomPass) return;
    const treeStrength = CONFIG.device.isWeChat
        ? 0.34
        : (CONFIG.device.isMobile ? 0.36 : 0.44);
    const target = mode === 'FOCUS' ? 0.14 : mode === 'HEART' ? 0.28 : treeStrength;
    const k = 1 - Math.exp(-5.0 * dt);
    bloomPass.strength = THREE.MathUtils.lerp(bloomPass.strength, target, k);
}

function setupControls(framing) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.target.set(0, framing.targetY, 0);

    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

function setupPostProcessing(dpr) {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // 微信内置浏览器彻底绕开 HalfFloatType 离屏缓冲与 UnrealBloomPass，
    // 直接走原生抗锯齿帧缓冲渲染，彻底消除 macOS 微信特定视角下的黑框/白块闪烁
    if (CONFIG.device.isWeChat) {
        bloomPass = null;
        composer = {
            render: () => renderer.render(scene, camera),
            setPixelRatio: () => {},
            setSize: () => {},
        };
        return;
    }

    // WebGL2 开启 4x MSAA + HalfFloat 渲染目标；微信内置浏览器关闭 MSAA Resolve 以防 HalfFloat 脏块过曝
    const renderTarget = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(w * dpr)),
        Math.max(1, Math.floor(h * dpr)),
        {
            type: THREE.HalfFloatType,
            samples: renderer.capabilities.isWebGL2 && !CONFIG.device.isWeChat ? 4 : 0,
        }
    );

    bloomPass = new UnrealBloomPass(
        new THREE.Vector2(w, h),
        CONFIG.device.isWeChat ? 0.34 : (CONFIG.device.isMobile ? 0.36 : 0.44),
        CONFIG.device.isMobile || CONFIG.device.isWeChat ? 0.52 : 0.64,
        CONFIG.device.isMobile || CONFIG.device.isWeChat ? 0.78 : 0.72
    );

    // 拦截任意角度下可能产生的 NaN / Inf / 极端高光尖峰，彻底杜绝微信等 WebGL 驱动中 Bloom 整块爆白
    const sanitizePass = new ShaderPass({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D tDiffuse;
            varying vec2 vUv;
            void main() {
                vec4 texel = texture2D(tDiffuse, vUv);
                vec3 c = texel.rgb;
                c.r = (c.r >= 0.0 && c.r <= 10.0) ? c.r : 0.0;
                c.g = (c.g >= 0.0 && c.g <= 10.0) ? c.g : 0.0;
                c.b = (c.b >= 0.0 && c.b <= 10.0) ? c.b : 0.0;
                gl_FragColor = vec4(c, (texel.a >= 0.0 && texel.a <= 1.0) ? texel.a : 1.0);
            }
        `,
    });

    composer = new EffectComposer(renderer, renderTarget);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(sanitizePass);
    composer.addPass(bloomPass);
}

function onResize() {
    detectDevice();

    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const dpr = getEffectivePixelRatio();
    const framing = computeCameraFraming();

    CONFIG.camera.z = framing.z;
    CONFIG.camera.y = framing.y;
    CONFIG.camera.targetY = framing.targetY;
    CONFIG.render.pixelRatio = dpr;

    camera.fov = framing.fov;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    if (!STATE.userControllingCamera) {
        // 保持当前水平旋转角度，仅同步适配后的观察距离与高度
        const dir = camera.position.clone().sub(controls.target);
        if (dir.lengthSq() < 0.001) dir.set(0, 0, 1);
        dir.normalize();
        controls.target.set(0, framing.targetY, 0);
        camera.position.copy(controls.target).addScaledVector(dir, framing.z);
        camera.position.y = framing.y;
    }

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);

    if (starMaterial) starMaterial.uniforms.uPixelRatio.value = dpr;
    if (bokehMaterial) bokehMaterial.uniforms.uPixelRatio.value = dpr;
    for (const cb of resizeCallbacks) cb(dpr);

    controls.update();
}
