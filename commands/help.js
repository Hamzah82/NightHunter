const settings = require('../settings');
const fs = require('fs');
const path = require('path');

// Teks menu di bawah ini harus mengikuti `switch` di main.js.
// Kalau menambah command baru: daftarkan di sini juga, karena menu ini statis
// (tidak di-generate dari commands/*.js).
// Dibangun saat dipanggil (bukan saat require) supaya global.ytch dari main.js
// sudah terisi.
function buildHelpText() {
    return `
╔═══════════════════╗
   *🤖 ${settings.botName || 'NightHunter-MD'}*
   Version: *${settings.version || '3.0.0'}*
   by ${settings.botOwner || 'Hoznyx'}
   YT : ${global.ytch}
╚═══════════════════╝

*Prefix:* \`.\`  •  🔒 = owner/sudo  •  👮 = admin grup

╔═══════════════════╗
🌐 *General*
║ ➤ .help / .menu / .list / .bot
║ ➤ .ping
║ ➤ .alive
║ ➤ .owner
║ ➤ .tts <teks>
║ ➤ .joke
║ ➤ .quote
║ ➤ .fact
║ ➤ .8ball <pertanyaan>
║ ➤ .weather <kota>
║ ➤ .news
║ ➤ .lyrics <judul lagu>
║ ➤ .translate / .trt <teks> <bahasa>
║ ➤ .ss / .ssweb / .screenshot <link>
║ ➤ .groupinfo / .infogp / .infogrupo
║ ➤ .staff / .admins / .listadmin
║ ➤ .jid
║ ➤ .ppget
║ ➤ .topmembers
║ ➤ .url / .tourl (reply media)
║ ➤ .convert <format> (reply dokumen)
╚═══════════════════╝

╔═══════════════════╗
👮 *Admin Grup*
║ ➤ .ban @user
║ ➤ .unban @user
║ ➤ .promote @user
║ ➤ .demote @user
║ ➤ .kick @user
║ ➤ .mute <menit>
║ ➤ .unmute
║ ➤ .delete / .del (reply pesan)
║ ➤ .warn @user
║ ➤ .warnings @user
║ ➤ .clear
║ ➤ .tag <pesan>
║ ➤ .tagall
║ ➤ .tagnotadmin
║ ➤ .hidetag <pesan>
║ ➤ .antilink
║ ➤ .antibadword
║ ➤ .antitag <on/off>
║ ➤ .chatbot <on/off>
║ ➤ .welcome <on/off>
║ ➤ .goodbye <on/off>
║ ➤ .setgdesc <deskripsi>
║ ➤ .setgname <nama baru>
║ ➤ .setgpp (reply gambar)
║ ➤ .resetlink / .revoke / .anularlink
╚═══════════════════╝

╔═══════════════════╗
🔒 *Owner*
║ ➤ .mode <public/private> [local]
║ ➤ .mode reset (hapus mode lokal chat)
║ ➤ .settings
║ ➤ .backup [media]
║    ↳ full/all (session + API key, wajib di chat pribadi owner)
║ ➤ .update
║ ➤ .checkupdate / .cekupdate
║ ➤ .clearsession / .clearsesi
║ ➤ .cleartmp
║ ➤ .antidelete
║ ➤ .autoread <on/off>
║ ➤ .autotyping <on/off>
║ ➤ .autostatus <on/off>
║ ➤ .autostatus react <on/off>
║ ➤ .autoreact / .areact / .autoreaction <on/off>
║ ➤ .anticall on <alasan>
║ ➤ .anticall off
║ ➤ .anticall status
║ ➤ .anticall reset
║ ➤ .pmblocker <on/off/status>
║ ➤ .pmblocker setmsg <teks>
║ ➤ .setmention (reply pesan)
║ ➤ .mention <on/off>
║ ➤ .setpp (reply gambar)
║ ➤ .clonegb
║ ➤ .ai <on/off/status/clear>
║ ➤ .take (reply media/view-once/status)
║ ➤ .take vo <nomor/nama grup>
║ ➤ .take status <nomor>
║ ➤ .save <judul> (reply pesan)
║ ➤ .get <judul>
║ ➤ .notes list / del <judul> / clear
║ ➤ .blocklist
║ ➤ .unblock <nomor>
║ ➤ .sudo add/del/list <@user|nomor>
║ ➤ .catat masuk/keluar/list/total/export/hapus
╚═══════════════════╝

╔═══════════════════╗
🎨 *Sticker & Gambar*
║ ➤ .sticker / .s (reply gambar/video)
║    ↳ video dengan audio = sound sticker 🔊 (audio + animasi sync)
║ ➤ .simage (reply stiker)
║ ➤ .repack / .steal <packname>
║    ↳ audio sound sticker ikut dipertahankan 🔊
║ ➤ .tgsticker / .stickertelegram / .telesticker / .tg <link>
║ ➤ .emojimix / .emix <emoji1>+<emoji2>
║ ➤ .attp <teks>
║ ➤ .blur (reply gambar)
║ ➤ .crop (reply gambar)
║ ➤ .meme
║ ➤ .removebg / .rmbg / .nobg
║ ➤ .remini / .enhance / .upscale
║ ➤ .igs <link instagram>
║ ➤ .igsc <link instagram>
╚═══════════════════╝

╔═══════════════════╗
🖼️ *Pies*
║ ➤ .pies <negara>
║ ➤ .china
║ ➤ .indonesia
║ ➤ .japan
║ ➤ .korea
║ ➤ .india
║ ➤ .malaysia
║ ➤ .thailand
╚═══════════════════╝

╔═══════════════════╗
🎮 *Game*
║ ➤ .tictactoe / .ttt @user
║ ➤ .move <1-9>
║ ➤ .surrender
║ ➤ .hangman
║ ➤ .guess <huruf>
║ ➤ .trivia
║ ➤ .answer <jawaban>
║ ➤ .truth
║ ➤ .dare
╚═══════════════════╝

╔═══════════════════╗
🤖 *AI*
║ ➤ .gpt <pertanyaan>
║ ➤ .gemini <pertanyaan>
║ ➤ .jarvis <pertanyaan>
║ ➤ .imagine / .dalle <prompt>
║ ➤ .flux <prompt>
║ ➤ .sora <prompt>
║    ↳ toggle AI global: .ai (owner)
╚═══════════════════╝

╔═══════════════════╗
🎯 *Fun*
║ ➤ .compliment @user
║ ➤ .insult @user
║ ➤ .flirt
║ ➤ .shayari / .shayri
║ ➤ .goodnight / .lovenight / .gn
║ ➤ .roseday
║ ➤ .character @user
║ ➤ .wasted @user
║ ➤ .ship @user
║ ➤ .simp @user
║ ➤ .stupid / .iss / .itssostupid @user [teks]
╚═══════════════════╝

╔═══════════════════╗
🔤 *Textmaker*
║ ➤ .metallic <teks>
║ ➤ .ice <teks>
║ ➤ .snow <teks>
║ ➤ .impressive <teks>
║ ➤ .matrix <teks>
║ ➤ .light <teks>
║ ➤ .neon <teks>
║ ➤ .devil <teks>
║ ➤ .purple <teks>
║ ➤ .thunder <teks>
║ ➤ .leaves <teks>
║ ➤ .1917 <teks>
║ ➤ .arena <teks>
║ ➤ .hacker <teks>
║ ➤ .sand <teks>
║ ➤ .blackpink <teks>
║ ➤ .glitch <teks>
║ ➤ .fire <teks>
╚═══════════════════╝

╔═══════════════════╗
📥 *Downloader*
║ ➤ .play <judul lagu>
║ ➤ .music <judul lagu>
║ ➤ .song / .mp3 / .ytmp3 <judul lagu>
║ ➤ .spotify <query>
║ ➤ .video / .youtube <judul/link>
║ ➤ .instagram / .insta / .ig <link>
║ ➤ .facebook / .fb <link>
║ ➤ .tiktok / .tt <link>
╚═══════════════════╝

╔═══════════════════╗
🧩 *MISC*
║ ➤ .heart
║ ➤ .horny
║ ➤ .circle
║ ➤ .lgbt
║ ➤ .lolice
║ ➤ .its-so-stupid
║ ➤ .namecard
║ ➤ .oogway
║ ➤ .oogway2
║ ➤ .simpcard
║ ➤ .tonikawa
║ ➤ .tweet
║ ➤ .ytcomment
║ ➤ .comrade
║ ➤ .gay
║ ➤ .glass
║ ➤ .jail
║ ➤ .passed
║ ➤ .triggered
╚═══════════════════╝

╔═══════════════════╗
🖼️ *Anime*
║ ➤ .nom
║ ➤ .poke
║ ➤ .cry
║ ➤ .kiss
║ ➤ .pat
║ ➤ .hug
║ ➤ .wink
║ ➤ .facepalm / .face-palm
║ ➤ .animu <query>
║ ➤ .animuquote
║ ➤ .loli
╚═══════════════════╝

╔═══════════════════╗
💻 *Github*
║ ➤ .git
║ ➤ .github
║ ➤ .sc
║ ➤ .script
║ ➤ .repo
╚═══════════════════╝
`;
}

async function helpCommand(sock, chatId, message) {
    const helpMessage = buildHelpText();

    // Caption media dibatasi WhatsApp (1024 karakter), sedangkan menu jauh
    // lebih panjang. Jadi gambar dikirim dengan caption pendek, lalu teks menu
    // menyusul sebagai pesan terpisah supaya tidak terpotong.
    const CAPTION_LIMIT = 1000;
    const title = `*${settings.botName || 'NightHunter-MD'}* v${settings.version || '3.0.0'}`;
    const contextInfo = { forwardingScore: 1, isForwarded: true };

    try {
        const imagePath = path.join(__dirname, '../assets/bot_image.jpg');
        const hasImage = fs.existsSync(imagePath);
        const useCaption = helpMessage.length <= CAPTION_LIMIT;

        if (hasImage) {
            await sock.sendMessage(chatId, {
                image: fs.readFileSync(imagePath),
                caption: useCaption ? helpMessage : `${title}\n\n_Daftar command dikirim di pesan berikutnya._`,
                contextInfo
            }, { quoted: message });

            if (!useCaption) {
                await sock.sendMessage(chatId, { text: helpMessage, contextInfo });
            }
        } else {
            console.error('Bot image not found at:', imagePath);
            await sock.sendMessage(chatId, { text: helpMessage, contextInfo });
        }
    } catch (error) {
        console.error('Error in help command:', error);
        await sock.sendMessage(chatId, { text: helpMessage });
    }
}

module.exports = helpCommand;
module.exports.buildHelpText = buildHelpText;
