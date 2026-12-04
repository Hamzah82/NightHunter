#!/usr/bin/env node
/**
 * Uji konfigurasi durasi sound sticker tanpa perlu node_modules / ffmpeg.
 * `lib/soundSticker.js` hanya butuh `node-webpmux` dan `dotenv` saat di-require,
 * keduanya di-stub di sini.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'node-webpmux') return { Image: class {} };
    if (request === 'dotenv') return { config: () => ({ parsed: {} }) };
    return originalLoad.call(this, request, ...rest);
};

const settings = require(path.join(__dirname, '..', 'settings'));
const { maxSoundSeconds, maxAnimationSeconds, maxStickerBytes } = require(path.join(__dirname, '..', 'lib', 'soundSticker'));

const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'soundSticker.js'), 'utf8');

let passed = 0;
let failed = 0;

function check(name, fn) {
    try {
        fn();
        passed++;
        console.log(`  PASS  ${name}`);
    } catch (error) {
        failed++;
        console.log(`  FAIL  ${name}: ${error.message}`);
    }
}

console.log('Sound sticker duration tests');

check('audio default: tanpa batas (0)', () => {
    assert.strictEqual(settings.soundStickerMaxSeconds, 0);
    assert.strictEqual(maxSoundSeconds(), 0);
});

check('animasi default: ikut durasi video (sync)', () => {
    assert.strictEqual(settings.soundStickerAnimationSeconds, 0);
    assert.strictEqual(maxAnimationSeconds(), 0);
});

check('batas audio custom dipakai apa adanya', () => {
    settings.soundStickerMaxSeconds = 35;
    assert.strictEqual(maxSoundSeconds(), 35);
});

check('batas animasi custom dipakai apa adanya', () => {
    settings.soundStickerAnimationSeconds = 8;
    assert.strictEqual(maxAnimationSeconds(), 8);
});

check('nilai audio tidak valid berarti tanpa batas', () => {
    settings.soundStickerMaxSeconds = 'abc';
    assert.strictEqual(maxSoundSeconds(), 0);
    settings.soundStickerMaxSeconds = null;
    assert.strictEqual(maxSoundSeconds(), 0);
    settings.soundStickerMaxSeconds = -5;
    assert.strictEqual(maxSoundSeconds(), 0);
});

check('nilai animasi tidak valid berarti ikut video', () => {
    settings.soundStickerAnimationSeconds = 'abc';
    assert.strictEqual(maxAnimationSeconds(), 0);
    settings.soundStickerAnimationSeconds = 0;
    assert.strictEqual(maxAnimationSeconds(), 0);
    settings.soundStickerAnimationSeconds = -3;
    assert.strictEqual(maxAnimationSeconds(), 0);
});

check('angka ekstrem audio dibatasi pengaman 900 detik', () => {
    settings.soundStickerMaxSeconds = 99999;
    assert.strictEqual(maxSoundSeconds(), 900);
});

check('animasi dan audio memakai durasi terpisah', () => {
    assert.ok(source.includes('animationSeconds'), 'harus ada durasi animasi terpisah');
    assert.ok(
        source.includes('convertVideoToSticker(videoPath, stickerPath, animationSeconds)'),
        'animasi harus pakai animationSeconds'
    );
    assert.ok(
        source.includes('extractAudioTrack(videoPath, audioPath, seconds)'),
        'audio harus pakai durasi penuh, bukan animationSeconds'
    );
});

check('resolusi tetap 512x512 (syarat WhatsApp)', () => {
    assert.ok(source.includes('const STICKER_SIZE = 512'));
    assert.ok(!source.includes('size: 256'));
    assert.ok(!source.includes('size: 320'));
});

check('batas ukuran animasi 1 MB', () => {
    assert.strictEqual(settings.soundStickerMaxBytes, 1024 * 1024);
    assert.strictEqual(maxStickerBytes(), 1024 * 1024);
    assert.ok(source.includes('ENCODE_QUALITIES'));
});

check('batas ukuran bisa diubah lewat settings', () => {
    settings.soundStickerMaxBytes = 4 * 1024 * 1024;
    assert.strictEqual(maxStickerBytes(), 4 * 1024 * 1024);
    settings.soundStickerMaxBytes = 0;
    assert.strictEqual(maxStickerBytes(), 1024 * 1024);
});

check('fps memakai fps asli video, mentok 30', () => {
    assert.ok(source.includes('fps=${fps}'));
    assert.ok(source.includes('MAX_FPS = 30'));
    assert.ok(source.includes('Math.min(MAX_FPS, sourceFps)'));
    assert.ok(!/fps=12|fps=8|fps=6/.test(source));
});

check('urutan: kompresi -> quality -> fps', () => {
    const compression = source.indexOf('Tahap 1 - kompresi');
    const quality = source.indexOf('Tahap 2 - quality');
    const fps = source.indexOf('Tahap 3 - fps');

    assert.ok(compression !== -1, 'tahap kompresi tidak ada');
    assert.ok(quality > compression, 'quality harus setelah kompresi');
    assert.ok(fps > quality, 'fps harus setelah quality');
    assert.ok(source.includes('FPS_STEP = 5'));
});

check('tahap kompresi memakai alpha quality dan preset', () => {
    assert.ok(source.includes('alphaQuality'));
    assert.ok(source.includes("'-alpha_quality'"));
    assert.ok(source.includes("'-compression_level', '6'"));
    assert.ok(source.includes('COMPRESSION_STEPS'));
});

check('tidak ada lagi hardcode durasi 6 detik sebagai batas', () => {
    assert.ok(!source.includes('SOUND_MAX_SECONDS'));
});

settings.soundStickerMaxSeconds = 0;
settings.soundStickerAnimationSeconds = 10;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
