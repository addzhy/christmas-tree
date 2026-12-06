#!/usr/bin/env node
/**
 * 把「加密上线之前」发布的明文礼物原地加密。
 *
 *   node scripts/encrypt-gift.mjs g-xxxxxx
 *
 * 会做四件事：
 *   1. 把 gifts/<id>/photos/*.jpg 用 AES-256-GCM 加密成 *.enc，并删掉明文；
 *   2. 改 config.json（加 enc 标记，photos 指向 .enc）；
 *   3. 把密钥写到本机 admin/keys/<id>.json（不上传）；
 *   4. 打印新的客户链接（带 #k=）。
 *
 * 注意：加密后**旧链接会失效**（它没有钥匙），必须把新链接重新发给客户。
 * 跑完还要 git add / commit / push 才会同步到线上。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENC_MAGIC = Buffer.from('XG01');
const ENC_ALGO = 'aes-256-gcm';

const id = (process.argv[2] || '').trim();
if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(id)) {
    console.error('用法：node scripts/encrypt-gift.mjs <客户ID>');
    console.error('例：  node scripts/encrypt-gift.mjs g-prcmn9');
    process.exit(1);
}

const giftDir = path.join(ROOT, 'gifts', id);
const configPath = path.join(giftDir, 'config.json');
const photosDir = path.join(giftDir, 'photos');

let config;
try {
    config = JSON.parse(await fs.readFile(configPath, 'utf8'));
} catch {
    console.error(`找不到 gifts/${id}/config.json`);
    process.exit(1);
}

if (config.enc) {
    console.log(`gifts/${id} 已经加密过了，跳过。`);
    process.exit(0);
}

const photos = Array.isArray(config.photos) ? config.photos : [];
if (!photos.length) {
    console.error('config.json 里没有照片清单。');
    process.exit(1);
}

const key = crypto.randomBytes(32);
const keyToken = key.toString('base64url');
const names = [];

for (let i = 0; i < photos.length; i++) {
    const name = photos[i];
    if (!/^[0-9]{2}\.(jpe?g|png|webp)$/i.test(name)) {
        console.error(`认不出这张照片的路径：${name}`);
        console.error('（指向 images/ 的示例图不属于客户照片，不处理）');
        process.exit(1);
    }

    const from = path.join(photosDir, name);
    const baseName = String(i + 1).padStart(2, '0');
    const to = path.join(photosDir, baseName + '.enc');

    let plain;
    try {
        plain = await fs.readFile(from);
    } catch {
        console.error(`找不到照片：gifts/${id}/photos/${name}`);
        process.exit(1);
    }

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ENC_ALGO, key, iv);
    const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    await fs.writeFile(to, Buffer.concat([ENC_MAGIC, iv, body]));

    if (path.resolve(to) !== path.resolve(from)) await fs.rm(from, { force: true });
    names.push(baseName + '.enc');
    console.log(`加密 ${name} → ${baseName}.enc`);
}

const generatedAt = new Date().toISOString();
config.v = 2;
config.enc = ENC_ALGO;
config.photos = names;
config.generatedAt = generatedAt;
await fs.writeFile(configPath, JSON.stringify(config, null, 2) + '\n');

await fs.mkdir(path.join(ROOT, 'admin', 'keys'), { recursive: true });
await fs.writeFile(
    path.join(ROOT, 'admin', 'keys', `${id}.json`),
    JSON.stringify({ id, key: keyToken, createdAt: generatedAt }, null, 2) + '\n',
    { mode: 0o600 }
);

let siteBase = 'https://addzhy.github.io/christmas-tree';
try {
    const adminConfig = JSON.parse(await fs.readFile(path.join(ROOT, 'admin', 'config.json'), 'utf8'));
    if (adminConfig.siteBase) siteBase = String(adminConfig.siteBase).replace(/\/+$/, '');
} catch {
    // 用默认域名
}

console.log('');
console.log(`已加密：gifts/${id}`);
console.log('新链接（旧链接失效，要重新发给客户）：');
console.log(`  ${siteBase}/?id=${id}#k=${keyToken}`);
console.log('');
console.log('下一步：');
console.log(`  git add gifts/${id} && git commit -m "encrypt: ${id}" && git push`);
