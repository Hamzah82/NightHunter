# `.jarvis` — AI Assistant

`.jarvis` menghubungkan bot dengan API yang kompatibel dengan **OpenAI Chat Completions**. Command ini bisa menerima pertanyaan langsung atau membaca pesan yang di-reply.

## Konfigurasi

### 1. Buat `jarvis.json`

```bash
cp jarvis.example.json jarvis.json
```

Isi dengan kredensial asli:

```json
{
  "api_key": "sk-or-v1-xxxxxxxx",
  "api_url": "https://openrouter.ai/api/v1/chat/completions",
  "model": "gpt-4o-mini",
  "max_tokens": 2048,
  "temperature": 0.7
}
```

| Field | Wajib | Keterangan |
|---|---|---|
| `api_key` | Ya | API key provider. Placeholder yang mengandung `your_` dianggap belum dikonfigurasi. |
| `api_url` | Ya | Endpoint chat completions, biasanya berakhiran `/v1/chat/completions`. |
| `model` | Tidak | Default `gpt-4o-mini`. |
| `max_tokens` | Tidak | Default `2048`. |
| `temperature` | Tidak | Default `0.7` (0.0–1.0). |

`jarvis.json` **di-gitignore** karena berisi rahasia. Jangan commit file ini.

### 2. Restart bot

```bash
npm start
```

Konfigurasi dibaca setiap kali command dipanggil, jadi restart sebenarnya tidak wajib — tetapi restart memastikan tidak ada state lama.

## Penggunaan

### Pertanyaan langsung

```
.jarvis Ibu kota Indonesia apa?
.jarvis Jelaskan quantum computing secara sederhana
.jarvis Buat puisi pendek tentang AI
```

### Reply ke pesan

1. Kirim pesan teks, foto, atau video.
2. Reply pesan tersebut dengan `.jarvis` (boleh tanpa pertanyaan tambahan).
3. AI akan memakai teks/caption pesan yang di-reply sebagai konteks.

Jika pesan yang di-reply tidak punya teks/caption, bot meminta pertanyaan eksplisit.

### Batasan

- `.jarvis` **tidak** menyimpan riwayat percakapan. Setiap panggilan berdiri sendiri.
- Untuk percakapan berkelanjutan dengan konteks per user, gunakan CS AI (`.ai`) di chat pribadi.
- Model multimodal (gambar) tidak dikirim sebagai gambar; hanya caption/teks yang diteruskan.
- Prefix command `.` hardcoded.

## Perilaku

- Menampilkan indikator `composing` sebelum memanggil API.
- System prompt internal meminta model **tidak menampilkan proses berpikir**, hanya jawaban akhir.
- Timeout request 60 detik.
- Respons dikirim apa adanya (tanpa formatting tambahan).

## Troubleshooting

| Pesan | Penyebab | Solusi |
|---|---|---|
| `Configuration file (jarvis.json) not found or invalid` | File tidak ada atau JSON rusak | Salin `jarvis.example.json`, validasi dengan `node -e "JSON.parse(require('fs').readFileSync('jarvis.json'))"` |
| `Configuration Required` | `api_key`/`api_url` kosong atau masih placeholder | Isi kredensial asli |
| `Authentication Failed` (401/403) | Key salah/kedaluwarsa | Regenerate key di provider |
| `Rate Limited` (429) | Kuota/limit terlampaui | Tunggu atau upgrade paket |
| `Server Error` (500) + catatan HTML | URL bukan endpoint OpenAI-compatible | Periksa `api_url` |
| `No Response` / timeout | Jaringan atau server mati | Cek koneksi, URL, status provider |
| `Connection Refused` | Port/URL salah | Perbaiki `api_url` |

## Provider yang Didukung

Semua provider dengan format OpenAI Chat Completions, misalnya:

- OpenRouter
- Groq
- Together AI
- DeepSeek
- HuggingFace Inference API
- Azure OpenAI
- Anyscale
- Provider lokal (Ollama/LM Studio dengan endpoint OpenAI-compatible)

Syarat: menerima body `{ model, messages, max_tokens, temperature }` dan mengembalikan `choices[0].message.content`.

Lihat [`JARVIS_SETUP_GUIDE.md`](JARVIS_SETUP_GUIDE.md) untuk langkah per provider.
