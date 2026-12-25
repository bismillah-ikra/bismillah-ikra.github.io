(function () {
  'use strict';
  const { courses, extraCourseIds, folders } = globalThis.PaylasimCatalog;

  const extrasUrl = '#dersler/ek-dersler';
  const newFilesUrl = '#dersler/yeni-eklenenler';
  const icons = {
    book: '<path d="M12 6c-2-1.6-5-2-9-1v13c3.5-1 6.6-.6 9 1 2.4-1.6 5.5-2 9-1V5c-4-1-7-.6-9 1v13"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
    openFile: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    newFile: '<path d="M14 3H6v18h12V7z"/><path d="M12 11v6m-3-3h6"/>'
  };
  const main = document.getElementById('main');
  const courseById = new Map(courses);
  const esc = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
  const icon = key => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg>`;
  const courseUrl = (id, folder = '') =>
    (extraCourseIds.has(id) ? extrasUrl : '#dersler') + '/' + id + (folder ? '/' + folder : '');
  const currentPage = () => location.hash || '#dersler';
  const numberFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  const addedDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' });
  const fileNameOrder = new Intl.Collator('tr-TR', { numeric: true });
  const availableFolders = course => Object.entries(folders).filter(([key, folder]) => key !== 'sinav-hazirligi' && (!folder.course || folder.course === course));

  let files = [];
  let fileListState = 'loading';

  const weekNumber = name => { const match = /^(\d+)\./.exec(name); return match ? Number(match[1]) : -1; };
  // Her bölümün ilave dosyaları, son eklenenden başlayarak sıralanır.
  const additionalOrder = {
    'din-bilim-iliskisi/calisma-dosyalari': [
      'Din-Bilim İlişkisi - 250 Sorudaki Ezber Listesi.pdf'
    ],
    'guncel-fikhi-problemler/calisma-dosyalari': [
      'Güncel Fıkıh - Slayttan Hazırlanmış Çalışma Dosyası.pdf',
      'Güncel Fıkıh Kısa Özet.pdf',
      'Güncel Fıkıh Slayt Özeti.pdf',
      'Güncel Fıkhi Problemler – Çalışma Dosyası (Açıklamalı ve Haftalık Özetli) – Tüm Haftalar.pdf',
      'Güncel Fıkhi Problemler – Çalışma Dosyası (Renkli ve Şemalı) – Tüm Haftalar.pdf'
    ],
    'islam-ticaret-hukuku/calisma-dosyalari': [
      'İslam Ticaret Hukuku 211 Soru Açıklamaları.pdf'
    ],
    'klasik-ve-cagdas-islami-dini-akimlar/calisma-dosyalari': [
      'İslam Mezhepleri Tarihi - Özet Kitap.pdf'
    ],
    'ornek-hadis-metinleri/calisma-dosyalari': [
      'Arapça Sıra Sayıları 1-30.pdf',
      'Örnek Hadis Metinleri - 30 Hadis Renkli Kelime Çeviri.pdf',
      'Arapça Sayılar.pdf',
      'Ezberlenmesi Tavsiye Edilen Hadisler.pdf'
    ]
  };
  function forFolder(course, folder) {
    const additional = additionalOrder[`${course}/${folder}`];
    return files.filter(file => file.course === course && file.folder === folder)
      .sort((left, right) => {
        if (additional) {
          const leftIndex = additional.indexOf(left.name), rightIndex = additional.indexOf(right.name);
          const leftExtra = leftIndex !== -1 || weekNumber(left.name) === -1;
          const rightExtra = rightIndex !== -1 || weekNumber(right.name) === -1;
          if (leftExtra !== rightExtra) return leftExtra ? -1 : 1;
          if (leftExtra) return leftIndex - rightIndex || fileNameOrder.compare(left.name, right.name);
        }
        return weekNumber(right.name) - weekNumber(left.name) || fileNameOrder.compare(left.name, right.name);
      });
  }

  function archiveNav({ course, extras = false }) {
    // Ek dersler, ders listesindeki Ek Dersler kutusundan doğrudan açılır.
    const parent = '#dersler';
    const backLabel = 'Ders listesine dön';
    return `<div class="archive-nav">
      <a class="back-link" href="${parent}"><span class="back-link-icon">${icon('back')}</span>${backLabel}</a>
    </div>`;
  }


  function courseCard([id, name]) {
    return `
      <a class="course-card" href="${courseUrl(id)}">
        <h2>${esc(name)}</h2>
        <span class="course-card-arrow">${icon('arrow')}</span>
      </a>`;
  }

  function showCourses() {
    const cards = courses.filter(([id]) => !extraCourseIds.has(id)).map(courseCard).join('');
    const extraCards = courses.filter(([id]) => extraCourseIds.has(id)).map(courseCard).join('');
    const extras = `<section class="extras-group" aria-labelledby="extras-title">
      <h2 id="extras-title">Ek Dersler</h2>
      <div class="course-grid">${extraCards}</div>
    </section>`;
    const newCount = window.NEW_LESSON_COUNT;
    const newFilesLink = newCount ? `
      <a class="new-files-link" href="${newFilesUrl}">${icon('newFile')}Yeni eklenen dosyalar<span class="new-files-count" aria-hidden="true">${newCount}</span><span class="sr-only">, ${newCount} dosya</span></a>` : '';
    main.innerHTML = `
      <h1 class="course-list-heading">Dersler</h1>
      ${window.BulkDownload?.render('lessons/all','Tüm ders dosyaları',undefined,newFilesLink) || ''}
      <section class="course-grid" aria-label="Ders listesi">${cards}${extras}</section>`;
  }

  function showExtraCourses() {
    const cards = courses.filter(([id]) => extraCourseIds.has(id)).map(courseCard).join('');
    main.innerHTML = archiveNav({ extras: true }) + `
      <h1 class="course-list-heading">Ek Dersler</h1>
      ${window.BulkDownload?.render('lessons/extra-courses','Ek derslerin dosyaları') || ''}
      <section class="course-grid" aria-label="Ek ders listesi">${cards}</section>`;
  }

  function downloadActions(record) {
    const fileName = esc(record.name);
    const pdf = `<a class="file-action" href="${esc(record.url)}?v=${encodeURIComponent(record.version)}" download="${fileName}" aria-label="${fileName} PDF dosyasını indir">${icon('download')}PDF indir</a>`;
    if (!record.wordUrl) return pdf;

    return `<details class="file-download">
      <summary class="file-action">${icon('download')}İndir${icon('chevron')}</summary>
      <div class="file-download-options">
        ${pdf}
        <a class="file-action" href="${esc(record.wordUrl)}" download="${esc(record.wordName)}" aria-label="${fileName} özgün Word dosyasını indir">${icon('download')}Word indir</a>
      </div>
    </details>`;
  }

  function fileRow(record, dated = false) {
    return `
      <div class="file" role="listitem">
        <span class="file-icon">PDF</span>
        <div class="file-name"><strong>${esc(record.name)}</strong>
          <span class="meta">${dated ? `Eklenme: ${addedDate.format(new Date(record.addedAt))} · ` : ''}${numberFormat.format(record.size / 1024)} KB</span>
        </div>
        <div class="file-actions">
          ${record.testUrl ? `<a class="file-action" href="${esc(record.testUrl)}">Testi çöz</a>` : ''}
          <a class="file-action file-open" href="./dersler/pdf.html?file=${encodeURIComponent(record.url)}&amp;version=${encodeURIComponent(record.version)}&amp;back=${encodeURIComponent(currentPage())}" aria-label="${esc(record.name)} dosyasını aç">${icon('openFile')}Aç</a>
          ${downloadActions(record)}
        </div>
      </div>`;
  }

  function fileListStatus() {
    if (fileListState === 'loading') return '<div class="files empty" role="status">Dosyalar yükleniyor…</div>';
    if (fileListState === 'error') return '<div class="files empty" role="status">Dosya listesi yüklenemedi. Sayfayı yenileyip tekrar dene.</div>';
    return '';
  }

  // 19 Aralık'tan beri eklenen dosyalar. Kendi bölümlerinde de aynen durur; liste derlemede güncellenir.
  function showNewFiles() {
    const groups = courses.map(([id, name]) => {
      const records = files.filter(file => file.course === id && file.addedAt)
        .sort((left, right) => right.addedAt.localeCompare(left.addedAt) || fileNameOrder.compare(left.name, right.name));
      return records.length ? `
      <section class="new-files-course">
        <h2>${esc(name)} <span>${records.length} dosya</span></h2>
        <div class="files" role="list" aria-label="${esc(name)} yeni dosyaları">${records.map(record => fileRow(record, true)).join('')}</div>
      </section>` : '';
    }).join('');
    main.innerHTML = archiveNav({}) + `
      <h1 class="course-list-heading">19 Aralık’tan itibaren eklenen dosyalar</h1>
      <div class="new-files-note" role="note">
        <strong>Daha önce “Tümünü indir” düğmesine bastıysanız</strong>
        <p>İndirdiğiniz tarihten sonra eklenen dosyalar sizde yoktur. Eksik dosyaları aşağıdan tek tek indirebilirsiniz.</p>
        <p>“Tümünü indir” düğmesine şimdi basarsanız bu dosyalar da iner.</p>
      </div>
      ${fileListStatus() || groups || '<div class="files empty">Henüz yeni dosya yok.</div>'}`;
  }

  function showFolder(course, folder) {
    const records = forFolder(course, folder);
    const switches = availableFolders(course).map(([key, value]) =>
      `<a href="${courseUrl(course, key)}"${key === folder ? ' aria-current="page"' : ''}>${icon(value.icon)}<span>${value.title}${fileListState === 'ready' && course !== 'guncel-fikhi-problemler' ? ` <span class="switcher-count">· ${forFolder(course, key).length}</span>` : ''}</span></a>`).join('');
    const rows = records.map(record => fileRow(record)).join('');
    const fileList = fileListStatus() || (records.length
      ? `<div class="files" role="list" aria-label="PDF dosyaları">${rows}</div>`
      : '<div class="files empty">Bu bölümde henüz PDF yok.</div>');
    const previousExamFormat = main.querySelector('.exam-format');
    const examFormatHadFocus = previousExamFormat?.contains(document.activeElement);
    main.innerHTML = archiveNav({ course }) + `
      <div class="page-head"><h1>${esc(courseById.get(course))}</h1></div>
      <nav class="switcher" aria-label="Dosya bölümleri">${switches}</nav>
      ${course === 'ornek-hadis-metinleri' && folder === 'sinav-hazirligi' ? `
        <details class="exam-format"${previousExamFormat?.open ? ' open' : ''}>
          <summary>Sınav nasıl olacak? ${icon('chevron')}</summary>
          <div class="exam-format-content">
            <p><strong>Sınavda 20 kısa, dört şıklı soru olacak.</strong> Her sorunun tek doğru cevabı var.</p>
            <ul>
              <li><strong>Çeviri ağırlıklı.</strong> Birbirine yakın şıklar arasından Arapça ibarenin kelime dizilişine ve anlamına uygun Türkçeyi seçin. Hocanın verdiği örnekte <bdi lang="ar" dir="rtl">الْيَدُ الْعُلْيَا خَيْرٌ مِنَ الْيَدِ السُّفْلَى</bdi> ifadesi “Üstteki el alttaki elden hayırlıdır” anlamına gelir.</li>
              <li><strong>Sıra sayıları.</strong> Örneğin <bdi lang="ar" dir="rtl">السَّادِسُ وَالْعِشْرُونَ</bdi> “yirmi altıncı” demektir.</li>
              <li><strong>Râvi adları ve kaynak ibareleri.</strong> Câbir b. Abdullah gibi râvi adlarını tanıyın ve Dârimî ile Dârekutnî gibi kaynak adlarını ayırt edin. <bdi lang="ar" dir="rtl">رَوَاهُ مُسْلِمٌ</bdi> ibaresi “Müslim rivayet etti” demektir.</li>
            </ul>
          </div>
        </details>
        <div class="actions"><a class="button practice-link" href="./sinav-hazirligi/ornek-hadis-metinleri/index.html">Sınav hazırlığı sorularını çöz</a></div>` : ''}
      <h2 class="sr-only">${folders[folder].title}</h2>
      ${records.length ? window.BulkDownload?.render('lessons/' + course + '/' + folder, 'Dosyalar', 'ZIP olarak · Hafta sırasına göre düzenlenmiş') || '' : ''}
      ${fileList}
      <a class="archive-practice-link" href="#sorular/${esc(course)}">Bu dersin haftalık soruları ${icon('arrow')}</a>`;
    if (examFormatHadFocus) main.querySelector('.exam-format > summary')?.focus({ preventScroll: true });
  }

  function render() {
    const [, section, item, nestedFolder] = currentPage().split('/');
    const inExtras = section === 'ek-dersler';
    const course = inExtras ? item : section;
    const folder = inExtras ? nestedFolder : item;
    if (course === 'ornek-hadis-metinleri' && folder === 'sinav-hazirligi') { location.replace('#ders/ornek-hadis-metinleri/sinav-hazirligi'); return; }
    if (section === 'yeni-eklenenler') showNewFiles();
    else if (inExtras && !extraCourseIds.has(course)) showExtraCourses();
    else if (!courseById.has(course)) showCourses();
    else if (Object.hasOwn(folders, folder) && (!folders[folder].course || folders[folder].course === course)) showFolder(course, folder);
    else showFolder(course, availableFolders(course)[0][0]);
  }

  async function loadFiles() {
    if (fileListState !== 'loading' || fileRequestStarted) return;
    fileRequestStarted = true;
    const release = document.querySelector('meta[name="site-release"]')?.content;
    const url = new URL('./dersler/files.json', location.href);
    if (release) url.searchParams.set('v', release);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Dosya listesi yüklenemedi.');
      ({ files } = await response.json());
      fileListState = 'ready';
    } catch {
      fileListState = 'error';
    }
    if (/^#dersler(?:\/|$)/.test(location.hash)) render();
  }
  function closeDownload(menu) {
    if (menu.querySelector('.file-download-options').contains(document.activeElement)) {
      menu.querySelector('summary').focus();
    }
    menu.open = false;
  }

  document.addEventListener('click', event => {
    for (const menu of main.querySelectorAll('.file-download[open]')) {
      if (!menu.contains(event.target) || event.target.closest('a[download]')) closeDownload(menu);
    }
  });
  main.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const menu = event.target.closest('.file-download[open]');
    if (menu) {
      event.preventDefault();
      closeDownload(menu);
    }
  });

  let fileRequestStarted = false;
  window.LessonArchive = {
    render() {
      render();
      if (currentPage() !== '#dersler') loadFiles();
    }
  };
})();
