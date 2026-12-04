const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { shouldSkip, collectFiles, buildBackup, backupFileName } = require('../lib/backup');

let passed = 0;
let failed = 0;

function check(name, fn) {
    try {
        fn();
        passed += 1;
        console.log(`  PASS  ${name}`);
    } catch (error) {
        failed += 1;
        console.log(`  FAIL  ${name}`);
        console.log(`        ${error.message}`);
    }
}

async function checkAsync(name, fn) {
    try {
        await fn();
        passed += 1;
        console.log(`  PASS  ${name}`);
    } catch (error) {
        failed += 1;
        console.log(`  FAIL  ${name}`);
        console.log(`        ${error.message}`);
    }
}

function makeFixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-backup-'));
    const write = (rel, content = 'x') => {
        const file = path.join(root, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    };

    write('data/messageCount.json', '{"isPublic":true}');
    write('data/warnings.json', '{}');
    write('data/take_media/a.jpg', 'media');
    write('data/saved_media/b.jpg', 'media');
    write('session/creds.json', 'secret');
    write('jarvis.json', '{"apiKey":"secret"}');
    write('.env', 'API_KEY=secret');
    write('baileys_store.json', '{}');
    write('node_modules/pkg/index.js', 'x');
    write('temp/old.txt', 'x');
    write('settings.js', 'module.exports = {};');

    return root;
}

(async () => {
    console.log('[TEST] backup');

    check('skip node_modules, temp, store cache', () => {
        assert.strictEqual(shouldSkip('node_modules/pkg/index.js'), true);
        assert.strictEqual(shouldSkip('temp/old.txt'), true);
        assert.strictEqual(shouldSkip('baileys_store.json'), true);
    });

    check('session dan jarvis.json rahasia secara default', () => {
        assert.strictEqual(shouldSkip('session/creds.json'), true);
        assert.strictEqual(shouldSkip('jarvis.json'), true);
        assert.strictEqual(shouldSkip('.env'), true);
        assert.strictEqual(shouldSkip('session/creds.json', { includeSecrets: true }), false);
        assert.strictEqual(shouldSkip('jarvis.json', { includeSecrets: true }), false);
        assert.strictEqual(shouldSkip('.env', { includeSecrets: true }), false);
    });

    check('media hanya ikut kalau diminta', () => {
        assert.strictEqual(shouldSkip('data/take_media/a.jpg'), true);
        assert.strictEqual(shouldSkip('data/take_media/a.jpg', { includeMedia: true }), false);
        assert.strictEqual(shouldSkip('data/saved_media/b.jpg', { includeMedia: true }), false);
        assert.strictEqual(shouldSkip('data/messageCount.json'), false);
    });

    const root = makeFixture();
    const names = (list) => list.map(file => file.name);

    check('collect default: state ikut, media/rahasia tidak', () => {
        const { files } = collectFiles(root);
        const list = names(files);
        assert.ok(list.includes('data/messageCount.json'));
        assert.ok(list.includes('data/warnings.json'));
        assert.ok(list.includes('settings.js'));
        assert.ok(!list.includes('data/take_media/a.jpg'));
        assert.ok(!list.includes('data/saved_media/b.jpg'));
        assert.ok(!list.includes('session/creds.json'));
        assert.ok(!list.includes('jarvis.json'));
        assert.ok(!list.includes('baileys_store.json'));
        assert.ok(!list.includes('temp/old.txt'));
    });

    check('collect media+secrets: semua ikut', () => {
        const { files } = collectFiles(root, { includeMedia: true, includeSecrets: true });
        const list = names(files);
        assert.ok(list.includes('data/take_media/a.jpg'));
        assert.ok(list.includes('session/creds.json'));
        assert.ok(list.includes('jarvis.json'));
        assert.ok(!list.includes('node_modules/pkg/index.js'));
    });

    check('nama file backup memakai tanggal-jam', () => {
        const name = backupFileName(new Date(2026, 0, 2, 3, 4));
        assert.strictEqual(name, 'nighthunter-backup-20260102-0304.zip');
    });

    let jszip = null;
    try {
        jszip = require('jszip');
    } catch {}

    if (!jszip) {
        console.log('  SKIP  buildBackup (jszip belum terpasang, jalankan npm install)');
    } else {
        await checkAsync('buildBackup menghasilkan ZIP valid tanpa media', async () => {
            const result = await buildBackup({ rootDir: root });
            assert.strictEqual(result.ok, true);
            const loaded = await jszip.loadAsync(result.buffer);
            const entries = Object.keys(loaded.files);
            assert.ok(entries.includes('data/messageCount.json'));
            assert.ok(!entries.includes('data/take_media/a.jpg'));
            assert.ok(!entries.includes('session/creds.json'));
        });

        await checkAsync('buildBackup membuang media kalau melebihi batas', async () => {
            const result = await buildBackup({
                rootDir: root,
                includeMedia: true,
                maxBytes: 10
            });
            assert.strictEqual(result.ok, false);
            assert.strictEqual(result.reason, 'too-large');
        });

        await checkAsync('buildBackup full+media menyertakan rahasia', async () => {
            const result = await buildBackup({
                rootDir: root,
                includeMedia: true,
                includeSecrets: true
            });
            assert.strictEqual(result.ok, true);
            const loaded = await jszip.loadAsync(result.buffer);
            const entries = Object.keys(loaded.files);
            assert.ok(entries.includes('session/creds.json'));
            assert.ok(entries.includes('jarvis.json'));
            assert.ok(entries.includes('data/take_media/a.jpg'));
        });
    }

    // --- Izin command (butuh dependency runtime: dotenv) -------------------
    let backupCommand = null;
    let settings = null;
    try {
        ({ backupCommand } = require('../commands/backup'));
        settings = require('../settings');
    } catch (error) {
        console.log(`  SKIP  uji izin command (${String(error.message).split('\n')[0]})`);
    }

    if (backupCommand) {
        const owner = String(settings.ownerNumber || '').replace(/\D/g, '');
        const stranger = '628111111111@s.whatsapp.net';
        const otherDm = '628999999999@s.whatsapp.net';
        const group = '120363000000000000@g.us';
        const selfChat = `${owner}@s.whatsapp.net`;
        const msg = { key: { remoteJid: '', id: 'T', fromMe: false }, message: {} };

        const run = async (chatId, senderId, args) => {
            const calls = [];
            const sock = {
                async sendMessage(to, content) {
                    calls.push({ to, content });
                    return {};
                },
                async groupMetadata() {
                    return { participants: [] };
                }
            };
            await backupCommand(sock, chatId, msg, senderId, args);
            return calls;
        };

        const isDoc = (calls) => calls.some(call => call.content.document);

        await checkAsync('user biasa tidak bisa .backup', async () => {
            const calls = await run(otherDm, stranger, '');
            assert.strictEqual(isDoc(calls), false);
            assert.ok(calls.some(call => /khusus owner/i.test(call.content.text || '')));
        });

        await checkAsync('owner .backup full ditolak di grup', async () => {
            const calls = await run(group, selfChat, 'full');
            assert.strictEqual(isDoc(calls), false);
            assert.ok(calls.some(call => /chat pribadi owner/i.test(call.content.text || '')));
        });

        await checkAsync('owner .backup full ditolak di DM orang lain', async () => {
            const calls = await run(otherDm, selfChat, 'all');
            assert.strictEqual(isDoc(calls), false);
            assert.ok(calls.some(call => /chat pribadi owner/i.test(call.content.text || '')));
        });

        await checkAsync('isSelfChat hanya benar untuk chat owner', async () => {
            const { isSelfChat } = require('../commands/backup');
            assert.strictEqual(isSelfChat(selfChat), true);
            assert.strictEqual(isSelfChat(group), false);
            assert.strictEqual(isSelfChat(otherDm), false);
            assert.strictEqual(isSelfChat('status@broadcast'), false);
        });

        if (!jszip) {
            console.log('  SKIP  pengiriman .backup full di self chat (jszip belum terpasang)');
        } else {
            await checkAsync('owner .backup full boleh di chat pribadi', async () => {
                const calls = await run(selfChat, selfChat, 'full');
                const doc = calls.find(call => call.content.document);
                assert.ok(doc, 'dokumen backup tidak terkirim');
                assert.strictEqual(doc.to, selfChat);
                assert.strictEqual(doc.content.mimetype, 'application/zip');
            });
        }
    }

    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}

    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed === 0 ? 0 : 1);
})();
