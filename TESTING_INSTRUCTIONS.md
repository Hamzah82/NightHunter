# Panduan Verifikasi & Testing

Repo ini tidak memiliki unit test untuk alur WhatsApp. Verifikasi dilakukan dengan kombinasi test utilitas, cek sintaks, dan pengujian manual dari WhatsApp asli.

## 1. Test Otomatis

```bash
npm test                  # cek sintaks semua file .js
npm run test:update       # update checker (mock git/HTTP)
npm run test:anticall     # state & pesan anticall
npm run test:soundsticker # konfigurasi durasi sound sticker
```

Semua test di atas berjalan tanpa koneksi WhatsApp.

## 2. Cek Module

```bash
node -e "require('./settings.js')"
node -e "require('./main.js')"
node -e "require('./lib/runtimeData.js')"
```

Tujuannya memastikan tidak ada error saat `require` (import rusak, syntax, circular dependency fatal).

## 3. Test AI (`.jarvis`)

1. **Konfigurasi kosong**
   - Kosongkan `jarvis.json` (atau rename).
   - Kirim `.jarvis test`.
   - Harapan: pesan `Configuration file not found` / `Configuration Required`, bukan crash.

2. **Pertanyaan langsung**
   - Kirim `.jarvis Halo, siapa kamu?`
   - Harapan: indikator typing, lalu jawaban AI.

3. **Reply ke teks**
   - Kirim pesan `Ini pesan uji`.
   - Reply dengan `.jarvis Apa isi pesan yang saya reply?`
   - Harapan: AI merujuk pesan tersebut.

4. **Reply ke media**
   - Kirim foto dengan caption.
   - Reply dengan `.jarvis Ringkas caption ini`.
   - Harapan: AI memakai caption sebagai konteks.

5. **Error handling**
   - Set `api_key` salah → harapan pesan `Authentication Failed`.
   - Set `api_url` salah → harapan `Server Error`/`No Response`.
   - Set model tidak valid → harapan error dari provider, bukan crash bot.

## 4. Test CS AI

1. **Status awal**
   - Kirim `.ai status`.
   - Harapan: status global dan daftar nonaktif.

2. **Auto-reply**
   - Dari nomor lain, kirim DM non-command ke bot.
   - Tunggu ±60 detik setelah pesan terakhir.
   - Harapan: balasan AI masuk.

3. **Nonaktif per nomor**
   - `.ai off <nomor>`.
   - Kirim DM dari nomor tersebut.
   - Harapan: tidak ada balasan.
   - `.ai on <nomor>` untuk mengaktifkan kembali.

4. **Nonaktif global**
   - `.ai off global`.
   - Kirim DM dari nomor mana pun.
   - Harapan: tidak ada balasan.
   - `.ai on global` untuk mengaktifkan kembali.

5. **Session & statistik**
   - Setelah beberapa percakapan, jalankan `.ai stats`.
   - Harapan: jumlah session/pesan masuk akal.
   - `.ai clear <nomor>` → session nomor tersebut hilang.
   - `.ai clearchat` → semua session di `data/sesiAI/` terhapus.

6. **Perekaman pesan owner**
   - Balas DM dari nomor uji sebagai owner (dari HP yang sama dengan bot).
   - Cek `data/sesiAI/<nomor>.json`: harus ada entry `role: "owner"`.

7. **Permission**
   - Jalankan `.ai status` dari akun non-owner.
   - Harapan: ditolak (`Only bot owner`).

## 5. Test Perubahan Alur Pesan

Untuk perubahan yang menyentuh permission, dispatch command, `contextInfo`, reply, view-once, atau status:

1. Jalankan bot (`npm start`) dengan nomor uji.
2. Uji command dari WhatsApp asli, di grup dan chat pribadi.
3. Untuk fitur yang bergantung pada payload Baileys (`contextInfo`, `viewOnceMessageV2`, `status@broadcast`), uji beberapa bentuk pesan karena formatnya bisa berbeda antar client.

## 6. Prinsip Pelaporan

- Jangan klaim "sudah berfungsi" hanya berdasarkan `node --check` atau `npm test`.
- Jika tidak bisa menguji ke WhatsApp asli, tulis eksplisit bahwa perubahan **belum diverifikasi end-to-end** dan sebutkan bagian yang belum diuji.
- Sertakan perintah yang sudah dijalankan dan hasilnya.
