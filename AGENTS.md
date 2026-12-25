# Site düzeni ve kullanıcı tercihleri

- Besmele logosunun metnini, Noto Naskh Arabic yazı tipini, renklerini, gölgesini ve biçimini koru. Kullanıcı açıkça istemedikçe logoyu yeniden tasarlama.
- Ders Dosyaları ve Çalışma Soruları bağlantıları üst menüde telefon, tablet ve bilgisayarda görünür olmalı. Bölümler arasında doğrudan geçiş sağla.
- Açık/koyu tema düğmesi yalnız ilk ana sayfada görünmeli. Tema tercihi ilerleme kaydından bağımsız olarak aynı tarayıcıda korunmalı ve ders arşivi ile PDF görüntüleyicisi dahil bütün sayfalara uygulanmalı. Üst menüdeki Ders Dosyaları ve Çalışma Soruları metinlerinin yanında simge kullanma.
- Ana sayfanın üst satırında solda İkra, ortada tam Besmele ve sağda tema düğmesi yer almalı. İkra ile Besmele aynı yazı tipi, yazı boyutu ve kutu stilini kullanmalı. Diğer bölümlerde sağdaki Ana Sayfa bağlantısı, iki satırlı bölüm adları ve kısa Besmele korunmalı. Ders Dosyaları ve Çalışma Soruları arasında kısa Besmele aynı boyutta kalmalı.
- Ders Dosyaları ve Çalışma Soruları listelerinde başlık yazı tipini ve kartların üstündeki boşluğu eşit tut. Sınav takviminde kullanıcının verdiği tarih, gün, saat ve ders adlarını koru.
- Kullanıcının belirttiği ders bölümüne ilave dosya eklerken, ilave dosyaları haftalık dosyaların üstünde ve son ekleneni en başta göster; ilgili bölümün `additionalOrder` listesini güncelle.
- 19 Aralık 2026'dan sonra `pdf-archive` içine eklenen her PDF, kendi bölümünde durmaya devam ederken Ders Dosyaları'ndaki Yeni eklenen dosyalar sayfasında da ders ders listelenmeli. Liste derlemede git geçmişinden kendiliğinden oluşur (`tools/lesson-added-dates.mjs`); dosyaları bu sayfa için taşıma veya bölümünden çıkarma.
- Mobil soru metinleri 18 px, seçenekler en az 16 px olmalı. Satır aralıklarını rahat tut. Uzun ders adları ve Arapça metinler kesilmeden satıra geçmeli.
- Mobil düğmelerin ve seçim alanlarının dokunma yüksekliği en az 44 px olmalı.
- Mobil çalışma menüsü ve soru filtreleri başlangıçta kapalı olmalı. Açıldıklarında belge akışında yer kaplamalı, soruların üzerini örtmemeli. Birini açarken diğerini kapat. Masaüstünde çalışma menüsü ve filtrelere doğrudan erişim sağla.
- Soru filtrelerinde ana ve ek soru seçimini, çoklu hafta ve ek başlık seçimini, çözüm durumunu koru. Deneme sınavında aynı seçimler çalışmaya devam etmeli.
- Doğru seçenek yeşil ve Doğru cevap yazısıyla, yanlış seçilen seçenek Yanlış seçimin yazısıyla belirtilmeli. Şıkların altında tek açıklama alanı kullan. Sonuç bilgisini ekran okuyuculara da bildir.
- Kaydetme, yeniden çözme, kayıtları yenilemede geri yükleme, deneme süresi ve sonucu, PDF indirme ve ders dosyası görüntüleme özelliklerini koru. Devam eden denemede cevapları bitişten önce gösterme.
- Arayüzü sade tut; aynı işi yapan ek kart ve seçenekler ekleme. Hafta düğmesi aynı açık çalışmayı sıfırlamadan sürdürmeli. Liste üzerinden verilen cevaplar da devam hedefini güncellemeli; devam düğmesi hedef haftayı ve yapılacak işi açıkça belirtmeli.
- Tüm sorular sayacı ana ve ek soru toplamını göstermeli. Liste sayısı ise etkin filtrelere uymalı.
- Arayüz değişikliklerini gerçek tarayıcıda 320 px, 390 px, tablet ve masaüstü genişliklerinde, açık ve koyu temada doğrula. Besmele ve mevcut kullanıcı kayıtlarını da kontrol et.
- Yayından önce npm run build, npm test ve npm run test:pdf komutlarını çalıştır. GitHub Pages yayın sonucunu ve canlıdaki yeni sürümü doğrula.
