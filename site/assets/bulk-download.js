(function () {
  'use strict';
  const esc = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
  const download = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/></svg>';
  const chevron = '<svg class="bulk-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const size = bytes => new Intl.NumberFormat('tr-TR', {maximumFractionDigits: 1}).format(bytes / 1048576) + ' MB';

  function render(key, title, note = 'ZIP olarak · Dosyalar düzenli klasörlerde', action = '') {
    const group = window.BULK_DOWNLOADS?.[key];
    if (!group) return '';
    const entries = [['pdf', 'PDF', 'Tüm PDF dosyaları'], ['word', 'W', 'Tüm Word dosyaları'], ['both', 'ZIP', 'PDF ve Word indir']];
    const counts = [group.pdf && group.pdf.count + ' PDF', group.word && group.word.count + ' Word'].filter(Boolean).join(' · ');
    const options = entries.filter(([id]) => group[id]).map(([id, badge, label]) => {
      const asset = group[id];
      return `<a class="bulk-menu-item" href="${esc(asset.url)}" download="${esc(asset.name)}">
        <span class="bulk-format">${badge}</span><span class="bulk-label">${label}</span>
        <span class="bulk-item-count">${asset.count} dosya<small>${size(asset.size)}</small></span>
      </a>`;
    }).join('');
    return `<section class="bulk-download">
      <div class="bulk-heading"><strong>${esc(title)}</strong><small>${counts}</small></div>${action}
      <details class="bulk-dropdown">
        <summary class="bulk-launch">${download} Tümünü indir ${chevron}</summary>
        <div class="bulk-options">${options}<div class="bulk-note">${esc(note)}</div></div>
      </details>
    </section>`;
  }

  function close(menu) {
    if (menu.contains(document.activeElement)) menu.querySelector('summary').focus({preventScroll: true});
    menu.open = false;
  }
  document.addEventListener('click', event => {
    for (const menu of document.querySelectorAll('.bulk-dropdown[open]')) {
      if (!menu.contains(event.target) || event.target.closest('a[download]')) close(menu);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const menu = event.target.closest('.bulk-dropdown[open]');
    if (menu) { event.preventDefault(); close(menu); }
  });
  window.BulkDownload = { render };
})();
