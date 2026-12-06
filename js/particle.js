/**
 * 单个粒子的行为：在「树形」「散开」「聚焦」「爱心」目标位置之间插值。
 */
import * as THREE from 'three';
import { camera, mainGroup, clock } from './scene.js';
import { damp } from './utils.js';
import { sampleHeartPoint, sampleTreePoint } from './treeShape.js';

const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

/** FOCUS 模式下被选中照片飞到的位置（世界坐标）。 */
const FOCUS_WORLD_POS = new THREE.Vector3(0, 2, 35);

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

    update(dt, mode, focusTargetMesh, heartBursting = false, introProgress = 1) {
        const isFocused = mode === 'FOCUS' && this.mesh === focusTargetMesh;

        let target;
        if (isFocused) {
            _invMatrix.copy(mainGroup.matrixWorld).invert();
            target = _tmpTarget.copy(FOCUS_WORLD_POS).applyMatrix4(_invMatrix);
        } else if (mode === 'SCATTER' || mode === 'FOCUS' || (mode === 'HEART' && heartBursting)) {
            target = this.posScatter;
        } else if (mode === 'HEART') {
            target = this.posHeart;
        } else {
            target = this.posTree;
        }

        const speed = isFocused ? 5.0 : (mode === 'HEART' && heartBursting) ? 4.2 : 2.3;
        this.mesh.position.lerp(target, damp(speed, dt));

        if (mode === 'SCATTER' || (mode === 'HEART' && heartBursting)) {
            this.mesh.rotation.x += this.spinSpeed.x * dt;
            this.mesh.rotation.y += this.spinSpeed.y * dt;
            this.mesh.rotation.z += this.spinSpeed.z * dt;
        } else if (mode === 'HEART') {
            if (this.type === 'PHOTO') {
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
            if (this.type === 'PHOTO') return heartBursting ? this.baseScale * 1.4 : this.baseScale * 1.18;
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
