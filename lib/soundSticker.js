/**
 * Night Hunter - A WhatsApp Bot
 * Copyright (c) 2024 Hoznyx
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the MIT License.
 *
 * Sound Sticker (sticker + audio) support.
 *
 * WhatsApp "sound stickers" embed a short audio clip inside the sticker
 * message itself: `Message.StickerMessage.audioMessage` (field 26, oneof audio).
 * The WAProto bundled with Baileys does not know that field yet, so the
 * generated protobuf encoder would silently drop it. We patch the encoder
 * at runtime so the field survives and reaches the recipient.
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const webp = require('node-webpmux');
const settings = require('../settings');

const DEFAULT_SOUND_SECONDS = 20; // hanya dipakai kalau durasi video tidak terbaca
const ABSOLUTE_MAX_SECONDS = 900; // pengaman anti-crash, bukan batas normal
const LEGACY_SOUND_SECONDS = 6; // dipakai hanya bila WhatsApp menolak durasi panjang
const SOUND_MIMETYPE = 'audio/ogg; codecs=opus';
const STICKER_SIZE = 512; // WhatsApp mewajibkan tepat 512x512
const DEFAULT_STICKER_BYTES = 1024 * 1024; // 1 MB, batas aman render stiker
const AUDIO_FIELD_NUMBER = 26; // Message.StickerMessage.audioMessage

// Animasi dan audio punya aturan berbeda:
// - Animasi WebP: 512x512, ukuran kecil; WhatsApp menyarankan animasi <= 10 detik.
// - Audio: media terpisah, boleh sepanjang video (limit audio WhatsApp 16 MB).
// Default: keduanya mengikuti durasi video supaya sync. Isi
// soundStickerAnimationSeconds = 10 kalau animasi panjang ditolak client.

// Urutan pengecilan: kompresi -> quality -> fps.
// 1. Kompresi: quality masih penuh, encoder dipaksa lebih hemat.
//    compression_level libwebp sudah 6 (maksimum, lossless terhadap kualitas),
//    jadi knob yang benar-benar mengecilkan di sini adalah preset dan
//    alpha_quality. Ini menurunkan ukuran tanpa mengorbankan kualitas frame.
// 2. Quality diturunkan bertahap kalau kompresi belum cukup.
// 3. Fps diturunkan bertahap paling akhir.
const COMPRESSION_STEPS = [
    { preset: 'default', alphaQuality: 100 },
    { preset: 'picture', alphaQuality: 80 },
    { preset: 'picture', alphaQuality: 50 }
];
const ENCODE_QUALITIES = [60, 45, 32, 22, 15, 10, 6, 3];
const MAX_FPS = 30;
const MIN_FPS = 5;
const FPS_STEP = 5;

/**
 * Batas durasi dalam detik. 0 berarti tanpa batas (ikut durasi video user).
 * Angka positif = potong di N detik.
 */
function maxSoundSeconds() {
    const configured = Number(settings.soundStickerMaxSeconds);
    if (Number.isFinite(configured) && configured > 0) {
        return Math.min(ABSOLUTE_MAX_SECONDS, Math.max(1, Math.round(configured)));
    }
    return 0;
}

/**
 * Batas durasi animasi stiker. 0 = ikut durasi video supaya sync dengan audio.
 * Isi angka (mis. 10) kalau animasi panjang ternyata ditolak WhatsApp.
 */
function maxAnimationSeconds() {
    const configured = Number(settings.soundStickerAnimationSeconds);
    if (Number.isFinite(configured) && configured > 0) {
        return Math.max(1, Math.round(configured));
    }
    return 0;
}

/**
 * Batas ukuran file WebP animasi (byte). Ini batas ANIMASI, bukan audio —
 * audio punya limit sendiri dan tidak dipotong oleh angka ini.
 */
function maxStickerBytes() {
    const configured = Number(settings.soundStickerMaxBytes);
    if (Number.isFinite(configured) && configured > 0) {
        return Math.max(50 * 1024, Math.round(configured));
    }
    return DEFAULT_STICKER_BYTES;
}

let protoPatched = null;

function run(bin, args, options = {}) {
    return new Promise((resolve, reject) => {
        execFile(bin, args, { maxBuffer: 16 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
            if (error) {
                error.stderr = stderr;
                reject(error);
                return;
            }
            resolve(stdout);
        });
    });
}

/**
 * Minimal protobuf scan: return the raw bytes of `fieldNumber` (wire type 2).
 * Dipakai untuk membaca field yang tidak dikenal oleh WAProto bawaan tanpa
 * menambah dependency protobufjs.
 */
function findLengthDelimitedField(buffer, fieldNumber) {
    const bytes = buffer instanceof Uint8Array ? buffer : Uint8Array.from(buffer);
    let pos = 0;

    const readVarint = () => {
        let result = 0;
        let shift = 0;
        let byte;

        do {
            if (pos >= bytes.length) throw new Error('truncated varint');
            byte = bytes[pos++];
            result += (byte & 0x7f) * Math.pow(2, shift);
            shift += 7;
        } while (byte & 0x80);

        return result;
    };

    while (pos < bytes.length) {
        const tag = readVarint();
        const field = tag >>> 3;
        const wire = tag & 7;

        if (field === fieldNumber && wire === 2) {
            const length = readVarint();
            const start = pos;
            pos += length;
            return bytes.subarray(start, pos);
        }

        switch (wire) {
            case 0: readVarint(); break;
            case 1: pos += 8; break;
            case 2: {
                // Jangan `pos += readVarint()`: pos dibaca sebelum varint
                // menggeser pos, sehingga offset jadi salah.
                const skip = readVarint();
                pos += skip;
                break;
            }
            case 5: pos += 4; break;
            default: throw new Error(`unsupported wire type ${wire}`);
        }
    }

    return null;
}

/**
 * Teach the bundled WAProto about StickerMessage.audioMessage (field 26).
 * Safe to call repeatedly; returns false when the patch is not possible.
 */
function patchProtoForSoundStickers() {
    if (protoPatched !== null) return protoPatched;

    try {
        const { proto } = require('@whiskeysockets/baileys');
        const StickerMessage = proto?.Message?.StickerMessage;
        const AudioMessage = proto?.Message?.AudioMessage;

        if (!StickerMessage || !AudioMessage
            || typeof StickerMessage.encode !== 'function'
            || typeof StickerMessage.fromObject !== 'function'
            || typeof StickerMessage.decode !== 'function') {
            protoPatched = false;
            return protoPatched;
        }

        // Baileys versi baru mungkin sudah punya field ini; jangan patch dobel.
        if (StickerMessage.$type?.fields?.audioMessage) {
            protoPatched = true;
            return protoPatched;
        }

        const originalEncode = StickerMessage.encode;
        const originalFromObject = StickerMessage.fromObject;
        const originalDecode = StickerMessage.decode;

        // Keep the unknown field when a plain object is converted to a message.
        StickerMessage.fromObject = function (object) {
            const message = originalFromObject.call(this, object);
            if (object && object.audioMessage) {
                message.audioMessage = object.audioMessage instanceof AudioMessage
                    ? object.audioMessage
                    : AudioMessage.fromObject(object.audioMessage);
            }
            return message;
        };

        // Append field 26 (tag 210, wire type 2) after the known sticker fields.
        StickerMessage.encode = function (message, writer) {
            const audioMessage = message && message.audioMessage;
            let base = message;

            if (audioMessage) {
                base = { ...message };
                delete base.audioMessage;
            }

            const result = originalEncode.call(this, base, writer);

            if (audioMessage) {
                AudioMessage.encode(audioMessage, result.uint32(AUDIO_FIELD_NUMBER << 3 | 2).fork()).ldelim();
            }

            return result;
        };

        // Baca field 26 saat menerima pesan, supaya audio ikut terbawa di
        // quotedMessage (dipakai .repack / .steal agar tidak menghapus audio).
        StickerMessage.decode = function (reader, length) {
            const start = reader.pos;
            const end = typeof length === 'number' ? Math.min(start + length, reader.len) : reader.len;
            let raw = null;

            try {
                raw = reader.buf.slice(start, end);
            } catch {
                raw = null;
            }

            const message = originalDecode.call(this, reader, length);

            if (raw && raw.length) {
                try {
                    const audioBytes = findLengthDelimitedField(raw, AUDIO_FIELD_NUMBER);
                    if (audioBytes) {
                        message.audioMessage = AudioMessage.decode(audioBytes);
                    }
                } catch (error) {
                    console.error('[SOUND-STICKER] Failed to read sticker audio:', error.message);
                }
            }

            return message;
        };

        protoPatched = true;
    } catch (error) {
        console.error('[SOUND-STICKER] Failed to patch WAProto:', error.message);
        protoPatched = false;
    }

    return protoPatched;
}

async function hasAudioStream(inputPath) {
    try {
        const output = await run('ffprobe', [
            '-v', 'error',
            '-select_streams', 'a:0',
            '-show_entries', 'stream=codec_type',
            '-of', 'csv=p=0',
            inputPath
        ]);
        return output.trim().length > 0;
    } catch (error) {
        console.error('[SOUND-STICKER] ffprobe failed:', error.message);
        return false;
    }
}

async function probeMediaDuration(inputPath) {
    try {
        const output = await run('ffprobe', [
            '-v', 'error',
            '-select_streams', 'a:0',
            '-show_entries', 'stream=duration',
            '-of', 'csv=p=0',
            inputPath
        ]);
        const duration = parseFloat(output.trim().split('\n')[0]);
        if (Number.isFinite(duration) && duration > 0) return duration;
    } catch {}

    try {
        const output = await run('ffprobe', [
            '-v', 'error',
            '-show_entries', 'format=duration',
            '-of', 'csv=p=0',
            inputPath
        ]);
        const duration = parseFloat(output.trim());
        if (Number.isFinite(duration) && duration > 0) return duration;
    } catch {}

    return 0;
}

async function probeFrameRate(inputPath) {
    try {
        const output = await run('ffprobe', [
            '-v', 'error',
            '-select_streams', 'v:0',
            '-show_entries', 'stream=avg_frame_rate',
            '-of', 'csv=p=0',
            inputPath
        ]);
        const [numerator, denominator] = output.trim().split('/').map(Number);
        const fps = denominator ? numerator / denominator : numerator;
        if (Number.isFinite(fps) && fps > 0) return Math.round(fps * 100) / 100;
    } catch {}

    return 30;
}

/**
 * Durasi yang dipakai untuk stiker (detik, integer). Tanpa batas secara
 * default; settings.soundStickerMaxSeconds > 0 bisa memotongnya bila diinginkan.
 */
async function probeAudioDuration(inputPath) {
    const limit = maxSoundSeconds();
    const duration = await probeMediaDuration(inputPath);

    // 0 = durasi tidak diketahui & tanpa batas: biarkan ffmpeg membaca sendiri.
    if (!duration) return limit;

    // ceil supaya video 5.4 detik tidak ikut terpotong jadi 5 detik.
    const rounded = Math.max(1, Math.ceil(duration));
    return limit ? Math.min(limit, rounded) : rounded;
}

/**
 * Satu percobaan encode. fps dipatok ke fps asli video supaya setiap frame
 * punya durasi valid — tanpa filter fps, frame bisa berdurasi 0 dan stiker
 * gagal dirender di WhatsApp.
 */
async function encodeSticker(inputPath, outputPath, { seconds, fps, size, quality, preset = 'default', alphaQuality = 100 }) {
    const args = ['-y', '-i', inputPath];

    if (Number.isFinite(seconds) && seconds > 0) {
        args.push('-t', String(seconds));
    }

    args.push(
        '-vf', `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease,format=rgba,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=#00000000`,
        '-c:v', 'libwebp', '-preset', preset, '-loop', '0', '-vsync', '0',
        '-pix_fmt', 'yuva420p', '-quality', String(quality),
        '-compression_level', '6', '-alpha_quality', String(alphaQuality),
        '-map_metadata', '-1',
        outputPath
    );

    await run('ffmpeg', args);
}

/**
 * Encode animasi stiker dengan urutan: kompresi -> quality -> fps.
 * Resolusi tetap 512x512 (syarat WhatsApp) dan durasi tidak dipotong.
 */
async function convertVideoToSticker(inputPath, outputPath, seconds) {
    const sourceFps = await probeFrameRate(inputPath);
    const fps = Math.min(MAX_FPS, sourceFps); // mentok 30
    const maxBytes = maxStickerBytes();

    const attempts = [];
    const fullQuality = ENCODE_QUALITIES[0];

    // Tahap 1 - kompresi: quality masih penuh, encoder dipaksa lebih hemat.
    for (const step of COMPRESSION_STEPS) {
        attempts.push({ quality: fullQuality, fps, ...step });
    }

    // Tahap 2 - quality diturunkan, memakai setelan kompresi paling hemat.
    const compact = COMPRESSION_STEPS[COMPRESSION_STEPS.length - 1];
    for (const quality of ENCODE_QUALITIES.slice(1)) {
        attempts.push({ quality, fps, ...compact });
    }

    // Tahap 3 - fps diturunkan bertahap, hanya kalau quality terendah masih lewat.
    let reducedFps = fps;
    while (reducedFps > MIN_FPS) {
        reducedFps = Math.max(MIN_FPS, reducedFps - FPS_STEP);
        attempts.push({
            quality: ENCODE_QUALITIES[ENCODE_QUALITIES.length - 1],
            fps: reducedFps,
            ...compact
        });
    }

    let size = 0;
    let used = attempts[attempts.length - 1];

    for (const attempt of attempts) {
        used = attempt;
        await encodeSticker(inputPath, outputPath, {
            seconds,
            size: STICKER_SIZE,
            ...attempt
        });
        size = fs.statSync(outputPath).size;

        if (size <= maxBytes) {
            console.log(
                `[SOUND-STICKER] animasi ${seconds}s 512px q${attempt.quality} ` +
                `${attempt.fps}fps ${attempt.preset} aq${attempt.alphaQuality} ` +
                `= ${Math.round(size / 1024)} KB`
            );
            return size;
        }
    }

    console.warn(
        `[SOUND-STICKER] Masih ${Math.round(size / 1024)} KB di ${used.fps}fps q${used.quality}; ` +
        `stiker tetap dikirim.`
    );

    return size;
}

async function extractAudioTrack(inputPath, outputPath, seconds) {
    const args = ['-y', '-i', inputPath];

    if (Number.isFinite(seconds) && seconds > 0) {
        args.push('-t', String(seconds));
    }

    args.push(
        '-vn',
        '-ac', '1',
        '-ar', '48000',
        '-c:a', 'libopus',
        '-b:a', '32k',
        '-f', 'ogg',
        outputPath
    );

    await run('ffmpeg', args);
}

async function addStickerExif(webpBuffer) {
    const image = new webp.Image();
    await image.load(webpBuffer);

    const json = {
        'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
        'sticker-pack-name': settings.packname || 'NightHunter',
        'sticker-pack-publisher': settings.author || '',
        'emojis': ['🔊']
    };

    const exifAttr = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
    const exif = Buffer.concat([exifAttr, jsonBuffer]);
    exif.writeUIntLE(jsonBuffer.length, 14, 4);

    image.exif = exif;
    return image.save(null);
}

/**
 * Upload the sticker + its audio and relay a single sound sticker message.
 */
async function sendSoundSticker(sock, chatId, { stickerBuffer, audioBuffer, seconds, quoted }) {
    const { generateWAMessageFromContent, prepareWAMessageMedia } = require('@whiskeysockets/baileys');

    if (typeof sock?.waUploadToServer !== 'function') {
        throw new Error('socket does not expose waUploadToServer');
    }

    const upload = (filePath, opts) => sock.waUploadToServer(filePath, opts);

    const [stickerMedia, audioMedia] = await Promise.all([
        prepareWAMessageMedia(
            { sticker: stickerBuffer, isAnimated: true },
            { upload }
        ),
        prepareWAMessageMedia(
            { audio: audioBuffer, mimetype: SOUND_MIMETYPE, ptt: true, seconds },
            { upload }
        )
    ]);

    if (!stickerMedia?.stickerMessage || !audioMedia?.audioMessage) {
        throw new Error('media upload did not return sticker/audio payload');
    }

    const content = {
        stickerMessage: {
            ...stickerMedia.stickerMessage,
            isAnimated: true,
            audioMessage: audioMedia.audioMessage
        }
    };

    const waMessage = generateWAMessageFromContent(chatId, content, {
        quoted,
        userJid: sock.user?.id
    });

    await sock.relayMessage(chatId, waMessage.message, { messageId: waMessage.key.id });

    return waMessage;
}

/**
 * Encode stiker + audio ke file sementara, lalu kembalikan buffer-nya.
 * Semua file sementara dibersihkan di finally.
 */
async function buildSoundStickerFiles(videoPath, seconds) {
    const tmpDir = path.join(process.cwd(), 'tmp');
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    const stamp = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const stickerPath = path.join(tmpDir, `sound_sticker_${stamp}.webp`);
    const audioPath = path.join(tmpDir, `sound_sticker_${stamp}.ogg`);

    // Animasi dan audio dipisah durasinya, tapi defaultnya sama-sama mengikuti
    // video supaya tetap sync. Isi soundStickerAnimationSeconds > 0 kalau ingin
    // memotong animasi saja (audio tetap panjang, tapi visual akan loop).
    const animationLimit = maxAnimationSeconds();
    const animationSeconds = animationLimit
        ? Math.min(seconds || animationLimit, animationLimit)
        : (seconds || DEFAULT_SOUND_SECONDS);

    try {
        await Promise.all([
            convertVideoToSticker(videoPath, stickerPath, animationSeconds),
            extractAudioTrack(videoPath, audioPath, seconds)
        ]);

        return {
            seconds: seconds || DEFAULT_SOUND_SECONDS,
            stickerBuffer: await addStickerExif(fs.readFileSync(stickerPath)),
            audioBuffer: fs.readFileSync(audioPath)
        };
    } finally {
        try { if (fs.existsSync(stickerPath)) fs.unlinkSync(stickerPath); } catch {}
        try { if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath); } catch {}
    }
}

/**
 * Turn a video file into a sound sticker and send it.
 * Returns true when the sound sticker was sent, false when the caller should
 * fall back to a regular (silent) sticker.
 */
async function sendSoundStickerFromVideo(sock, chatId, { videoPath, quoted }) {
    if (!patchProtoForSoundStickers()) return false;
    if (!(await hasAudioStream(videoPath))) return false;

    const seconds = await probeAudioDuration(videoPath);

    try {
        const media = await buildSoundStickerFiles(videoPath, seconds);
        await sendSoundSticker(sock, chatId, { ...media, quoted });
        return true;
    } catch (error) {
        // Sebagian versi WhatsApp menolak audio yang lebih panjang dari 6 detik.
        // Coba sekali lagi dengan durasi pendek sebelum menyerah ke stiker bisu.
        if (seconds !== LEGACY_SOUND_SECONDS) {
            try {
                const media = await buildSoundStickerFiles(videoPath, LEGACY_SOUND_SECONDS);
                await sendSoundSticker(sock, chatId, { ...media, quoted });
                return true;
            } catch (retryError) {
                console.error('[SOUND-STICKER] Retry at 6s failed:', retryError.message);
            }
        }

        console.error('[SOUND-STICKER] Falling back to a silent sticker:', error.message);
        return false;
    }
}

/**
 * Sticker animasi (WebP dengan chunk ANIM) perlu flag isAnimated agar tampil
 * sebagai stiker bergerak, bukan stiker statis.
 */
function isAnimatedWebp(buffer) {
    try {
        return Buffer.isBuffer(buffer) && buffer.indexOf('ANIM') !== -1;
    } catch {
        return false;
    }
}

/**
 * Ambil StickerMessage dari sebuah content, membuka wrapper
 * viewOnce/ephemeral/documentWithCaption bila ada.
 */
function unwrapStickerMessage(content) {
    let current = content;

    for (let i = 0; i < 5 && current; i++) {
        if (current.stickerMessage) return current.stickerMessage;

        current = current.viewOnceMessage?.message
            || current.viewOnceMessageV2?.message
            || current.viewOnceMessageV2Extension?.message
            || current.ephemeralMessage?.message
            || current.documentWithCaptionMessage?.message
            || null;
    }

    return null;
}

function reviveBuffer(value) {
    if (!value) return value;
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    // Hasil JSON.stringify(Buffer) atau protobufjs toJSON.
    if (typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
        return Buffer.from(value.data);
    }
    if (typeof value === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
        return Buffer.from(value, 'base64');
    }
    return value;
}

/**
 * Samakan bentuk audioMessage (Buffer bisa berbentuk {type:'Buffer'} setelah
 * disimpan ke JSON) supaya bisa dipakai ulang / diunduh.
 */
function normalizeAudioMessage(audio) {
    if (!audio) return null;

    const out = { ...audio };
    for (const key of ['mediaKey', 'fileSha256', 'fileEncSha256', 'waveform']) {
        if (out[key]) out[key] = reviveBuffer(out[key]);
    }

    return out;
}

/**
 * Ambil audio dari quoted sticker (sound sticker). Field 26 hanya terbaca
 * setelah patchProtoForSoundStickers() dipasang saat decode pesan masuk.
 */
function getStickerAudio(content) {
    patchProtoForSoundStickers();
    const sticker = unwrapStickerMessage(content);
    return normalizeAudioMessage(sticker?.audioMessage);
}

/**
 * Audio dianggap siap pakai kalau media-nya masih bisa diambil penerima.
 */
function isUsableAudio(audio) {
    return !!(audio && audio.mediaKey && (audio.url || audio.directPath));
}

/**
 * Unduh audio asli lalu upload ulang. Dipakai hanya kalau audio lama tidak
 * lengkap (mis. mediaKey hilang).
 */
async function reuploadAudio(sock, audioMessage, upload) {
    const { downloadContentFromMessage, prepareWAMessageMedia } = require('@whiskeysockets/baileys');

    const stream = await downloadContentFromMessage(audioMessage, 'audio');
    const chunks = [];

    for await (const chunk of stream) chunks.push(chunk);

    const audioBuffer = Buffer.concat(chunks);
    if (!audioBuffer.length) return null;

    const seconds = Number(audioMessage.seconds) || DEFAULT_SOUND_SECONDS;
    const audioMedia = await prepareWAMessageMedia(
        {
            audio: audioBuffer,
            mimetype: audioMessage.mimetype || SOUND_MIMETYPE,
            ptt: true,
            seconds
        },
        { upload }
    );

    return audioMedia?.audioMessage || null;
}

/**
 * Kirim ulang sticker hasil .repack.
 * - Metadata (packname) sudah diganti oleh pemanggil.
 * - Bila sticker aslinya sound sticker, audio asli dipakai kembali apa adanya
 *   (mediaKey/url/directPath sudah valid, sama seperti forward), sehingga
 *   audio tidak hilang. Upload ulang hanya dilakukan bila data audio tidak
 *   lengkap.
 * - Flag isAnimated dipertahankan agar sticker bergerak tetap bergerak.
 */
async function sendRepackedSticker(sock, chatId, { stickerBuffer, audioMessage, quoted }) {
    if (typeof sock?.waUploadToServer !== 'function' || typeof sock?.relayMessage !== 'function') {
        throw new Error('socket cannot relay media');
    }

    const { generateWAMessageFromContent, prepareWAMessageMedia } = require('@whiskeysockets/baileys');

    const upload = (filePath, opts) => sock.waUploadToServer(filePath, opts);
    const animated = isAnimatedWebp(stickerBuffer);
    const keepAudio = !!audioMessage && patchProtoForSoundStickers();

    const stickerMedia = await prepareWAMessageMedia(
        { sticker: stickerBuffer, isAnimated: animated },
        { upload }
    );

    if (!stickerMedia?.stickerMessage) {
        throw new Error('sticker upload did not return sticker payload');
    }

    const stickerMessage = { ...stickerMedia.stickerMessage, isAnimated: animated };

    if (keepAudio) {
        let audioPayload = isUsableAudio(audioMessage) ? audioMessage : null;

        if (!audioPayload) {
            try {
                audioPayload = await reuploadAudio(sock, audioMessage, upload);
            } catch (error) {
                console.error('[SOUND-STICKER] Audio re-upload failed:', error.message);
            }
        }

        stickerMessage.audioMessage = audioPayload || audioMessage;
    }

    const waMessage = generateWAMessageFromContent(chatId, { stickerMessage }, {
        quoted,
        userJid: sock.user?.id
    });

    await sock.relayMessage(chatId, waMessage.message, { messageId: waMessage.key.id });

    return true;
}

module.exports = {
    patchProtoForSoundStickers,
    sendSoundSticker,
    sendSoundStickerFromVideo,
    sendRepackedSticker,
    getStickerAudio,
    isAnimatedWebp,
    hasAudioStream,
    // Diekspor untuk pengujian konfigurasi durasi.
    maxSoundSeconds,
    maxAnimationSeconds,
    maxStickerBytes
};
