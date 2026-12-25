import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { courses, folders } from '../site/dersler/catalog.mjs';
import { buildWord } from '../word-archive.mjs';
import { lessonAddedDates } from './lesson-added-dates.mjs';

export async function buildLessonArchive(root, output, wordOutput) {
  const wordDirectory = join(root, 'word-archive');
  const wordManifest = JSON.parse(await readFile(join(wordDirectory, 'manifest.json'), 'utf8'));
  const files = [];
  const addedDates = lessonAddedDates(root);
  const assets = [];
  const releaseRoot = 'https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/';

  for (const [course] of courses) {
    for (const folder of Object.keys(folders)) {
      const source = join(root, 'pdf-archive', course, folder);
      const destination = join(output, 'materials', course, folder);
      const entries = await readdir(source, { withFileTypes: true }).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
      });
      await mkdir(destination, { recursive: true });

      for (const { name: filename } of entries.filter(entry => entry.isFile() && /\.pdf$/i.test(entry.name)).sort((a, b) => a.name.localeCompare(b.name, 'tr'))) {
        const pdf = await readFile(join(source, filename));
        if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error(`Geçersiz PDF: ${filename}`);
        await writeFile(join(destination, filename), pdf);

        const urlPrefix = `/materials/${course}/${folder}/`;
        const record = {
          course,
          folder,
          name: filename.replace(/^[a-f0-9-]{36}-/i, ''),
          size: pdf.length,
          url: urlPrefix + encodeURIComponent(filename),
          version: createHash('sha256').update(pdf).digest('hex').slice(0, 16),
          wordUrl: null
        };
        // Henüz commit edilmemiş dosya yerel derlemede bugünün tarihini alır.
        const addedKey = `${course}/${folder}/${filename}`;
        const addedAt = addedDates.has(addedKey) ? addedDates.get(addedKey) : new Date().toISOString();
        if (addedAt) record.addedAt = addedAt;
        const word = wordManifest[`${course}/${folder}/${filename}`];
        if (word) {
          const data = await buildWord(word.entries, join(wordDirectory, 'parts'));
          const hash = createHash('sha256').update(data).digest('hex');
          const tag = 'ders-word-' + course;
          const label = filename.replace(/^[a-f0-9-]{36}-/i, '').replace(/\.pdf$/i, '')
            .replace(/İ/g, 'I').replace(/ı/g, 'i').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
          const assetName = `${label}-${hash.slice(0, 16)}.docx`;
          await mkdir(join(wordOutput, tag), { recursive: true });
          await writeFile(join(wordOutput, tag, assetName), data);
          assets.push({ tag, name: assetName, sha256: hash, size: data.length });
          record.wordUrl = releaseRoot + tag + '/' + encodeURIComponent(assetName);
          record.wordName = word.name;
        }
        const testFilename = filename.replace(/\.pdf$/i, '.html');
        const testEntry = entries.find(entry => entry.isFile() && entry.name === testFilename);
        if (testEntry) {
          const test = await readFile(join(source, testFilename));
          await writeFile(join(destination, testFilename), test);
          record.testUrl = urlPrefix + encodeURIComponent(testFilename) + '?v=' +
            createHash('sha256').update(test).digest('hex').slice(0, 16);
        }
        files.push(record);
      }
    }
  }

  await writeFile(join(output, 'dersler', 'files.json'), JSON.stringify({ files }));
  await writeFile(join(wordOutput, 'assets.json'), JSON.stringify(assets));
  console.log(`Ders arşivi: ${files.length} PDF, ${files.filter(file => file.wordUrl).length} Word dosyası.`);
}
