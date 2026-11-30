# Night Hunter

Bot WhatsApp multifungsi berbasis [Baileys](https://github.com/WhiskeySockets/Baileys) (Multi-Device). Dirancang untuk membantu admin mengelola grup, dengan tambahan fitur AI, multimedia, game, dan tools.

Dikembangkan oleh [Hoznyx](https://github.com/Hamzah82).

> Dokumentasi teknis internal ada di [`engineering.md`](engineering.md). Ringkasan arsitektur untuk AI coding agent ada di [`CLAUDE.md`](CLAUDE.md).

---

## Daftar Isi

- [Fitur](#fitur)
- [Kebutuhan Sistem](#kebutuhan-sistem)
- [Instalasi](#instalasi)
- [Menjalankan Bot](#menjalankan-bot)
- [Konfigurasi](#konfigurasi)
- [Perintah](#perintah)
- [Mode Bot](#mode-bot)
- [Auto-Update](#auto-update)
- [Penyimpanan Data](#penyimpanan-data)
- [Struktur Proyek](#struktur-proyek)
- [Pengujian](#pengujian)
- [Troubleshooting](#troubleshooting)
- [Keamanan](#keamanan)
- [Dokumentasi Lain](#dokumentasi-lain)
- [Lisensi](#lisensi)

## Fitur

- **Manajemen grup**: tagall, hidetag, mute/unmute, kick, promote/demote, warn, antilink, antibadword, antitag, welcome/goodbye, clonegb.
- **AI**: CS AI auto-reply di chat pribadi (`.ai`), chatbot grup (`.chatbot`), `.jarvis`, `.gpt`/`.gemini`, image generation (`.imagine`/`.flux`/`.dalle`), `.sora`.
- **Multimedia**: stiker gambar/video/sound sticker, `.repack`/`.steal`, TTS, YouTube, TikTok, Instagram, Facebook, Spotify, Telegram sticker.
- **Game**: tictactoe, hangman, trivia, truth/dare.
- **Tools**: translate, weather, news, lyrics, github, screenshot web, document converter, remove background, remini.
- **Utilitas**: `.take` (view-once/status), `.save`/`.get`/`.notes`, `.blocklist`/`.unblock`, `.sudo`, `.settings`, `.update`, `.checkupdate`.
- **Otomasi**: antidelete, anticall, autoread, autotyping, autostatus, autoreaction, pmblocker.

## Kebutuhan Sistem

- Node.js **>= 18**
- Git (untuk instalasi dan mode update Git)
- `npm`
- **`ffmpeg`** harus tersedia di `PATH` — hanya dibutuhkan untuk stiker video/GIF animasi, `.attp`, `.crop`, dan beberapa fitur multimedia lama. Stiker dari gambar diproses dengan `sharp`.

Cek ketersediaan ffmpeg:

```bash
ffmpeg -version
```

## Instalasi

```bash
git clone https://github.com/Hamzah82/NightHunter.git
cd NightHunter
npm install
```

Jika hosting panel menolak peer dependency:

```bash
npm install --legacy-peer-deps
# atau
npm run install:panel
```

## Menjalankan Bot

```bash
npm start                 # node index.js
npm run start:optimized   # hemat RAM (--max-old-space-size=512 + flag GC)
npm run cleanup           # hapus file temp/tmp lebih tua dari 24 jam
npm run reset-session     # hapus folder session (paksa login ulang)
npm run start:clean       # cleanup lalu start optimized
npm run start:fresh       # reset session lalu start
```

### Autentikasi

Saat pertama kali dijalankan, bot memakai **pairing code**:

1. Di terminal interaktif, masukkan nomor WhatsApp dengan format internasional tanpa `+` atau spasi, misalnya `6281234567890`.
2. Di lingkungan non-interaktif (panel/hosting), nomor diambil otomatis dari `OWNER_NUMBER` di `.env` atau `ownerNumber` di `settings.js`.
3. Kode 8 digit akan muncul di log. Buka WhatsApp → **Settings → Linked Devices → Link a Device → Enter code**.

Kredensial disimpan di `./session/` (gitignored). Menghapus folder tersebut memaksa autentikasi ulang.

> **Catatan:** jalur scan QR **tidak aktif** dengan konfigurasi default karena `phoneNumber` di `index.js` selalu bernilai non-kosong sehingga `pairingCode` selalu `true`. Untuk mengaktifkan QR, ubah `let phoneNumber = "911234567890"` menjadi string kosong di `index.js`.

## Konfigurasi

### `settings.js`

Identitas dan perilaku default bot:

| Key | Fungsi |
|---|---|
| `packname`, `author` | Metadata pack stiker |
| `botName`, `botOwner` | Nama bot dan pemilik |
| `ownerNumber` | Nomor owner (fallback `OWNER_NUMBER`) |
| `giphyApiKey`, `telegramBotToken` | Fallback dari env |
| `soundStickerMaxSeconds` | Batas durasi sound sticker (0 = ikut video) |
| `maxStoreMessages` | Jumlah pesan per chat yang disimpan di store |
| `storeWriteInterval` | Interval penulisan `baileys_store.json` (ms) |
| `version` | Versi yang tampil di `.menu` |
| `updateZipUrl` | URL ZIP untuk mode update non-Git |

`commandMode` di `settings.js` **tidak dipakai**. Mode publik/privat sebenarnya diatur lewat `.mode` dan disimpan di `data/messageCount.json` + `data/chatMode.json`.

### Environment (`.env`)

Semua nilai opsional. Salin contoh berikut ke `.env` di root project:

```env
# Identitas
OWNER_NUMBER=628xxxxxxxxxx

# Fitur
GIPHY_API_KEY=
TELEGRAM_BOT_TOKEN=
OPENWEATHER_API_KEY=
NEWSAPI_KEY=

# API pihak ketiga (config.js)
XTEAM_API_KEY=
LOLHUMAN_API_KEY=
NEOXR_API_KEY=
VIOLETICS_API_KEY=
ZENZAPIS_API_KEY=
FGMODS_API_KEY=

# Update & operasional
MEMORY_LIMIT_MB=450
UPDATE_NOTIFY_JID=
GITHUB_TOKEN=
UPDATE_ZIP_URL=

# Debug
TAKE_DEBUG=0
```

| Variabel | Keterangan |
|---|---|
| `OWNER_NUMBER` | Nomor owner, dipakai juga saat pairing non-interaktif |
| `TELEGRAM_BOT_TOKEN` | Wajib untuk `.tgsticker`; buat bot via @BotFather |
| `OPENWEATHER_API_KEY` | Tanpa ini `.weather` memakai Open-Meteo/wttr.in |
| `NEWSAPI_KEY` | Tanpa ini `.news` memakai Google News RSS |
| `XTEAM_API_KEY`, dll. | Kunci API pihak ketiga; tanpa key, command terkait bisa gagal |
| `MEMORY_LIMIT_MB` | Auto-restart saat RSS melewati batas (kosong/0 = nonaktif) |
| `UPDATE_NOTIFY_JID` | Target notifikasi update; fallback ke owner dan chat bot |
| `GITHUB_TOKEN` | Opsional; hanya untuk repo private atau rate limit GitHub API |
| `UPDATE_ZIP_URL` | Override URL ZIP untuk `.update` mode non-Git |
| `TAKE_DEBUG` | Set `1` untuk log payload `.take` ke `/tmp/take_debug.log` |

### AI (`.jarvis` dan CS AI)

Kedua fitur memakai kredensial yang sama dari `jarvis.json`:

```bash
cp jarvis.example.json jarvis.json
```

```json
{
  "api_key": "sk-or-v1-xxxxxxxx",
  "api_url": "https://openrouter.ai/api/v1/chat/completions",
  "model": "gpt-4o-mini",
  "max_tokens": 2048,
  "temperature": 0.7
}
```

`jarvis.json` **di-gitignore** karena berisi API key. Jangan pernah commit file ini.

- `.jarvis <pertanyaan>` — tanya AI, bisa juga reply ke pesan/media.
- CS AI auto-reply — aktif otomatis di chat pribadi bila `api_key` dan `api_url` valid.
- Persona CS AI diatur di [`SYSPROMPT.md`](SYSPROMPT.md). Jangan hapus tag `{{{SYSPROMPT_CONTENT}}}` dan `{{{SYSPROMPT_END}}}`.

Detail: [`JARVIS_COMMAND.md`](JARVIS_COMMAND.md), [`JARVIS_SETUP_GUIDE.md`](JARVIS_SETUP_GUIDE.md), [`CS_AI_FEATURE.md`](CS_AI_FEATURE.md).

## Perintah

Prefix command adalah `.` (hardcoded). Daftar lengkap selalu bisa dilihat lewat `.menu` / `.help` / `.list`.

| Kategori | Contoh |
|---|---|
| Umum | `.menu`, `.ping`, `.alive`, `.owner`, `.tts`, `.weather`, `.news`, `.lyrics`, `.translate` |
| Admin grup | `.ban`, `.unban`, `.kick`, `.promote`, `.demote`, `.mute`, `.warn`, `.antilink`, `.antibadword`, `.antitag`, `.welcome`, `.goodbye` |
| Owner | `.mode`, `.settings`, `.update`, `.checkupdate`, `.ai`, `.sudo`, `.blocklist`, `.clearsession`, `.autoread`, `.autotyping`, `.autostatus`, `.pmblocker`, `.anticall` |
| Media/stiker | `.sticker`, `.simage`, `.take`, `.repack`, `.attp`, `.crop`, `.emojimix`, `.tgsticker`, `.removebg`, `.remini` |
| Download | `.play`, `.song`, `.video`, `.spotify`, `.instagram`, `.facebook`, `.tiktok` |
| AI | `.jarvis`, `.gpt`, `.gemini`, `.chatbot`, `.imagine`, `.flux`, `.sora` |
| Game | `.tictactoe`, `.hangman`, `.trivia`, `.truth`, `.dare` |
| Catatan | `.save`, `.get`, `.notes list`, `.notes del`, `.notes clear` |

### `.take`

- Reply ke media/view-once/status → kirim ke DM owner.
- `.take vo <nomor|nama grup>` — ambil view-once terakhir dari target.
- `.take status <nomor|nama grup>` — ambil status terakhir dari target.
- Jika nama grup cocok lebih dari satu, bot menampilkan daftar bernomor; balas dengan angka dalam 60 detik.

### `.ai` (CS AI)

Hanya owner/sudo:

```
.ai                    # bantuan
.ai status             # status global + daftar nomor nonaktif
.ai stats              # statistik session & pesan
.ai on global          # aktifkan global
.ai off global         # nonaktifkan global
.ai off <nomor>        # nonaktifkan nomor tertentu
.ai on <nomor>         # aktifkan kembali nomor tertentu
.ai clear <nomor>      # hapus session user tertentu
.ai clearchat          # hapus semua session
.ai update             # jalankan .update
```

## Mode Bot

- `.mode public` / `.mode private` — mode global untuk semua chat.
- `.mode public local` / `.mode private local` — override hanya untuk chat/grup tempat command dikirim.
- `.mode reset` — hapus override lokal, kembali mengikuti mode global.
- `.mode status` — tampilkan mode global dan mode lokal chat.

Contoh: bot global public, lalu `.mode private local` di satu grup membuat grup itu private tanpa mengubah grup lain.

## Auto-Update

- Bot mengecek commit terbaru setiap 2 menit setelah koneksi WhatsApp terbuka.
- Sumber commit dicoba berurutan: `git fetch` → `git ls-remote` → GitHub API (jika `GITHUB_TOKEN` diisi) → Atom feed `commits/main.atom`.
- Target notifikasi: `UPDATE_NOTIFY_JID` → `OWNER_NUMBER` → chat bot sendiri.
- `.checkupdate` (owner/sudo) untuk cek manual; `.checkupdate test` untuk tes pengiriman.
- `.update` (owner/sudo):
  - Mode Git: backup `data/`, `git fetch`, `git reset --hard`, `git clean -fd` (mengecualikan `data` dan `assets/mention_custom.*`), restore `data/`, lalu `npm install` (fallback `--legacy-peer-deps`).
  - Mode ZIP: unduh `settings.updateZipUrl`/`UPDATE_ZIP_URL`, validasi `package.json`, salin file tanpa menimpa `node_modules`, `.git`, `session`, `tmp`, `temp`, `data`, `baileys_store.json`, lalu `npm install`.
  - Restart: `pm2 restart <pm_id>` → `pm2 restart all` → `process.exit(0)`.

> ⚠️ Mode Git menjalankan `git reset --hard` dan `git clean -fd`. Perubahan lokal yang belum di-commit akan hilang. Backup manual jika perlu.

## Penyimpanan Data

Tidak ada database. Semua state disimpan sebagai JSON di `data/`.

| File | Isi |
|---|---|
| `data/messageCount.json` | Mode global (`isPublic`) + counter `.topmembers` |
| `data/chatMode.json` | Override mode per chat (`.mode ... local`) |
| `data/aiDisabled.json` | `{ globalEnabled, disabledList }` untuk CS AI |
| `data/sesiAI/` | Session CS AI per nomor (satu file per user) |
| `data/antidelete.json`, `anticall.json`, `autoread.json`, `autotyping.json`, `autoStatus.json` | Toggle fitur |
| `data/banned.json`, `premium.json`, `warnings.json` | Daftar ban, premium (tidak dipakai), counter `.warn` |
| `data/userGroupData.json` | Store namespaced: antilink, antibadword, antitag, welcome, goodbye, chatbot, sudo, autoReaction |
| `data/mention.json`, `pmblocker.json` | Config fitur terkait |
| `data/saved.json` + `saved_media/` | Catatan `.save`/`.get`/`.notes` |
| `data/takeCache.json` + `take_media/` | Cache media `.take` |
| `data/updateState.json` | State notifikasi update |
| `data/catatan/` | Catatan per pengguna (`.catat`) |

Aturan penting:

- Semua `data/*.json` **tidak di-track git** (kecuali seed `data/owner.json`), sehingga tidak ter-reset oleh `git pull`, `git reset --hard`, atau `.update`.
- File yang belum ada dibuat otomatis saat boot oleh `lib/runtimeData.js`.
- File korup di-backup ke `<nama>.json.broken-<timestamp>` lalu dibuat ulang dengan default.
- Jangan hapus folder `data/` saat update/deploy, dan jangan jalankan `git clean -fdx` tanpa `-e data`.

## Struktur Proyek

```
index.js              # entry point: koneksi Baileys, auth, reconnect, watchdog, update checker
main.js               # dispatch command & seluruh alur pesan
settings.js           # identitas/perilaku bot
config.js             # base URL & API key pihak ketiga
commands/*.js         # handler tiap command
lib/*.js              # helper: permission, JSON store, stiker, update, dll.
scripts/              # syntax check & test utilitas
data/                 # state runtime (JSON, gitignored)
session/              # kredensial WhatsApp (gitignored)
tmp/ , temp/          # file sementara media (auto-cleanup)
assets/               # gambar/aset statis
engineering.md        # dokumentasi teknis lengkap
CLAUDE.md             # ringkasan arsitektur untuk AI agent
```

## Pengujian

```bash
npm test                  # cek sintaks semua file .js (scripts/syntax-check.js)
npm run test:update       # test update checker tanpa WhatsApp
npm run test:anticall     # test state & pesan anticall
npm run test:soundsticker # test konfigurasi durasi sound sticker
```

Tidak ada unit test untuk alur WhatsApp. Untuk perubahan yang menyentuh `contextInfo`, reply, view-once, atau status, verifikasi harus dilakukan dengan menjalankan bot dan mencoba langsung dari WhatsApp.

## Troubleshooting

| Gejala | Penyebab & solusi |
|---|---|
| Bot tidak pernah menampilkan QR | Normal. Pairing code aktif secara default; lihat [Autentikasi](#autentikasi). |
| `Invalid phone number` | Nomor harus format internasional tanpa `+`/spasi, misalnya `6281234567890`. |
| Bot logout sendiri / minta login ulang | Folder `session/` rusak atau ter-logout. Jalankan `npm run reset-session` lalu start ulang. |
| Stiker video/GIF gagal | `ffmpeg` tidak ada di `PATH`. |
| Bot mati setelah RAM naik | `MEMORY_LIMIT_MB` memicu `process.exit(1)`. Jalankan di bawah PM2/panel yang auto-restart, atau naikkan/nonaktifkan batas. |
| `.jarvis` bilang konfigurasi belum diisi | `jarvis.json` belum ada atau `api_key`/`api_url` masih placeholder. Salin dari `jarvis.example.json`. |
| CS AI tidak membalas | Cek `api_key`/`api_url`, `.ai status`, dan pastikan pengirim tidak ada di `disabledList`. Balasan juga menunggu 60 detik setelah pesan terakhir. |
| `.update` gagal `npm install` | Jalankan manual `npm install --legacy-peer-deps` di panel. |
| Notifikasi update tidak muncul | Isi `GITHUB_TOKEN` atau pastikan `OWNER_NUMBER`/`UPDATE_NOTIFY_JID` valid. |

## Keamanan

- Jangan commit `.env`, `jarvis.json`, `session/`, atau `data/*.json` — semuanya berisi kredensial/privasi.
- `jarvis.json` sudah di-gitignore. Gunakan `jarvis.example.json` sebagai template.
- Ganti `TELEGRAM_BOT_TOKEN` jika pernah bocor.
- Batasi akses panel/host ke file project; bot menyimpan kredensial WhatsApp di `session/`.
- Bot ini bukan API resmi WhatsApp. Risiko banned tetap ada dan menjadi tanggung jawab pengguna.

## Dokumentasi Lain

- [`engineering.md`](engineering.md) — arsitektur, alur pesan, persistensi, dead code, dan gotcha.
- [`CLAUDE.md`](CLAUDE.md) — ringkasan cepat untuk AI coding agent.
- [`CS_AI_FEATURE.md`](CS_AI_FEATURE.md) — detail CS AI auto-reply.
- [`JARVIS_COMMAND.md`](JARVIS_COMMAND.md) — penggunaan `.jarvis`.
- [`JARVIS_SETUP_GUIDE.md`](JARVIS_SETUP_GUIDE.md) — setup provider AI.
- [`TESTING_INSTRUCTIONS.md`](TESTING_INSTRUCTIONS.md) — panduan verifikasi manual.
- [`SYSPROMPT.md`](SYSPROMPT.md) — persona CS AI.

## Lisensi

MIT License — lihat [LICENSE](LICENSE).
