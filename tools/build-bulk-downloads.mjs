import { createHash } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { crc32 } from 'node:zlib';
import { courses, extraCourseIds, folders } from '../site/dersler/catalog.mjs';

const releaseRoot = 'https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/';
const collator = new Intl.Collator('tr-TR', { numeric: true });
const weekly = name => /^(\d+)\./.exec(name);
const ordered = (a, b) => {
  const left = weekly(a), right = weekly(b);
  return (left ? Number(left[1]) : Infinity) - (right ? Number(right[1]) : Infinity) || collator.compare(a, b);
};
const safeName = name => name.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim();
function orderedName(name) {
  return safeName(name).replace(/^(\d+)\s*\./, (_, week) => week.padStart(2, '0') + '.');
}

// The public links refer to immutable ZIP assets. Build against the same bytes
// that the individual download buttons use, including the reconstructed Word files.
export async function buildBulkDownloads(output, wordOutput, lessonFiles) {
  const manifestPath = join(wordOutput, 'assets.json');
  const assets = JSON.parse(await readFile(manifestPath, 'utf8'));
  const wordPaths = new Map(assets.map(asset => [
    releaseRoot + asset.tag + '/' + encodeURIComponent(asset.name),
    join(wordOutput, asset.tag, asset.name)
  ]));
  const groups = {};
  const materialPath = record => join(output, decodeURIComponent(record.url).replace(/^\/+/, ''));

  async function writeZip(tag, slug, files) {
    const names = new Set();
    await mkdir(join(wordOutput, tag), { recursive: true });
    const temporary = join(wordOutput, tag, slug + '.tmp');
    const handle = await open(temporary, 'w');
    const hash = createHash('sha256');
    const directory = [];
    let size = 0;
    async function append(data) {
      await handle.writeFile(data);
      hash.update(data);
      size += data.length;
    }
    try {
      for (const file of files) {
        const normalized = file.name.normalize('NFC').toLocaleLowerCase('tr-TR');
        if (names.has(normalized)) throw new Error('Tekrarlanan ZIP dosya adı: ' + file.name);
        names.add(normalized);
        const name = Buffer.from(file.name, 'utf8');
        const data = await readFile(file.path);
        const checksum = crc32(data);
        const local = Buffer.alloc(30), central = Buffer.alloc(46);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x800, 6);
        local.writeUInt16LE(33, 12); // 1980-01-01, deterministic ZIP date
        local.writeUInt32LE(checksum, 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(name.length, 26);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x800, 8);
        central.writeUInt16LE(33, 14);
        central.writeUInt32LE(checksum, 16);
        central.writeUInt32LE(data.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt32LE(size, 42);
        directory.push(central, name);
        await append(local);
        await append(name);
        await append(data);
        if (size >= 2 * 1024 ** 3) throw new Error('ZIP GitHub varlık boyutu sınırını aştı: ' + slug);
      }
      const directoryStart = size;
      for (const entry of directory) await append(entry);
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(files.length, 8);
      end.writeUInt16LE(files.length, 10);
      end.writeUInt32LE(size - directoryStart, 12);
      end.writeUInt32LE(directoryStart, 16);
      await append(end);
    } finally {
      await handle.close();
    }
    const sha256 = hash.digest('hex');
    const name = slug + '-' + sha256.slice(0, 16) + '.zip';
    await rename(temporary, join(wordOutput, tag, name));
    assets.push({ tag, name, sha256, size, type: 'zip' });
    return { url: releaseRoot + tag + '/' + name, name, count: files.length, size };
  }

  async function group(key, tag, slug, pdf, word) {
    if (!pdf.length && !word.length) return;
    const result = {};
    if (pdf.length) result.pdf = await writeZip(tag, slug + '-pdf', pdf);
    if (word.length) result.word = await writeZip(tag, slug + '-word', word);
    if (pdf.length && word.length) result.both = await writeZip(tag, slug + '-pdf-ve-word', [
      ...pdf.map(file => ({ ...file, name: 'PDF/' + file.name })),
      ...word.map(file => ({ ...file, name: 'Word/' + file.name }))
    ]);
    groups[key] = result;
  }

  const lessonPdf = [], lessonWord = [];
  const extraLessonPdf = [], extraLessonWord = [];
  for (const [course, title] of courses) {
    for (const folder of Object.keys(folders)) {
      const records = lessonFiles.filter(record => record.course === course && record.folder === folder)
        .sort((a, b) => ordered(a.name, b.name));
      const pdf = records.map(record => ({ name: orderedName(record.name), path: materialPath(record) }));
      const word = records.filter(record => record.wordUrl).map(record => ({
        name: orderedName(record.name).replace(/\.pdf$/i, '.docx'),
        path: wordPaths.get(record.wordUrl)
      }));
      await group('lessons/' + course + '/' + folder, 'ders-zip-' + course, course + '-' + folder, pdf, word);
      const prefix = title + '/' + folders[folder].title + '/';
      const groupedPdf = pdf.map(file => ({ ...file, name: prefix + file.name }));
      const groupedWord = word.map(file => ({ ...file, name: prefix + file.name }));
      lessonPdf.push(...groupedPdf);
      lessonWord.push(...groupedWord);
      if (extraCourseIds.has(course)) {
        extraLessonPdf.push(...groupedPdf);
        extraLessonWord.push(...groupedWord);
      }
    }
  }
  await group('lessons/all', 'ders-zip-tumu', 'tum-ders-dosyalari', lessonPdf, lessonWord);
  await group('lessons/extra-courses', 'ders-zip-tumu', 'ek-derslerin-dosyalari', extraLessonPdf, extraLessonWord);

  const questionIds = new Set((await readdir(join(output, 'soru-pdf')))
    .filter(name => name.endsWith('.pdf')).map(name => basename(name, '.pdf')));
  const examFiles = {
    'batida-islam-arastirmalari': ['batida-islam-arastirmalari-sinav', 'Batıda İslam Araştırmaları - Sınav Soruları'],
    'din-bilim-iliskisi': ['din-bilim-iliskisi-250-soru-sinav-icin', 'Din-Bilim İlişkisi - 250 Soru (Sınav İçin)'],
    'islam-ticaret-hukuku': ['Islam Ticaret Hukuku Tam Set', 'İslam Ticaret Hukuku - Sınav Soruları']
  };
  const allPdf = [], allWord = [], extraPdf = [], extraWord = [], extraCoursePdf = [], extraCourseWord = [];
  for (const [course, title] of courses) {
    const pdf = [], word = [], extras = { pdf: [], word: [] };
    const questionPair = (id, name, target) => {
      target.pdf.push({ name: name + '.pdf', path: join(output, 'soru-pdf', id + '.pdf') });
      target.word.push({ name: name + '.docx', path: join(output, 'soru-word', id + '.docx') });
    };
    if (questionIds.has(course)) questionPair(course, title + ' - Ana Sorular', { pdf, word });
    if (questionIds.has(course + '-ek-sorular')) {
      questionPair(course + '-ek-sorular', title + ' - Ek Sorular', extras);
      if (course === 'din-bilim-iliskisi') {
        for (const [id, name] of [['50-calisma-sorusu-gruba-atilan', '50 Çalışma Sorusu'], ['245-soru-bankasi', '245 Soru Bankası']]) {
          extras.word.push({ name: name + '.docx', path: join(output, 'soru-word', id + '.docx') });
        }
      }
      await group('questions/extra/' + course, 'soru-zip-' + course, course + '-ek-sorular', extras.pdf, extras.word);
      extraPdf.push(...extras.pdf.map(file => ({ ...file, name: title + '/' + file.name })));
      extraWord.push(...extras.word.map(file => ({ ...file, name: title + '/' + file.name })));
    }
    if (examFiles[course]) {
      const [file, name] = examFiles[course];
      pdf.push({ name: name + '.pdf', path: join(output, 'sinav-sorulari', file + '.pdf') });
      word.push({ name: name + '.docx', path: join(output, 'sinav-sorulari', file + '.docx') });
    }
    for (const record of lessonFiles.filter(record => record.course === course && record.folder === 'sinav-hazirligi')) {
      pdf.push({ name: orderedName(record.name), path: materialPath(record) });
      if (record.wordUrl) word.push({ name: orderedName(record.name).replace(/\.pdf$/i, '.docx'), path: wordPaths.get(record.wordUrl) });
    }
    pdf.push(...extras.pdf); word.push(...extras.word);
    await group('questions/' + course, 'soru-zip-' + course, course + '-tum-sorular', pdf, word);
    allPdf.push(...pdf.map(file => ({ ...file, name: title + '/' + file.name })));
    allWord.push(...word.map(file => ({ ...file, name: title + '/' + file.name })));
    if (extraCourseIds.has(course)) {
      extraCoursePdf.push(...pdf.map(file => ({ ...file, name: title + '/' + file.name })));
      extraCourseWord.push(...word.map(file => ({ ...file, name: title + '/' + file.name })));
    }
  }
  await group('questions/all', 'soru-zip-tumu', 'tum-derslerin-sorulari', allPdf, allWord);
  await group('questions/extra/all', 'soru-zip-tumu', 'tum-ek-sorular', extraPdf, extraWord);
  await group('questions/extra-courses', 'soru-zip-tumu', 'ek-derslerin-sorulari', extraCoursePdf, extraCourseWord);
  await writeFile(join(output, 'assets', 'bulk-download-data.js'), 'window.BULK_DOWNLOADS = ' + JSON.stringify(groups) + ';\n');
  await writeFile(manifestPath, JSON.stringify(assets));
  console.log(`Toplu indirme: ${Object.keys(groups).length} bölüm, ${assets.filter(a => a.type === 'zip').length} ZIP.`);
}
