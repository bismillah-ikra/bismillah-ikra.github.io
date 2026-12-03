globalThis.PaylasimCatalog = {
  courses: [
    ['batida-islam-arastirmalari', 'Batıda İslam Araştırmaları'],
    ['din-bilim-iliskisi', 'Din-Bilim İlişkisi'],
    ['guncel-fikhi-problemler', 'Güncel Fıkhi Problemler'],
    ['hadis', 'Hadis'],
    ['islam-ticaret-hukuku', 'İslam Ticaret Hukuku'],
    ['kelam', 'Kelam'],
    ['klasik-ve-cagdas-islami-dini-akimlar', 'Klasik ve Çağdaş İslami Dini Akımlar'],
    ['ornek-hadis-metinleri', 'Örnek Hadis Metinleri'],
    ['tefsir', 'Tefsir']
  ],
  extraCourseIds: new Set(['hadis', 'kelam', 'tefsir']),
  folders: {
    'ders-notlari': { title: 'Ders Notları', description: 'Ders sırasında veya sonrasında hazırlanan notlar.', icon: 'book' },
    'calisma-dosyalari': { title: 'Çalışma Dosyaları', description: 'Tekrar ve çalışma için dosyalar.', icon: 'folder' },
    'sinav-hazirligi': { title: 'Sınav Hazırlığı', description: 'Sınava hazırlanmak için sorular ve dosyalar.', icon: 'folder', course: 'ornek-hadis-metinleri' }
  }
};
