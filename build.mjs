import { randomUUID } from 'node:crypto';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildLessonArchive } from './tools/build-lesson-archive.mjs';
import { buildBulkDownloads } from './tools/build-bulk-downloads.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const source = join(root, 'site');
const output = join(root, 'dist');
const wordOutput = join(root, '.word-release-assets');

await access(join(source, 'index.html'));
const staging = await mkdtemp(join(root, '.dist-'));
try {
  await cp(source, staging, { recursive: true });
  await rm(wordOutput, { recursive: true, force: true });
  await mkdir(wordOutput, { recursive: true });
  await buildLessonArchive(root, staging, wordOutput);
  // Sınav hazırlığının Word dosyası da release varlığıdır; adresini soru verisine yaz.
  const { files: lessonFiles } = JSON.parse(await readFile(join(staging, 'dersler', 'files.json'), 'utf8'));
  const prepWord = lessonFiles.find(file => file.course === 'ornek-hadis-metinleri' && file.folder === 'sinav-hazirligi' && file.wordUrl);
  if (!prepWord) throw new Error('Sınav hazırlığı Word dosyası bulunamadı.');
  const prepData = join(staging, 'exam-preparation-data.js');
  await writeFile(prepData, (await readFile(prepData, 'utf8')).trimEnd() + '\nwindow.EXAM_PREPARATION_WORD_URL = ' + JSON.stringify(prepWord.wordUrl) + ';\n');
  execFileSync(process.execPath, [
    join(root, 'tools/build-question-pdfs.mjs'), join(staging, 'soru-pdf'), join(staging, 'soru-word')
  ], { stdio: 'inherit' });
  await buildBulkDownloads(staging, wordOutput, lessonFiles);
  const bulkData = join(staging, 'assets', 'bulk-download-data.js');
  await writeFile(bulkData, await readFile(bulkData, 'utf8') + 'window.NEW_LESSON_COUNT = ' + lessonFiles.filter(file => file.addedAt).length + ';\n');
  const release = randomUUID();
  const versioned = path => path.split('?')[0] + '?v=' + release;
  for (const page of ['index.html', 'dersler/index.html', 'dersler/pdf.html']) {
    const file = join(staging, page);
    const html = (await readFile(file, 'utf8'))
      .replace('<head>', `<head>\n  <meta name="site-release" content="${release}">`)
      .replace(/(<script\b[^>]*\bsrc="|<link rel="(?:stylesheet|icon)" href=")([^"]+)"/g,
        (_, start, path) => start + versioned(path) + '"')
      .replace(/'\.\/(catalog\.mjs|files\.json)'/g, (_, name) => "'" + versioned('./' + name) + "'");
    await writeFile(file, html);
  }
  await writeFile(join(staging, 'release.json'), JSON.stringify({ release }));
  async function totalSize(folder) {
    let total = 0;
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      total += entry.isDirectory() ? await totalSize(path) : (await stat(path)).size;
    }
    return total;
  }
  const bytes = await totalSize(staging);
  if (bytes > 900 * 1024 * 1024) throw new Error('Pages paketi 900 MiB sınırını aşıyor; güvenli yayın için küçültülmeli.');
  console.log(`Pages paketi: ${(bytes / 1024 / 1024).toFixed(1)} MiB (üst sınır 900 MiB).`);
  await rm(output, { recursive: true, force: true });
  await rename(staging, output);
} finally {
  await rm(staging, { recursive: true, force: true });
}
