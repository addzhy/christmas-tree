import * as THREE from 'three';

/**
 * 帧率无关的阻尼系数。
 */
export function damp(k, dt) {
    return 1 - Math.exp(-k * dt);
}

/** 生成细腻星芒粒子贴图：柔和粉白光晕 + 纤细十字星芒。 */
export function createSparkleTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;

    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.14, 'rgba(255, 240, 246, 0.9)');
    grad.addColorStop(0.42, 'rgba(255, 200, 222, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 180, 210, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(c, c);
    for (let i = 0; i < 2; i++) {
        ctx.rotate(Math.PI / 2);
        const ray = ctx.createLinearGradient(-c * 0.85, 0, c * 0.85, 0);
        ray.addColorStop(0.0, 'rgba(255,255,255,0)');
        ray.addColorStop(0.44, 'rgba(255,255,255,0.4)');
        ray.addColorStop(0.5, 'rgba(255,255,255,0.95)');
        ray.addColorStop(0.56, 'rgba(255,255,255,0.4)');
        ray.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.ellipse(0, 0, c * 0.85, 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

/** 生成拐杖糖的粉白斜条纹贴图。 */
export function createCaneTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#fff5f8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#e06b94';
    ctx.beginPath();
    for (let i = -128; i < 256; i += 32) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 32, 128);
        ctx.lineTo(i + 16, 128);
        ctx.lineTo(i - 16, 0);
    }
    ctx.fill();

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** 生成一个软边圆点，用作雪花贴图。 */
export function createSnowflakeTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');

    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);

    return new THREE.CanvasTexture(canvas);
}

/**
 * 生成一张占位「照片」。
 */
export function createPlaceholderTexture(index) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const palettes = [
        ['#3a192c', '#180912'],
        ['#2c1b36', '#100816'],
        ['#452034', '#1b0b14'],
        ['#331d2d', '#140a11'],
        ['#3d2432', '#170c13'],
    ];
    const [c0, c1] = palettes[index % palettes.length];
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, c0);
    gradient.addColorStop(1, c1);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 198, 217, 0.78)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.translate(size / 2, size / 2 - 8);
    for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -64);
        ctx.moveTo(0, -40);
        ctx.lineTo(-18, -56);
        ctx.moveTo(0, -40);
        ctx.lineTo(18, -56);
        ctx.stroke();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    ctx.fillStyle = 'rgba(255, 226, 236, 0.88)';
    ctx.font = '500 16px Cinzel, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOUR MEMORY', size / 2, size - 26);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
