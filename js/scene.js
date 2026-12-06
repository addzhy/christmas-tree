/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、星空背景、鼠标轨道控制。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE } from './config.js';
import { createSparkleTexture } from './utils.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
export let mainGroup;

export const clock = new THREE.Clock();

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.011);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 1.8, CONFIG.camera.z);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    setupEnvironment();
    setupLights();
    setupBackdropStars();
    setupControls();
    setupPostProcessing();

    window.addEventListener('resize', onResize);
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffe6f0, 0.48));

    // 树内柔粉核心光
    const innerLight = new THREE.PointLight(0xffb6d0, 2.3, 24);
    innerLight.position.set(0, 2, 0);
    mainGroup.add(innerLight);

    // 树底暖粉光晕
    const baseLight = new THREE.PointLight(0xffd6e6, 1.8, 14);
    baseLight.position.set(0, -CONFIG.particles.treeHeight / 2 + 1.2, 2);
    mainGroup.add(baseLight);

    // 玫瑰粉主聚光灯
    const spotPink = new THREE.SpotLight(0xffbfd4, 620);
    spotPink.position.set(28, 38, 36);
    spotPink.angle = 0.55;
    spotPink.penumbra = 0.65;
    scene.add(spotPink);

    // 丁香紫蓝轮廓背光
    const spotMoon = new THREE.SpotLight(0x9a8cff, 460);
    spotMoon.position.set(-32, 22, -30);
    spotMoon.angle = 0.6;
    spotMoon.penumbra = 0.7;
    scene.add(spotMoon);

    const fill = new THREE.DirectionalLight(0xfff0f5, 0.55);
    fill.position.set(0, 4, 48);
    scene.add(fill);
}

function setupBackdropStars() {
    const starCount = 460;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
        const r = 75 + Math.random() * 85;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
        color: 0xffe6f0,
        size: 0.6,
        map: createSparkleTexture(),
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const stars = new THREE.Points(geo, mat);
    stars.frustumCulled = false;
    scene.add(stars);
}

function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.target.set(0, 1.5, 0);

    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

function setupPostProcessing() {
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.46, // strength
        0.58, // radius
        0.68  // threshold
    );

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}
