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
const { maxSoundSeconds } = require(path.join(__dirname, '..', 'lib', 'soundSticker'));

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

check('fps memakai fps asli video, bukan angka tetap', () => {
    assert.ok(source.includes('fps=${fps}'), 'filter fps harus memakai fps video');
    assert.ok(!/fps=12|fps=8|fps=6/.test(source), 'masih ada fps hardcode');
    assert.ok(!source.includes('FRAME_BUDGET'));
    assert.ok(!source.includes('frameRateFor'));
});

check('ada batas ukuran dan profil penurunan quality', () => {
    assert.ok(source.includes('MAX_STICKER_BYTES'));
    assert.ok(source.includes('ENCODE_PROFILES'));
    assert.ok(source.includes('quality: 15'), 'harus ada quality paling rendah');
    assert.ok(source.includes('size: 256'), 'harus ada resolusi cadangan');
});

check('tidak ada lagi hardcode durasi 6 detik sebagai batas', () => {
    assert.ok(!source.includes('SOUND_MAX_SECONDS'));
    assert.ok(source.includes('soundStickerMaxSeconds'));
});

check('durasi tidak dipotong saat settings = 0', () => {
    settings.soundStickerMaxSeconds = 0;
    assert.strictEqual(maxSoundSeconds(), 0, '0 harus berarti tanpa batas');
});

settings.soundStickerMaxSeconds = 0;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
