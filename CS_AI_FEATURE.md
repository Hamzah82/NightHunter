# 🤖 CS AI Auto-Reply

## Deskripsi

**CS AI** adalah auto-reply berbasis AI untuk pesan masuk di **chat pribadi**. Setiap pesan non-command dari user akan dijawab otomatis oleh AI menggunakan kredensial `jarvis.json`, dengan konteks percakapan per user.

Fitur ini juga merekam pesan owner (`fromMe`) di chat yang sama agar AI dapat meniru gaya bicara owner terhadap lawan bicara tersebut.

---

## Cara Kerja

1. User mengirim pesan pribadi yang **tidak** diawali `.`.
2. Bot melewati pesan dari `fromMe`, newsletter, broadcast, dan status.
3. Bot mengecek `data/aiDisabled.json`:
   - `globalEnabled` harus `true`;
   - nomor pengirim tidak boleh ada di `disabledList`.
4. Bot membaca `jarvis.json`. Jika `api_key`/`api_url` kosong atau masih placeholder, auto-reply **dilewati tanpa error**.
5. Pesan user disimpan ke session, lalu bot menunggu **60 detik** sejak pesan terakhir (debounce) sebelum memanggil API.
6. Balasan AI dikirim ke chat, dan disimpan ke session sebagai role `bot`.
7. History per user dibatasi **100 pesan terakhir**.

> Debounce 60 detik berarti beberapa pesan beruntun dari user yang sama akan dijawab sekali setelah user berhenti mengetik.

---

## Perintah `.ai`

Hanya **owner/sudo**. Jika dijalankan tanpa argumen, bot menampilkan bantuan.

| Perintah | Fungsi |
|---|---|
| `.ai status` | Status global + daftar nomor nonaktif (📝 = punya session) |
| `.ai stats` | Statistik session, jumlah pesan, session terbesar, terakhir aktif |
| `.ai on global` | Aktifkan CS AI untuk semua nomor |
| `.ai off global` | Nonaktifkan CS AI untuk semua nomor |
| `.ai off <nomor>` | Nonaktifkan nomor tertentu |
| `.ai on <nomor>` | Aktifkan kembali nomor tertentu |
| `.ai clear <nomor>` | Hapus session user tertentu |
| `.ai clearchat` | Hapus semua session |
| `.ai update` | Jalankan `.update` |

Catatan:

- `.ai off` tanpa nomor di chat pribadi memakai nomor lawan bicara.
- Nomor dinormalisasi: `0813...`, `813...`, dan `62813...` dianggap sama.
- `.ai` ada di `ownerCommands`, jadi gating owner/sudo dilakukan di `main.js` dan dicek ulang di `csbotCommand`.

---

## Struktur Data

### `data/aiDisabled.json`

```json
{
  "globalEnabled": true,
  "disabledList": [
    "6281234567890@s.whatsapp.net",
    "6289876543210@s.whatsapp.net"
  ]
}
```

Format lama (array polos) tetap dibaca dan dianggap `globalEnabled: true` dengan isi array sebagai `disabledList`.

### `data/sesiAI/<nomor>.json`

Satu file per nomor, berisi:

```json
{
  "history": [
    {
      "role": "user",
      "content": "Halo, apa fitur bot ini?",
      "sender": "Budi",
      "timestamp": "2026-01-01T10:00:00.000Z"
    },
    {
      "role": "owner",
      "content": "cek .menu ya",
      "sender": null,
      "timestamp": "2026-01-01T10:01:00.000Z"
    },
    {
      "role": "bot",
      "content": "Siap, nanti aku jelasin",
      "sender": null,
      "timestamp": "2026-01-01T10:02:00.000Z"
    }
  ],
  "createdAt": "2026-01-01T10:00:00.000Z",
  "updatedAt": "2026-01-01T10:02:00.000Z"
}
```

Role yang didukung:

- `user` — pesan dari lawan bicara (dikirim ke API sebagai `user`).
- `owner` — pesan asli owner (dikirim sebagai `assistant`).
- `bot` — balasan AI sebelumnya (dikirim sebagai `assistant`).

Maksimal 100 pesan per session; pesan terlama dibuang.

---

## Konfigurasi

Menggunakan kredensial yang sama dengan `.jarvis`:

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

`jarvis.json` di-gitignore. Jangan commit API key.

Provider apa pun yang kompatibel dengan OpenAI Chat Completions bisa dipakai. Lihat [`JARVIS_SETUP_GUIDE.md`](JARVIS_SETUP_GUIDE.md).

---

## System Prompt

Persona dibaca dari [`SYSPROMPT.md`](SYSPROMPT.md), di antara tag:

```
{{{SYSPROMPT_CONTENT}}}
... instruksi ...
{{{SYSPROMPT_END}}}
```

Jika file tidak ada atau tag tidak ditemukan, `commands/csbot.js` memakai prompt fallback bawaan (CS bot yang ramah dan tidak mengaku manusia). File `SYSPROMPT.md` saat ini dikonfigurasi agar AI berperan sebagai owner yang sedang offline.

---

## File Terkait

- `commands/csbot.js` — command `.ai`, auto-reply, session, statistik.
- `main.js` — pemanggilan `handleCsAutoReply` dan `recordOwnerMessage`.
- `data/aiDisabled.json` — flag global + daftar nomor nonaktif.
- `data/sesiAI/` — session per nomor.
- `jarvis.json` — kredensial API.
- `SYSPROMPT.md` — persona.

---

## Catatan Penting

- Hanya aktif di **chat pribadi**, bukan grup.
- Pesan command (diawali `.`) tetap diproses normal.
- Owner/sudo tidak di-auto-reply.
- Pesan dari diri sendiri (`fromMe`) direkam sebagai `owner`, tidak memicu balasan.
- PM Blocker berjalan sebelum CS AI; jika DM diblokir, CS AI tidak aktif.
- `.ai clearchat` menghapus permanen semua session.
- Bot selalu mengunduh view-once yang lewat (fitur `.take`), terlepas dari CS AI.
