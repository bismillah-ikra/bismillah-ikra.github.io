import { execFileSync } from 'node:child_process';

// 19 Aralık 2026'dan önceki son sürüm. Bundan sonra pdf-archive'a eklenen her PDF
// "Yeni eklenen dosyalar" sayfasında da kendiliğinden listelenir.
const baseline = '4e8d2f4e289ba59d0631b4ad1f207eed6cdabe41';

// Anahtar: "ders/bölüm/dosya.pdf". Değer: eklenme zamanı; eski dosyalarda null.
export function lessonAddedDates(root) {
  const git = args => execFileSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const key = path => path.replace(/^pdf-archive\//, '');
  const dates = new Map();
  const old = new Set();
  let log;
  try {
    for (const path of git(['ls-tree', '-r', '--name-only', '-z', baseline, '--', 'pdf-archive']).split('\0').filter(Boolean)) {
      old.add(key(path));
      dates.set(key(path), null);
    }
    // Yalnız birebir aynı içerikli adlar yeniden adlandırma sayılır; PDF içerikleri okunmaz.
    log = git(['log', '--reverse', '--no-merges', '--format=@%cI', '--name-status', '-M100%', baseline + '..HEAD', '--', 'pdf-archive']);
  } catch (error) {
    throw new Error('Dosyaların eklenme tarihleri için tam git geçmişi gerekli (fetch-depth: 0).', { cause: error });
  }
  let date = null;
  for (const line of log.split('\n')) {
    if (line.startsWith('@')) { date = new Date(line.slice(1)).toISOString(); continue; }
    const [status, from, to] = line.split('\t');
    if (status === 'A') dates.set(key(from), old.has(key(from)) ? null : date);
    else if (status === 'D') dates.delete(key(from));
    else if (status?.startsWith('R')) {
      dates.set(key(to), dates.get(key(from)) ?? null);
      dates.delete(key(from));
    }
  }
  return dates;
}
