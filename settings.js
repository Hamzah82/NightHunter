require('dotenv').config();

const settings = {
  packname: 'Night Hunter',
  author: '',
  botName: "Night Hunter",
  botOwner: 'Hoznyx', // Your name
  ownerNumber: process.env.OWNER_NUMBER || '6282329776262', // Without +, spaces, or symbols
  giphyApiKey: process.env.GIPHY_API_KEY || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  commandMode: "public",
  // Batas durasi stiker video bersuara (detik). 0 = ikut durasi video (default).
  // Isi angka (mis. 30) hanya kalau ingin memotong. Nilai ini berlaku untuk
  // AUDIO; durasi animasi diatur terpisah di bawah.
  soundStickerMaxSeconds: 0,
  // Durasi animasi stiker (detik). 0 = ikut durasi video (sync dengan audio).
  // Isi 10 kalau animasi panjang ternyata tidak mau diputar WhatsApp — tapi
  // audio akan tetap panjang sehingga visual loop dan tidak sync.
  soundStickerAnimationSeconds: 0,
  // Batas ukuran animasi WebP sound sticker (byte). Default 1 MB.
  // Ini batas ANIMASI; audio punya limit sendiri (16 MB).
  soundStickerMaxBytes: 1024 * 1024,
  maxStoreMessages: 20,
  storeWriteInterval: 10000,
  description: "This is a bot for managing group commands and automating tasks.",
  version: "3.0.7",
  updateZipUrl: "https://github.com/Hamzah82/NightHunter/archive/refs/heads/main.zip",
};

module.exports = settings;
