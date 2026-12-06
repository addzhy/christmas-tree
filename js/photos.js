/**
 * 照片：加载、做成玫瑰粉金双层画框拍立得、沿树身螺旋或挂在爱心轮廓上。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';
import { evalHeartContourPoint, treeOuterRadius } from './treeShape.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

const FRAME_GEO = new THREE.BoxGeometry(1.42, 1.42, 0.055);
const FRAME_MAT = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.roseGold,
    metalness: 0.88,
    roughness: 0.2,
    emissive: 0x32101c,
    emissiveIntensity: 0.2,
});

const MAT_GEO = new THREE.BoxGeometry(1.28, 1.28, 0.02);
const MAT_BOARD = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.pearlBlush,
    metalness: 0.05,
    roughness: 0.7,
});

let layoutQueued = false;

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
}

export function photoCount() {
    return photoMeshGroup.children.length;
}

export async function loadInitialPhotos() {
    if (Array.isArray(CONFIG.preload.giftPhotos) && CONFIG.preload.giftPhotos.length) {
        await Promise.all(CONFIG.preload.giftPhotos.map((url) => loadPhoto(url)));
    } else {
        const local = await readManifest();
        if (local.length) {
            await Promise.all(local.map((name) => loadPhoto(`./images/${name}`)));
        } else {
            await Promise.all(CONFIG.preload.fallbackImages.map((url) => loadPhoto(url)));
        }
    }

    if (photoCount() === 0) {
        console.info('[tree] 未加载到任何照片，已挂上占位图。把照片放进 ./images/ 并列进 manifest.json 即可替换。');
        for (let i = 0; i < CONFIG.photos.placeholderCount; i++) {
            addPhotoToScene(createPlaceholderTexture(i));
        }
    }
}

async function readManifest() {
    try {
        const res = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!res.ok) return [];
        const list = await res.json();
        return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
    } catch {
        return [];
    }
}

function loadPhoto(url) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture);
                resolve(true);
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    let width = 1.2;
    let height = 1.2;
    if (texture.image) {
        const aspect = texture.image.width / texture.image.height;
        if (aspect > 1) height = width / aspect;
        else width = height * aspect;
    }

    const frame = new THREE.Mesh(FRAME_GEO, FRAME_MAT);
    frame.scale.set(width / 1.2, height / 1.2, 1);

    const matBoard = new THREE.Mesh(MAT_GEO, MAT_BOARD);
    matBoard.scale.set(width / 1.2, height / 1.2, 1);
    matBoard.position.z = 0.025;

    const photo = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
    );
    photo.position.z = 0.042;

    const group = new THREE.Group();
    group.add(frame, matBoard, photo);
    group.scale.setScalar(0.95);

    photoMeshGroup.add(group);
    particleSystem.push(new Particle(group, 'PHOTO'));

    queueLayout();
    return true;
}

function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;

    const fullH = CONFIG.particles.treeHeight;
    const h = fullH * 0.86;
    const stepY = h / photos.length;

    photos.forEach((p, i) => {
        // 1. 树形螺旋位置
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;
        const r = treeOuterRadius(normalizedH) + 2.3;
        const angle = normalizedH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;
        p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

        // 2. 爱心挂载位置：均匀分布于爱心外轮廓并前后错落，不遮挡心形中心
        const u = ((i + 0.5) / photos.length) * Math.PI * 2;
        const expand = photos.length > 10 ? (i % 2 === 0 ? 1.08 : 0.72) : 1.06;
        const zOffset = (i % 2 === 0 ? 1 : -1) * (1.8 + (i % 3) * 0.55);
        const hp = evalHeartContourPoint(u, expand, zOffset);
        p.posHeart.set(hp.x, hp.y, hp.z);
    });
}

export function handleImageUpload(event) {
    const files = Array.from(event.target.files || []).filter((f) => f.type.startsWith('image/'));
    event.target.value = '';

    if (!files.length) return;

    const room = CONFIG.photos.maxCount - photoCount();
    if (room <= 0) {
        console.warn(`[tree] 已达到 ${CONFIG.photos.maxCount} 张上限，忽略本次选择`);
        return;
    }
    if (files.length > room) {
        console.warn(`[tree] 选中 ${files.length} 张，只加载前 ${room} 张（上限 ${CONFIG.photos.maxCount}）`);
    }

    files.slice(0, room).forEach((file) => {
        const url = URL.createObjectURL(file);
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture);
                URL.revokeObjectURL(url);
            },
            undefined,
            () => {
                console.warn(`[tree] 无法读取 ${file.name}`);
                URL.revokeObjectURL(url);
            }
        );
    });
}
