import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const dist = join(root, 'dist');
const swPath = join(dist, 'sw.js');

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else result.push(path);
  }
  return result;
}

const allFiles = await files(dist);
const buildHash = createHash('sha256');
for (const file of allFiles.filter(file => !file.endsWith('sw.js')).sort()) {
  buildHash.update(relative(dist, file).replaceAll('\\', '/'));
  buildHash.update(await readFile(file));
}
const buildId = buildHash.digest('hex').slice(0, 12);

const core = ['/', '/offline.html', '/xc-logo.svg', '/xc-avatar.png', '/manifest.webmanifest'];
const precache = allFiles
  .filter(file => file.includes(`${join(dist, '_astro')}`) && /\.(css|js)$/.test(file))
  .map(file => `/${relative(dist, file).replaceAll('\\', '/')}`);
const manifest = `const BUILD_ID = ${JSON.stringify(buildId)};\nconst BUILD_PRECACHE = ${JSON.stringify([...new Set([...core, ...precache])])};\n`;
let serviceWorker = await readFile(swPath, 'utf8');
serviceWorker = serviceWorker.replace("const BUILD_ID = '__XC_BUILD_ID__';", manifest.trim());
serviceWorker = serviceWorker.replace('cache.addAll(CORE)', 'cache.addAll(BUILD_PRECACHE)');
await writeFile(swPath, serviceWorker);
console.log(`Service worker finalized: ${buildId}, ${precache.length} hashed assets precached.`);
