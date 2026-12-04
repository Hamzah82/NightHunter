/**
 * Cek konsistensi menu (.help) dengan switch di main.js.
 *
 * Menu di commands/help.js ditulis manual, sedangkan command asli ada di
 * `case userMessage ...` pada main.js. Test ini memastikan keduanya tidak
 * menyimpang: tidak ada menu untuk command yang tidak ada, dan tidak ada
 * command yang lupa dimasukkan ke menu.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MAIN = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const HELP = fs.readFileSync(path.join(ROOT, 'commands/help.js'), 'utf8');

// Command yang memang tidak ditampilkan di menu publik.
const HIDDEN = new Set([]);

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

function codeCommands() {
    const found = new Set();
    for (const line of MAIN.split('\n')) {
        if (!line.includes('case userMessage')) continue;
        for (const match of line.matchAll(/'(\.[a-z0-9_-]+)/gi)) {
            found.add(match[1].toLowerCase());
        }
    }
    return found;
}

function menuCommands() {
    const found = new Set();
    const body = HELP.slice(HELP.indexOf('function buildHelpText'));
    for (const line of body.split('\n')) {
        if (!line.includes('➤')) continue;
        for (const match of line.matchAll(/\.([a-z0-9_-]+)/gi)) {
            found.add(`.${match[1].toLowerCase()}`);
        }
    }
    return found;
}

// Dispatch di main.js memakai startsWith, jadi `.waste` di kode mencakup
// `.wasted` di menu (dan sebaliknya).
function coveredBy(token, candidates) {
    if (candidates.has(token)) return true;
    for (const candidate of candidates) {
        if (token.startsWith(candidate) || candidate.startsWith(token)) return true;
    }
    return false;
}

const code = codeCommands();
const menu = menuCommands();

check('menu tidak memuat command yang tidak ada di kode', () => {
    const ghosts = [...menu].filter(token => !coveredBy(token, code) && !HIDDEN.has(token)).sort();
    assert.deepStrictEqual(ghosts, [], `command fiktif di menu: ${ghosts.join(', ')}`);
});

check('semua command di kode tercantum di menu', () => {
    const missing = [...code].filter(token => !coveredBy(token, menu)).sort();
    assert.deepStrictEqual(missing, [], `command belum masuk menu: ${missing.join(', ')}`);
});

check('command yang baru ditambahkan ikut terdaftar', () => {
    for (const token of ['.backup', '.take', '.sticker', '.ai']) {
        assert.ok(menu.has(token), `${token} tidak ada di menu`);
    }
});

check('alias penting tidak hilang', () => {
    for (const token of ['.s', '.bot', '.trt', '.tt', '.tg']) {
        assert.ok(menu.has(token), `${token} tidak ada di menu`);
    }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
