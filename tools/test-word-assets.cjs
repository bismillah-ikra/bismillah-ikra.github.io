const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const directory = '.word-release-assets';
const assets = JSON.parse(fs.readFileSync(path.join(directory, 'assets.json'), 'utf8')).filter(asset => asset.type !== 'zip');
const records = JSON.parse(fs.readFileSync('dist/dersler/files.json', 'utf8')).files.filter(file => file.wordUrl);
const links = new Map();
for (const asset of assets) {
  const file = fs.readFileSync(path.join(directory, asset.tag, asset.name));
  assert.equal(file.length, asset.size, asset.name);
  assert.equal(createHash('sha256').update(file).digest('hex'), asset.sha256, asset.name);
  assert.equal(file.readUInt32LE(0), 0x04034b50, asset.name);
  links.set(`https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/${asset.tag}/${encodeURIComponent(asset.name)}`, true);
}
assert.equal(assets.length, records.length, 'Every Word record must have a release asset');
for (const record of records) assert.ok(links.has(record.wordUrl), record.name);
console.log(`Word arşivi: ${records.length} dosya ve indirme bağlantısı doğrulandı.`);
