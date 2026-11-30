# CLAUDE.md

Panduan ini untuk AI coding agent yang bekerja di repo ini. Untuk detail lengkap, baca [`engineering.md`](engineering.md); untuk panduan pengguna, baca [`README.md`](README.md).

## Ringkasan Proyek

Night Hunter adalah bot WhatsApp berbasis `@whiskeysockets/baileys` (Multi-Device). Aplikasi **CommonJS Node.js satu proses**, tanpa build step, tanpa bundler, tanpa TypeScript, dan tanpa database. Semua state disimpan sebagai file JSON di `data/`.

- Entry point: `index.js` (457 baris) — koneksi Baileys, auth, reconnect, watchdog, update checker.
- Logic utama: `main.js` (1437 baris) — dispatch command dan seluruh alur pesan.
- Command: `commands/*.js`, helper: `lib/*.js`.
- Repo: `https://github.com/Hamzah82/NightHunter`.

## Perintah

```bash
npm install                       # instalasi normal
npm install --legacy-peer-deps    # npm run install:panel (hosting panel)
npm start                         # node index.js
npm run start:optimized           # hemat RAM (--max-old-space-size=512 + GC flags)

npm test                          # cek sintaks semua .js (scripts/syntax-check.js)
npm run test:update               # test update checker (mock git/HTTP)
npm run test:anticall             # test state & pesan anticall
npm run test:soundsticker         # test konfigurasi sound sticker

npm run cleanup                   # hapus temp/tmp > 24 jam
npm run reset-session             # hapus folder session
npm run start:clean               # cleanup + start optimized
npm run start:fresh               # reset session + start
```

Catatan:

- `ffmpeg` sistem harus ada di `PATH` untuk stiker video/GIF animasi, `.attp`, `.crop`, dan fitur multimedia lama.
- Autentikasi memakai **pairing code**. Di terminal interaktif nomor diminta; di non-interaktif dipakai `OWNER_NUMBER`/`settings.ownerNumber`. Jalur QR tidak aktif karena `phoneNumber` di `index.js` selalu non-kosong.
- Kredensial WhatsApp ada di `session/` (gitignored). Hapus folder untuk memaksa re-auth.
- `data/*.json` tidak di-track git (kecuali seed `data/owner.json`) dan dibuat otomatis oleh `lib/runtimeData.js`.

## Arsitektur

### Alur startup (`index.js`)

1. `require('./settings')`, lalu `ensureRuntimeData()` dari `lib/runtimeData.js`.
2. Load `lib/lightweight_store.js` sebagai pengganti `makeInMemoryStore`, tulis ke `baileys_store.json` tiap `settings.storeWriteInterval`.
3. Memory watchdog tiap 60 detik: panggil `global.gc()` bila tersedia; jika `MEMORY_LIMIT_MB > 0` dan RSS melewati batas → `store.writeToFile()` lalu `process.exit(1)`. Tidak ada restart internal; andalkan PM2/panel/systemd.
4. `makeWASocket` dengan `useMultiFileAuthState('./session')`, `printQRInTerminal: !pairingCode`.
5. Event yang didaftarkan:
   - `creds.update` → `saveCreds`
   - `messages.update` → log pesan keluar yang ditolak server (status `0`, mis. 463 reachout timelock)
   - `connection.update` → log QR/connecting/open/close, ghost presence `unavailable`, banner, `startAutoUpdateChecker(sock)` saat open; reconnect 5 detik; hapus `session/` saat `loggedOut`/401
   - `call` → logic anticall inline (reject, kirim alasan, blokir setelah `MAX_CALLS`)
   - `messages.upsert` → routing status, mode privat untuk DM, panggil `handleMessages`
   - `group-participants.update` → `handleGroupParticipantUpdate`
   - `status.update`, `messages.reaction` → `handleStatus`
6. `SIGTERM`/`SIGINT` → simpan store lalu exit.

### Dispatch (`main.js`)

Tidak ada command registry. Semua modul `commands/*.js` di-`require` di atas file, lalu didispatch lewat satu `switch (true)` besar di `handleMessages`.

Urutan penting di `handleMessages`:

1. Guard `type !== 'notify'` / pesan kosong.
2. Autoread, antidelete (`storeMessage`), capture view-once pasif (`captureViewOnce`).
3. Normalisasi teks: `userMessage` (lowercase, untuk matching) dan `rawText` (casing asli).
4. Rekam pesan owner (`fromMe`) ke session CS AI via `recordOwnerMessage`.
5. Cek banned (kecuali `.unban`).
6. Cek pending selection `.take` (balasan angka).
7. Mode chat dari `lib/chatMode.js` (`getChatMode`) — override lokal menang atas global.
8. Game tic-tac-toe, increment message count, moderasi grup (badword, `lib/antilink.js`), pmblocker.
9. Pesan non-command:
   - grup: autotyping, antitag, mention detection, chatbot (jika public/owner)
   - privat: CS AI auto-reply bila `jarvis.json` valid
10. Mode privat memblokir command dari non-owner/sudo.
11. Gate `adminCommands` dan `ownerCommands` (cek `main.js` untuk daftar terbaru).
12. `switch (true)` — 100+ case. Beberapa command punya cek permission tambahan di dalam case.
13. Setelah switch: typing indicator dan auto-reaction.

### Menambah command

Selalu sentuh tiga tempat:

1. `commands/<nama>.js` — handler.
2. `main.js` — `require`, `case` di switch, dan tambahkan ke `adminCommands`/`ownerCommands` bila perlu.
3. `commands/help.js` — teks menu statis (tidak di-generate).

Prefix `.` hardcoded.

## Persistensi

- `data/messageCount.json` — `isPublic` (mode global) + counter `.topmembers`.
- `data/chatMode.json` — override mode per chat.
- `data/userGroupData.json` — store namespaced (antilink, antibadword, antitag, welcome, goodbye, chatbot, sudo, autoReaction, warnings).
- `data/aiDisabled.json` — `{ globalEnabled, disabledList }`.
- `data/sesiAI/` — session CS AI per nomor.
- `data/updateState.json` — state notifikasi update.
- `data/warnings.json` — counter `.warn` manual, **terpisah** dari `userGroupData.json.warnings` yang dipakai moderasi otomatis.
- `data/premium.json` — dead file, tidak ada fitur premium.
- `data/owner.json` — seed dari `settings.ownerNumber`, hanya untuk log kosmetik.

File baru harus ditambahkan ke `DEFAULTS` di `lib/runtimeData.js` agar dibuat saat boot.

## Konfigurasi

- `settings.js` — identitas/perilaku bot. `commandMode` tidak dipakai.
- `config.js` — `global.APIs` dan `global.APIKeys` dari env; export `WARN_COUNT` (dipakai `lib/antilink.js`).
- `commands/settings.js` — handler command `.settings`, **bukan** file konfigurasi.
- `jarvis.json` — kredensial AI (gitignored). Template: `jarvis.example.json`.
- `SYSPROMPT.md` — persona CS AI; tag `{{{SYSPROMPT_CONTENT}}}`/`{{{SYSPROMPT_END}}}` wajib ada.

## Gotcha

- `captureViewOnce` berjalan untuk **semua** pesan, terlepas dari toggle `.antidelete` — bot selalu mengunduh view-once yang lewat.
- CS AI auto-reply memakai debounce **60 detik** setelah pesan terakhir; history per user dibatasi 100 pesan.
- Dua counter warning terpisah tidak saling akumulasi.
- `lib/antilink.js` adalah jalur anti-link yang benar-benar dipakai; `commands/antilink.js` hanya handler command.
- `lib/antilinkHelper.js` dan `data/premium.json` adalah dead code. `lib/welcome.js` **dipakai** oleh `commands/welcome.js`/`commands/goodbye.js` untuk toggle.
- `.update` menjalankan `git reset --hard` + `git clean -fd` (mengecualikan `data` dan `assets/mention_custom.*`), mem-backup `data/`, lalu `npm install`.
- `main.js` punya salinan `channelInfo` sendiri; `lib/messageConfig.js` tidak dipakai di sana.
- Banyak case tidak men-set `commandExecuted = true`; efeknya hanya pada indikator typing, bukan fungsionalitas.

## Verifikasi

- `npm test` untuk cek sintaks seluruh file.
- `node -e "require('./main.js')"` untuk memastikan modul ter-load.
- Untuk perubahan alur pesan/permission/`contextInfo`, jalankan bot dan uji dari WhatsApp asli. Jika tidak bisa, katakan secara eksplisit bahwa perubahan belum diverifikasi end-to-end.
