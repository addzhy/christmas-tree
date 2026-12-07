/**
 * 单个粒子的行为：在「树形」「散开」「聚焦」「爱心（含照片电影胶片环绕）」目标位置之间插值。
 */
import * as THREE from 'three';
import { camera, mainGroup, clock } from './scene.js';
import { damp } from './utils.js';
import { HEART_Y_OFFSET, sampleHeartPoint, sampleTreePoint } from './treeShape.js';

const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpForward = new THREE.Vector3();
const _tmpWorldPos = new THREE.Vector3();
const _tmpCamDir = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

export const particleSystem = [];

/** 所有 InstancedMesh，每帧统一置一次 needsUpdate。 */
export const instancedMeshes = [];

export function registerInstancedMesh(mesh) {
    instancedMeshes.push(mesh);
    return mesh;
}

export class Particle {
    constructor(mesh, type, isDust = false, instanced = null) {
        this.mesh = mesh;
        this.type = type;
        this.isDust = isDust;
        this.instanced = instanced;

        this.posTree = new THREE.Vector3();
        this.posScatter = new THREE.Vector3();
        this.posHeart = new THREE.Vector3();
        this.baseScale = mesh.scale.x;

        this.photoIndex = 0;
        this.photoTotal = 1;
        this.treeYaw = 0;
        this.treeTiltX = 0;
        this.swayPhase = Math.random() * Math.PI * 2;
        if (instanced) mesh.rotation.order = 'YXZ';

        const speedMult = type === 'PHOTO' ? 0.3 : 2.0;
        this.spinSpeed = new THREE.Vector3(
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult
        );

        this.calculatePositions();
    }

    calculatePositions() {
        this.randomizeScatterPosition(this.isDust ? 12 : 8, this.isDust ? 20 : 12);

        if (this.type === 'PHOTO') {
            this.posTree.set(0, 0, 0);
            this.posHeart.set(0, 0, 0);
            return;
        }

        if (this.isDust) {
            this.posTree.set(0, 0, 0);
            const h = sampleHeartPoint(Math.floor(Math.random() * 10000));
            this.posHeart.set(h.x * 1.15, h.y, h.z * 1.3);
            return;
        }

        const point = sampleTreePoint(this.type);
        this.posTree.set(point.x, point.y, point.z);
        this.treeYaw = point.yaw;
        this.treeTiltX = point.tiltX;

        const heartPt = sampleHeartPoint(Math.floor(Math.random() * 10000));
        this.posHeart.set(heartPt.x, heartPt.y, heartPt.z);

        this.baseScale *= point.size;
        this.mesh.scale.setScalar(this.baseScale);
        this.mesh.rotation.set(this.treeTiltX, this.treeYaw, 0);
    }

    randomizeScatterPosition(minR, spread) {
        const r = minR + Math.random() * spread;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        this.posScatter.set(
            r * Math.sin(phi) * Math.cos(theta),
            r * Math.sin(phi) * Math.sin(theta),
            r * Math.cos(phi)
        );
    }

    /** 计算爱心模式下电影胶片环绕轨道上的动态位置。 */
    computeFilmstripTarget(out) {
        const total = Math.max(1, this.photoTotal);
        const t = clock.elapsedTime;
        // 稳定优雅的影片公转速度，让每张照片依次划过爱心正前方
        const orbitSpeed = 0.34;
        const angle = (this.photoIndex / total) * Math.PI * 2 + t * orbitSpeed;

        // 照片较多时自动分轻微双层高度，保证像电影胶片带一样错落不遮挡
        const multiLayer = total > 10;
        const ringPad = multiLayer ? (this.photoIndex % 2 === 0 ? 0.6 : -0.6) : 0;
        const radiusX = 14.2 + ringPad;
        const radiusZ = 12.2 + ringPad;

        const rx = Math.cos(angle) * radiusX;
        const rz = Math.sin(angle) * radiusZ;
        // 轻微倾角 + 柔和波浪起伏，营造沉浸式 3D 环绕影片氛围
        const layerY = multiLayer ? (this.photoIndex % 2 === 0 ? 1.05 : -1.05) : 0;
        const waveY = Math.sin(angle * 2.0) * 0.72;
        const tiltY = rz * 0.13;

        out.set(rx, HEART_Y_OFFSET + layerY + waveY + tiltY, rz);
        return out;
    }

    update(dt, mode, focusTargetMesh, heartBursting = false, introProgress = 1) {
        const isFocused = mode === 'FOCUS' && this.mesh === focusTargetMesh;

        let target;
        if (isFocused) {
            // 始终飞到当前相机正前方合适距离，适配手机端和电脑端不同视距
            camera.getWorldDirection(_tmpForward);
            _invMatrix.copy(mainGroup.matrixWorld).invert();
            target = _tmpTarget
                .copy(camera.position)
                .addScaledVector(_tmpForward, 15.5)
                .applyMatrix4(_invMatrix);
        } else if (mode === 'SCATTER' || mode === 'FOCUS' || (mode === 'HEART' && heartBursting)) {
            target = this.posScatter;
        } else if (mode === 'HEART') {
            target = this.type === 'PHOTO'
                ? this.computeFilmstripTarget(_tmpTarget)
                : this.posHeart;
        } else {
            target = this.posTree;
        }

        const speed = isFocused
            ? 5.0
            : (mode === 'HEART' && heartBursting)
                ? 4.4
                : (mode === 'HEART' && this.type === 'PHOTO')
                    ? 3.2
                    : 2.3;
        this.mesh.position.lerp(target, damp(speed, dt));

        if (mode === 'SCATTER' || (mode === 'HEART' && heartBursting)) {
            this.mesh.rotation.x += this.spinSpeed.x * dt;
            this.mesh.rotation.y += this.spinSpeed.y * dt;
            this.mesh.rotation.z += this.spinSpeed.z * dt;
        } else if (mode === 'HEART') {
            if (this.type === 'PHOTO') {
                // 每张环绕照片始终清晰面向观众，避免背面穿帮
                this.mesh.lookAt(camera.position);
            } else {
                const k = damp(3.0, dt);
                const sway = Math.sin(clock.elapsedTime * 0.7 + this.swayPhase) * 0.05;
                this.mesh.rotation.y += sway * dt;
                this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, 0, k);
                this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, 0, k);
            }
        } else if (mode === 'TREE') {
            if (this.type === 'PHOTO') {
                this.mesh.lookAt(0, this.mesh.position.y, 0);
                this.mesh.rotateY(Math.PI);
            } else {
                const k = damp(3.0, dt);
                const sway = Math.sin(clock.elapsedTime * 0.55 + this.swayPhase) * 0.035;
                let delta = this.treeYaw + sway - this.mesh.rotation.y;
                delta = Math.atan2(Math.sin(delta), Math.cos(delta));
                this.mesh.rotation.y += delta * k;
                this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, this.treeTiltX, k);
                this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, 0, k);
            }
        }

        if (isFocused) this.mesh.lookAt(camera.position);

        let introGate = 1;
        if (introProgress < 1 && mode === 'TREE') {
            const waveY = -14.5 + 30.0 * introProgress;
            const span = this.type === 'PHOTO' ? 3.5 : 2.2;
            introGate = THREE.MathUtils.smoothstep(waveY, this.posTree.y - 1.0, this.posTree.y + span);
        }

        const desiredScale = this.targetScale(mode, isFocused, heartBursting) * introGate;
        this.mesh.scale.lerp(_tmpScale.setScalar(desiredScale), damp(5.5, dt));

        if (this.instanced) {
            this.mesh.updateMatrix();
            this.instanced.mesh.setMatrixAt(this.instanced.index, this.mesh.matrix);
        }
    }

    targetScale(mode, isFocused, heartBursting) {
        if (this.isDust) {
            if (mode === 'TREE') return 0;
            if (mode === 'HEART' && !heartBursting) {
                return this.baseScale * 0.45 * (0.8 + 0.3 * Math.sin(clock.elapsedTime * 3 + this.mesh.id));
            }
            return this.baseScale * (0.8 + 0.4 * Math.sin(clock.elapsedTime * 4 + this.mesh.id));
        }
        if (mode === 'SCATTER' && this.type === 'PHOTO') return this.baseScale * 2.5;
        if (mode === 'HEART') {
            if (this.type === 'PHOTO') {
                if (heartBursting) return this.baseScale * 1.35;
                // 划过爱心正前方时微微放大，划到后方时柔和缩小，呈现电影胶片景深感
                this.mesh.getWorldPosition(_tmpWorldPos);
                _tmpCamDir.copy(camera.position).setY(0).normalize();
                const frontness = THREE.MathUtils.clamp(
                    (_tmpWorldPos.x * _tmpCamDir.x + _tmpWorldPos.z * _tmpCamDir.z) / 14.5,
                    -1,
                    1
                );
                const cinemaScale = THREE.MathUtils.lerp(0.95, 1.36, frontness * 0.5 + 0.5);
                return this.baseScale * cinemaScale;
            }
            return this.baseScale * 0.72;
        }
        if (mode === 'FOCUS') return isFocused ? 4.5 : this.baseScale * 0.8;
        return this.baseScale;
    }
}

/** 每帧更新全部粒子，最后统一提交实例矩阵。 */
export function updateParticles(dt, mode, focusTarget, heartBursting = false, introProgress = 1) {
    for (const p of particleSystem) p.update(dt, mode, focusTarget, heartBursting, introProgress);
    for (const m of instancedMeshes) m.instanceMatrix.needsUpdate = true;
}
