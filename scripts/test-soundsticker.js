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

check('default dari settings.js adalah 20 detik', () => {
    assert.strictEqual(settings.soundStickerMaxSeconds, 20);
    assert.strictEqual(maxSoundSeconds(), 20);
});

check('nilai custom dipakai apa adanya', () => {
    settings.soundStickerMaxSeconds = 35;
    assert.strictEqual(maxSoundSeconds(), 35);
});

check('nilai tidak valid jatuh ke default 20', () => {
    settings.soundStickerMaxSeconds = 0;
    assert.strictEqual(maxSoundSeconds(), 20);
    settings.soundStickerMaxSeconds = 'abc';
    assert.strictEqual(maxSoundSeconds(), 20);
    settings.soundStickerMaxSeconds = null;
    assert.strictEqual(maxSoundSeconds(), 20);
});

check('nilai terlalu besar dibatasi 60 detik', () => {
    settings.soundStickerMaxSeconds = 999;
    assert.strictEqual(maxSoundSeconds(), 60);
});

check('nilai desimal dibulatkan minimal 1 detik', () => {
    settings.soundStickerMaxSeconds = 0.4;
    assert.strictEqual(maxSoundSeconds(), 1);
    settings.soundStickerMaxSeconds = 12.6;
    assert.strictEqual(maxSoundSeconds(), 13);
});

check('fps menyesuaikan durasi, bukan memotong durasi', () => {
    assert.strictEqual(frameRateFor(6, 12), 12);
    assert.strictEqual(frameRateFor(20, 12), 4);
    assert.strictEqual(frameRateFor(60, 12), 3);
});

check('fps tidak pernah di bawah batas minimum', () => {
    for (const seconds of [1, 5, 20, 60, 600]) {
        assert.ok(frameRateFor(seconds, 12) >= 3, `fps ${seconds}s = ${frameRateFor(seconds, 12)}`);
    }
});

check('tidak ada lagi hardcode batas 6 detik', () => {
    const fs = require('fs');
    const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'soundSticker.js'), 'utf8');
    assert.ok(!source.includes('SOUND_MAX_SECONDS'));
    assert.ok(!/const SOUND_MAX_SECONDS/.test(source));
});

settings.soundStickerMaxSeconds = 20;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
