/**
 * 照片：加载、做成玫瑰粉金双层画框拍立得、沿树身螺旋或在爱心周围形成电影胶片环绕轨道。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';
import { evalHeartOrbitPoint, treeOuterRadius } from './treeShape.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

const FRAME_GEO = new THREE.BoxGeometry(1.42, 1.42, 0.055);
const FRAME_MAT = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.roseGold,
    metalness: 0.78,
    roughness: 0.30,
    emissive: 0x260c15,
    emissiveIntensity: 0.10,
});

const MAT_GEO = new THREE.BoxGeometry(1.28, 1.28, 0.02);
const MAT_BOARD = new THREE.MeshStandardMaterial({
    color: 0xd0bec7,
    metalness: 0.04,
    roughness: 0.88,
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
        // 适度压低纯白峰值并关闭过曝泛光干扰，保留照片原本的细腻肤色与清晰细节
        new THREE.MeshBasicMaterial({
            map: texture,
            color: 0xbababa,
            side: THREE.DoubleSide,
        })
    );
    photo.position.z = 0.042;

    const group = new THREE.Group();
    group.add(frame, matBoard, photo);
    group.scale.setScalar(0.95);
    group.userData.isPhotoCard = true;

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
        p.photoIndex = i;
        p.photoTotal = photos.length;

        // 1. 树形螺旋位置
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;
        const r = treeOuterRadius(normalizedH) + 2.3;
        const angle = normalizedH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;
        p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

        // 2. 爱心电影胶片环绕初始位置（运行中由 particle.js 实时驱动丝滑公转）
        const orbitAngle = (i / photos.length) * Math.PI * 2;
        const hp = evalHeartOrbitPoint(orbitAngle);
        p.posHeart.set(hp.x, hp.y, hp.z);
    });
}

/** 清空当前场景照片并按新顺序加载（用于自助下单页实时预览）。 */
export async function replacePhotosFromUrls(urls) {
    // 清理旧照片网格与粒子记录
    for (let i = particleSystem.length - 1; i >= 0; i--) {
        if (particleSystem[i].type === 'PHOTO') {
            const group = particleSystem[i].mesh;
            photoMeshGroup.remove(group);
            group.traverse((child) => {
                if (child.isMesh && child.material?.map) {
                    child.material.map.dispose();
                    child.material.dispose();
                    child.geometry?.dispose();
                }
            });
            particleSystem.splice(i, 1);
        }
    }

    if (Array.isArray(urls) && urls.length) {
        await Promise.all(urls.slice(0, CONFIG.photos.maxCount).map((u) => loadPhoto(u)));
    } else {
        await Promise.all(CONFIG.preload.fallbackImages.map((url) => loadPhoto(url)));
    }
    updatePhotoLayout();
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
