/**
 * Night Hunter - A WhatsApp Bot
 * Copyright (c) 2024 Hoznyx
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the MIT License.
 *
 * Backup state bot ke satu file ZIP.
 *
 * Semua state bot hidup di data/*.json (+ folder media di dalam data/), jadi
 * ZIP atas folder kerja = backup lengkap. Yang tidak ikut secara default:
 *   - node_modules, .git, temp, tmp : bisa dibuat ulang / sampah
 *   - session                       : kredensial WhatsApp, rawan bocor
 *   - jarvis.json                   : API key AI
 *   - .env                          : API key provider / konfigurasi rahasia
 *   - data/take_media, data/saved_media : media, ukurannya bisa besar
 *   - baileys_store.json            : cache pesan, dibuat ulang saat boot
 * Opsi `full` menambahkan session + jarvis.json, opsi `media` menambahkan
 * folder media. Keduanya harus diminta eksplisit oleh owner.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Batas aman: buffer ZIP ditahan di RAM, sedangkan proses bisa dibatasi
// 512 MB (start:optimized). 60 MB sudah jauh di bawah limit dokumen WhatsApp.
const DEFAULT_MAX_BYTES = 60 * 1024 * 1024;

const ALWAYS_SKIP_DIRS = new Set(['node_modules', '.git', 'temp', 'tmp']);
const MEDIA_DIRS = ['data/take_media', 'data/saved_media'];
const SECRET_PATHS = ['session', 'jarvis.json', '.env'];
const ALWAYS_SKIP_FILES = ['baileys_store.json'];

function normalize(relPath) {
    return relPath.split(path.sep).join('/').replace(/^\/+/, '');
}

/**
 * Tentukan apakah sebuah path (relatif terhadap root) dilewati.
 * Diekspor supaya bisa diuji tanpa membuat ZIP.
 */
function shouldSkip(relPath, { includeMedia = false, includeSecrets = false } = {}) {
    const rel = normalize(relPath);
    if (!rel) return false;

    const parts = rel.split('/');
    const top = parts[0];

    if (ALWAYS_SKIP_DIRS.has(top)) return true;
    if (ALWAYS_SKIP_FILES.includes(rel)) return true;

    if (SECRET_PATHS.some(secret => rel === secret || rel.startsWith(`${secret}/`))) {
        return !includeSecrets;
    }

    if (!includeMedia && MEDIA_DIRS.some(dir => rel === dir || rel.startsWith(`${dir}/`))) {
        return true;
    }

    return false;
}

/**
 * Kumpulkan semua file yang akan masuk backup.
 * Mengembalikan daftar file beserta total ukuran aslinya (byte).
 */
function collectFiles(rootDir = ROOT, options = {}) {
    const files = [];
    let totalBytes = 0;

    const walk = (dir, relDir) => {
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }

        for (const entry of entries) {
            const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
            if (shouldSkip(relPath, options)) continue;

            const fullPath = path.join(dir, entry.name);

            if (entry.isDirectory()) {
                walk(fullPath, relPath);
                continue;
            }

            if (!entry.isFile()) continue;

            let size = 0;
            try {
                size = fs.statSync(fullPath).size;
            } catch {
                continue;
            }

            files.push({ path: fullPath, name: relPath, size });
            totalBytes += size;
        }
    };

    walk(rootDir, '');
    files.sort((a, b) => a.name.localeCompare(b.name));

    return { files, totalBytes };
}

function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
    }
    const rounded = value >= 10 || index === 0 ? Math.round(value) : Math.round(value * 10) / 10;
    return `${rounded} ${units[index]}`;
}

/**
 * Buat ZIP backup di memori.
 * Kalau `includeMedia` membuat ukuran melewati `maxBytes`, media dibuang dulu
 * (bagian yang paling besar dan paling mudah dibuat ulang) sebelum menyerah.
 */
async function buildBackup({
    rootDir = ROOT,
    includeMedia = false,
    includeSecrets = false,
    maxBytes = DEFAULT_MAX_BYTES
} = {}) {
    const attempt = (media) => collectFiles(rootDir, { includeMedia: media, includeSecrets });

    let { files, totalBytes } = attempt(includeMedia);
    let mediaDropped = false;

    if (totalBytes > maxBytes && includeMedia) {
        const withoutMedia = attempt(false);
        if (withoutMedia.totalBytes <= maxBytes) {
            files = withoutMedia.files;
            totalBytes = withoutMedia.totalBytes;
            mediaDropped = true;
        }
    }

    if (totalBytes > maxBytes) {
        return {
            ok: false,
            reason: 'too-large',
            totalBytes,
            maxBytes,
            fileCount: files.length
        };
    }

    // JSZip dimuat lazy supaya fungsi filter bisa diuji tanpa npm install.
    const JSZip = require('jszip');
    const zip = new JSZip();    for (const file of files) {
        zip.file(file.name, fs.readFileSync(file.path));
    }

    const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 }
    });

    return {
        ok: true,
        buffer,
        fileCount: files.length,
        rawBytes: totalBytes,
        size: buffer.length,
        mediaDropped,
        includeMedia: includeMedia && !mediaDropped,
        includeSecrets,
        names: files.map(file => file.name)
    };
}

function backupFileName(date = new Date()) {
    const pad = (value) => String(value).padStart(2, '0');
    const stamp = [
        date.getFullYear(),
        pad(date.getMonth() + 1),
        pad(date.getDate())
    ].join('') + '-' + [pad(date.getHours()), pad(date.getMinutes())].join('');
    return `nighthunter-backup-${stamp}.zip`;
}

module.exports = {
    DEFAULT_MAX_BYTES,
    shouldSkip,
    collectFiles,
    buildBackup,
    backupFileName,
    formatBytes
};
