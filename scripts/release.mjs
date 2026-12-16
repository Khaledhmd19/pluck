import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const keyPath = process.env.UPDATE_SIGNING_KEY || path.join(os.homedir(), '.app-signing', 'update-signing-key.pem');

const releases = [];
for (const line of fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').split(/\r?\n/)) {
  const heading = /^## (\d+\.\d+\.\d+)(?: - (\d{4}-\d{2}-\d{2}))?\s*$/.exec(line);
  const note = /^- (.+?)\s*$/.exec(line);
  if (heading) releases.push({ version: heading[1], date: heading[2] ?? null, notes: [] });
  else if (note && releases.length) releases.at(-1).notes.push(note[1]);
}
if (!releases[0]?.notes.length) throw new Error('CHANGELOG.md needs a newest version with at least one note');
const { version, notes } = releases[0];

const key = crypto.createPrivateKey(fs.readFileSync(keyPath));
const publicKey = crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
if (!fs.readFileSync(path.join(root, 'electron', 'updater.js'), 'utf8').includes(publicKey)) throw new Error('The signing key does not match the public key in electron/updater.js');

const run = (command) => execSync(command, { cwd: root, stdio: 'inherit' });
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version !== version) run(`npm version ${version} --no-git-tag-version`);
run('npm run dist');

const file = `Pluck-Setup-${version}.exe`;
const setup = fs.readFileSync(path.join(root, 'release', file));
const output = path.join(root, 'release', `v${version}`);
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, file), setup);

const payload = Buffer.from(
  JSON.stringify({
    app: 'pluck',
    version,
    file,
    size: setup.length,
    sha256: crypto.createHash('sha256').update(setup).digest('hex'),
    releases: releases.slice(0, 30),
  }),
);
const signature = crypto.sign('sha256', payload, { key, dsaEncoding: 'ieee-p1363' });
fs.writeFileSync(path.join(output, 'update.json'), `${JSON.stringify({ payload: payload.toString('base64'), signature: signature.toString('base64') }, null, 2)}\n`);
fs.writeFileSync(path.join(output, 'notes.md'), `${notes.map((note) => `- ${note}`).join('\n')}\n`);

console.log(`Release v${version} is ready in ${output}`);
console.log(`Create a GitHub release with the tag v${version}, paste notes.md, and attach ${file} and update.json.`);
