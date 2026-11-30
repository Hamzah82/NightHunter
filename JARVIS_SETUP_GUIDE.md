# 🔧 Setup Provider AI untuk `.jarvis` dan CS AI

Panduan ini menjelaskan cara mendapatkan kredensial API yang kompatibel dengan OpenAI untuk `jarvis.json`.

> Untuk cara pakai command, lihat [`JARVIS_COMMAND.md`](JARVIS_COMMAND.md).

## 1. Pilih Provider

| Provider | Endpoint | Catatan |
|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | Banyak model, ada tier gratis; model gratis bisa rate-limit. |
| Groq | `https://api.groq.com/openai/v1/chat/completions` | Inference cepat; nama model berubah-ubah, cek dashboard. |
| Together AI | `https://api.together.xyz/v1/chat/completions` | Ada tier gratis terbatas. |
| DeepSeek | `https://api.deepseek.com/v1/chat/completions` | Model `deepseek-chat`. |
| HuggingFace | `https://api-inference.huggingface.co/models/<model>/v1/chat/completions` | Endpoint berbeda per model. |
| Azure OpenAI | `https://<resource>.openai.azure.com/openai/deployments/<deployment>/chat/completions?api-version=...` | Butuh header/format khusus; jika tidak cocok, gunakan provider lain. |
| Lokal (Ollama/LM Studio) | `http://localhost:11434/v1/chat/completions` | Tidak perlu internet; pastikan server lokal berjalan. |

## 2. Dapatkan API Key

### OpenRouter

1. Buka https://openrouter.ai dan daftar/login.
2. Buka **Keys** → **Create Key**.
3. Salin key (`sk-or-v1-...`).
4. Pilih model dari halaman model, misalnya `gpt-4o-mini` atau model gratis yang tersedia.

### Groq

1. Buka https://console.groq.com dan daftar/login.
2. Buat API key di menu **API Keys**.
3. Salin key dan pilih model yang tersedia di dashboard.

### Together AI

1. Buka https://api.together.xyz dan daftar/login.
2. Buat API key.
3. Pilih model, misalnya `meta-llama/Llama-3-8b-chat-hf` (cek ketersediaan).

### DeepSeek

1. Buka https://platform.deepseek.com.
2. Buat API key.
3. Gunakan `api_url` `https://api.deepseek.com/v1/chat/completions` dan model `deepseek-chat`.

## 3. Isi `jarvis.json`

```bash
cp jarvis.example.json jarvis.json
```

Contoh OpenRouter:

```json
{
  "api_key": "sk-or-v1-xxxxxxxx",
  "api_url": "https://openrouter.ai/api/v1/chat/completions",
  "model": "gpt-4o-mini",
  "max_tokens": 2048,
  "temperature": 0.7
}
```

Contoh Groq:

```json
{
  "api_key": "gsk_xxxxxxxx",
  "api_url": "https://api.groq.com/openai/v1/chat/completions",
  "model": "llama-3.1-8b-instant",
  "max_tokens": 2048,
  "temperature": 0.7
}
```

Contoh lokal (Ollama):

```json
{
  "api_key": "ollama",
  "api_url": "http://localhost:11434/v1/chat/completions",
  "model": "llama3.1",
  "max_tokens": 2048,
  "temperature": 0.7
}
```

## 4. Amankan Key

`jarvis.json` sudah masuk `.gitignore`. Jangan menghapus entri tersebut.

Jika key pernah ter-commit atau bocor:

1. Revoke/regenerate key di dashboard provider.
2. Hapus key dari riwayat git bila perlu (`git filter-repo` atau BFG).
3. Ganti isi `jarvis.json` dengan key baru.

Jangan pernah menaruh key di `README.md`, screenshot, log, atau issue publik.

## 5. Uji

```bash
# validasi JSON
node -e "console.log(JSON.parse(require('fs').readFileSync('jarvis.json')))"

# uji endpoint langsung (ganti key & url)
curl -s https://openrouter.ai/api/v1/chat/completions \
  -H "Authorization: Bearer $JARVIS_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}]}'
```

Lalu dari WhatsApp:

```
.jarvis Halo, siapa kamu?
```

Untuk CS AI, kirim DM biasa (tanpa `.`) ke bot, lalu tunggu ±60 detik setelah pesan terakhir.

## 6. Troubleshooting

| Gejala | Solusi |
|---|---|
| `Configuration Required` | `api_key`/`api_url` kosong atau masih placeholder (`your_...`). |
| 401/403 | Key salah, kedaluwarsa, atau tidak punya akses ke model. |
| 404 | `api_url` atau nama model salah. |
| 429 | Rate limit/kuota habis; tunggu atau ganti model/provider. |
| 500 + HTML | URL bukan endpoint OpenAI-compatible. |
| Timeout | Server lambat/down; coba provider lain atau naikkan timeout di kode. |
| CS AI diam | Cek `.ai status`, `globalEnabled`, `disabledList`, dan debounce 60 detik. |
| Model tidak ada | Nama model berubah; cek dashboard provider. |
