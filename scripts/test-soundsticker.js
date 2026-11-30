#!/usr/bin/env node
/**
 * Uji konfigurasi durasi sound sticker tanpa perlu node_modules / ffmpeg.
 * `lib/soundSticker.js` hanya butuh `node-webpmux` dan `dotenv` saat di-require,
 * keduanya di-stub di sini.
 */
const assert = require('assert');
const path = require('path');
const Module = require('module');

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'node-webpmux') return { Image: class {} };
    if (request === 'dotenv') return { config: () => ({ parsed: {} }) };
    return originalLoad.call(this, request, ...rest);
};

const settings = require(path.join(__dirname, '..', 'settings'));
const { maxSoundSeconds, frameRateFor } = require(path.join(__dirname, '..', 'lib', 'soundSticker'));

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

check('default: tanpa batas (0)', () => {
    assert.strictEqual(settings.soundStickerMaxSeconds, 0);
    assert.strictEqual(maxSoundSeconds(), 0);
});

check('batas custom dipakai apa adanya', () => {
    settings.soundStickerMaxSeconds = 35;
    assert.strictEqual(maxSoundSeconds(), 35);
});

check('nilai tidak valid berarti tanpa batas', () => {
    settings.soundStickerMaxSeconds = 'abc';
    assert.strictEqual(maxSoundSeconds(), 0);
    settings.soundStickerMaxSeconds = null;
    assert.strictEqual(maxSoundSeconds(), 0);
    settings.soundStickerMaxSeconds = -5;
    assert.strictEqual(maxSoundSeconds(), 0);
});

check('angka ekstrem dibatasi pengaman 900 detik', () => {
    settings.soundStickerMaxSeconds = 99999;
    assert.strictEqual(maxSoundSeconds(), 900);
});

check('nilai desimal dibulatkan minimal 1 detik', () => {
    settings.soundStickerMaxSeconds = 0.4;
    assert.strictEqual(maxSoundSeconds(), 1);
    settings.soundStickerMaxSeconds = 12.6;
    assert.strictEqual(maxSoundSeconds(), 13);
});

check('fps menyesuaikan durasi, durasi tidak dipotong', () => {
    assert.strictEqual(frameRateFor(6, 12), 12);
    assert.strictEqual(frameRateFor(10, 12), 12);
    assert.strictEqual(frameRateFor(20, 12), 6);
    assert.strictEqual(frameRateFor(60, 12), 2);
    assert.strictEqual(frameRateFor(300, 12), 1);
});

check('fps minimal 1, tidak pernah 0', () => {
    for (const seconds of [1, 5, 20, 60, 300, 900]) {
        const fps = frameRateFor(seconds, 12);
        assert.ok(fps >= 1, `fps ${seconds}s = ${fps}`);
    }
});

check('tidak ada lagi hardcode batas 6 detik sebagai durasi', () => {
    const fs = require('fs');
    const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'soundSticker.js'), 'utf8');
    assert.ok(!source.includes('SOUND_MAX_SECONDS'));
    assert.ok(source.includes('soundStickerMaxSeconds'));
});

check('jumlah frame terjaga di sekitar anggaran', () => {
    for (const seconds of [6, 10, 20, 30, 60]) {
        const frames = frameRateFor(seconds, 12) * seconds;
        assert.ok(frames <= 130, `${seconds}s menghasilkan ${frames} frame`);
    }
});

settings.soundStickerMaxSeconds = 0;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
