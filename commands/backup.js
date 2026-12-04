const isOwnerOrSudo = require('../lib/isOwner');
const settings = require('../settings');
const { buildBackup, backupFileName, formatBytes, DEFAULT_MAX_BYTES } = require('../lib/backup');

async function setReaction(sock, chatId, message, emoji) {
    try {
        await sock.sendMessage(chatId, {
            react: { text: emoji, key: message.key }
        });
    } catch (error) {
        console.error('[BACKUP] Failed to set reaction:', error.message);
    }
}

function parseArgs(args) {
    const words = String(args || '').toLowerCase().split(/\s+/).filter(Boolean);
    const all = words.includes('all') || words.includes('semua');
    return {
        includeMedia: all || words.includes('media'),
        includeSecrets: all || words.includes('full') || words.includes('sesi')
    };
}

function normalizePhone(value) {
    return String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

// `full`/`all` membawa session WhatsApp dan API key, jadi hanya owner asli
// yang boleh memintanya — sudo pun tidak.
function isRealOwner(message, senderId) {
    if (message?.key?.fromMe) return true;
    const owner = normalizePhone(settings.ownerNumber);
    return owner !== '' && normalizePhone(senderId) === owner;
}

// Backup `full` hanya boleh dikirim ke chat pribadi owner sendiri
// ("Message Yourself" / Catatan Pribadi). Di grup atau DM orang lain isinya
// (session WhatsApp + API key) bisa dibaca pihak yang tidak berhak.
function isSelfChat(chatId) {
    const value = String(chatId || '');
    if (value.endsWith('@g.us') || value.endsWith('@broadcast')) return false;

    const owner = normalizePhone(settings.ownerNumber);
    if (owner === '') return false;

    return normalizePhone(value) === owner;
}

function nowWib() {
    try {
        return new Date().toLocaleString('id-ID', {
            timeZone: 'Asia/Jakarta',
            dateStyle: 'medium',
            timeStyle: 'short'
        });
    } catch {
        return new Date().toISOString();
    }
}

async function backupCommand(sock, chatId, message, senderId, args) {
    const allowed = await isOwnerOrSudo(senderId, sock, chatId);
    if (!allowed) {
        await sock.sendMessage(chatId, { text: '❌ Command ini khusus owner.' }, { quoted: message });
        return;
    }

    const { includeMedia, includeSecrets } = parseArgs(args);

    if (includeSecrets && !isRealOwner(message, senderId)) {
        await sock.sendMessage(chatId, {
            text:
                '🔒 Opsi `full`/`all` berisi session WhatsApp dan API key, ' +
                'jadi hanya owner asli yang bisa memakainya (sudo tidak).\n\n' +
                'Gunakan `.backup` atau `.backup media`.'
        }, { quoted: message });
        return;
    }

    if (includeSecrets && !isSelfChat(chatId)) {
        await sock.sendMessage(chatId, {
            text:
                '🔒 `.backup full` hanya boleh di chat pribadi owner ' +
                '(“Message Yourself” / Catatan Pribadi).\n\n' +
                'Backup ini berisi `session/` (kredensial WhatsApp) dan API key, ' +
                'jadi tidak boleh dikirim ke grup atau ke chat orang lain.\n\n' +
                'Pakai `.backup` atau `.backup media` kalau ingin dari chat ini.'
        }, { quoted: message });
        return;
    }

    await setReaction(sock, chatId, message, '⏳');

    try {
        const result = await buildBackup({ includeMedia, includeSecrets });

        if (!result.ok) {
            await setReaction(sock, chatId, message, '❌');
            await sock.sendMessage(chatId, {
                text:
                    `❌ *Backup dibatalkan* — data terlalu besar.\n\n` +
                    `📦 ${result.fileCount} file = ${formatBytes(result.totalBytes)}\n` +
                    `🚧 Batas aman: ${formatBytes(result.maxBytes)}\n\n` +
                    `Coba \`.backup\` tanpa \`media\`, atau rapikan media di \`data/take_media\` ` +
                    `dan \`data/saved_media\`.`
            }, { quoted: message });
            return;
        }

        const notes = [];
        if (result.mediaDropped) notes.push('media dilewati (melebihi batas)');
        else if (result.includeMedia) notes.push('media disertakan');
        if (result.includeSecrets) notes.push('session + jarvis.json disertakan ⚠️');

        const caption = [
            '🗄️ *Backup Night Hunter*',
            '',
            `📦 ${result.fileCount} file`,
            `🗜️ ${formatBytes(result.rawBytes)} → ${formatBytes(result.size)}`,
            `🔐 Isi: state data/ + konfigurasi`,
            ...(notes.length ? [`ℹ️ ${notes.join(' · ')}`] : []),
            `🕒 ${nowWib()}`,
            '',
            'Simpan file ini. Restore = ekstrak ke folder bot, lalu `npm start`.'
        ].join('\n');

        // Backup berisi state lengkap (dan opsional kredensial), jadi jangan
        // pernah dikirim ke grup. Kalau command dipanggil di grup, ZIP-nya
        // dialihkan ke DM owner dan grup hanya menerima konfirmasi.
        const ownerJid = `${String(settings.ownerNumber || '').replace(/\D/g, '')}@s.whatsapp.net`;
        const target = chatId.endsWith('@g.us') ? ownerJid : chatId;

        await sock.sendMessage(target, {
            document: result.buffer,
            mimetype: 'application/zip',
            fileName: backupFileName(),
            caption
        }, { quoted: chatId === target ? message : undefined });

        if (target !== chatId) {
            await sock.sendMessage(chatId, {
                text: '📥 Backup dikirim ke DM owner, bukan ke grup ini.'
            }, { quoted: message });
        }

        await setReaction(sock, chatId, message, '✅');
        console.log(
            `[BACKUP] ${result.fileCount} file, ${formatBytes(result.rawBytes)} → ` +
            `${formatBytes(result.size)}` +
            `${result.includeMedia ? ', media' : ''}${result.includeSecrets ? ', secrets' : ''}`
        );
    } catch (error) {
        console.error('[BACKUP] Error:', error.message);
        await setReaction(sock, chatId, message, '❌');
        await sock.sendMessage(chatId, {
            text: `❌ *Backup gagal*\n\n\`${error.message}\``
        }, { quoted: message });
    }
}

module.exports = { backupCommand, isRealOwner, isSelfChat, DEFAULT_MAX_BYTES };
