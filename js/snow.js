/**
 * 微粒子雪。挂在 scene 而非 mainGroup 上，所以树旋转时雪不会跟着转。
 *
 * 位置全部在 GPU 里算（时间取模循环下落），CPU 每帧只更新一个 uniform ——
 * 1500 个点也不用每帧重写 BufferAttribute。大小差异拉得很开：
 * 绝大多数是 1px 级的细白尘，少数是虚焦的 bokeh，画面才有景深。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { scene, clock, renderer, onSceneResize } from './scene.js';

const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uSize;
    uniform float uPixelRatio;

    attribute float aSize;
    attribute float aSpeed;
    attribute float aPhase;

    varying float vAlpha;

    void main() {
        vec3 p = position;

        // 时间取模：落到 -30 以下就回到 +30，GPU 自己循环，无需回写数据
        p.y = mod(p.y - uTime * aSpeed + 30.0, 60.0) - 30.0;
        p.x += sin(uTime * 0.35 + aPhase) * 0.9;
        p.z += cos(uTime * 0.28 + aPhase * 1.4) * 0.5;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float twinkle = 0.55 + 0.45 * sin(uTime * 1.1 + aPhase * 7.0);
        // 越远越淡，避免远处的雪糊成一片白噪
        float depthFade = clamp(1.0 - (-mv.z - 20.0) / 90.0, 0.25, 1.0);
        vAlpha = (0.30 + 0.45 * twinkle) * depthFade;

        float size = aSize * uSize * uPixelRatio * (170.0 / max(1.0, -mv.z));
        gl_PointSize = clamp(size, 1.0, 13.0);
    }
`;

const fragmentShader = /* glsl */ `
    uniform float uOpacity;
    varying float vAlpha;

    void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = pow(smoothstep(0.5, 0.0, d), 2.2) * vAlpha * uOpacity;
        gl_FragColor = vec4(1.0, 0.98, 1.0, a);
    }
`;

let snow = null;
let material = null;

export function createSnow() {
    const count = CONFIG.particles.snowCount;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        positions[i * 3] = THREE.MathUtils.randFloatSpread(110);
        positions[i * 3 + 1] = THREE.MathUtils.randFloatSpread(60);
        positions[i * 3 + 2] = THREE.MathUtils.randFloatSpread(60);

        // 5% 是虚焦的大 bokeh，其余是细尘
        sizes[i] = Math.random() < 0.05 ? 2.2 + Math.random() * 1.4 : 0.35 + Math.random() * 0.8;
        speeds[i] = 0.35 + Math.random() * 0.85;
        phases[i] = Math.random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uSize: { value: CONFIG.particles.snowSize },
            uOpacity: { value: 1 },
            uPixelRatio: { value: renderer.getPixelRatio() },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    snow = new THREE.Points(geometry, material);
    snow.frustumCulled = false;
    scene.add(snow);

    onSceneResize((dpr) => {
        if (material) material.uniforms.uPixelRatio.value = dpr;
    });
}

export function updateSnow(bgReveal = 1) {
    if (!material) return;
    material.uniforms.uTime.value = clock.elapsedTime;
    material.uniforms.uOpacity.value = bgReveal;
}
