const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const { crc32 } = require('node:zlib');
const vm = require('node:vm');

const dir = '.word-release-assets';
const base = 'https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/';
const assets = JSON.parse(readFileSync(join(dir, 'assets.json'), 'utf8'));
const lessons = JSON.parse(readFileSync('dist/dersler/files.json', 'utf8')).files;
const assetByUrl = new Map(assets.map(asset => [base + asset.tag + '/' + encodeURIComponent(asset.name), asset]));
const context = { window: {} };
vm.runInNewContext(readFileSync('dist/assets/bulk-download-data.js', 'utf8'), context);
const groups = context.window.BULK_DOWNLOADS;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const order = new Intl.Collator('tr-TR', {numeric: true});
const week = name => Number(/^(\d+)\./.exec(name)?.[1] || Infinity);
const sorted = (a, b) => week(a.name) - week(b.name) || order.compare(a.name, b.name);
const clean = name => name.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim().replace(/^(\d+)\s*\./, (_, number) => number.padStart(2, '0') + '.');
const verified = new Set();

function inspect(item) {
  const asset = assetByUrl.get(item.url);
  assert.ok(asset?.type === 'zip', item.url);
  const bytes = readFileSync(join(dir, asset.tag, asset.name));
  assert.equal(bytes.length, item.size);
  assert.equal(hash(bytes), asset.sha256);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), item.count);
  const entries = [];
  let offset = bytes.readUInt32LE(end + 16);
  for (let index = 0; index < item.count; index++) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
    assert.equal(bytes.readUInt16LE(offset + 10), 0, 'Precompressed materials should be stored unchanged');
    assert.equal(bytes.readUInt16LE(offset + 8) & 0x800, 0x800, 'UTF-8 filenames');
    const nameLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.toString('utf8', offset + 46, offset + 46 + nameLength);
    const local = bytes.readUInt32LE(offset + 42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + bytes.readUInt32LE(offset + 24));
    assert.equal(crc32(data), bytes.readUInt32LE(offset + 16));
    assert.ok(name.endsWith('.pdf') || name.endsWith('.docx'), name);
    assert.equal(data.subarray(0, name.endsWith('.pdf') ? 5 : 2).toString(), name.endsWith('.pdf') ? '%PDF-' : 'PK');
    entries.push({name, sha256: hash(data)});
    offset += 46 + nameLength + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  assert.equal(new Set(entries.map(entry => entry.name.toLocaleLowerCase('tr-TR'))).size, entries.length);
  verified.add(item.url);
  return entries;
}

for (const [key, group] of Object.entries(groups)) {
  const pdf = group.pdf ? inspect(group.pdf) : [];
  const word = group.word ? inspect(group.word) : [];
  const combined = group.both ? inspect(group.both) : [];
  if (pdf.length && word.length) {
    assert.deepEqual(combined, [
      ...pdf.map(e => ({...e, name: 'PDF/' + e.name})),
      ...word.map(e => ({...e, name: 'Word/' + e.name}))
    ], key);
  }
  if (/^lessons\/[^/]+\/[^/]+$/.test(key)) {
    const [, course, folder] = key.split('/');
    const records = lessons.filter(record => record.course === course && record.folder === folder).sort(sorted);
    assert.deepEqual(pdf, records.map(record => ({
      name: clean(record.name), sha256: hash(readFileSync(join('dist', decodeURIComponent(record.url).replace(/^\/+/, ''))))
    })), key);
    assert.deepEqual(word, records.filter(r => r.wordUrl).map(record => ({
      name: clean(record.name).replace(/\.pdf$/i, '.docx'), sha256: assetByUrl.get(record.wordUrl).sha256
    })), key);
  }
}
const folders = new Set(lessons.map(record => 'lessons/' + record.course + '/' + record.folder));
for (const key of folders) assert.ok(groups[key], key);
assert.equal(groups['lessons/all'].pdf.count, lessons.length);
assert.equal(groups['lessons/all'].word.count, lessons.filter(r => r.wordUrl).length);
const all = groups['questions/all'];
const courseGroups = Object.entries(groups).filter(([key]) => /^questions\/[^/]+$/.test(key) && !['questions/all', 'questions/extra-courses'].includes(key));
assert.equal(courseGroups.length, 9);
for (const kind of ['pdf','word','both']) {
  assert.equal(all[kind].count, courseGroups.reduce((sum, [, group]) => sum + group[kind].count, 0));
}
assert.equal(verified.size, assets.filter(asset => asset.type === 'zip').length);
console.log(`Toplu indirme: ${verified.size} ZIP, dosya adları, sıralama, CRC ve özgün dosya içeriği doğrulandı.`);
