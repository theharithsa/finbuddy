import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../', import.meta.url));
const group = process.argv[2];
const lock = JSON.parse(await readFile(resolve(api, 'android-source.lock.json'), 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sourcePath = /^(api\/(src|tests)\/android\/[a-z][a-z0-9-]*\.ts|site\/(android\.(html|css)|android-privacy\.json|media\/[a-z0-9-]+\.(png|mp4)))$/;

if (!['api', 'site'].includes(group)) throw new Error('Use sync-android-source.mjs api or site.');
if (!/^[0-9a-f]{40}$/.test(lock.revision)) throw new Error('Pin an exact FinBuddy Android revision.');
const files = Object.entries(lock.files);
if (!files.length || files.some(([path, hash]) => !sourcePath.test(path) || !/^[0-9a-f]{64}$/.test(hash))) {
  throw new Error('Invalid Android source path or checksum.');
}

const output = group === 'api' ? api : resolve(api, '../.generated/finbuddy-android', lock.revision);
const testFiles = group === 'api' && await readFile(resolve(api, 'tests/emulator.ts')).then(
  () => true, (error) => { if (error.code === 'ENOENT') return false; throw error; },
);
const selected = files.filter(([path]) =>
  path.startsWith(group + '/') && (testFiles || !path.startsWith('api/tests/')));
if (!selected.length) throw new Error(`No Android ${group} source files are pinned.`);

await Promise.all(selected.map(async ([path, expected]) => {
  const target = resolve(output, path.slice(group.length + 1));
  try {
    if (sha256(await readFile(target)) === expected) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const url = `https://raw.githubusercontent.com/theharithsa/FinBuddy-Mobile-Android/${lock.revision}/integration/${path}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (!response.ok) throw new Error(`Android source ${path} returned HTTP ${response.status}.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== expected) throw new Error(`Android source checksum mismatch for ${path}.`);
  await mkdir(dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}));

if (group === 'site') process.stdout.write(output + '\n');
