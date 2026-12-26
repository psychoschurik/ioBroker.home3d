// Checks the npm tarball (`npm run test:pack`): the web adapter serves www/ from it, js-controller starts
// build/main.js.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const metadata = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const filename = `${metadata.name}-${metadata.version}.tgz`;
const temporary = await mkdtemp(path.join(tmpdir(), 'home3d-package-'));
try {
    // GNU tar (Git for Windows) reads "C:\..." as a remote host unless --force-local is given; bsdtar does not know it.
    // Extract with cwd instead of -C, GNU tar on Windows does not understand -C with a drive letter.
    const gnu = execFileSync('tar', ['--version']).toString().includes('GNU');
    const archive = path.join(root, filename).replaceAll('\\', '/');
    execFileSync('tar', [...(gnu ? ['--force-local'] : []), '-xf', archive], { cwd: temporary });
    const unpacked = path.join(temporary, 'package');
    const pkg = JSON.parse(await readFile(path.join(unpacked, 'package.json'), 'utf8'));
    const io = JSON.parse(await readFile(path.join(unpacked, 'io-package.json'), 'utf8'));
    assert.equal(pkg.version, io.common.version);
    assert.equal(io.common.mode, 'daemon');
    assert.equal(pkg.main, 'build/main.js');
    // the page is bundled, the process needs only adapter-core
    assert.deepEqual(Object.keys(pkg.dependencies ?? {}), ['@iobroker/adapter-core']);
    // the process and the pure modules bundled beside it (notes.js and robots.js share objects.js, which uses counts.js)
    for (const file of ['main.js', 'counts.js', 'notes.js', 'robots.js', 'objects.js']) {
        const text = await readFile(path.join(unpacked, 'build', file), 'utf8');
        for (const [, name] of text.matchAll(/\brequire\("([^"]+)"\)/g)) {
            assert.ok(
                ['@iobroker/adapter-core', 'node:zlib', './counts.js', './notes.js', './robots.js', './objects.js'].includes(name),
                `${file} requires ${name}`,
            );
        }
    }
    await access(path.join(unpacked, 'admin', io.common.icon));
    for (const file of ['index.html', 'help.html', 'style.css', 'bridge.js', 'vendor/home3d.js', 'vendor/home3d-3d.js']) {
        await access(path.join(unpacked, 'www', file));
    }
    const html = await readFile(path.join(unpacked, 'www/index.html'), 'utf8');
    assert.match(html, /src="\.\.\/lib\/js\/socket\.io\.js"/, 'socket of the web adapter');
    assert.doesNotMatch(html, /(?:href|src)="\//, 'only relative links, web serves the page under /home3d/');
    const bridge = await readFile(path.join(unpacked, 'www/bridge.js'), 'utf8');
    assert.match(bridge, /\.\/vendor\/home3d\.js/);
    // the React dialogs are loaded on demand from www/chunks
    const chunks = [...bridge.matchAll(/\.\/(chunks\/[\w.-]+\.js)/g)].map(m => m[1]);
    assert.ok(chunks.length, 'bridge.js loads the dialogs from ./chunks/');
    for (const chunk of new Set(chunks)) {
        await access(path.join(unpacked, 'www', chunk));
    }
    await access(path.join(unpacked, 'www/licenses/page-licenses.md'));
    console.log(`Verified ${filename}: web files and process.`);
} finally {
    // Only remove the unique directory returned by mkdtemp, never a supplied path.
    await rm(temporary, { recursive: true, force: true });
}
