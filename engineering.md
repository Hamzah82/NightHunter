# Engineering Notes — Night Hunter (WhatsApp Bot)

> Dokumentasi teknis internal. Ditulis untuk engineer (atau AI coding agent) yang baru membuka repo ini. Setelah membaca file ini, kamu seharusnya paham alur kerja, lokasi logic, dan jebakan yang sudah diketahui tanpa perlu re-discover dari nol.
>
> `CLAUDE.md` = ringkasan cepat yang dibaca setiap sesi. `README.md` = panduan pengguna. File ini = detail lengkap.

---

## 1. Apa proyek ini

**Night Hunter** adalah bot WhatsApp berbasis `@whiskeysockets/baileys` (library WhatsApp Web Multi-Device, bukan API resmi). Karakteristik:

- **CommonJS Node.js**, tanpa build step, bundler, atau TypeScript.
- **Tanpa database.** State disimpan sebagai JSON flat di `data/*.json` via `fs.readFileSync`/`writeFileSync`. Tidak ada locking; Node single-threaded membuat race jarang terjadi pada volume rendah.
- **Satu proses, satu entry point**: `index.js`. Tidak ada worker/cluster.
- **Ada test utilitas** (`npm test`, `test:update`, `test:anticall`, `test:soundsticker`), tetapi **tidak ada unit test untuk alur WhatsApp**.
- Repo: `https://github.com/Hamzah82/NightHunter`.

---

## 2. Menjalankan proyek

```bash
npm install                       # atau npm install --legacy-peer-deps (panel)
npm start                         # node index.js
npm run start:optimized           # --max-old-space-size=512 + flag GC

npm test                          # cek sintaks semua .js
npm run test:update               # test update checker (mock git/HTTP)
npm run test:anticall             # test state & pesan anticall
npm run test:soundsticker         # test konfigurasi sound sticker

npm run cleanup                   # hapus temp/tmp > 24 jam
npm run reset-session             # hapus folder session
npm run start:clean               # cleanup + start optimized
npm run start:fresh               # reset session + start
```

Prasyarat sistem:

- Binary `ffmpeg` harus ada di `PATH` (via `fluent-ffmpeg`/`child_process.spawn`; tidak ada `ffmpeg-static`). Dibutuhkan untuk stiker video/GIF animasi, `.attp`, `.crop`, dan fitur multimedia lama.
- Auth pertama kali memakai **pairing code**. **Gotcha:** `phoneNumber` di `index.js` di-hardcode `"911234567890"`, sehingga `pairingCode = !!phoneNumber || ...` selalu `true` dan `printQRInTerminal: !pairingCode` selalu `false`. Jalur QR tidak reachable kecuali `phoneNumber` diubah menjadi string kosong.
- Di terminal interaktif, nomor diminta lewat `readline`. Di non-interaktif (panel), `question()` mengembalikan `settings.ownerNumber || phoneNumber`.
- Kredensial tersimpan di `./session/` (gitignored). Hapus folder untuk paksa re-auth.

---

## 3. Peta struktur direktori

```
index.js            # entry point: koneksi Baileys, auth, reconnect, watchdog, update checker
main.js             # 1437 baris: seluruh dispatch command & alur pesan
settings.js         # identitas bot (nama, owner, versi, dsb)
config.js           # base URL & API key pihak ketiga (global.APIs/APIKeys), load dotenv
commands/*.js       # ~110 modul handler command
lib/*.js            # helper bersama: permission, JSON store, stiker, update, dll.
scripts/*.js        # syntax check & test utilitas
data/*.json         # state flat-file — lihat §7
data/catatan/       # catatan per pengguna (.catat)
data/sesiAI/        # session CS AI per nomor
data/saved_media/   # media .save
data/take_media/    # media .take
session/            # kredensial Baileys (gitignored, auto-dibuat)
tmp/ , temp/        # file sementara media, auto-dibersihkan
assets/             # gambar/aset statis
engineering.md      # <- file ini
CLAUDE.md           # ringkasan arsitektur untuk AI agent
README.md           # panduan pengguna
```

---

## 4. Alur startup (`index.js`, 457 baris)

Urutan eksekusi `node index.js`:

1. `require('./settings')`, lalu `ensureRuntimeData()` dari `lib/runtimeData.js` (membuat `data/` dan semua file state default bila belum ada).
2. Core requires: `@hapi/boom`, `fs`, `chalk`, `file-type`, `path`, `axios`, `awesome-phonenumber`, Baileys, `node-cache`, `pino`, `readline`.
3. Import `{ handleMessages, handleGroupParticipantUpdate, handleStatus, startAutoUpdateChecker }` dari `./main` — satu-satunya titik kontak antara `index.js` dan logic bot.
4. Load `lib/lightweight_store.js` sebagai `store` (pengganti `makeInMemoryStore` yang dihapus dari Baileys baru). `store.readFromFile()` sekali di awal; `setInterval(() => store.writeToFile(), settings.storeWriteInterval || 10000)`.
5. **Memory watchdog** (satu timer, tiap 60 detik):
   - panggil `global.gc()` bila Node dijalankan dengan `--expose-gc`;
   - jika `MEMORY_LIMIT_MB > 0` dan RSS melewati batas → simpan store → `process.exit(1)`.
   - Tidak ada restart internal. Andalkan PM2/panel/systemd. Tanpa supervisor, bot mati total setelah exit.
6. `global.botname = "NIGHT HUNTER"`, `global.themeemoji = "•"`.
7. `data/owner.json` dibaca sekali — **hanya untuk console.log kosmetik**, bukan permission check.
8. `startXeonBotInc()` (nama historis dari fork asal):
   - `fetchLatestBaileysVersion()`, `useMultiFileAuthState('./session')`.
   - `makeWASocket({...})` dengan `printQRInTerminal: !pairingCode`, `msgRetryCounterCache`, `getMessage` yang di-backing `store.loadMessage` (dibutuhkan Baileys untuk retry kirim).
   - `creds.update` → `saveCreds`; `store.bind(sock.ev)`.

### Event listener

| Event | Handler | Catatan |
|---|---|---|
| `messages.upsert` | Unwrap `ephemeralMessage` → `status@broadcast` ke `handleStatus` → blok DM saat mode privat → skip ID buatan Baileys (`BAE5`, length 16) → clear `msgRetryCounterCache` → `handleMessages` dengan try/catch. | Cek `!sock.public` hanya untuk DM; mode publik/privat sebenarnya dicek di `main.js` via `lib/chatMode.js`. |
| `status.update`, `messages.reaction` | `handleStatus`. | Total `handleStatus` terpasang di 3 titik event (upsert + 2 ini). |
| `group-participants.update` | `handleGroupParticipantUpdate`. | Join/leave/promote/demote. |
| `call` | Anticall inline: baca state `commands/anticall.js`, reject call, kirim alasan, blokir setelah `MAX_CALLS` (spam). | Logic eksekusi ada di `index.js`, bukan `commands/anticall.js`. |
| `messages.update` | Log pesan keluar yang ditolak server (`status === 0`, mis. 463 reachout timelock). | `sendMessage` tetap resolve; satu-satunya jejak ada di sini. |
| `connection.update` | Log QR/connecting/open/close; saat open: ghost presence `unavailable`, banner, `startAutoUpdateChecker(sock)`; saat close: reconnect 5 detik, hapus `session/` bila `loggedOut`/401. | Ada dua loop restart bersarang (outer catch + close handler). |
| `SIGTERM`/`SIGINT` | `gracefulShutdown` → simpan store → exit. | |

### Auth flow

- **Pairing code** (default): bersihkan nomor non-digit → validasi `awesome-phonenumber` → `setTimeout` 3 detik → `requestPairingCode` → format `XXXX-XXXX`.
- **QR code**: opsi ada, tetapi tidak reachable dengan konfigurasi default (lihat §2).

---

## 5. Alur pesan masuk (`main.js`, 1437 baris)

`main.js` adalah satu-satunya tempat logic command. Semua `commands/*.js` di-`require` di atas file, lalu didispatch lewat satu `switch (true)` besar.

### Timer cleanup duplikat

Baris awal `main.js` mengarahkan `TMPDIR`/`TEMP`/`TMP` ke `./temp` dan memasang `setInterval` pembersih file > 3 jam. `lib/tempCleanup.js` punya logic serupa (interval 1 jam) tetapi **tidak di-require di mana pun** saat ini. Kalau kebijakan cleanup diubah, ubah di `main.js` (dan `lib/tempCleanup.js` bila nanti dipakai).

### Urutan `handleMessages(sock, messageUpdate, printLog)`

1. Guard: `type !== 'notify'` atau pesan kosong → return.
2. `handleAutoread`.
3. `storeMessage()` untuk antidelete; `protocolMessage.type === 0` → `handleMessageRevocation` → return.
4. `captureViewOnce(sock, message)` — cache pasif view-once (selalu jalan, lihat §13).
5. Hitung `chatId`, `senderId`, `isGroup`, `senderIsSudo`, `senderIsOwnerOrSudo`.
6. Shortcut tombol interaktif (button response).
7. Bangun dua teks:
   - `userMessage` — lowercase, untuk matching switch.
   - `rawText` — casing asli, untuk `.tag`, `.hidetag`, `.setgdesc`, `.setgname`, `.repack`, `.jarvis`.
8. Log command bila prefix `.`.
9. Resolve mode chat: `getChatMode(chatId).isPublic` — override lokal menang atas global. **Tidak early-return** agar moderasi tetap jalan.
10. Rekam pesan owner (`fromMe`) di chat pribadi ke session CS AI via `recordOwnerMessage`.
11. Cek banned (`isBanned`) dan bukan `.unban` → (10% kemungkinan) balas → return.
12. Cek pending selection `.take` (balasan angka) → `resolveTakeSelection` → return.
13. Shortcut tic-tac-toe (digit tunggal / `surrender`).
14. `incrementMessageCount` (skip `fromMe`).
15. Moderasi grup untuk **semua** pesan grup: `handleBadwordDetection`, `Antilink` dari `lib/antilink.js`.
16. PM blocker: DM non-owner/sudo saat aktif → kirim pesan, block, return.
17. Cabang non-command:
    - grup: `handleAutotypingForMessage`, `handleTagDetection`, `handleMentionDetection` (selalu), `handleChatbotResponse` hanya jika `isPublic || isOwnerOrSudoCheck`;
    - privat: CS AI auto-reply bila `jarvis.json` valid dan pengirim bukan `fromMe`/newsletter/broadcast.
18. Mode privat: command dari non-owner/sudo → return.
19. Array permission (dicek sebelum switch):
    ```js
    const adminCommands = ['.mute', '.unmute', '.ban', '.unban', '.promote', '.demote', '.kick',
                            '.tagnotadmin', '.antilink', '.antitag', '.setgdesc', '.setgname', '.setgpp'];
    const ownerCommands = ['.mode', '.autostatus', '.antidelete', '.cleartmp', '.setpp', '.clearsession',
                            '.areact', '.autoreact', '.autotyping', '.autoread', '.pmblocker', '.clonegb',
                            '.save', '.get', '.notes', '.blocklist', '.unblock', '.take', '.ai',
                            '.checkupdate', '.cekupdate', '.update', '.settings'];
    ```
    `.tagall` dan `.hidetag` sengaja **tidak** ada di `adminCommands`; permission-nya ditangani di modul masing-masing.
20. Gating admin: `isAdmin(sock, chatId, senderId)`; tolak bila bot bukan admin. Subset `.mute/.unmute/.ban/.unban/.promote/.demote` juga butuh sender admin atau `fromMe`.
21. Gating owner: tolak bila bukan `fromMe`/owner/sudo.
22. `switch (true)` — 100+ case. Beberapa command punya cek permission tambahan inline (mis. `.welcome`/`.goodbye`, `.antilink`, `.ban`).
23. `default:` untuk pesan grup ber-`.` yang tidak dikenali → jalankan ulang trio chatbot/antitag/mention. Tidak dobel dengan step 17 karena step 17 hanya pesan tanpa `.`.
24. Setelah switch: `showTypingAfterCommand` bila `commandExecuted !== false`; `addCommandReaction` untuk semua pesan ber-prefix `.`.
25. Seluruh fungsi dibungkus try/catch → fallback "Failed to process command".

### `handleGroupParticipantUpdate`

Guard non-grup → baca mode via `getChatMode` → promote/demote (diumumkan hanya saat public) → `handlePromotionEvent`/`handleDemotionEvent`; add/remove (selalu diumumkan) → `handleJoinEvent`/`handleLeaveEvent`.

### Export `main.js`

```js
module.exports = {
  handleMessages,
  handleGroupParticipantUpdate,
  handleStatus: async (sock, status) => await handleStatusUpdate(sock, status),
  startAutoUpdateChecker,
  stopAutoUpdateChecker,
  runUpdateCheck
};
```

---

## 6. Cara menambah command baru

Selalu menyentuh tiga tempat (tidak ada auto-registration):

1. **`commands/<nama>.js`** — modul baru, export handler.
2. **`main.js`**:
   - tambah `require('./commands/<nama>')`;
   - tambah `case` di switch;
   - tambahkan prefix ke `adminCommands`/`ownerCommands` **atau** implementasikan cek permission di modul command (pilih satu pola, jangan campur tanpa alasan).
3. **`commands/help.js`** — tambah baris di template menu statis.

Prefix `.` hardcoded, bukan settings-driven.

---

## 7. Persistensi (`data/*.json`)

| File | Bentuk | Dipakai oleh | Catatan |
|---|---|---|---|
| `banned.json` | `["<jid>", ...]` | `lib/isBanned.js` | Array flat. |
| `owner.json` | `["<nomor>", ...]` | `index.js` | Seed dari `settings.ownerNumber`; hanya untuk console.log kosmetik. |
| `premium.json` | `[]` | **Tidak ada** | Dead file; tidak ada fitur premium. |
| `messageCount.json` | `{ isPublic: bool, messageCount: {}, "<chatJid>": { "<userJid>": count } }` | `main.js`, `lib/chatMode.js` | Dwifungsi: mode global + counter `.topmembers`. |
| `chatMode.json` | `{ "<chatId>": { isPublic, updatedAt } }` | `lib/chatMode.js` | Override mode per chat (`.mode ... local`). |
| `aiDisabled.json` | `{ globalEnabled: bool, disabledList: ["<jid>", ...] }` | `commands/csbot.js` | Format lama (array) masih dibaca sebagai `globalEnabled=true` + list. |
| `autoStatus.json`, `autoread.json`, `autotyping.json`, `antidelete.json` | `{ enabled: bool, ... }` | modul `commands/` masing-masing | Toggle global. |
| `warnings.json` | `{ "<groupJid>": { "<userJid>": count } }` | `commands/warn.js` | Counter `.warn` manual. |
| `userGroupData.json` | `{ users, groups, antilink, antibadword, antitag, warnings, sudo, welcome, goodbye, chatbot, autoReaction }` | `lib/index.js` | **`warnings` di sini terpisah dari `warnings.json`** dan tidak saling akumulasi. |
| `mention.json` | `{ enabled, assetPath, type }` | `commands/mention.js` | Config `.mention`. |
| `takeCache.json` | array record | `lib/takeCache.js` | Metadata media `.take`. |
| `updateState.json` | `{ lastSeenCommit, notifiedJids, notifiedAt }` | `lib/updateChecker.js` | State notifikasi update. |

File yang dibuat saat command terkait pertama dipakai: `pmblocker.json`, `anticall.json`, `saved.json`, `saved_media/`, `take_media/`.

Semua file default di atas didaftarkan di `DEFAULTS` (`lib/runtimeData.js`) kecuali `pmblocker.json`, `anticall.json`, `saved.json`, dan `updateState.json`. File korup di-backup ke `<nama>.json.broken-<timestamp>` lalu dibuat ulang.

---

## 8. Referensi cepat `lib/*.js`

| File | Isi / fungsi utama |
|---|---|
| `lib/isAdmin.js` | `isAdmin(sock, chatId, senderId)` → `{isSenderAdmin, isBotAdmin}`. Normalisasi JID/LID berlapis. |
| `lib/isOwner.js` | `isOwnerOrSudo(senderId, sock, chatId)` — cek `settings.ownerNumber`, LID bot sendiri, fallback `isSudo`. |
| `lib/isBanned.js` | `isBanned(userId)` — baca `data/banned.json`. |
| `lib/index.js` | "Database" JSON untuk `data/userGroupData.json`: get/set/remove antilink, antitag, antibadword; counter warning; CRUD sudo; welcome/goodbye; chatbot. |
| `lib/chatMode.js` | Mode global (`messageCount.json.isPublic`) + override lokal (`chatMode.json`): `getChatMode`, `setGlobalMode`, `setLocalMode`, `clearLocalMode`. |
| `lib/safeJson.js` | `readJson`/`writeJson` dengan fallback aman. |
| `lib/runtimeData.js` | `ensureRuntimeData()` — buat `data/`, subfolder, dan file default saat boot; backup file korup. |
| `lib/antilink.js` | `{ Antilink }` — **logic anti-link yang benar-benar jalan**, dipanggil untuk tiap pesan grup. Memakai `WARN_COUNT` dari `config.js`. |
| `lib/antilinkHelper.js` | **Tidak direferensikan** — helper untuk `data/antilinkSettings.json` yang tidak pernah ada. Dead module. |
| `lib/antibadword.js` | `handleAntiBadwordCommand` + `handleBadwordDetection`. |
| `lib/lightweight_store.js` | Pengganti `makeInMemoryStore`; persist contacts/chats/pesan ke `baileys_store.json`, dibatasi `settings.maxStoreMessages`. |
| `lib/myfunc.js` | `smsg()` (dekorasi pesan: `.reply()`, `.quoted`, `.download()`), `getBuffer`, `isUrl`, `parseMention`, `getGroupAdmins`, formatter. |
| `lib/myfunc2.js` | HTTP/upload helper yang tumpang tindih dengan `lib/uploader.js`. |
| `lib/uploader.js` | `TelegraPh`, `UploadFileUgu`, `webp2mp4File`, `floNime`. |
| `lib/uploadImage.js` | `uploadImage(buffer)` — qu.ax, fallback telegra.ph. |
| `lib/exif.js`, `lib/sticker.js`, `lib/converter.js` | Pipeline stiker/video. `lib/sticker.js` punya implementasi alternatif (`sticker2`...`sticker6`) yang sebagian dead/broken (`sticker5` memakai `wa-sticker-formatter` yang tidak ada di `package.json`). |
| `lib/soundSticker.js` | Pipeline sound sticker (video + audio) dan patch proto Baileys. |
| `lib/tempCleanup.js` | `cleanupTempFiles()` — tidak di-require saat ini; logic aktif ada inline di `main.js`. |
| `lib/tictactoe.js` | Class `TicTacToe` (bitboard). |
| `lib/reactions.js` | `addCommandReaction` + `handleAreactCommand`. |
| `lib/messageConfig.js` | Export `channelInfo`; dipakai beberapa command, **bukan** oleh `main.js` yang punya salinan sendiri. |
| `lib/welcome.js` | `handleWelcome`/`handleGoodbye` untuk toggle command; dipakai `commands/welcome.js`/`commands/goodbye.js`. Event join/leave ada di modul `commands/`. |
| `lib/ytdl2.js` | `YTDownloader` singleton — memakai `@distube/ytdl-core` yang **tidak ada di `package.json`** (hanya transitive). |
| `lib/takeCache.js` | Cache view-once/status (`takeCache.json` + `take_media/`), maks 5 record per sender, resolusi LID, `sweepOrphans` tiap 30 menit. |
| `lib/takeCapture.js` | `captureViewOnce` + `captureStatus` — download pasif tanpa ack/receipt. |
| `lib/pendingSelection.js` | Map in-memory TTL 60 detik untuk seleksi multi-match `.take`. |
| `lib/groupFinder.js` | `findGroupsByName(sock, query)` via `groupFetchAllParticipating()`. |
| `lib/documentConverter.js` | Konversi dokumen untuk `.convert`. |
| `lib/mediaDownloader.js` | Helper download media. |
| `lib/updateChecker.js` | `createUpdateChecker` — cek commit & kirim notifikasi (lihat §15). |

---

## 9. Konfigurasi — 3 file yang gampang tertukar

| File | Isi | Catatan |
|---|---|---|
| `settings.js` | Identitas bot & default behavior | `packname`, `botName`, `botOwner`, `ownerNumber` (fallback `OWNER_NUMBER`), `giphyApiKey`/`telegramBotToken` (fallback env), `soundStickerMaxSeconds`, `maxStoreMessages`, `storeWriteInterval`, `version`, `updateZipUrl`. **`commandMode` dead** — mode asli dari `lib/chatMode.js`. |
| `config.js` | Base URL & API key pihak ketiga | `dotenv` di-load; `global.APIs` (xteam/dzx/lol/violetics/neoxr/zenzapis/akuari/dst); `global.APIKeys` dari env; export `WARN_COUNT: 3` (dipakai `lib/antilink.js`). |
| `commands/settings.js` | **Bukan konfigurasi** | Handler command `.settings`, membaca `data/*.json`. |

---

## 10. Dead code & jebakan yang diketahui

1. `lib/antilinkHelper.js` — tidak direferensikan di mana pun; helper untuk file `data/antilinkSettings.json` yang tidak pernah dibuat.
2. `commands/antilink.js` hanya handler command (sudah bersih); jalur anti-link nyata ada di `lib/antilink.js`.
3. `data/premium.json` — dead file.
4. `data/owner.json` — hampir dead (console.log kosmetik).
5. Logic cleanup temp duplikat: `main.js` inline (aktif) vs `lib/tempCleanup.js` (tidak di-require).
6. Object `channelInfo` duplikat: `lib/messageConfig.js` (dipakai beberapa command) vs salinan lokal di `main.js` dan `index.js`.
7. Dua counter warning independen: `data/warnings.json` (manual) vs `userGroupData.json.warnings` (moderasi otomatis). Tidak saling akumulasi.
8. `lib/ytdl2.js` — `mp3` didefinisikan dua kali (static field vs instance method); versi static tidak ter-reach lewat singleton. Memakai `@distube/ytdl-core` yang tidak ada di `package.json`.
9. `settings.js` `commandMode` — dead.
10. `lib/sticker.js` — `sticker2`/`sticker5` bermasalah (`conn`/`module.exports.support` belum di-assign; `wa-sticker-formatter` tidak terpasang).
11. Dua fork `ytdl-core` dipakai bersamaan: `ytdl-core` (package.json & main.js) dan `@distube/ytdl-core` (lib/ytdl2.js, transitive).
12. Pairing-code hardcoded selalu aktif; jalur QR tidak reachable (lihat §2).
13. `commandExecuted` tidak konsisten di-set `true`; hanya memengaruhi indikator typing.
14. `lib/tempCleanup.js` tidak dipakai; jangan mengira cleanup hanya jalan 1 jam sekali.
15. `data/premium.json` dibuat ulang oleh `runtimeData.js` meski tidak dipakai — jangan bingung saat melihatnya.

---

## 11. Riwayat perubahan penting

- **Rebrand**: *Knight Bot* / *KnightBot* → **Night Hunter**; package `knightbot` → `nighthunter`.
- **Rebrand pembuat**: *Professor* / *Mr Unique Hacker* → **Hoznyx**.
- **URL GitHub**: `mruniquehacker/Knightbot-MD` → `Hamzah82/NightHunter`.
- **`.tagall` & `.hidetag`**: dihapus dari `adminCommands`; requirement bot-admin dihapus; sender check menjadi admin **atau** `message.key.fromMe`.
- **`.clonegb`**: command owner/sudo untuk membuat grup baru yang meniru grup asal (nama, deskripsi, foto, member) memakai API Baileys normal.
- **`.vv` → `.take`, `.take` lama → `.repack`**: `.take` kini mengambil view-once **dan** status; fitur ganti pack stiker pindah ke `.repack`/`.steal`.
- **Mode lokal**: `.mode public|private local` dan `.mode reset` ditambahkan; state di `data/chatMode.json`.
- **CS AI**: auto-reply chat pribadi dengan debounce 60 detik, session per nomor di `data/sesiAI/`, perekaman pesan owner untuk gaya bicara, toggle global + daftar nonaktif.
- **Setting permanen**: `data/*.json` tidak di-track git; `lib/runtimeData.js` membuat file default saat boot; `.update` mem-backup dan me-restore `data/`.
- **`.update`**: selalu menjalankan `npm install` (Git & ZIP), fallback `--legacy-peer-deps`, restart `pm2 <pm_id>`.
- **Notifikasi update**: fallback Atom feed agar tidak kena rate limit GitHub API anonim.
- **Anticall**: mengirim alasan, blokir hanya setelah spam (`MAX_CALLS`).
- **Sound sticker**: durasi mengikuti video asli; FPS tidak dibatasi; `settings.soundStickerMaxSeconds = 0` berarti ikut durasi video.

---

## 12. Cara verifikasi manual

1. `npm test` — cek sintaks semua file `.js`.
2. `node -e "require('./main.js')"` / `require('./settings.js')` — pastikan module ter-load tanpa throw.
3. Jalankan bot (`npm start`) dan uji command dari WhatsApp asli, terutama yang menyentuh `contextInfo`, reply, view-once, atau status.
4. Jika tidak bisa mengakses WhatsApp asli, **katakan eksplisit** bahwa perubahan belum diverifikasi end-to-end. Jangan klaim "sudah berfungsi" hanya dari syntax check.

Test otomatis yang tersedia:

```bash
npm run test:update
npm run test:anticall
npm run test:soundsticker
```

---

## 13. Sistem `.take` — cache & pemilihan target

### `lib/takeCache.js`

- Path: `data/takeCache.json` + `data/take_media/`.
- Maksimal `MAX_PER_SENDER = 5` record per sender; record terlama dihapus beserta medianya.
- Fungsi: `capture`, `getLatestBySender`, `getLatestBySenderResolved` (sadar LID), `getLatestByChat`, `sweepOrphans` (tiap 30 menit).

### `lib/takeCapture.js`

- `captureViewOnce(sock, message)` — **unconditional**, dipanggil untuk setiap pesan. Deteksi `viewOnceMessageV2`, `viewOnceMessage`, `viewOnceMessageV2Extension`, dan flag `imageMessage.viewOnce`/`videoMessage.viewOnce`.
- `captureStatus(sock, status)` — capture pasif status (`status@broadcast`): image/video/text. Tidak pernah `readMessages`/`react`.
- Debug: `TAKE_DEBUG=1` → log payload mentah ke `/tmp/take_debug.log`.

### `commands/take.js`

1. **Reply mode**: reply ke foto/video/view-once/status → download → kirim ke DM owner (`sock.user.id`). Status teks diteruskan langsung.
2. **Target mode** (`.take vo <nomor|nama grup>`, `.take status <nomor|nama grup>`):
   - nomor dinormalisasi → `classifyTarget` → `getLatestBySenderResolved`;
   - nama grup via `findGroupsByName`; >1 match → daftar bernomor + `pendingSelection` (TTL 60 detik);
   - hasil selalu dikirim ke DM owner; chat asal hanya menerima konfirmasi generik.

---

## 14. Sistem `.save` / `.get` / `.notes`

- Metadata: `data/saved.json` (key lowercase).
- Media: `data/saved_media/`.
- Migrasi format lama otomatis (`migrateLegacyFormat()`).
- Command: `.save <judul>` (reply media/teks), `.get <judul>`, `.notes list`, `.notes del <judul>`, `.notes clear`.
- Hapus catatan: hanya pemilik atau owner/sudo.

---

## 15. Sistem `.update` — Git & ZIP

`commands/update.js`:

### Mode Git (jika `.git/` ada)

1. Backup `data/` ke `tmp/data-backup-<timestamp>`.
2. `git fetch --all --prune`.
3. `git reset --hard <sha>` (SHA divalidasi).
4. `git clean -fd -e 'assets/mention_custom.*' -e 'data'`.
5. Restore `data/`.
6. `npm install --no-audit --no-fund`; fallback `--legacy-peer-deps`.
7. Restart.

### Mode ZIP (fallback)

- Unduh `settings.updateZipUrl` atau `UPDATE_ZIP_URL`.
- Ekstrak via `unzip`, `7z`, atau `busybox unzip`.
- Validasi `package.json` di arsip sebelum menyalin.
- Salin tanpa menimpa `node_modules`, `.git`, `session`, `tmp`, `temp`, `data`, `baileys_store.json`.
- Preserve `ownerNumber` & `botOwner` dari `settings.js`.
- `npm install` + restart.

### Restart

`pm2 restart <process.env.pm_id>` → `pm2 restart all` → `process.exit(0)` (panel auto-restart).

### Notifikasi update (`lib/updateChecker.js`)

- Dipanggil saat koneksi `open`; cek langsung lalu tiap 2 menit.
- Sumber commit: `git fetch origin main` → `git ls-remote` → GitHub REST (hanya jika `GITHUB_TOKEN`) → Atom feed `commits/main.atom`.
- Target: `UPDATE_NOTIFY_JID` → `OWNER_NUMBER` → JID bot sendiri.
- State `data/updateState.json`: `lastSeenCommit`, `notifiedJids`, `notifiedAt`. Pengiriman dicatat per target.
- Instalasi ZIP tanpa state: cek pertama mengirim "Commit Terbaru" sekali.
- `.checkupdate` (owner/sudo), `.checkupdate test`.

---

## 16. `.blocklist` & `.unblock` — resolusi LID

- `resolveBlockedJid(sock, input)` — cocokkan digit dengan JID yang ter-block via `sock.fetchBlocklist()`.
- `describeBlockedJids(sock, blocked)` — resolve `@lid` ke nomor asli via `sock.signalRepository.lidMapping.getPNsForLIDs()`.
- `.unblock <nomor>` atau reply/mention → `sock.updateBlockStatus(targetJid, 'unblock')`.

---

## 17. Command AI

### `.jarvis` — OpenAI-compatible

`commands/jarvis.js` membaca `jarvis.json` (gitignored; template `jarvis.example.json`):

```json
{
  "api_key": "sk-...",
  "api_url": "https://openrouter.ai/api/v1/chat/completions",
  "model": "gpt-4o-mini",
  "max_tokens": 2048,
  "temperature": 0.7
}
```

Mendukung input teks dan reply ke pesan/media. Error handling untuk auth, rate-limit, server error, koneksi, dan respons HTML.

### CS AI auto-reply — `commands/csbot.js`

- Aktif di **chat pribadi** untuk pesan non-command, non-`fromMe`, bukan newsletter/broadcast.
- Kredensial dari `jarvis.json`; bila kosong/placeholder → auto-reply dilewati tanpa error.
- Session per nomor di `data/sesiAI/<nomor>.json`; history dibatasi **100 pesan terakhir**.
- Debounce **60 detik** setelah pesan terakhir sebelum memanggil API.
- Pesan owner (`fromMe`) direkam sebagai role `owner` agar AI meniru gaya bicara.
- Persona dari `SYSPROMPT.md` (tag `{{{SYSPROMPT_CONTENT}}}`/`{{{SYSPROMPT_END}}}`), fallback prompt bawaan.
- State `data/aiDisabled.json`: `{ globalEnabled, disabledList }`; format array lama tetap dibaca.
- Command `.ai` (owner/sudo): `status`, `stats`, `on/off global`, `on/off <nomor>`, `clear <nomor>`, `clearchat`, `update`.
- PM blocker berjalan sebelum CS AI; owner/sudo tidak di-auto-reply.

### `.chatbot` — AI chatbot grup

`commands/chatbot.js`: toggle `.chatbot on/off` (admin/owner), config di `userGroupData.json.chatbot[chatId]`. Pemicu: mention bot atau reply ke pesan bot. Menyimpan 20 pesan terakhir per user di Map in-memory (hilang saat restart). API `https://zellapi.autos/ai/chatbot`, delay acak 2-5 detik.

### `.gpt` / `.gemini`, `.imagine` / `.flux` / `.dalle`, `.sora`

- `commands/ai.js` — AI chat umum.
- `commands/imagine.js` — text-to-image.
- `commands/sora.js` — AI video.

---

## 18. Command moderator & keamanan

### `.pmblocker`

State di `data/pmblocker.json`. Saat aktif: DM non-owner/sudo → kirim warning → delay 1.5 detik → block.

### `.anticall`

State di `data/anticall.json` (`enabled`, `reason`, `calls`). Eksekusi di `index.js`: reject call → kirim alasan → blokir setelah `MAX_CALLS` panggilan (spam), lalu reset counter.

### `.sudo`

`commands/sudo.js` — `add`/`del`/`list`; state di `userGroupData.json.sudo`. Owner tidak bisa dihapus.

---

## 19. `.mention` & `.setmention`

- `.mention on/off` (owner/sudo), state `data/mention.json`.
- `.setmention` — reply media/teks untuk menetapkan aset; disimpan ke `assets/mention_custom.<ext>` (maks 1 MB).
- Deteksi mention via `contextInfo.mentionedJid` + fallback heuristik `@nomor`.
- Tanpa custom asset → balas `Hi`.

---

## 20. Dokumentasi terkait

- `README.md` — panduan pengguna.
- `CLAUDE.md` — ringkasan arsitektur untuk AI agent.
- `CS_AI_FEATURE.md` — detail CS AI.
- `JARVIS_COMMAND.md` — penggunaan `.jarvis`.
- `JARVIS_SETUP_GUIDE.md` — setup provider AI.
- `TESTING_INSTRUCTIONS.md` — verifikasi manual.
- `SYSPROMPT.md` — persona CS AI.

---

## 21. Ringkasan data files

| File | Isi | Dibuat oleh |
|---|---|---|
| `data/saved.json` | Record `.save`/`.get`/`.notes` | `commands/save.js` |
| `data/saved_media/` | Media tersimpan | `commands/save.js` |
| `data/takeCache.json` | Record `.take` | `lib/takeCache.js` |
| `data/take_media/` | Media cache `.take` | `lib/takeCache.js` |
| `data/mention.json` | Config `.mention` | `commands/mention.js` |
| `data/pmblocker.json` | Config `.pmblocker` | `commands/pmblocker.js` |
| `data/anticall.json` | Config `.anticall` + riwayat panggilan | `commands/anticall.js` |
| `data/antidelete.json` | Config `.antidelete` | `commands/antidelete.js` |
| `data/autoStatus.json` | Config `.autostatus` | `commands/autostatus.js` |
| `data/autoread.json` | Config `.autoread` | `commands/autoread.js` |
| `data/autotyping.json` | Config `.autotyping` | `commands/autotyping.js` |
| `data/messageCount.json` | `isPublic` + counter `.topmembers` | `main.js` |
| `data/chatMode.json` | Override mode per chat | `lib/chatMode.js` |
| `data/aiDisabled.json` | Global flag + daftar nomor nonaktif CS AI | `commands/csbot.js` |
| `data/sesiAI/` | Session CS AI per nomor | `commands/csbot.js` |
| `data/updateState.json` | State notifikasi update | `lib/updateChecker.js` |
| `data/banned.json` | Daftar user ter-ban | `commands/ban.js` |
| `data/warnings.json` | Counter `.warn` manual | `commands/warn.js` |
| `data/userGroupData.json` | Namespaced store | `lib/index.js` |
| `data/owner.json` | Seed owner (console.log) | `lib/runtimeData.js` |
| `data/premium.json` | **Dead file** | `lib/runtimeData.js` |

---

## 22. Jebakan tambahan

1. `main.js` tidak memakai export `channelInfo` dari `lib/messageConfig.js`; ia punya salinan sendiri. Ubah satu tidak mengubah yang lain.
2. `commands/welcome.js`/`commands/goodbye.js` memakai `handleWelcome`/`handleGoodbye` dari `lib/welcome.js` untuk toggle, tetapi event join/leave didefinisikan di modul `commands/` itu sendiri.
3. `captureViewOnce` berjalan untuk semua pesan — bot selalu mengunduh view-once yang lewat. Tidak ada toggle independen; pertimbangkan privasi/legal.
4. `.take vo <nomor>` bergantung pada `sock.signalRepository.lidMapping`; bila Baileys tidak menyediakannya, resolusi LID gagal dan hanya fallback JID nomor.
5. `.save` mengunduh semua media ke `data/saved_media/` (gitignored).
6. `.update` menjalankan `git reset --hard` + `git clean -fd`; perubahan lokal yang belum di-commit hilang.
7. `commands/jarvis.js` menampilkan pesan konfigurasi (bukan crash) bila `jarvis.json` tidak ada/kosong.
8. `commands/chatbot.js` menyimpan riwayat di Map in-memory — hilang saat restart.
9. `commands/mention.js` menyimpan aset ke `assets/` (tidak gitignored); `assets/mention_custom.*` dikecualikan dari `git clean` saat `.update`.
10. Beberapa case memakai `rawText.split(/\s+/)` untuk argumen, sehingga argumen berspasi tidak ter-parse benar. Command lain memakai `slice()`.
11. `MEMORY_LIMIT_MB` default kosong/0 = watchdog tidak pernah exit. Isi hanya jika proses diawasi supervisor.
12. `data/updateState.json` tidak dibuat oleh `runtimeData.js`; dibuat saat update checker pertama menulis state.
