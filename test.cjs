const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('./dist/model.js');
const dataCtx={window:{}};vm.runInNewContext(fs.readFileSync('dist/data.js','utf8'),dataCtx);
const published=dataCtx.window.MUSKAM_DATA;
const topic={
  id:'sayilar',name:'Sayılar',subtitle:'Temel işlemler',summary:'Sayıları karşılaştır.',
  sections:[['Toplama','Sayıları birleştir.']],details:[['Ayrıntı','Toplamın sırası sonucu değiştirmez.']],
  goals:['Toplama yap.'],concepts:['Toplam'],example:'1 + 1 = 2',confusion:'İşlem işaretine dikkat et.',source:'Test kaynağı',links:[]
};
const makeQuestion=(prefix,i)=>({
  id:prefix+String(i).padStart(3,'0'),number:i,topic:topic.id,difficulty:'Kolay',
  stem:`${i} + 1 kaçtır?`,objective:'Toplama işlemi',correct:0,
  options:Array.from({length:4},(_,j)=>({text:String(i+1+j),explanation:'Bir ekleyerek sonucu bul.'}))
});
const D={
  version:'fixture-v1',topics:[topic],
  questions:Array.from({length:4},(_,i)=>makeQuestion('Q',i+1)),
  reinforcement:[makeQuestion('P',1),makeQuestion('P',2)],
  excerpts:[{topic:topic.id,title:'Test alıntısı',arabic:'مثال',translation:'Örnek'}],
  source:{title:'Test kaynağı'}
};
const lookup=Object.fromEntries([...D.questions,...D.reinforcement].map(q=>[q.id,q]));
let passed=0;const pending=[];const done=name=>{passed++;console.log('✓ '+name);};
function test(name,fn){const result=fn();if(result?.then)pending.push(result.then(()=>done(name)));else done(name);}
test('Başlangıç boş; gerçek sonuç yokken temsili kayıt yok',()=>{const s=M.empty(D.version);assert.equal(Object.keys(s.records).length,0);assert.equal(s.history.length,0);});
test('Doğru + yanlış + boş = toplam, puan doğru/toplam',()=>{
  const r=M.createRun('exam',['Q001','Q002','Q003'],1000);M.answer(r,lookup.Q001,lookup.Q001.correct);M.answer(r,lookup.Q002,(lookup.Q002.correct+1)%4);
  const score=M.score(r,lookup);assert.equal(score.correct,1);assert.equal(score.wrong,1);assert.equal(score.blank,1);assert.equal(score.percent,33);assert.equal(score.correct+score.wrong+score.blank,3);
});
test('Deneme cevapları değişebilir; bitmeden sonuç kaydı yok',()=>{
  const s=M.empty(D.version),r=M.createRun('exam',['Q001'],0);M.answer(r,lookup.Q001,(lookup.Q001.correct+1)%4);assert.equal(s.history.length,0);M.answer(r,lookup.Q001,lookup.Q001.correct);M.finish(r,s,lookup,1000);
  assert.equal(s.records.Q001.lastCorrect,true);assert.equal(s.records.Q001.attempts,1);assert.equal(s.history.length,1);
});
test('Tamamlama ikinci kez kayıt üretmez; tamamlanan cevap değişmez',()=>{
  const s=M.empty(D.version),r=M.createRun('exam',['Q001'],0);M.answer(r,lookup.Q001,lookup.Q001.correct);M.finish(r,s,lookup,1000);M.finish(r,s,lookup,2000);
  assert.equal(s.records.Q001.attempts,1);assert.equal(s.history.length,1);assert.equal(M.answer(r,lookup.Q001,0),false);
});
test('Hızlı çözüm cevabı değiştirilebilir',()=>{const r=M.createRun('quick',['Q001'],0);assert.equal(M.answer(r,lookup.Q001,1),true);assert.equal(M.answer(r,lookup.Q001,2),true);assert.equal(r.answers.Q001,2);});
test('Soru kimliği ve seçenek aralığı doğrulanır',()=>{const r=M.createRun('exam',['Q001'],0);assert.equal(M.answer(r,lookup.Q002,1),false);assert.equal(M.answer(r,lookup.Q001,-1),false);assert.equal(M.answer(r,lookup.Q001,4),false);});
test('Son yanlış doğru çözülünce yanlış durumu güncellenir',()=>{
  const s=M.empty(D.version),q=lookup.Q001;M.record(s,q,(q.correct+1)%4,12,0);assert.equal(s.records.Q001.lastCorrect,false);
  M.record(s,q,q.correct,10,100);assert.equal(s.records.Q001.lastCorrect,true);assert.equal(s.records.Q001.attempts,2);assert.equal(s.records.Q001.wrongCount,1);assert.equal(s.records.Q001.correctCount,1);
});
test('Yer imleri yanlış kayıtlarından bağımsızdır',()=>{const s=M.empty(D.version);s.bookmarks.push('Q002');M.record(s,lookup.Q001,(lookup.Q001.correct+1)%4,1,0);assert.deepEqual(s.bookmarks,['Q002']);assert.equal(s.records.Q002,undefined);});
test('Eski kayıttan cevaplar ve yer imleri yüklenir; tekrar tarihleri kullanılmaz',()=>{
  const storage=fakeStorage(),s=M.empty(D.version),q=lookup.Q001;
  M.record(s,q,(q.correct+1)%4,1,0);s.bookmarks.push(q.id);
  M.persist(storage,{...s,reviews:{[q.id]:{stage:0,due:86400000}}},true);
  const restored=M.load(storage,D.version);
  assert.deepEqual(restored.state,s);
  assert.equal(restored.consent,true);
});
test('Çözüm süresi açıklama okuma süresinden ayrılır',()=>{
  const r=M.createRun('quick',['Q001','Q002'],0);M.tick(r,5000);M.answer(r,lookup.Q001,0);M.tick(r,25000);r.index=1;M.tick(r,35000);
  assert.equal(r.times.Q001,5);assert.equal(r.times.Q002,10);assert.equal(r.elapsed,35);assert.equal(M.score(r,lookup).average,7.5);
});
test('Süre bitişinde ölçüm son tarihle sınırlanır',()=>{const r=M.createRun('exam',['Q001'],0,1);M.tick(r,90000);assert.equal(r.elapsed,60);assert.equal(r.times.Q001,60);});
test('Türkçe arama: büyük İ, küçük ı ve diakritik',()=>{
  const items=D.questions.map(q=>({...q,topicName:D.topics.find(t=>t.id===q.topic).name})),s=M.empty(D.version);
  assert.ok(M.filter(items,s,{search:'SAYILAR'}).length);assert.ok(M.filter(items,s,{search:'KAÇTIR'}).length);assert.equal(M.normalize('İŞLEM'),M.normalize('işlem'));
});
test('Konu, zorluk, yeni/yanlış/kayıt filtreleri birlikte çalışır',()=>{
  const s=M.empty(D.version),q=lookup.Q001;M.record(s,q,(q.correct+1)%4,1,0);s.bookmarks=['Q001'];
  assert.equal(M.filter(D.questions,s,{status:'new'}).length,D.questions.length-1);assert.equal(M.filter(D.questions,s,{status:'wrong'}).length,1);
  assert.equal(M.filter(D.questions,s,{status:'saved',topic:'sayilar',difficulty:'Kolay'}).length,1);
});
function fakeStorage(){const map=new Map();return {map,getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
test('Yerel saklama varsayılan açık; kapatınca kayıtlar silinir ve kapalı kalır',()=>{
  const storage=fakeStorage(),s=M.empty(D.version);assert.equal(M.load(storage,D.version).consent,true);
  M.record(s,lookup.Q001,lookup.Q001.correct,2,0);M.persist(storage,s,true);assert.equal(M.load(storage,D.version).state.records.Q001.lastCorrect,true);
  M.persist(storage,s,false);assert.equal(storage.getItem('muskam-progress'),null);assert.equal(storage.getItem('muskam-consent'),'no');
  assert.equal(M.load(storage,D.version).consent,false);
});
test('Sürüm değişiminde kayıtlar korunur; bozuk kayıt ve depolama hatası güvenli karşılanır',()=>{
  const storage=fakeStorage(),old=M.empty('old');old.theme='dark';old.bookmarks=['Q001'];M.persist(storage,old,true);
  const restored=M.load(storage,D.version);
  assert.equal(restored.state.version,D.version);assert.equal(restored.state.theme,'dark');assert.deepEqual(restored.state.bookmarks,['Q001']);assert.equal(restored.consent,true);
  storage.setItem('muskam-progress','{bad');assert.equal(M.load(storage,D.version).consent,false);
  assert.equal(M.persist({setItem:()=>{throw Error()},removeItem:()=>{throw Error()}},M.empty(D.version),true),false);
});
function harness(data=D,localStorage=fakeStorage(),withImportedCourses=false,withDinBilimPreparation=false){
  const nodes={},events={},winEvents={},intervals=[];let hash='#home',now=1000000;
  const node=id=>nodes[id]||(nodes[id]={id,innerHTML:'',textContent:'',open:false,dataset:{},value:'',checked:false,attrs:{},
    classList:{add(){},remove(){}},setAttribute(k,v){this.attrs[k]=v},focus(){},addEventListener(k,fn){this[k]=fn},showModal(){this.open=true},close(){this.open=false}});
  const document={hidden:false,getElementById:node,querySelector:()=>null,documentElement:{dataset:{}},addEventListener:(k,fn)=>events[k]=fn};
  const window={document,localStorage,scrollTo(){},addEventListener:(k,fn)=>winEvents[k]=fn};
  const location={get hash(){return hash},set hash(v){hash=v.startsWith('#')?v:'#'+v},replace(v){this.hash=v}};
  class Clock extends Date{static now(){return now;}}
  const ctx=vm.createContext({window,document,localStorage,location,Date:Clock,console,setTimeout:()=>0,clearTimeout(){},setInterval:fn=>intervals.push(fn)});
  window.MUSKAM_DATA=JSON.parse(JSON.stringify(data));
  const files=['assets/theme.js','dersler/courses.js','model.js','prayers.js','exam-preparation-data.js','app.js'];
  if(withImportedCourses)files.unshift('course-data.js','batida-sinav-sorulari.js','islam-ticaret-sinav-hazirligi.js','ornek-hadis-sinav.js','dini-akimlar-ek-sorular.js');
  if(withDinBilimPreparation)files.splice(-1,0,'din-bilim-preparation.js');
  for(const file of files)vm.runInContext(fs.readFileSync('./dist/'+file,'utf8'),ctx);
  return {nodes,node,window,document,events,winEvents,intervals,app:window.MuskamApp,html:()=>node('main').innerHTML,
    nav(path){location.hash=path;winEvents.hashchange();},flush(){winEvents.hashchange();},advance(ms){now+=ms;intervals.forEach(fn=>fn());}};
}

test('Dua kartı bütün duaları sırayla gösterir ve başa döner',()=>{
  const h=harness(), content={innerHTML:''}, button={querySelector:()=>content}, seen=[];
  assert.equal(h.window.PAYLASIM_PRAYERS.length,117);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/2140/.test(p.source)).arabic,/ثَبِّتْ قُلُوبَنَا عَلَى دِينِكَ/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/A‘râf suresi, 43. ayet$/.test(p.source)).meaning,/doğru yolu bulamazdık/);
  assert.equal(h.window.PAYLASIM_PRAYERS.filter(p=>p.source==='Furkân suresi, 74. ayet').length,1);
  assert.match(h.window.PAYLASIM_PRAYERS[1].source, /İbn Mâce, 925/);
  assert.match(h.window.PAYLASIM_PRAYERS[5].arabic, /عِلْمٍ لَا يَنْفَعُ/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/Nâs suresi/.test(p.source)).source, /Nâs suresi/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/1537/.test(p.source)).source, /1537/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/Kasas suresi/.test(p.source)).source, /Kasas suresi/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/6115/.test(p.source)).source, /6115/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/Mü’min suresi/.test(p.source)).source, /Mü’min suresi/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/5074/.test(p.source)).source, /5074/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/Ankebût suresi/.test(p.source)).source, /Ankebût suresi/);
  assert.match(h.window.PAYLASIM_PRAYERS.find(p=>/İbrâhîm suresi/.test(p.source)).source, /İbrâhîm suresi/);
  assert.ok(h.window.PAYLASIM_PRAYERS.every(p=>p.arabic&&p.meaning&&p.source));
  h.nav('home'); assert.match(h.html(),/data-action="next-prayer"/);
  for(let i=0;i<=h.window.PAYLASIM_PRAYERS.length;i++){
    h.app.actions['next-prayer']('',button);
    assert.match(content.innerHTML,/lang="ar" dir="rtl"/);
    assert.match(content.innerHTML,/ayet-kaynak/);
    seen.push(content.innerHTML);
  }
  assert.equal(new Set(seen.slice(0,h.window.PAYLASIM_PRAYERS.length)).size,h.window.PAYLASIM_PRAYERS.length);
  assert.equal(seen[0],seen[h.window.PAYLASIM_PRAYERS.length]);
});
test('Dua metni mevcut Arapça, anlam ve kaynağı birlikte kopyalar',()=>{
  const storage=fakeStorage(),h=harness(D,storage); let copied='';
  h.window.navigator={clipboard:{writeText:text=>{copied=text;return Promise.resolve();}}};
  h.nav('home'); const prayer=h.window.PAYLASIM_PRAYERS[Number(storage.getItem('dua-card-index'))];
  assert.match(h.html(),/data-action="copy-prayer-image"/);
  assert.doesNotMatch(h.html(),/data-action="send-prayer-image"/);
  assert.match(h.html(),/data-action="copy-prayer-text"/);
  h.app.actions['copy-prayer-text']();
  assert.equal(copied,`${prayer.arabic}\n\n${prayer.meaning}\n\n${prayer.source}`);
});
test('Ayet kaynakları yalın biçimde gösterilir',()=>{
  const rows=harness().window.PAYLASIM_PRAYERS;
  assert.ok(rows.some(p=>p.source==='A‘râf suresi, 89. ayet'));
  assert.ok(rows.filter(p=>/suresi/i.test(p.source)).every(p=>!/ayetten|ayetlerden/.test(p.source)));
});
test('Dua listesinde tekrar eden Arapça metin yok',()=>{
  const h=harness(), rows=h.window.PAYLASIM_PRAYERS;
  const normalize=value=>value.normalize('NFKD').replace(/[\u064b-\u065f\u0670\u06d6-\u06ed]/gu,'').replace(/[^\u0621-\u064a]/gu,'');
  assert.equal(new Set(rows.map(p=>normalize(p.arabic))).size,rows.length);
});
test('Dua kartı yeniden girişte değişir ve çalışma verisi kaydetmez',()=>{
  const storage=fakeStorage(), first=harness(D,storage);
  first.nav('home');
  const previous=storage.getItem('dua-card-index');
  const next=harness(D,storage); next.nav('home');
  assert.notEqual(storage.getItem('dua-card-index'),previous);
  assert.deepEqual([...storage.map.keys()],['dua-card-index']);
});
test('Elli çalışma sonucu kaydedilir ve yeniden yüklenir',()=>{
  const storage=fakeStorage(),s=M.empty(D.version);
  for(let i=0;i<55;i++){const run=M.createRun('exam',['Q001'],i*1000);M.answer(run,lookup.Q001,0);M.finish(run,s,lookup,i*1000+100);}
  assert.equal(s.history.length,55);assert.equal(M.persist(storage,s,true),true);
  assert.equal(M.load(storage,D.version).state.history.length,55);
});
test('Devam eden çalışma, cevaplar, işaretler ve soru konumu yeniden yüklenir',()=>{
  const storage=fakeStorage(),h=harness(D,storage);
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});
  h.app.actions['topic-quick']('sayilar');h.flush();
  h.app.actions.answer('1');h.app.actions.flag();h.app.actions.next();
  const reopened=harness(D,storage);reopened.nav('run');
  assert.equal(reopened.app.getRun().index,1);
  assert.equal(reopened.app.getRun().answers.Q001,1);
  assert.ok(reopened.app.getRun().flags.includes('Q001'));
  reopened.app.actions.previous();reopened.app.actions.answer('0');
  assert.equal(reopened.app.getState().records.Q001.lastAnswer,0);
  assert.equal(reopened.app.getState().records.Q001.attempts,1);
  reopened.app.actions['clear-answer']();
  assert.equal(Object.hasOwn(reopened.app.getRun().answers,'Q001'),false);
  assert.equal(reopened.app.getState().records.Q001,undefined);
  reopened.app.actions.flag();assert.equal(reopened.app.getRun().flags.length,0);
  const again=harness(D,storage);again.nav('run');
  assert.equal(Object.hasOwn(again.app.getRun().answers,'Q001'),false);
  assert.equal(again.app.getRun().flags.length,0);
});
test('Devam eden deneme cevapları ve süresi yeniden yüklenir',()=>{
  const storage=fakeStorage(),h=harness(D,storage);
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});
  h.app.actions['start-exam']();h.flush();const run=h.app.getRun();
  h.app.actions.answer('1');h.app.actions.flag();h.app.actions.next();
  const reopened=harness(D,storage);reopened.nav('run');
  assert.equal(reopened.app.getRun().index,1);assert.equal(reopened.app.getRun().answers[run.ids[0]],1);
  assert.ok(reopened.app.getRun().flags.includes(run.ids[0]));
  reopened.app.actions.previous();reopened.app.actions['clear-answer']();
  assert.equal(Object.hasOwn(reopened.app.getRun().answers,run.ids[0]),false);
});
test('Depolama dolunca önceki kayıtlar silinmez ve sonraki kayıtta tekrar denenir',()=>{
  const storage=fakeStorage(),h=harness(D,storage);
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});
  h.app.actions.bookmark('Q001');const before=storage.getItem('muskam-progress');
  const write=storage.setItem;storage.setItem=()=>{throw Error('quota');};
  h.app.actions.bookmark('Q002');assert.equal(h.app.getConsent(),true);
  assert.equal(storage.getItem('muskam-progress'),before);
  storage.setItem=write;h.app.actions.theme();
  assert.ok(M.load(storage,D.version).state.bookmarks.includes('Q002'));
});
test('Geçmiş çalışma cevapları incelenir ve yalnız seçilen sonuç silinir',()=>{
  const storage=fakeStorage(),h=harness(D,storage);
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});
  h.app.actions.single('Q001');h.flush();h.app.actions.answer('1');
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  const reopened=harness(D,storage);reopened.nav('analysis');
  assert.match(reopened.html(),/Çalışma|Son çalışmalar/);assert.match(reopened.html(),/İncele/);
  reopened.app.actions['view-history']('0');reopened.flush();
  assert.match(reopened.html(),/Cevabın:/);assert.match(reopened.html(),/Doğru cevap:/);
  reopened.nav('analysis');reopened.app.actions['remove-history']('0');
  assert.equal(reopened.node('confirm-dialog').open,true);reopened.node('confirm-ok').click();
  assert.equal(reopened.app.getState().history.length,0);assert.ok(reopened.app.getState().records.Q001);
});
test('Arayüz kontrolü: ana sayfa sahte puan içermez ve bütün temel ekranlar açılır',()=>{
  const h=harness();
  const homeText = h.html().replace(/<[^>]+>/g, ' ');
  assert.match(homeText,/Ders\s+Dosyaları/);
  assert.match(homeText,/Çalışma\s+Soruları/);
  assert.equal(h.node('nav').innerHTML,'');
  h.nav('sorular');
  assert.doesNotMatch(h.html(), /DERS SEÇİMİ/);
  assert.match(h.html(),/Din-Bilim İlişkisi/);
  const dinBilimLink = h.html().match(/<a\b[^>]*href="#academy"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.match(dinBilimLink ?? '', /Din-Bilim İlişkisi/);
  assert.match(h.html(),/aria-label="Ek dersler"/);
  assert.equal(h.node('nav').innerHTML,'');
  h.nav('sorular/ek-dersler');
  assert.match(h.html(),/Hadis.*Kelam.*Tefsir/s);
  h.nav('sorular/kelam');
  assert.match(h.html(),/Ders dosyalarını aç/);
  assert.equal(h.node('nav').innerHTML,'');
  h.nav('sorular/din-bilim-iliskisi');
  assert.match(h.html(),/<h1>Konu anlatımları<\/h1>/);
  assert.doesNotMatch(h.html(),/href="#about"/);
  assert.match(h.node('nav').innerHTML,/Tek tek soru çöz.*Akademi.*Deneme sınavı.*Tüm sorular.*Yanlışlarım.*Tekrar defterim.*Başarı analizi/s);
  for(const route of ['academy','bank','exam','wrong','saved','analysis','settings','about',...D.topics.map(t=>'lesson/'+t.id)]){h.nav(route);assert.ok(h.html().includes('<h1>'),route);assert.ok(h.html().length>200,route);}
});
test('Arayüz kontrolü: hızlı cevap sonrası dört açıklama ve doğru gönderim',()=>{
  const h=harness();h.app.actions.single('Q001');h.flush();assert.ok(!h.html().includes('Dört seçenekten öğren'));h.advance(7000);
  h.app.actions.answer(String(lookup.Q001.correct));assert.ok(h.html().includes('Dört seçenekten öğren'));assert.equal((h.html().match(/class="explanation"/g)||[]).length,4);
  assert.equal(h.app.getState().records.Q001.lastCorrect,true);assert.equal(h.app.getState().records.Q001.lastTime,7);
});
test('Soru haritası doğru, yanlış, boş ve tekrar bak durumlarını korur',()=>{
  const storage=fakeStorage(),h=harness(D,storage);
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});
  h.app.actions.single('Q001');h.flush();
  assert.match(h.html(),/1\. soru, boş/);
  h.app.actions.answer(String(lookup.Q001.correct));
  assert.match(h.html(),/1\. soru, doğru/);
  h.app.actions.flag();assert.match(h.html(),/1\. soru, doğru, tekrar bakılacak/);
  h.app.actions.answer(String((lookup.Q001.correct+1)%4));
  assert.match(h.html(),/1\. soru, yanlış, tekrar bakılacak/);
  const reopened=harness(D,storage);reopened.nav('run');
  assert.match(reopened.html(),/1\. soru, yanlış, tekrar bakılacak/);
  reopened.app.actions['clear-answer']();assert.match(reopened.html(),/1\. soru, boş, tekrar bakılacak/);
  reopened.app.actions.flag();assert.doesNotMatch(reopened.html(),/tekrar bakılacak/);
});
test('Soru haritası boş, yanlış ve tekrar bak seçimlerini filtreler',()=>{
  const h=harness(D);h.app.actions['topic-quick'](D.topics[0].id);h.flush();
  const r=h.app.getRun(),first=lookup[r.ids[0]],second=lookup[r.ids[1]];
  h.app.actions.answer(String(first.correct));h.app.actions.flag();h.app.actions.next();
  h.app.actions.answer(String((second.correct+1)%4));
  h.app.actions['palette-filter']('wrong');assert.match(h.html(),/2\. soru, yanlış/);assert.doesNotMatch(h.html(),/1\. soru, doğru/);
  h.app.actions['palette-filter']('review');assert.match(h.html(),/1\. soru, doğru, tekrar bakılacak/);assert.doesNotMatch(h.html(),/2\. soru, yanlış/);
  h.app.actions['palette-filter']('blank');assert.doesNotMatch(h.html(),/1\. soru, doğru/);assert.match(h.html(),/3\. soru, boş/);
  h.app.actions['palette-filter']('all');assert.match(h.html(),/1\. soru, doğru/);assert.match(h.html(),/2\. soru, yanlış/);
});
test('Deneme bitmeden soru haritası doğruluğu gizler',()=>{
  const h=harness();h.app.actions['start-exam']();h.flush();const r=h.app.getRun(),q=lookup[r.ids[0]];
  h.app.actions.answer(String(q.correct));
  assert.match(h.html(),/1\. soru, cevaplandı/);
  assert.doesNotMatch(h.html(),/1\. soru, doğru/);
  assert.doesNotMatch(h.html(),/class="palette-correct/);
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();h.app.actions.review();h.flush();
  assert.match(h.html(),/1\. soru, doğru/);
});
test('Tek tek soru çöz, yarım küçük çalışma varken de bütün soruları açar',()=>{
  const all=harness(published);all.nav('quick');
  const expected=all.app.getRun().ids.join(),total=all.app.getRun().ids.length;
  const h=harness(published);
  h.app.actions['topic-quick'](published.topics[1].id);h.flush();
  const small=h.app.getRun(),first=published.questions.find(q=>q.id===small.ids[0]);
  assert.ok(small.ids.length<total);
  h.app.actions.answer(String(first.correct));
  h.nav('quick');h.flush();
  const full=h.app.getRun();
  assert.equal(full.ids.join(),expected);
  assert.equal(full.ids[full.index],first.id);
  assert.equal(full.answers[first.id],first.correct);
  assert.match(h.html(),new RegExp(' / '+total+'<'));
  h.nav('academy');h.nav('quick');assert.equal(h.app.getRun(),full);
});
test('Arayüz kontrolü: denemeden ayrılıp dönme, değişen cevap ve bitiş incelemesi',()=>{
  const h=harness();h.app.actions['start-exam']();h.flush();const r=h.app.getRun(),q=lookup[r.ids[0]];
  h.app.actions.answer(String((q.correct+1)%4));h.app.actions.answer(String(q.correct));assert.ok(!h.html().includes('Dört seçenekten öğren'));
  assert.equal(Object.keys(h.app.getState().records).length,0);h.nav('academy');assert.match(h.html(),/Denemeye devam et/);
  assert.equal(h.app.getRun(),r);assert.equal(r.finished,false);
  h.nav('quick');assert.match(h.html(),/Tek tek soru çöz/);assert.match(h.html(),/Soruları listele/);
  assert.equal(h.app.getRun(),r);h.app.actions.resume();h.flush();
  assert.ok(!h.html().includes('Dört seçenekten öğren'));
  h.app.actions.finish();assert.equal(h.node('confirm-dialog').open,true);h.node('confirm-ok').click();h.flush();
  assert.equal(h.app.getRun().finished,true);assert.ok(h.html().includes('Konu bazında sonuç'));h.app.actions.review();h.flush();assert.ok(h.html().includes('Dört seçenekten öğren'));
});
test('Başka derse geçilen süreli deneme süresi dolunca kaybolmadan tamamlanır',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true);
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});
  h.nav('exam');h.node('exam-count').value='10';h.node('exam-minutes').value='1';
  h.events.submit({target:{id:'exam-form'},preventDefault(){}});h.flush();
  const r=h.app.getRun(),question=published.questions.find(q=>q.id===r.ids[0])||h.window.PAYLASIM_COURSE_DATA['din-bilim-iliskisi'].questions.find(q=>q.id===r.ids[0]);
  h.app.actions.answer(String(question.correct));
  h.nav('sorular/batida-islam-arastirmalari');assert.equal(r.finished,false);
  h.advance(20000);h.nav('sorular/din-bilim-iliskisi');assert.ok(r.elapsed>=20);
  h.nav('sorular/batida-islam-arastirmalari');h.advance(40001);assert.equal(r.finished,true);assert.equal(h.app.getRun(),null);
  h.nav('sorular/din-bilim-iliskisi');assert.equal(h.app.getRun(),r);
  h.nav('exam');assert.match(h.html(),/Deneme sonucunu gör/);
  h.app.actions.result();h.flush();assert.equal(h.app.getState().history.at(-1).correct,1);
});
test('Arayüz kontrolü: 23 soru ve 23 dakika ile başlayan deneme süre dolunca değerlendirilir',()=>{
  const h=harness(published);
  h.nav('exam');
  const weeks=new Set(['hafta-1','hafta-2','hafta-3']);
  for(const value of weeks) {
    h.events.change({target:{name:'exam-week',value,checked:true}});
  }
  assert.equal(h.node('exam-count').max,'42');
  h.node('exam-count').value='23';
  h.node('exam-minutes').value='23';
  h.events.submit({target:{id:'exam-form'},preventDefault(){}});
  h.flush();
  const run=h.app.getRun();
  assert.equal(run.ids.length,23);
  assert.equal(new Set(run.ids).size,23);
  assert.ok(run.ids.every(id=>weeks.has(published.questions.find(q=>q.id===id).topic)));
  assert.match(h.html(),/Kalan 23:00/);
  const first=published.questions.find(q=>q.id===run.ids[0]);
  const second=published.questions.find(q=>q.id===run.ids[1]);
  h.app.actions.answer(String(first.correct));
  h.app.actions.next();
  h.app.actions.answer(String((second.correct+1)%second.options.length));
  h.advance(23*60*1000-1000);
  assert.equal(run.finished,false);
  h.advance(1000);
  h.flush();
  assert.equal(run.finished,true);
  const {correct,wrong,blank}=h.app.getState().history[0];
  assert.deepEqual({correct,wrong,blank},{correct:1,wrong:1,blank:21});
});
test('Arayüz kontrolü: yer imi, tema, izin, temizleme ve pekiştirme kayıtları',()=>{
  const h=harness();h.app.actions.bookmark('P001');h.nav('saved');assert.ok(h.html().includes(lookup.P001.stem.slice(0,20)));
  h.app.actions.theme();assert.equal(h.document.documentElement.dataset.theme,'dark');
  h.events.change({target:{id:'remember',checked:true,dataset:{}}});assert.equal(h.app.getConsent(),true);assert.equal(h.window.localStorage.getItem('muskam-consent'),'yes');
  h.app.actions.clear();h.node('confirm-ok').click();assert.equal(h.app.getState().bookmarks.length,0);assert.equal(h.window.localStorage.getItem('muskam-consent'),'yes');assert.deepEqual(JSON.parse(h.window.localStorage.getItem('muskam-progress')).bookmarks,[]);assert.equal(h.document.documentElement.dataset.theme,'dark');
});
test('Tema yalnız ana sayfada değiştirilir ve kayıt izninden bağımsız korunur',()=>{
  const storage=fakeStorage(),h=harness(published,storage);
  h.nav('home');assert.equal(h.node('theme').hidden,false);
  h.app.actions.theme();assert.equal(storage.getItem('paylasim-theme'),'dark');
  for(const route of ['sorular','academy','bank','exam','settings']){
    h.nav(route);assert.equal(h.node('theme').hidden,true);assert.equal(h.document.documentElement.dataset.theme,'dark');
    if(route==='settings')assert.doesNotMatch(h.html(),/data-action="theme"/);
  }
  const reloaded=harness(published,storage);reloaded.nav('academy');
  assert.equal(reloaded.document.documentElement.dataset.theme,'dark');
  assert.equal(reloaded.app.getConsent(),true);
  reloaded.nav('home');reloaded.app.actions.theme();assert.equal(storage.getItem('paylasim-theme'),'light');
  const light=harness(published,storage);light.nav('bank');assert.equal(light.document.documentElement.dataset.theme,'light');
});
test('Eski koyu tema tercihi korunur',()=>{
  const storage=fakeStorage(),s=M.empty(D.version);s.theme='dark';M.persist(storage,s,true);
  const h=harness(D,storage);assert.equal(h.document.documentElement.dataset.theme,'dark');
});
test('Çalışma ekranları tanıtım kutusu olmadan açılır',()=>{
  const h = harness(published);
  for (const route of ['academy', 'exam', 'bank', 'quick']) {
    h.nav(route);
    assert.doesNotMatch(h.html(), /class="section-guide"|Bir daha gösterme/, route);
  }
});
test('Arayüz kontrolü: üç anlatım seviyesi ve iki soruluk pekiştirme',()=>{
  const h=harness();h.nav('lesson/sayilar');h.app.actions.level('0');assert.ok(!h.html().includes('Toplamın sırası sonucu değiştirmez.'));
  h.app.actions.level('2');assert.ok(h.html().includes('Toplamın sırası sonucu değiştirmez.'));assert.ok(h.html().includes('Kaynak metni ve tam Türkçe anlamı aç'));
  h.app.actions.reinforce('sayilar');h.flush();assert.equal(h.app.getRun().ids.length,2);assert.ok(h.app.getRun().ids.every(id=>id.startsWith('P')));
});
test('Boş soru bankasında çalışmayan başlatma düğmesi yok',()=>{
  const h=harness({...D,topics:[],questions:[],reinforcement:[],excerpts:[]});
  for(const route of ['home','quick','academy','lesson/onceki-ders','bank','exam','wrong','saved','analysis','settings','about']){
    h.nav(route);
    assert.match(h.html(),/<h1/);
    assert.doesNotMatch(h.html(),/data-action="start-(quick|exam)"|100 soru/i);
  }
  h.nav('bank');assert.match(h.html(),/Henüz soru eklenmedi/);
  h.nav('quick');assert.equal(h.app.getRun(),null);
  assert.doesNotMatch(h.node('nav').innerHTML,/nav-count/);
});
test('Din-Bilim soruları dört seçenek ve geçerli cevap anahtarı içeriyor',()=>{
  assert.equal(published.topics.length,13);
  assert.equal(published.questions.length,203);
  assert.equal(new Set(published.questions.map(q=>q.id)).size,203);
  const weeklyCounts=[14,13,15,15,15,14,15,15,15,15,17,20,20];
  assert.deepEqual(Array.from(published.topics,t=>published.questions.filter(q=>q.topic===t.id).length),weeklyCounts);
  for(const q of published.questions){
    assert.equal(q.options.length,4);
    assert.ok(q.options[q.correct].text);
    assert.ok(q.explanation?.trim(), q.id);
  }
  const off=fakeStorage();off.setItem('muskam-consent','no');
  const h=harness(published,off);
  h.nav('sorular/din-bilim-iliskisi');
  assert.match(h.html(),/<h1>Haftalara göre sorular<\/h1>/);
  assert.match(h.html(),/203 soru · 13 hafta/);
  assert.match(h.html(),/id="remember"/);
  h.nav('lesson/hafta-1');assert.equal((h.html().match(/class="bank-item"/g)||[]).length,14);
  h.app.actions['topic-quick']('hafta-1');h.flush();assert.equal(h.app.getRun().ids.length,14);
  h.nav('bank');
  for(const value of ['hafta-1','hafta-2','hafta-3']) {
    h.events.change({target:{name:'bank-week',value,checked:true}});
  }
  assert.match(h.node('bank-results').innerHTML,/42 soru listeleniyor/);
  h.events.change({target:{id:'bank-status',value:'saved'}});
  assert.match(h.node('bank-results').innerHTML,/0 soru listeleniyor/);
  h.events.change({target:{id:'bank-status',value:''}});
  h.app.actions['clear-bank-weeks']();
  assert.match(h.node('bank-results').innerHTML,/203 soru listeleniyor/);
});
test('Din-Bilim 13. hafta soruları kaynak anahtarıyla açılır',()=>{
  const week=published.questions.filter(q=>q.topic==='hafta-13');
  assert.equal(week.length,20);
  assert.equal(week.map(q=>'ABCD'[q.correct]).join(''),'DDCADABCDBDABBACACCB');
  const h=harness(published);
  h.nav('lesson/hafta-13');
  assert.equal((h.html().match(/class="bank-item"/g)||[]).length,20);
  h.app.actions['topic-quick']('hafta-13');h.flush();
  assert.equal(h.app.getRun().ids.length,20);
});
test('Hafta düğmesi açık çalışmayı konumu ve cevaplarıyla sürdürür',()=>{
  const h=harness(published);
  h.nav('lesson/hafta-1');h.app.actions['topic-quick']('hafta-1');h.flush();
  const original=h.app.getRun();
  h.app.actions.answer('0');h.app.actions.next();
  h.nav('lesson/hafta-1');assert.match(h.html(),/2\. sorudan devam et/);
  h.app.actions['topic-quick']('hafta-1');h.flush();
  assert.equal(h.app.getRun(),original);assert.equal(original.index,1);
  assert.equal(Object.keys(original.answers).length,1);
  assert.equal(h.node('confirm-dialog').open,false);
});
test('Listede çözülen sorular atlanır; hafta tamamen çözülünce yeniden çöz sunulur',()=>{
  const h=harness(published),qs=published.questions.filter(q=>q.topic==='hafta-1');
  const item={innerHTML:'',querySelector:()=>({focus(){}})},target={closest:()=>item};
  h.nav('lesson/hafta-1');
  h.app.actions['answer-card'](qs[0].id+'/0',target);
  assert.match(h.node('week-study-action').innerHTML,/Kalan 13 soruyu çöz/);
  h.app.actions['topic-quick']('hafta-1');h.flush();
  assert.equal(h.app.getRun().ids.length,13);assert.equal(h.app.getRun().ids[0],qs[1].id);
  h.nav('lesson/hafta-1');
  for(const q of qs.slice(1))h.app.actions['answer-card'](q.id+'/0',target);
  assert.match(h.node('week-study-action').innerHTML,/Soruları yeniden çöz/);
});
test('Kalan hafta sorularında soru numaraları listeyle aynı kalır',()=>{
  const h=harness(published),qs=published.questions.filter(q=>q.topic==='hafta-1');
  const item={innerHTML:'',querySelector:()=>({focus(){}})};
  h.nav('lesson/hafta-1');
  h.app.actions['answer-card'](qs[0].id+'/0',{closest:()=>item});
  h.app.actions['topic-quick']('hafta-1');h.flush();
  assert.equal(h.app.getRun().ids[0],qs[1].id);
  assert.match(h.html(),new RegExp('>'+qs[1].number+'\\. soru</span>'));
  assert.match(h.html(),new RegExp('aria-label="'+qs[1].number+'\\. soru, boş"'));
  assert.match(h.html(),/1\. Hafta · 1 \/ 13/);
  assert.match(h.html(),/<h3>Sorular<\/h3>/);
  h.nav('lesson/hafta-1');
  assert.match(h.html(),new RegExp(qs[1].number+'\\. sorudan devam et'));
});
test('Devam düğmesi son listede çözülen haftayı seçer ve yenilemede korur',()=>{
  const storage=fakeStorage(),h=harness(published,storage);
  h.events.change({target:{id:'remember',checked:true}});
  h.nav('lesson/hafta-1');h.app.actions['topic-quick']('hafta-1');h.flush();
  const oldId=h.app.getRun().ids[0],qs=published.questions.filter(q=>q.topic==='hafta-2');
  h.advance(1000);h.nav('lesson/hafta-2');
  h.app.actions['answer-card'](qs[0].id+'/0',{closest:()=>({innerHTML:'',querySelector:()=>({focus(){}})})});
  const restored=harness(published,storage);restored.nav('academy');
  assert.match(restored.html(),/2\. Hafta · Kalan 12 soruyu çöz/i);
  restored.app.actions.resume();
  assert.equal(restored.node('confirm-dialog').open,true);
  restored.node('confirm-ok').click();restored.flush();
  assert.equal(restored.app.getRun().ids[0],qs[1].id);
  assert.notEqual(restored.app.getRun().ids[0],oldId);
  assert.ok(restored.app.getState().records[qs[0].id]);
});
test('Kaydedilen tek tek çözüm doğru konumda açılır, deneme devamı korunur',()=>{
  const storage=fakeStorage(),h=harness(published,storage);
  h.events.change({target:{id:'remember',checked:true}});
  h.nav('lesson/hafta-1');h.app.actions['topic-quick']('hafta-1');h.flush();
  h.app.actions.next();h.app.actions.next();
  const restored=harness(published,storage);restored.nav('academy');
  assert.match(restored.html(),/1\. Hafta · 3\. sorudan devam et/i);
  restored.app.actions.resume();restored.flush();assert.equal(restored.app.getRun().index,2);
  const exam=harness(published);exam.nav('exam');exam.app.actions['start-exam']();exam.flush();
  const run=exam.app.getRun();exam.nav('academy');
  exam.app.actions.resume();exam.flush();assert.equal(exam.app.getRun(),run);
  assert.equal(run.type,'exam');assert.equal(run.finished,false);
});
test('E’den taşınan doğru cevap tek tek çözümde ve denemede değerlendirilir',()=>{
  const h=harness(published),q=published.questions.find(q=>q.id==='Q10-12');
  assert.equal(q.options[q.correct].text,'Latince');
  h.app.actions.single(q.id);h.flush();
  assert.doesNotMatch(h.html(),/class="letter">E</);assert.doesNotMatch(h.html(),/Cevap açıklaması/);
  h.events.keydown({target:{matches:()=>false},key:'5',preventDefault(){}});
  assert.equal(h.app.getState().records[q.id],undefined);
  h.events.keydown({target:{matches:()=>false},key:String(q.correct+1),preventDefault(){}});
  assert.equal(h.app.getState().records[q.id].lastCorrect,true);
  assert.match(h.html(),/Cevap açıklaması/);assert.ok(h.html().includes(q.explanation));
  h.nav('exam');h.events.change({target:{name:'exam-week',value:q.topic,checked:true}});
  h.app.actions['exam-count']('15');h.app.actions['start-exam']();assert.equal(h.node('confirm-dialog').open,true);h.node('confirm-ok').click();h.flush();
  const examQuestionIndex=h.app.getRun().ids.indexOf(q.id);
  assert.ok(examQuestionIndex>=0);
  h.app.actions.jump(String(examQuestionIndex));
  h.app.actions.answer(String(q.correct));assert.doesNotMatch(h.html(),/Cevap açıklaması/);
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  assert.equal(h.app.getState().history.at(-1).correct,1);
  assert.equal(h.app.getState().records[q.id].lastAnswer,q.correct);
});
test('Dört şık güncellemesi önceki cevapları, sonuçları ve açık denemeyi korur',()=>{
  const storage=fakeStorage(),previous=M.empty('din-bilim-9-hafta-v1');
  const kept='Q10-12',removed='Q001';
  const oldOptions=Array(5).fill({text:'Eski seçenek'});
  M.record(previous,{id:kept,options:oldOptions,correct:4},4,1);
  M.record(previous,{id:removed,options:oldOptions,correct:3},4,1);
  previous.history=[{answers:{[kept]:4,[removed]:4},correct:1,wrong:1}];
  previous.activeRun=M.createRun('exam',[kept,removed]);
  previous.activeRun.answers={[kept]:4,[removed]:4};
  previous.activeRun.index=1;
  M.persist(storage,previous,true);

  const h=harness(published,storage,true),state=h.app.getState(),run=h.app.getRun();
  const q=published.questions.find(item=>item.id===kept);
  assert.equal(state.records[kept].lastAnswer,q.correct);
  assert.equal(state.records[removed].lastCorrect,false);
  assert.ok(M.isRetiredAnswer(published.questions[0],state.records[removed].lastAnswer));
  assert.equal(state.history[0].answers[kept],q.correct);
  assert.equal(state.history[0].answers[removed],state.records[removed].lastAnswer);
  assert.equal(state.history[0].correct,1);
  assert.equal(state.history[0].wrong,1);
  assert.equal(run.index,1);
  assert.equal(run.answers[kept],q.correct);
  assert.equal(run.answers[removed],state.records[removed].lastAnswer);
  h.nav('run');
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  assert.equal(state.history.at(-1).correct,1);
  assert.equal(state.history.at(-1).wrong,1);
  assert.equal(state.history.at(-1).blank,0);
  const reloaded=harness(published,storage,true);
  assert.equal(reloaded.app.getRun().answers[kept],q.correct);
});
test('Seçenek sırası değişirken kayıtlı cevapların anlamı ve açık deneme korunur',()=>{
  const storage=fakeStorage(),previous=M.empty('din-bilim-four-choice-v1');
  previous.records={'Q12-02':{lastAnswer:0,lastCorrect:true},'Q055':{lastAnswer:1,lastCorrect:false}};
  previous.history=[{answers:{'Q12-02':0,'Q055':1},correct:1,wrong:1}];
  previous.activeRun=M.createRun('exam',['Q12-02','Q055']);
  previous.activeRun.answers={'Q12-02':0,'Q055':1};
  previous.activeRun.recordBaselines={'Q12-02':{lastAnswer:0,lastCorrect:true}};
  M.persist(storage,previous,true);
  const h=harness(published,storage,true),state=h.app.getState(),run=h.app.getRun();
  assert.equal(state.records['Q12-02'].lastAnswer,3);
  assert.equal(state.records.Q055.lastAnswer,-1);
  assert.equal(state.history[0].answers['Q12-02'],3);
  assert.equal(state.history[0].answers.Q055,-1);
  assert.equal(run.answers['Q12-02'],3);
  assert.equal(run.recordBaselines['Q12-02'].lastAnswer,3);
  assert.ok(M.isRetiredAnswer(published.questions.find(q=>q.id==='Q055'),-1));
  h.nav('run');h.flush();
  const reloaded=harness(published,storage,true);
  assert.equal(reloaded.app.getRun().answers['Q12-02'],3);
});
test('Hadis 8–11. hafta soruları haftalara ve cevaplara bağlıdır',()=>{
  const h=harness(published,fakeStorage(),true),data=h.window.PAYLASIM_COURSE_DATA.hadis;
  for(const week of [8,9,10,11]){
    assert.ok(data.topics.some(topic=>topic.id===`hafta-${week}`));
    const questions=data.questions.filter(question=>question.topic===`hafta-${week}`);
    assert.equal(questions.length,20);
    assert.deepEqual(Array.from(questions,question=>question.number),Array.from({length:20},(_,index)=>index+1));
    assert.ok(questions.every(question=>question.options.length===4&&question.correct>=0&&question.correct<4&&question.explanation));
  }
  const clarification=data.questions.find(question=>question.topic==='hafta-8'&&question.number===9);
  assert.match(clarification.stem,/Enes’in ev halkı/);
});
test('Aktarılan sorular geçerli şıklar, cevap anahtarı ve açıklama içeriyor',()=>{
  const h=harness(published,fakeStorage(),true),data=h.window.PAYLASIM_COURSE_DATA;
  assert.equal(Object.keys(data).length,14);
  assert.equal(data['klasik-ve-cagdas-islami-dini-akimlar'].questions.length,35);
  assert.equal(data['klasik-ve-cagdas-islami-dini-akimlar-ek'].questions.length,376);
  const counts=Object.values(data).reduce((sum,course)=>sum+course.questions.length,0);
  assert.equal(counts,3176);
  for(const id of ['din-bilim-iliskisi','islam-ticaret-hukuku-ek','klasik-ve-cagdas-islami-dini-akimlar-ek','ornek-hadis-metinleri']){
    // Örnek Hadis 14. haftada sınav tarzına uyan bir önceki haftalık soru 21. soru olarak kalır.
    assert.equal(data[id].questions.filter(q=>q.topic==='hafta-14').length,id==='ornek-hadis-metinleri'?21:20,id);
    assert.ok(data[id].topics.some(topic=>topic.id==='hafta-14'),id);
  }
  for(const id of ['guncel-fikhi-problemler','islam-ticaret-hukuku-ek','klasik-ve-cagdas-islami-dini-akimlar-ek','ornek-hadis-metinleri']){
    const week=data[id].questions.filter(q=>q.topic==='hafta-15');
    // Örnek Hadis 15. haftası 20 tekrar sorusu ve hocanın 3 örnek sorusundan oluşur.
    assert.equal(week.length,id==='ornek-hadis-metinleri'?23:20,id);
    assert.ok(data[id].topics.some(topic=>topic.id==='hafta-15'),id);
    assert.ok(week.every(q=>q.options.length===4&&Number.isInteger(q.correct)&&q.explanation),id);
  }
  for(const [id,course] of Object.entries(data)){
    const weeks=new Set(course.topics.map(topic=>topic.id));
    assert.equal(new Set(course.questions.map(q=>q.id)).size,course.questions.length,id);
    for(const question of course.questions){
      assert.ok(weeks.has(question.topic)&&question.stem,id);
      assert.equal(question.options.length,4,id);
      assert.ok(Number.isInteger(question.correct)&&question.options[question.correct]?.text,id);
      const options=question.options.map(option=>option.text.trim());
      assert.ok(options.every(Boolean),question.id);
      assert.equal(new Set(options).size,options.length,question.id);
      // İslam Ticaret sınav seti kullanıcının Word dosyasındaki gibi açıklamasız tutulur.
      if(id!=='islam-ticaret-hukuku')assert.ok(question.explanation?.trim(),question.id);
      assert.doesNotMatch([question.stem, ...options, question.explanation||''].join(' '),/<\/?bdi\b/i,question.id);
    }
  }
});
test('Yeni ders haftaları özgün cevaplarıyla arşivde ve çalışmada bulunur',()=>{
  const h=harness(published,fakeStorage(),true),sets=h.window.PAYLASIM_COURSE_DATA;
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  const courses=[
    ['din-bilim-iliskisi',12],
    ['guncel-fikhi-problemler',12],['hadis',10],['kelam',11],
    ['klasik-ve-cagdas-islami-dini-akimlar',12],['ornek-hadis-metinleri',12],
    ['islam-ticaret-hukuku',12],['tefsir',11]
  ];
  for(const [id,week] of courses){
    // İslam Ticaret ve Akımlar'ın haftalık soruları ek set olarak tutulur; dosyalar yine ders kimliğinde kalır.
    const setId=['islam-ticaret-hukuku','klasik-ve-cagdas-islami-dini-akimlar'].includes(id)?id+'-ek':id;
    const data=id==='din-bilim-iliskisi'?published:sets[setId];
    const questions=data.questions.filter(q=>q.topic==='hafta-'+week);
    assert.equal(questions.length,20,id);
    assert.ok(questions.every(q=>q.options.length===4&&q.options[q.correct]?.text),id);
    for(const folder of ['ders-notlari','calisma-dosyalari']){
      const matches=files.filter(f=>f.course===id&&f.folder===folder&&f.name.startsWith(String(week).padStart(2,'0')+'.'));
      assert.equal(matches.length,1,id+' '+folder);
      assert.ok(matches[0].wordUrl,id+' '+folder);
    }
    h.nav('ders/'+setId+'/lesson/hafta-'+week);
    assert.equal((h.html().match(/class="bank-item"/g)||[]).length,20,id);
  }
});
test('Ders dosyalarında Testi çöz bağlantısı yok',()=>{
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  const record=files.find(file=>file.course==='hadis'&&file.folder==='calisma-dosyalari'&&file.name.startsWith('11.'));
  assert.ok(record?.url);
  assert.deepEqual(files.filter(file=>file.testUrl).map(file=>file.name),[]);
});
test('Batıda İslam Araştırmaları 13. hafta testi yalnız çalışma sorularında yer alır',()=>{
  const h=harness(published,fakeStorage(),true),id='batida-islam-arastirmalari';
  const set=h.window.PAYLASIM_COURSE_DATA[id];
  const before=set.topics.findIndex(topic=>topic.id==='hafta-12');
  assert.equal(Array.from(set.topics.slice(before,before+3),topic=>topic.id).join(','),'hafta-12,hafta-13,hafta-14');
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  const record=files.find(file=>file.course===id&&file.folder==='calisma-dosyalari'&&file.name.startsWith('13.'));
  assert.ok(record?.url&&record.wordUrl&&!record.testUrl);
  h.nav('ders/'+id+'/lesson/hafta-13');
  const week13=set.questions.filter(q=>q.topic==='hafta-13');
  h.app.actions['topic-quick']('hafta-13');h.flush();
  assert.equal(h.app.getRun().ids.length,week13.length);
  assert.equal(h.app.getRun().ids[0],week13[0].id);
});
test('Tefsir 10. hafta soruları listelenir ve cevaplanır',()=>{
  const h=harness(published,fakeStorage(),true),set=h.window.PAYLASIM_COURSE_DATA.tefsir;
  const questions=set.questions.filter(q=>q.topic==='hafta-10');
  assert.equal(questions.length,20);
  assert.equal(set.topics.filter(topic=>topic.id==='hafta-10').length,1);
  assert.equal(questions[0].options[questions[0].correct].text,'Davranışları toplumun barış ve güvenini bozuyorsa');
  h.nav('ders/tefsir/lesson/hafta-10');
  assert.match(h.html(),/10\. Hafta/);
  assert.match(h.html(),/20 soru/);
  assert.ok(h.html().includes(questions[0].stem));
});
test('11. hafta soruları beş derste listelenir ve cevaplanır',()=>{
  const h=harness(published,fakeStorage(),true),sets=h.window.PAYLASIM_COURSE_DATA;
  for(const slug of ['guncel-fikhi-problemler','islam-ticaret-hukuku-ek','klasik-ve-cagdas-islami-dini-akimlar-ek','ornek-hadis-metinleri']){
    const questions=sets[slug].questions.filter(q=>q.topic==='hafta-11');
    assert.equal(questions.length,20,slug);
    assert.deepEqual(Array.from(questions,q=>q.number),Array.from({length:20},(_,i)=>i+1),slug);
    h.nav(`ders/${slug}/lesson/hafta-11`);
    assert.equal((h.html().match(/class="bank-item"/g)||[]).length,20,slug);
    h.app.actions.single(questions[0].id);h.flush();
    h.events.keydown({target:{matches:()=>false},key:String(questions[0].correct+1),preventDefault(){}});
    // Arapça kelimeler açıklamada ayrı yön etiketiyle gösterildiği için Arapçasız son cümle aranır.
    assert.ok(h.html().includes(questions[0].explanation.split(/[\u0600-\u06ff]/).pop().trim().slice(-25)),slug);
  }
});
test('Din-Bilim ana sorularının görünen numaraları sıralı ve tekildir',()=>{
  const h=harness(published,fakeStorage(),true);
  h.nav('bank');
  const labels=[...h.node('bank-results').innerHTML.matchAll(/<span class="number">(\d+)\. soru<\/span>/g)].map(match=>Number(match[1]));
  assert.equal(labels.length,250);
  assert.deepEqual(labels,Array.from({length:250},(_,index)=>index+1));
});
test('10. hafta dört derste çözülebilir',()=>{
  const h=harness(published,fakeStorage(),true),sets=h.window.PAYLASIM_COURSE_DATA;
  for(const [slug,questions,count] of [
    ['din-bilim-iliskisi',published.questions,15],
    ['batida-islam-arastirmalari',sets['batida-islam-arastirmalari'].questions,16],
    ['guncel-fikhi-problemler',sets['guncel-fikhi-problemler'].questions,17],
    ['ornek-hadis-metinleri',sets['ornek-hadis-metinleri'].questions,20]
  ]){
    const weekly=questions.filter(q=>q.topic==='hafta-10');
    assert.equal(weekly.length,count,slug);
    assert.equal(weekly.map(q=>q.number).join(','),Array.from({length:count},(_,i)=>i+1).join(','),slug);
    assert.ok(weekly.every(q=>q.options[q.correct]?.text),slug);
    h.nav(slug==='din-bilim-iliskisi'?'lesson/hafta-10':`ders/${slug}/lesson/hafta-10`);
    assert.equal((h.html().match(/class="bank-item"/g)||[]).length,count,slug);
    h.app.actions.single(weekly[0].id);h.flush();
    h.events.keydown({target:{matches:()=>false},key:'1',preventDefault(){}});
    assert.match(h.html(),/Cevap açıklaması/,slug);
  }
});
test('Eklenen dört haftanın soruları listelenir ve cevaplanır',()=>{
  const h=harness(published,fakeStorage(),true),sets=h.window.PAYLASIM_COURSE_DATA;
  for(const [slug,week,count] of [
    ['hadis',8,20],['kelam',9,17],['islam-ticaret-hukuku-ek',10,19],['klasik-ve-cagdas-islami-dini-akimlar-ek',10,17]
  ]){
    const questions=sets[slug].questions.filter(q=>q.topic===`hafta-${week}`);
    assert.equal(questions.length,count,slug);
    assert.equal(questions.map(q=>q.number).join(','),Array.from({length:count},(_,i)=>i+1).join(','),slug);
    h.nav(`ders/${slug}/lesson/hafta-${week}`);
    assert.equal((h.html().match(/class="bank-item"/g)||[]).length,count,slug);
    h.app.actions.single(questions[0].id);h.flush();
    h.events.keydown({target:{matches:()=>false},key:String(questions[0].correct+1),preventDefault(){}});
    assert.ok(h.html().includes(questions[0].explanation),slug);
  }
});
test('Örnek Hadis 10. hafta yorum ve rivayet bağlamı korunur',()=>{
  const h=harness(published,fakeStorage(),true);
  const questions=h.window.PAYLASIM_COURSE_DATA['ornek-hadis-metinleri-ek'].questions.filter(q=>q.topic==='hafta-10');
  const interpretation=questions.find(q=>q.number===9),silence=questions.find(q=>q.number===16);
  assert.match(interpretation.stem,/Ders notundaki yoruma göre/);
  assert.match(interpretation.explanation,/mizacı hakkında kesin bilgi vermez/);
  assert.equal(interpretation.correct,1);
  assert.match(silence.stem,/Hadiste.*sükût/);
  assert.equal(silence.correct,1);
});
test('Örnek Hadis 10. hafta PDF ve Word dosyaları arşivde yer alır',()=>{
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  for(const folder of ['ders-notlari','calisma-dosyalari']){
    const matches=files.filter(f=>f.course==='ornek-hadis-metinleri'&&f.folder===folder&&f.name.startsWith('10. '));
    assert.equal(matches.length,1,folder);
    assert.ok(matches[0].wordUrl,folder);
  }
});
test('Ana ve ek soru havuzları ile çözüm kayıtları ayrıdır',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true);
  const data=h.window.PAYLASIM_COURSE_DATA;
  const extraQuestions=data['din-bilim-iliskisi-4-sikli'].questions;
  for(const q of [...published.questions,...data['din-bilim-iliskisi'].questions,...extraQuestions]){
    assert.ok(q.explanation?.trim(),q.id);
    assert.equal(new Set(q.options.map(option=>option.text.trim())).size,q.options.length,q.id);
  }
  assert.ok(extraQuestions.every(q=>q.options.length===4&&Number.isInteger(q.correct)&&q.options[q.correct]?.text));
  const four='ders/din-bilim-iliskisi-4-sikli/';
  h.nav('academy');
  assert.match(h.html(),/250 soru · 14 hafta/);
  const guncel=harness(published,fakeStorage(),true);
  guncel.nav('ders/guncel-fikhi-problemler/academy');
  assert.match(guncel.html(),/260 soru</);
  assert.doesNotMatch(guncel.html(),/14 hafta/);
  assert.doesNotMatch(h.node('nav').innerHTML,/<span>Ek sorular<\/span>/);
  assert.doesNotMatch(h.node('nav').innerHTML,/4 şıklı|5 şıklı/);
  h.app.actions.bookmark(published.questions[0].id);
  h.events.change({target:{id:'remember',checked:true}});
  h.nav(four+'academy');
  assert.match(h.html(),/<h1>Ek sorular<\/h1>/);
  assert.match(h.html(),/href="#academy"[^>]*>[^]*?Ana sorulara dön/);
  assert.match(h.html(),/342 soru · 11 başlık/);
  assert.match(h.html(),/din-bilim-iliskisi-4-sikli\/lesson\/hafta-1/);
  assert.equal(h.app.getState().bookmarks.length,0);
  const mainLinks=[...h.node('nav').innerHTML.matchAll(/href="#([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(mainLinks,['quick','academy','exam','bank','wrong','saved','analysis']);
  assert.doesNotMatch(h.html(),/Ek sorulardan deneme|Tüm sorular bir arada/);
  h.nav(mainLinks[3]);
  assert.match(h.node('bank-results').innerHTML,/250 soru listeleniyor/);
  assert.doesNotMatch(h.node('bank-results').innerHTML,/class="letter">E</);
  h.nav(four+'exam');
  h.events.change({target:{name:'exam-week',value:'hafta-1',checked:true}});
  h.app.actions['exam-count']('4');h.app.actions['start-exam']();h.flush();
  assert.equal(h.app.getRun().ids.length,4);
  assert.ok(h.app.getRun().ids.every(id=>id.startsWith('S-01-')));
  assert.doesNotMatch(h.html(),/class="letter">E</);
  h.app.actions.answer('0');
  h.nav('academy');
  assert.match(h.html(),/Haftalara göre sorular/);
  h.nav(four+'exam');assert.match(h.html(),/Denemeye devam et/);
  h.app.actions.resume();h.flush();
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  h.app.actions.review();h.flush();
  assert.match(h.html(),/<h3>Cevap açıklaması<\/h3>/);
  assert.doesNotMatch(h.html(),/Kaynak testte bu soru için açıklama yok/);
  h.nav('academy');
  assert.equal(h.app.getState().history.length,0);
  assert.equal(h.app.getState().bookmarks[0],published.questions[0].id);
  const reloaded=harness(published,storage,true);
  reloaded.nav(four+'analysis');
  assert.equal(reloaded.app.getState().history.length,1);
  reloaded.nav('sorular/kelam');
  assert.match(reloaded.html(),/231 soru · 13 hafta/);
  assert.equal(reloaded.node('current-course-name').textContent,'Kelam');
  assert.equal(reloaded.node('extra-question-nav').hidden,true);
  reloaded.events.change({target:{id:'remember',checked:false}});
  assert.deepEqual([...storage.map.keys()].filter(k=>k!=='dua-card-index'&&k!=='muskam-consent'),[]);
  assert.equal(storage.getItem('muskam-consent'),'no');
});
test('Gruba atılan 50 soru ayrı başlıkta orijinal anahtarla çözülür',()=>{
  const h=harness(published,fakeStorage(),true);
  const extra='din-bilim-iliskisi-4-sikli',topic='50-calisma-sorusu-gruba-atilan';
  const set=h.window.PAYLASIM_COURSE_DATA[extra];
  const questions=set.questions.filter(q=>q.topic===topic);
  const ids=Array.from(questions,q=>q.id);
  assert.equal(ids.length,50);
  assert.equal(new Set(ids).size,50);
  assert.deepEqual(Array.from(questions,q=>q.number),Array.from({length:50},(_,i)=>i+1));
  assert.ok(questions.every(q=>q.options.length===4&&q.options[q.correct]?.text));
  assert.equal(questions.map(q=>'ABCD'[q.correct]).join(''),'CADBABCADDBADACDAADDCAABBABCBCCDDADBABACCDADBACADC');
  h.nav('bank');
  const testPath='#ders/'+extra+'/lesson/'+topic;
  assert.ok(!h.node('bank-results').innerHTML.includes(testPath));
  h.events.change({target:{name:'bank-source',value:'extra',checked:true}});
  h.events.change({target:{name:'bank-source',value:'main',checked:false}});
  h.events.change({target:{name:'extra-bank-week',value:topic,checked:true}});
  assert.match(h.node('bank-results').innerHTML,/50 soru listeleniyor/);
  assert.ok(h.node('bank-results').innerHTML.includes('href="'+testPath+'"'));
  h.nav('ders/'+extra+'/academy');
  assert.match(h.html(),/50 Çalışma Sorusu-Gruba atılan/);
  h.nav('ders/'+extra+'/lesson/'+topic);
  assert.match(h.html(),/<h1>50 Çalışma Sorusu-Gruba atılan<\/h1>/);
  assert.ok(h.html().includes('href="./soru-word/'+topic+'.docx"'));
  assert.match(h.html(),/Word olarak indir/);
  assert.equal(fs.readFileSync('dist/soru-word/'+topic+'.docx').readUInt32LE(0),0x04034b50);
  h.app.actions['topic-quick'](topic);h.flush();
  assert.deepEqual(Array.from(h.app.getRun().ids),ids);
  assert.doesNotMatch(h.html(),/✓ Doğru cevap/);
  h.app.actions.answer('2');h.flush();
  assert.match(h.html(),/✓ Doğru cevap/);
  assert.match(h.html(),/Orijinal cevap anahtarı C\. Ders kitabı s\. 4\./);
  h.app.actions.jump('49');h.flush();
  assert.match(h.html(),/50 \/ 50/);
  assert.match(h.html(),/Osman Bey - İznik/);
});
test('245 soruluk kaynak test görselleri ve anahtarıyla çalışır',()=>{
  const h=harness(published,fakeStorage(),true);
  const set='din-bilim-iliskisi-4-sikli', topic='245-soru-bankasi';
  const questions=h.window.PAYLASIM_COURSE_DATA[set].questions.filter(q=>q.topic===topic);
  assert.equal(questions.length,245);
  assert.equal(new Set(questions.map(q=>q.id)).size,245);
  assert.equal(questions.map(q=>'ABCD'[q.correct]).join(''),'BDBCBBAABBABAADBABBBABCABCBBABAAABBBBBBBBBBBAAABBCBABBABBCABABAABBBABBBAAAAACABBBBAAABAAAAAAAAAAAAAABABAAAAAAAAAABCAAAAAAAAAAAAAAABAAAAAAAAAABAAAAAAAABBCBABABABBABBBAAAABBBBABAAAAAADAAABBAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  assert.ok(questions.every(q=>q.sourceImage&&q.sourceFull&&q.options.every(o=>o.sourceImage)));
  h.nav('academy');
  assert.match(h.html(),/245 Çalışma Sorusu-Gruba atılan/);
  h.nav('ders/'+set+'/lesson/'+topic);
  assert.match(h.html(),/245 Çalışma Sorusu-Gruba atılan/);
  assert.ok(h.html().includes('href="./soru-word/'+topic+'.docx"'));
  assert.match(h.html(),/Word olarak indir/);
  assert.equal(fs.readFileSync('dist/soru-word/'+topic+'.docx').readUInt32LE(0),0x04034b50);
  h.app.actions['topic-quick'](topic);h.flush();
  assert.equal(h.app.getRun().ids.length,245);
  assert.match(h.html(),/assets\/bank245\/parts\/001-0.webp/);
  h.app.actions.answer('1');h.flush();
  assert.match(h.html(),/PDF cevap anahtarı B/);
  assert.match(h.html(),/ideolojik bir yorum/);
});
test('Yayımlanan sorular cevap harfinden ayrı bir açıklama içerir',()=>{
  const h=harness(published,fakeStorage(),true);
  for(const [set,data] of [['din-bilim-ana',published],...Object.entries(h.window.PAYLASIM_COURSE_DATA)]){
    for(const question of [...data.questions,...(data.reinforcement||[])]){
      const explanation=question.explanation?.trim() || question.options[question.correct]?.explanation?.trim();
      // İslam Ticaret sınav seti açıklamasız gelir; bu yüzden açıklama zorunluluğu uygulanmaz.
      if(set==='islam-ticaret-hukuku')continue;
      assert.ok(explanation, set+' '+question.id);
      assert.doesNotMatch(explanation,/^(?:Kaynak testte|Bu soru için açıklama|(?:Orijinal|PDF) cevap anahtarı)/i,set+' '+question.id);
    }
  }
});
test('Ana ve ek sorular birlikte filtrelenir, kayıtlar karışmaz',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true);
  h.window.PAYLASIM_COURSE_DATA['din-bilim-iliskisi-4-sikli'].questions[0].id='S-01-02';
  h.nav('bank');
  h.events.change({target:{id:'remember',checked:true}});
  h.events.change({target:{name:'bank-source',value:'extra',checked:true}});
  assert.match(h.node('bank-results').innerHTML,/592 soru listeleniyor/);
  assert.match(h.node('bank-results').innerHTML,/id="question-S-01-02"/);
  assert.match(h.node('bank-results').innerHTML,/id="question-extra-S-01-02"/);
  h.events.change({target:{name:'bank-source',value:'main',checked:false}});
  assert.match(h.node('bank-results').innerHTML,/342 soru listeleniyor/);
  h.events.change({target:{name:'extra-bank-week',value:'hafta-1',checked:true}});
  assert.match(h.node('bank-results').innerHTML,/6 soru listeleniyor/);
  const item={innerHTML:'',querySelector:()=>({focus(){}})};
  h.app.actions['extra-answer-card']('S-01-02/0',{closest:()=>item});
  assert.equal(h.app.getState().records['S-01-02'],undefined);
  assert.match(item.innerHTML,/Cevap açıklaması/);
  h.nav('ders/din-bilim-iliskisi-4-sikli/academy');
  assert.equal(h.app.getState().records['S-01-02'].lastAnswer,0);
  const reopened=harness(published,storage,true);
  reopened.window.PAYLASIM_COURSE_DATA['din-bilim-iliskisi-4-sikli'].questions[0].id='S-01-02';
  reopened.nav('ders/din-bilim-iliskisi-4-sikli/academy');
  assert.equal(reopened.app.getState().records['S-01-02'].lastAnswer,0);
});
test('Kayıt seçilmemiş eski sekme diğer sekmenin iznini ve ilerlemesini silmez',()=>{
  const storage=fakeStorage(),oldTab=harness(published,storage,true),newTab=harness(published,storage,true);
  newTab.nav('academy');
  newTab.events.change({target:{id:'remember',checked:true}});
  newTab.app.actions.bookmark(published.questions[0].id);
  const before=storage.getItem('muskam-progress');
  oldTab.nav('ders/hadis/academy');
  oldTab.winEvents.pagehide();
  assert.equal(storage.getItem('muskam-consent'),'yes');
  assert.equal(storage.getItem('muskam-progress'),before);
  const reopened=harness(published,storage,true);
  reopened.nav('academy');
  assert.equal(reopened.app.getConsent(),true);
  assert.doesNotMatch(reopened.html(),/class="device-save"/);
  assert.ok(reopened.app.getState().bookmarks.includes(published.questions[0].id));
});
test('İki sekmede verilen cevaplar birbirinin üzerine yazılmaz',()=>{
  const storage=fakeStorage(),first=harness(published,storage,true),second=harness(published,storage,true);
  const [q1,q2,q3]=published.questions,item={innerHTML:'',querySelector:()=>({focus(){}})};
  const answer=(tab,q)=>{tab.nav('lesson/'+q.topic);tab.app.actions['answer-card'](q.id+'/0',{closest:()=>item});};
  first.nav('academy');
  first.events.change({target:{id:'remember',checked:true}});
  answer(first,q1);
  // Kaydı açan sekmenin bildirimi eski sekmeye ulaşır; eski sekme de kaydetmeye başlar.
  second.winEvents.storage({key:'muskam-consent',newValue:'yes'});
  assert.equal(second.app.getConsent(),true);
  answer(second,q2);
  // Bildirim kaçırılsa bile kaydetmeden önce diğer sekmenin cevapları birleştirilir.
  answer(first,q3);
  const saved=JSON.parse(storage.getItem('muskam-progress')).records;
  assert.deepEqual([q1,q2,q3].map(q=>Object.hasOwn(saved,q.id)),[true,true,true]);
  const reopened=harness(published,storage,true);
  reopened.nav('academy');
  assert.deepEqual([q1,q2,q3].map(q=>Object.hasOwn(reopened.app.getState().records,q.id)),[true,true,true]);
});
test('Diğer sekmede kayıt kapatıldığında açık sekme kayıtları yeniden oluşturmaz',()=>{
  const storage=fakeStorage(),first=harness(published,storage,true);
  first.nav('academy');
  first.events.change({target:{id:'remember',checked:true}});
  const second=harness(published,storage,true);
  first.nav('settings');
  first.events.change({target:{id:'remember',checked:false}});
  second.winEvents.storage({key:'muskam-consent',newValue:'no'});
  second.winEvents.pagehide();
  assert.equal(second.app.getConsent(),false);
  assert.equal(storage.getItem('muskam-consent'),'no');
  assert.equal(storage.getItem('muskam-progress'),null);
});
test('Denemede ana ve ek başlıklar seçilir; kayıtlar yenilemede korunur',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true);
  h.nav('academy');h.events.change({target:{id:'remember',checked:true}});
  assert.doesNotMatch(h.html(),/class="device-save"/);
  h.nav('exam');h.events.change({target:{name:'exam-source',value:'extra',checked:true}});
  h.events.change({target:{name:'exam-source',value:'main',checked:false}});
  h.events.change({target:{name:'exam-extra-week',value:'hafta-1',checked:true}});
  assert.equal(h.node('exam-count').max,'6');
  h.app.actions['exam-count']('4');h.app.actions['start-exam']();h.flush();
  const ids=Array.from(h.app.getRun().ids);
  assert.ok(ids.every(id=>id.startsWith('extra:S-01-')));
  h.app.actions.answer('0');h.app.actions.next();
  const reopened=harness(published,storage,true);reopened.nav('run');
  assert.deepEqual(Array.from(reopened.app.getRun().ids),ids);
  assert.equal(reopened.app.getRun().index,1);
  reopened.app.actions.finish();reopened.node('confirm-ok').click();reopened.flush();
  assert.equal(reopened.app.getState().records[ids[0]],undefined);
  reopened.nav('ders/din-bilim-iliskisi-4-sikli/academy');
  assert.equal(reopened.app.getState().records[ids[0].slice(6)].lastAnswer,0);
  reopened.nav('settings');assert.match(reopened.html(),/id="remember"[^>]* checked/);
  reopened.events.change({target:{id:'remember',checked:false}});
  assert.deepEqual([...storage.map.keys()].filter(k=>k!=='dua-card-index'&&k!=='muskam-consent'),[]);
  assert.equal(storage.getItem('muskam-consent'),'no');
});
test('Tekrar olan ek soru kaldırıldığında kayıtlı karma deneme kalan sorularla açılır',()=>{
  const storage=fakeStorage();
  const removed='extra:S-01-01',extra='extra:S-01-05',main='Q001';
  const previous=M.empty(published.version);
  const saved=M.createRun('exam',[main,removed,extra],Date.now(),20);
  saved.index=1;
  saved.answers={[main]:2,[removed]:1};
  saved.times={[main]:12,[removed]:4};
  saved.flags=[removed,extra];
  previous.activeRun=saved;
  M.persist(storage,previous,true);

  const h=harness(published,storage,true);
  h.nav('run');
  const run=h.app.getRun();
  assert.deepEqual(Array.from(run.ids),[main,extra]);
  assert.equal(run.index,1);
  assert.equal(run.answers[main],2);
  assert.equal(run.times[main],12);
  assert.ok(!Object.hasOwn(run.answers,removed));
  assert.ok(!Object.hasOwn(run.times,removed));
  assert.deepEqual(Array.from(run.flags),[extra]);
  assert.equal(run.deadline,saved.deadline);
});
test('Karma denemede seçilen haftalar ve ek başlıklar birlikte kullanılır',()=>{
  const h=harness(published,fakeStorage(),true);
  h.nav('exam');h.events.change({target:{name:'exam-source',value:'extra',checked:true}});
  h.events.change({target:{name:'exam-week',value:'hafta-1',checked:true}});
  h.events.change({target:{name:'exam-extra-week',value:'hafta-2',checked:true}});
  const total=Number(h.node('exam-count').max);assert.equal(total,19);
  h.app.actions['exam-count'](String(total));h.app.actions['start-exam']();h.flush();
  const ids=Array.from(h.app.getRun().ids);
  assert.ok(ids.some(id=>id.startsWith('extra:S-02-')));
  assert.ok(ids.some(id=>!id.startsWith('extra:')));
  assert.ok(ids.filter(id=>id.startsWith('extra:')).every(id=>id.startsWith('extra:S-02-')));
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  assert.match(h.html(),/Ek sorular/);
  h.nav('bank');assert.match(h.html(),/Tüm sorular bir arada/);
});
test('Aynı kimlikli ana ve ek sorular denemede ayrı kaydedilir',()=>{
  const h=harness(published,fakeStorage(),true);
  const set=h.window.PAYLASIM_COURSE_DATA['din-bilim-iliskisi-4-sikli'];
  set.questions[0].id=published.questions[0].id;
  h.nav('ders/kelam/academy');h.nav('exam');
  h.events.change({target:{name:'exam-source',value:'extra',checked:true}});
  h.events.change({target:{name:'exam-week',value:'hafta-1',checked:true}});
  h.events.change({target:{name:'exam-extra-week',value:'hafta-1',checked:true}});
  h.app.actions['exam-count'](String(h.node('exam-count').max));h.app.actions['start-exam']();h.flush();
  const ids=Array.from(h.app.getRun().ids),plain=published.questions[0].id,extra='extra:'+plain;
  assert.ok(ids.includes(plain)&&ids.includes(extra));
  h.app.actions.jump(String(ids.indexOf(plain)));h.app.actions.answer('0');
  h.app.actions.jump(String(ids.indexOf(extra)));h.app.actions.answer('1');
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  assert.equal(h.app.getState().records[plain].lastAnswer,0);
  h.nav('ders/din-bilim-iliskisi-4-sikli/academy');
  assert.equal(h.app.getState().records[plain].lastAnswer,1);
});
test('Örnek Hadis ana seti sınav sorularıdır; önceki haftalık sorular Ek sorulardadır',()=>{
  const storage=fakeStorage();
  // Eski düzendeki kayıtlar: haftalık soru, Sayılar ek seti ve Sınava hazırlık cevabı.
  storage.setItem('muskam-consent','yes');
  storage.setItem('muskam-progress:ornek-hadis-metinleri',JSON.stringify({version:'ders-testleri-v1',records:{'S-01-01':{attempts:1,correctCount:1,wrongCount:0,totalTime:0,lastCorrect:true,lastAnswer:0,lastAt:5}},bookmarks:['S-01-01'],history:[],examPreparation:{week:3,answers:{'1-1':'C','2-4':'A'}}}));
  storage.setItem('muskam-progress:ornek-hadis-metinleri-ek',JSON.stringify({version:'ornek-hadis-ek-sayilar-v1',records:{'HAD-SAY-30':{attempts:1,correctCount:1,wrongCount:0,totalTime:0,lastCorrect:true,lastAnswer:0,lastAt:6}},bookmarks:[],history:[]}));
  const h=harness(published,storage,true),sets=h.window.PAYLASIM_COURSE_DATA;
  const main=sets['ornek-hadis-metinleri'],extra=sets['ornek-hadis-metinleri-ek'];
  assert.equal(main.questions.length,332);
  assert.deepEqual(Array.from(main.topics.slice(-2),t=>t.name),['15. Hafta','Sayılar']);
  for(let week=1;week<=15;week++)assert.equal(main.questions.filter(q=>q.topic==='hafta-'+week).length,{5:21,14:21,15:23}[week]||20,week);
  assert.equal(main.questions.filter(q=>q.topic==='sayilar').length,27);
  assert.ok(main.questions.every(q=>q.options.length===4&&q.explanation));
  const examples=main.questions.filter(q=>q.note);
  assert.deepEqual(Array.from(examples,q=>q.number),[21,22,23]);
  assert.ok(examples.every(q=>q.topic==='hafta-15'&&q.note==='15. dersteki örnek sınav sorularından'));
  assert.deepEqual(Array.from(examples,q=>q.options[q.correct].text),['Yirmidokuzuncu','Ahmed ve Darimî onu rivayet etti','Allah’a ve ahiret gününe iman eden kimse, misafirine ikram etsin']);
  // Eski Sınava hazırlık soruları ana sette aynı sıra ve cevapla yer alır.
  const prep=h.window.EXAM_PREPARATION_WEEKS;
  for(const week of prep)for(const q of week.questions){
    const moved=main.questions.find(item=>item.id===`OHM-${String(week.week).padStart(2,'0')}-${String(q.number).padStart(2,'0')}`);
    assert.equal(moved.stem,q.arabic);assert.equal(moved.options[moved.correct].text,q.choices['ABCD'.indexOf(q.key)]);
  }
  // Aynı soru iki yerde görünmez.
  const ids=new Set(main.questions.map(q=>q.id));
  assert.ok(extra.questions.every(q=>!ids.has(q.id)));
  assert.equal(extra.questions.length,294);
  assert.equal(extra.questions.filter(q=>q.topic==='hafta-15').length,20);
  assert.equal(extra.parentCourse,'ornek-hadis-metinleri');
  // Kayıtlar yeni yerlerine taşınır; Sınava hazırlık cevapları ana soru kaydı olur.
  h.nav('ders/ornek-hadis-metinleri/academy');
  const state=h.app.getState();
  assert.equal(state.records['HAD-SAY-30'].lastCorrect,true);
  assert.equal(state.records['OHM-01-01'].lastCorrect,main.questions.find(q=>q.id==='OHM-01-01').correct===2);
  assert.ok(state.records['OHM-02-04']);
  assert.equal(state.examPreparation,undefined);
  assert.equal(state.records['S-01-01'],undefined);
  assert.equal(JSON.parse(storage.getItem('muskam-progress:ornek-hadis-metinleri-ek')).records['S-01-01'].lastCorrect,true);
  // Haftalık sayfa: sınav açıklaması, 15. ders notu ve dosyalar; Sınava hazırlık menüsü yok.
  assert.doesNotMatch(h.node('nav').innerHTML,/Sınava hazırlık/);
  assert.match(h.html(),/Sınav nasıl olacak\?/);
  assert.match(h.html(),/15\. derste yapılan açıklamaya göre:/);
  assert.match(h.html(),/30\. hadisten sorumlu değilsiniz/);
  assert.match(h.html(),/>Word indir</);
  assert.match(h.html(),/332 soru · 15 hafta ve Sayılar/);
  h.nav('ders/ornek-hadis-metinleri/lesson/hafta-15');
  assert.equal((h.html().match(/class="bank-item"/g)||[]).length,23);
  assert.match(h.html(),/<h2 class="week-sets-title">15\. dersteki örnek sınav soruları<\/h2>/);
  assert.match(h.html(),/21\. soru \(15\. dersteki örnek sınav sorularından\)/);
  h.nav('ders/ornek-hadis-metinleri/sinav-hazirligi');
  assert.match(h.html(),/Haftalara göre sorular/);
  h.nav('sorular/ek-sorular');
  assert.match(h.html(),/Örnek Hadis Metinleri/);
  h.nav('ders/ornek-hadis-metinleri/exam');
  assert.doesNotMatch(h.html(),/Sınava hazırlık soruları/);
});
test('Eski setten yarım kalan çalışma birkaç soruyla açılmaz',()=>{
  const plain=harness(published,fakeStorage(),true),sets=plain.window.PAYLASIM_COURSE_DATA;
  const oldIds=Array.from([...sets['ornek-hadis-metinleri-ek'].questions.map(q=>q.id),'S-05-15','S-14-03']);
  // Hiç cevaplanmamış eski çalışma ve daha önce 2 soruya kırpılıp kaydedilmiş hâli.
  for(const ids of [oldIds,['S-05-15','S-14-03']]){
    const storage=fakeStorage(),previous=M.empty('ders-testleri-v1');
    previous.activeRun=M.createRun('quick',ids);
    storage.setItem('muskam-consent','yes');
    storage.setItem('muskam-progress:ornek-hadis-metinleri',JSON.stringify(previous));
    const h=harness(published,storage,true);
    h.nav('ders/ornek-hadis-metinleri/quick');h.flush();
    assert.equal(h.app.getRun().ids.length,332);
  }
});
test('İslam Ticaret eski kayıtları Ek sorulara taşınır',()=>{
  for(const first of ['islam-ticaret-hukuku','islam-ticaret-hukuku-ek']){
    const plain=harness(published,fakeStorage(),true),old=plain.window.PAYLASIM_COURSE_DATA['islam-ticaret-hukuku-ek'].questions[0];
    const storage=fakeStorage(),previous=M.empty('ders-testleri-v1');
    M.record(previous,old,old.correct,1,5);previous.bookmarks=[old.id];previous.activeRun=M.createRun('quick',[old.id]);
    storage.setItem('muskam-consent','yes');
    storage.setItem('muskam-progress:islam-ticaret-hukuku',JSON.stringify(previous));
    const h=harness(published,storage,true);
    h.nav('ders/'+first+'/bank');
    const moved=JSON.parse(storage.getItem('muskam-progress:islam-ticaret-hukuku-ek'));
    assert.equal(moved.records[old.id].lastCorrect,true,first);assert.deepEqual(moved.bookmarks,[old.id]);
  }
});
test('Akımlar soruları Ek sorulardadır; eski kayıtlar ve denemeler birlikte taşınır',()=>{
  const id='klasik-ve-cagdas-islami-dini-akimlar',extraId=id+'-ek';
  for(const first of ['sorular/ek-sorular','ders/'+extraId+'/bank']){
    const plain=harness(published,fakeStorage(),true),old=plain.window.PAYLASIM_COURSE_DATA[extraId].questions[0];
    const storage=fakeStorage(),previous=M.empty('ders-testleri-v1');
    M.record(previous,old,old.correct,1,5);previous.bookmarks=[old.id];
    previous.history=[{at:7,type:'exam',ids:[old.id],answers:{[old.id]:old.correct},flags:[],times:{},correct:1,wrong:0,blank:0}];
    storage.setItem('muskam-consent','yes');
    storage.setItem('muskam-progress:'+id,JSON.stringify(previous));
    const h=harness(published,storage,true);
    h.nav(first);
    if(first==='sorular/ek-sorular'){
      assert.match(h.html(),/Klasik ve Çağdaş İslami Dini Akımlar<\/h2><span class="course-card-meta">376 soru/);
      h.nav('ders/'+extraId+'/bank');
    }
    const moved=JSON.parse(storage.getItem('muskam-progress:'+extraId));
    assert.equal(moved.records[old.id].lastCorrect,true,first);
    assert.deepEqual(moved.bookmarks,[old.id]);assert.equal(moved.history.length,1);
    assert.equal(JSON.parse(storage.getItem('muskam-progress:'+id)).history.length,0);
  }
});
test('Akımlar Ek sorularında gruba atılan 100 soru ilk başlıktır ve çözülür',()=>{
  const h=harness(published,fakeStorage(),true),id='klasik-ve-cagdas-islami-dini-akimlar-ek',set=h.window.PAYLASIM_COURSE_DATA[id];
  const topic='100-calisma-sorusu-gruba-atilan',questions=set.questions.filter(q=>q.topic===topic);
  assert.equal(set.topics[0].id,topic);assert.equal(set.topics[0].name,'100 Çalışma Sorusu-Gruba atılan');
  assert.equal(questions.length,100);
  assert.deepEqual(Array.from(questions,q=>q.number),Array.from({length:100},(_,i)=>i+1));
  assert.equal(questions.map(q=>'ABCD'[q.correct]).join(''),'BCBCBCBBBABABBBBBBBABCBCCBBBABBBBBBBACABBABABBABABBBABBBBBBABBBBBBAABBBBBABABABBBAAAAAABBBCAABBBAABB');
  h.nav('ders/'+id+'/academy');assert.match(h.html(),/376 soru · 16 başlık/);assert.match(h.html(),/100 Çalışma Sorusu-Gruba atılan/);
  h.nav('ders/'+id+'/lesson/'+topic);
  assert.equal((h.html().match(/class="bank-item"/g)||[]).length,100);
});
test('Akımlar ana seti 35 sınav sorusudur; haftalık ve Akademi bölümü yoktur',()=>{
  const h=harness(published,fakeStorage(),true),id='klasik-ve-cagdas-islami-dini-akimlar',set=h.window.PAYLASIM_COURSE_DATA[id];
  assert.equal(set.questions.length,35);
  assert.equal(set.questions.map(q=>'ABCD'[q.correct]).join(''),'BCBBABBBBBBBBBBBBBBBBBBBABBABBBCABB');
  assert.ok(set.questions.every((q,i)=>q.number===i+1&&q.options.length===4));
  h.nav('sorular');
  assert.match(h.html(),new RegExp('href="#ders/'+id+'/bank"'));
  h.nav('ders/'+id+'/academy');h.flush();
  assert.doesNotMatch(h.node('nav').innerHTML,/Haftalara göre sorular|Akademi/);
  assert.equal((h.node('bank-results').innerHTML.match(/class="bank-item"/g)||[]).length,35);
  h.nav('ders/'+id+'/quick');h.flush();
  assert.deepEqual(Array.from(h.app.getRun().ids),Array.from(set.questions,q=>q.id));
});
test('Örnek Hadis sınav PDF görüntüleyicisi soru sayfasına geri döner',()=>{
  const h=harness(published,fakeStorage(),true);
  h.nav('ders/ornek-hadis-metinleri/academy');
  const viewer=decodeURIComponent(h.html().match(/href="\.\/dersler\/pdf\.html\?[^"]*back=([^"]*)"/)[1]);
  const source=fs.readFileSync('site/dersler/pdf-viewer.mjs','utf8');
  assert.equal(viewer,'#ders/ornek-hadis-metinleri/academy');
  assert.ok(source.includes("back === questionBack"),'görüntüleyici soru sayfasına dönüşe izin vermeli');
  assert.ok(source.includes("const questionBack = '"+viewer+"'"));
});
test('Tüm sorular menüsü ana ve ek soruların toplamını gösterir',()=>{
  const h=harness(published,fakeStorage(),true);
  const navCount=()=>Number(h.node('nav').innerHTML.match(/<span>Tüm sorular<\/span><span class="nav-count">(\d+)<\/span>/)?.[1]);
  h.nav('ders/ornek-hadis-metinleri/academy');
  assert.equal(navCount(),332);
  h.nav('ders/ornek-hadis-metinleri/bank');
  assert.equal(navCount(),332);
  assert.match(h.node('bank-results').innerHTML,/332 soru listeleniyor/);
  h.nav('academy');
  assert.equal(navCount(),592);
  h.nav('bank');
  h.events.change({target:{name:'bank-source',value:'extra',checked:true}});
  assert.match(h.node('bank-results').innerHTML,/592 soru listeleniyor/);
  h.nav('ders/kelam/academy');
  assert.equal(navCount(),231);
  h.nav('ders/ornek-hadis-metinleri-ek/academy');
  assert.equal(navCount(),294);
});
test('Mobil menü ve filtreler kapanır, seçimler filtre yeniden çizilince korunur',()=>{
  const h=harness(published,fakeStorage(),true);
  h.nav('bank');
  assert.equal(h.document.documentElement.dataset.bankFilters,'closed');
  h.node('course-filter-toggle').click();
  assert.equal(h.document.documentElement.dataset.bankFilters,'open');
  assert.equal(h.node('course-menu-toggle').attrs['aria-expanded'],'false');
  h.events.change({target:{name:'bank-source',value:'extra',checked:true}});
  assert.equal(h.document.documentElement.dataset.bankFilters,'open');
  assert.match(h.node('bank-results').innerHTML,/592 soru listeleniyor/);
  h.node('course-menu-toggle').click();
  assert.equal(h.document.documentElement.dataset.bankFilters,'closed');
  h.node('course-filter-toggle').click();
  assert.equal(h.node('course-menu-toggle').attrs['aria-expanded'],'false');
  h.app.actions['close-bank-filters']();
  assert.equal(h.document.documentElement.dataset.bankFilters,'closed');
  h.nav('exam');
  assert.equal(h.node('course-filter-toggle').hidden,true);
});
test('Yanlış cevapta doğru ve yanlış etiketleriyle tek açıklama alanı açılır',()=>{
  const h=harness(published,fakeStorage(),true);
  h.nav('ders/ornek-hadis-metinleri/bank');
  const q=h.window.PAYLASIM_COURSE_DATA['ornek-hadis-metinleri'].questions[0];
  const item={innerHTML:'',querySelector:()=>({focus(){}})};
  h.app.actions['answer-card'](q.id+'/'+((q.correct+1)%q.options.length),{closest:()=>item});
  assert.match(item.innerHTML,/✓ Doğru cevap/);
  assert.match(item.innerHTML,/× Yanlış seçimin/);
  assert.equal((item.innerHTML.match(/class="answer-review"/g)||[]).length,1);
  assert.equal((item.innerHTML.match(/class="explanations"/g)||[]).length,1);
  assert.match(item.innerHTML,/class="feedback sr-only"/);
});
test('Ek sorular ayrı menü yerine tüm sorular filtresindedir',()=>{
  const h=harness(published,fakeStorage(),true);
  for(const id of ['guncel-fikhi-problemler','hadis','kelam','tefsir']){
    h.nav('ders/'+id+'/academy');
    assert.doesNotMatch(h.node('nav').innerHTML,/<span>Ek sorular<\/span>/);
    h.nav('ders/'+id+'/bank');
    assert.match(h.html(),/Ek sorular/);
  }
});
test('Test PDF düğmeleri yalnız o testin sorularını kullanır',()=>{
  const h=harness(published,fakeStorage(),true), captured=[];
  h.window.QuestionPDF={download:(questions,title)=>{captured.push({questions,title});return Promise.resolve();}};
  h.nav('ders/ornek-hadis-metinleri/lesson/sayilar');
  assert.match(h.html(),/data-action="pdf-topic"/);
  h.app.actions['pdf-topic']('sayilar',{textContent:'PDF',disabled:false});
  assert.equal(captured[0].questions.length,27);
  assert.ok(captured[0].questions.every(q=>q.topic==='sayilar'));
  h.app.actions.single('HAD-SAY-30');h.flush();
  h.app.actions.finish();h.node('confirm-ok').click();h.flush();
  assert.match(h.html(),/data-action="pdf-run"/);
  h.app.actions['pdf-run']('',{textContent:'PDF',disabled:false});
  assert.deepEqual(Array.from(captured[1].questions,q=>q.id),['HAD-SAY-30']);
});
test('İslam Ticaret Hukuku ana sınav seti 211 soruyu, önceki haftalar ek sorularda tutar',()=>{
  const ctx={window:{}};vm.runInNewContext(fs.readFileSync('site/course-data.js','utf8')+';'+fs.readFileSync('site/islam-ticaret-sinav-hazirligi.js','utf8'),ctx);
  const set=ctx.window.PAYLASIM_COURSE_DATA['islam-ticaret-hukuku'];
  assert.equal(set.parentCourse,undefined);
  assert.equal(set.questions.length,211);
  const ek=ctx.window.PAYLASIM_COURSE_DATA['islam-ticaret-hukuku-ek'];
  assert.equal(ek.parentCourse,'islam-ticaret-hukuku');
  assert.equal(ek.questions.length,277);
  assert.ok(ek.questions.every(q=>q.topic.startsWith('hafta-')));
  assert.deepEqual(Array.from(set.questions,q=>q.number),Array.from({length:211},(_,i)=>i+1));
  assert.ok(set.questions.every(q=>q.options.length===4&&q.correct>=0&&q.correct<=3));
  assert.deepEqual(Array.from([0,1,2,3],i=>set.questions.filter(q=>q.correct===i).length),[58,57,52,44]);
  assert.equal(set.questions[0].stem,'Derslerde anlatılanlara göre İslam ticaret hukukunun önemiyle orantılı biçimde gündeme getirilmemesinin başlıca sebebi nedir?');
  assert.equal(set.questions[0].correct,2);
  assert.equal(set.questions[210].number,211);
  assert.ok(fs.existsSync('site/sinav-sorulari/Islam Ticaret Hukuku Tam Set.docx'));
});
test('İslam Ticaret Hukuku Din-Bilim gibi açılır, haftalık ve Akademi bölümü yoktur',()=>{
  const h=harness(published,fakeStorage(),true),id='islam-ticaret-hukuku';
  const set=h.window.PAYLASIM_COURSE_DATA[id];
  for(const path of ['sorular/'+id,'ders/'+id+'/academy','ders/'+id+'/lesson/sinav-hazirligi']){
    h.nav(path);h.flush();
    assert.match(h.html(),/Tüm sorular/,path);
    assert.match(h.html(),/Sınav için bu sorulardan sorumluyuz/,path);
  }
  const nav=h.node('nav').innerHTML;
  assert.doesNotMatch(nav,/Akademi|Haftalara göre/);
  for(const label of ['Tek tek soru çöz','Deneme sınavı','Tüm sorular','Yanlışlarım','Tekrar defterim','Başarı analizi'])assert.ok(nav.includes(label),label);
  h.nav('ders/'+id+'/exam');
  assert.doesNotMatch(h.html(),/exam-topic/);
  h.nav('ders/'+id+'/quick');h.flush();
  assert.equal(h.app.getRun().ids.length,211);
  assert.ok(h.app.getRun().ids.every(q=>set.questions.some(item=>item.id===q)));
  h.app.actions.answer(String((set.questions[0].correct+1)%4));
  h.nav('ders/'+id+'/analysis');
  assert.doesNotMatch(h.html(),/lesson\/sinav-hazirligi|Öğren →/);
});
test('Ders indirmeleri ana ve ek soru kümelerini PDF ve Word olarak sunar',()=>{
  const os=require('node:os'),path=require('node:path'),child=require('node:child_process');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'question-export-test-'));
  try{
    child.execFileSync(process.execPath,['tools/export-question-data.cjs',dir]);
    const exported=JSON.parse(fs.readFileSync(path.join(dir,'question-data.json'),'utf8'));
    const ctx={window:{}};vm.runInNewContext(fs.readFileSync('site/course-data.js','utf8')+';'+fs.readFileSync('site/batida-sinav-sorulari.js','utf8')+';'+fs.readFileSync('site/islam-ticaret-sinav-hazirligi.js','utf8')+';'+fs.readFileSync('site/ornek-hadis-sinav.js','utf8')+';'+fs.readFileSync('site/dini-akimlar-ek-sorular.js','utf8'),ctx);
    const h=harness(published,fakeStorage(),true,true);
    for(const course of exported){
      if(course.id.startsWith('din-bilim-iliskisi'))continue;
      const data=ctx.window.PAYLASIM_COURSE_DATA;
      // Ek sorular dosyası: yalnız o dersin ek setindeki sorular.
      if(course.id.endsWith('-ek-sorular')){
        const parent=course.id.slice(0,-'-ek-sorular'.length),extra=data[parent+'-ek'];
        assert.equal(course.sets.length,1,course.id);
        assert.deepEqual(course.sets[0].questions.map(q=>q.id),Array.from(extra.questions,q=>q.id),course.id);
        h.nav('ders/'+parent+'-ek/bank');
        assert.ok(h.html().includes('href="./soru-pdf/'+course.id+'.pdf"'),course.id);
        assert.ok(h.html().includes('href="./soru-word/'+course.id+'.docx"'),course.id);
        assert.ok(h.html().includes(' - Ek Sorular.docx">Word indir'),course.id);
        assert.equal(fs.readFileSync(path.join('dist','soru-word',course.id+'.docx')).readUInt32LE(0),0x04034b50,course.id);
        continue;
      }
      // Ana ders dosyasında yalnız ana sorular bulunur; ek sorular ayrı dosyadadır.
      assert.equal(course.sets.length,1,course.id);
      assert.deepEqual(course.sets[0].questions.map(q=>q.id),Array.from(data[course.id].questions,q=>q.id),course.id);
      h.nav('ders/'+course.id+'/bank');
      if(course.id==='islam-ticaret-hukuku'){
        // Sınav dosyası indirme adı değiştirilmeden gösterilir.
        assert.ok(h.html().includes('href="./sinav-sorulari/Islam%20Ticaret%20Hukuku%20Tam%20Set.docx'),course.id);
        assert.ok(h.html().includes('download="Islam Ticaret Hukuku Tam Set.docx"'),course.id);
        assert.doesNotMatch(h.html(),/Tüm sorular bir arada/);
      }else if(course.id==='batida-islam-arastirmalari'){
        // Sınav dosyası olan derslerde yalnız sınav dosyası gösterilir.
        assert.ok(h.html().includes('href="./sinav-sorulari/batida-islam-arastirmalari-sinav.docx"'),course.id);
        assert.doesNotMatch(h.html(),/Tüm sorular bir arada/);
      }else{
        assert.ok(h.html().includes('href="./soru-pdf/'+course.id+'.pdf"'),course.id);
        assert.ok(h.html().includes('href="./soru-word/'+course.id+'.docx"'),course.id);
        assert.ok(h.html().includes(' - Tüm Sorular.docx">Word indir'),course.id);
      }
      assert.equal(fs.readFileSync(path.join('dist','soru-word',course.id+'.docx')).readUInt32LE(0),0x04034b50,course.id);
    }
    // Ek sorular sayfası ana dersin dosyasını değil kendi dosyasını indirir.
    h.nav('ders/ornek-hadis-metinleri-ek/bank');
    assert.doesNotMatch(h.html(),/soru-word\/ornek-hadis-metinleri\.docx/);
    assert.deepEqual(exported.filter(c=>c.id.endsWith('-ek-sorular')).map(c=>c.id).sort(),['batida-islam-arastirmalari-ek-sorular','din-bilim-iliskisi-ek-sorular','islam-ticaret-hukuku-ek-sorular','klasik-ve-cagdas-islami-dini-akimlar-ek-sorular','ornek-hadis-metinleri-ek-sorular']);
    assert.equal(exported.find(c=>c.id==='klasik-ve-cagdas-islami-dini-akimlar').sets[0].questions.length,35);
    assert.equal(exported.find(c=>c.id==='klasik-ve-cagdas-islami-dini-akimlar-ek-sorular').sets[0].questions.length,376);
    assert.equal(exported.find(c=>c.id==='din-bilim-iliskisi').sets[0].questions.length,250);
    assert.deepEqual(exported.find(c=>c.id==='din-bilim-iliskisi-ek-sorular').sets.map(s=>s.questions.length),[250,342]);
    assert.equal(exported.find(c=>c.id==='ornek-hadis-metinleri').sets[0].questions.length,332);
    assert.equal(exported.find(c=>c.id==='ornek-hadis-metinleri-ek-sorular').sets[0].questions.length,294);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('Din-Bilim yalnız 250 soruyla kalır, diğerleri Ek Sorular bölümünde kayıtlarıyla açılır',()=>{
  const storage=fakeStorage(),legacyId=published.questions[0].id;
  const previous=M.empty(published.version);
  previous.bookmarks=[legacyId];
  M.record(previous,published.questions[0],published.questions[0].correct,1);
  M.persist(storage,previous,true);
  const h=harness(published,storage,true,true);
  const prep=h.window.DIN_BILIM_PREPARATION;
  assert.equal(prep.questions.length,250);
  assert.equal(prep.topics.length,15);
  assert.ok(prep.questions.every(q=>q.options.length===4&&q.explanation.trim()));
  h.nav('academy');
  assert.match(h.html(),/Haftalara göre sorular/);
  assert.doesNotMatch(h.html()+h.node('nav').innerHTML,/Sınava Hazırlık/);
  assert.match(h.html(),/250 soru · 15 hafta/);
  assert.doesNotMatch(h.html(),/245-soru-bankasi/);
  assert.doesNotMatch(h.node('nav').innerHTML,/Ek sorular/);
  assert.match(h.node('nav').innerHTML,/Tüm sorular<\/span><span class="nav-count">250</);
  assert.equal(h.app.getState().records[legacyId],undefined);
  assert.equal(h.app.getState().bookmarks.length,0);
  h.nav('sorular');
  assert.match(h.html(),/Din-Bilim İlişkisi<\/h2><span class="course-card-meta">250 soru</);
  assert.ok(h.html().indexOf('Ek Sorular')<h.html().indexOf('aria-label="Ek dersler"'));
  assert.match(h.html(),/href="#ders\/din-bilim-iliskisi-4-sikli\/academy"/);
  h.nav('sorular/ek-sorular');
  assert.match(h.html(),/<h1 class="course-list-heading">Ek Sorular<\/h1>/);
  assert.match(h.html(),/592 soru/);
  h.nav('extras');
  assert.match(h.html(),/ders\/din-bilim-iliskisi-4-sikli\/academy/);
  const extraRoute='ders/din-bilim-iliskisi-4-sikli/';
  h.nav(extraRoute+'academy');
  assert.match(h.html(),/Önceki haftalık sorular/);
  assert.match(h.html(),/Ek soru setleri/);
  assert.match(h.html(),/245 Çalışma Sorusu-Gruba atılan/);
  assert.match(h.html(),/Ek sorulara dön/);
  assert.match(h.node('nav').innerHTML,/Tüm sorular<\/span><span class="nav-count">592</);
  assert.ok(h.app.getState().records['eski-'+legacyId].lastCorrect);
  assert.deepEqual(Array.from(h.app.getState().bookmarks),['eski-'+legacyId]);
  h.nav(extraRoute+'lesson/eski-hafta-1');
  assert.match(h.html(),new RegExp('question-eski-'+legacyId));
  const saved=JSON.parse(storage.getItem('muskam-progress:din-bilim-iliskisi-4-sikli'));
  assert.ok(saved.records['eski-'+legacyId]);
  assert.equal(JSON.parse(storage.getItem('muskam-progress')).records[legacyId],undefined);
  h.nav('academy');
  h.nav('lesson/hafta-15');
  assert.equal((h.html().match(/class="bank-item"/g)||[]).length,3);
  h.nav('exam');
  assert.doesNotMatch(h.html(),/name="exam-source"/);
  h.events.change({target:{name:'exam-week',value:'hafta-15',checked:true}});
  h.app.actions['start-exam']();h.flush();
  const run=h.app.getRun();
  assert.deepEqual(Array.from(run.ids).sort(),['DBH-15-01','DBH-15-02','DBH-15-03']);
  h.nav('bank');
  assert.match(h.node('bank-results').innerHTML,/250 soru listeleniyor/);
  assert.doesNotMatch(h.node('bank-results').innerHTML,new RegExp('question-'+legacyId));
});
test('Din-Bilim Tüm sorular sayfasında sınav notu ve asıl 250 soru dosyası indirilir; yenilenen sorularda eski kayıtlar uyarlanır',()=>{
  const storage=fakeStorage(),previous=M.empty(published.version),four={options:[{},{},{},{}]};
  M.record(previous,{...four,id:'DBH-1-01',correct:3},3,1);  // şık sırası değişti: Fuat Sezgin D'den A'ya
  M.record(previous,{...four,id:'DBH-1-03',correct:3},3,1);  // değişmedi
  M.record(previous,{...four,id:'DBH-1-13',correct:3},0,1);  // soru yenilendi
  M.persist(storage,previous,true);
  const h=harness(published,storage,true,true);
  const prep=h.window.DIN_BILIM_PREPARATION;
  assert.equal(prep.questions.length,250);
  assert.equal(prep.questions.find(q=>q.id==='DBH-1-01').options[0].text,'Fuat Sezgin');
  const records=h.app.getState().records;
  assert.equal(records['DBH-1-01'].lastAnswer,0);
  assert.equal(records['DBH-1-03'].lastAnswer,3);
  assert.equal(records['DBH-1-13'],undefined);
  const saved=JSON.parse(storage.getItem('muskam-progress'));
  assert.equal(saved.version,prep.revision);
  assert.equal(saved.records['DBH-1-13'],undefined);
  h.nav('academy');
  assert.doesNotMatch(h.html(),/exam-note/);
  h.nav('bank');
  assert.match(h.html(),/class="question-downloads exam-note" role="note"/);
  assert.match(h.html(),/Sınav için bu 250 sorudan sorumluyuz\./);
  assert.match(h.html(),/href="\.\/sinav-sorulari\/din-bilim-iliskisi-250-soru-sinav-icin\.pdf[^"]*" download="Din-Bilim İlişkisi - 250 Soru \(sınav için\)\.pdf"/);
  assert.match(h.html(),/href="\.\/sinav-sorulari\/din-bilim-iliskisi-250-soru-sinav-icin\.docx[^"]*" download="Din-Bilim İlişkisi - 250 Soru \(sınav için\)\.docx"/);
  assert.doesNotMatch(h.html(),/soru-(?:pdf|word)\/din-bilim-iliskisi\./);
  h.nav('ders/din-bilim-iliskisi-4-sikli/bank');
  assert.doesNotMatch(h.html(),/exam-note/);
  // İndirilen Word, kullanıcının verdiği dosyanın kendisidir; içindeki sorular sitedeki 250 soruyla aynıdır.
  const word=fs.readFileSync('./dist/sinav-sorulari/din-bilim-iliskisi-250-soru-sinav-icin.docx');
  const xml=require('node:zlib').inflateRawSync((()=>{const name='word/document.xml';const at=word.indexOf(name);const local=word.lastIndexOf(Buffer.from([0x50,0x4b,3,4]),at);
    const size=word.readUInt32LE(local+18),start=local+30+word.readUInt16LE(local+26)+word.readUInt16LE(local+28);return word.subarray(start,start+size);})()).toString('utf8');
  const text=xml.replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'");
  for(const q of prep.questions){
    assert.ok(text.includes(q.number+'. '+q.stem),q.id);
    q.options.forEach((o,i)=>assert.ok(text.includes('ABCD'[i]+') '+o.text),q.id+' '+i));
    assert.ok(text.includes('Doğru cevap: '+'ABCD'[q.correct]+') '+q.options[q.correct].text),q.id);
  }
  assert.ok(fs.statSync('./dist/sinav-sorulari/din-bilim-iliskisi-250-soru-sinav-icin.pdf').size>100000);
});
test('Batıda sınav soruları ana sorular, sınav dışındakiler Ek sorular olur ve kayıtlar doğru taşınır',()=>{
  const id='batida-islam-arastirmalari',ekId=id+'-ek';
  const oldCtx={window:{}};vm.runInNewContext(fs.readFileSync('site/course-data.js','utf8'),oldCtx);
  const oldSet=oldCtx.window.PAYLASIM_COURSE_DATA[id];
  const newCtx={window:{}};vm.runInNewContext(fs.readFileSync('site/course-data.js','utf8')+';'+fs.readFileSync('site/batida-sinav-sorulari.js','utf8'),newCtx);
  const main=newCtx.window.PAYLASIM_COURSE_DATA[id],ek=newCtx.window.PAYLASIM_COURSE_DATA[ekId];
  assert.equal(main.questions.length,201);
  assert.equal(ek.questions.length,94);
  const mainIds=new Set(main.questions.map(q=>q.id));
  assert.ok(ek.questions.every(q=>!mainIds.has(q.id)));
  const oldQ=qid=>oldSet.questions.find(q=>q.id===qid);
  const reorderedOld=oldQ('S-07-08'),sameOld=oldQ('S-01-01'),leftoverOld=oldQ(ek.questions[0].id);
  assert.ok(reorderedOld&&sameOld&&leftoverOld);
  const storage=fakeStorage();
  const previous=M.empty('ders-testleri-v1');
  for(const q of [sameOld,reorderedOld,leftoverOld])M.record(previous,q,q.correct,1);
  M.persist(storage,previous,true,'muskam-progress:'+id);
  const h=harness(published,storage,true,true);
  h.nav('ders/'+id+'/academy');
  const records=h.app.getState().records;
  assert.ok(records['S-01-01']);
  const newQ=main.questions.find(q=>q.id==='S-07-08');
  assert.equal(newQ.options[records['S-07-08'].lastAnswer].text,reorderedOld.options[reorderedOld.correct].text);
  assert.equal(records[leftoverOld.id],undefined);
  const savedEk=JSON.parse(storage.getItem('muskam-progress:'+ekId));
  assert.ok(savedEk.records[leftoverOld.id]);
  const savedMain=JSON.parse(storage.getItem('muskam-progress:'+id));
  assert.equal(savedMain.records[leftoverOld.id],undefined);
  assert.equal(savedMain.version,'batida-sinav-v1');
  // Sınav dosyası olduğu gibi indirilir; içindeki 201 soru sitedeki ana sorularla aynıdır.
  h.nav('ders/'+id+'/bank');
  assert.match(h.html(),/class="question-downloads exam-note" role="note"/);
  assert.match(h.html(),/Sınav için bu sorulardan sorumluyuz\./);
  assert.match(h.html(),/href="\.\/sinav-sorulari\/batida-islam-arastirmalari-sinav\.docx"[^>]*download="Batıda İslam Araştırmaları- Cevaplar Soruların Altında \(sınav için\)\.docx"/);
  const word=fs.readFileSync('./dist/sinav-sorulari/batida-islam-arastirmalari-sinav.docx');
  const entry=(()=>{const at=word.indexOf('word/document.xml');const local=word.lastIndexOf(Buffer.from([0x50,0x4b,3,4]),at);
    const size=word.readUInt32LE(local+18),start=local+30+word.readUInt16LE(local+26)+word.readUInt16LE(local+28);return require('node:zlib').inflateRawSync(word.subarray(start,start+size)).toString('utf8');})();
  const text=entry.replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'");
  for(const q of main.questions){
    const week=Number(q.topic.split('-')[1]);
    assert.ok(text.includes(q.stem),q.id);
    q.options.forEach((o,i)=>assert.ok(text.includes('ABCD'[i]+') '+o.text),q.id));
    assert.ok(text.includes('Cevap: '+'ABCD'[q.correct]+'  |  Açıklama: '+q.explanation.slice(0,40)),q.id);
    assert.ok(week>=1&&week<=15);
  }
});
test('Dağıtılan varlıklarda izleyici, ağ çağrısı, belge veya kişisel kimlik yok',()=>{
  for(const file of ['app.js','model.js','index.html','style.css','data.js','course-data.js']){const text=fs.readFileSync('./dist/'+file,'utf8');
    assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|gtag\s*\(|google-analytics|facebook\.net|MetaPixel/.test(text),file);
    assert.doesNotMatch(text,/basicsbros|libfile_|file_0000|\/workspace\/scratch|word\/comments|mailto:|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i,file);
  }
  const html=fs.readFileSync('./dist/index.html','utf8');assert.ok(!/<(?:script|link)[^>]+(?:src|href)="https?:/.test(html));
});
(async()=>{
  for(const supported of [true,false]){
    const h=harness(),help=h.node('prayer-image-help'),menu=h.node('prayer-copy-menu'),trigger={setAttribute(){}};
    let written=null;const blob={type:'image/png',size:123};
    help.querySelector=()=>({hidden:false});menu.hidden=true;
    h.window.PrayerCardImage={render:async()=>blob};
    h.window.ClipboardItem=class{constructor(data){this.data=data;}};
    h.window.navigator={clipboard:supported?{write:async items=>{written=items[0].data['image/png'];}}:undefined};
    h.nav('home');h.app.actions['toggle-prayer-copy']('',trigger);await new Promise(resolve=>setImmediate(resolve));
    await h.app.actions['copy-prayer-image']();
    assert.equal(help.hidden,false);
    assert.match(h.node('prayer-image-message').textContent,supported?/Kart kopyalandı/:/kopyalanamadı/);
    assert.equal(written,supported?blob:null);
    const content={innerHTML:''};h.app.actions['next-prayer']('',{querySelector:()=>content});
    assert.equal(help.hidden,true);
  }
  console.log('✓ Görsel kopyalama ve desteklenmeyen cihazda alternatifler doğrulandı');
})().catch(error=>{console.error(error);process.exitCode=1;});
test('Örnek Hadis denemesinde seçilen haftalar yeniden yüklenir ve değerlendirilir',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true),route='ders/ornek-hadis-metinleri/';
  h.nav(route+'exam');assert.doesNotMatch(h.html(),/Sınava hazırlık soruları/);
  h.events.change({target:{id:'remember',checked:true}});
  for(const week of ['hafta-15','sayilar'])h.events.change({target:{name:'exam-week',value:week,checked:true}});
  h.app.actions['exam-count']('50');h.app.actions['start-exam']();h.flush();
  const run=h.app.getRun(),data=h.window.PAYLASIM_COURSE_DATA['ornek-hadis-metinleri'];
  assert.equal(run.ids.length,50);assert.ok(run.ids.every(id=>/^(OHM-15-|HAD-SAY-)/.test(id)));
  h.app.actions.answer('0');const id=run.ids[0];assert.equal(run.answers[id],0);
  const reopened=harness(published,storage,true);reopened.nav(route+'run');
  assert.equal(reopened.app.getRun().answers[id],0);
  reopened.app.actions.finish();reopened.node('confirm-ok').click();reopened.flush();
  const history=reopened.app.getState().history.at(-1),q=data.questions.find(item=>item.id===id);
  assert.equal(history.total,50);assert.equal(history.blank,49);assert.equal(history.correct,Number(q.correct===0));
  reopened.app.actions.review();reopened.flush();assert.match(reopened.html(),/Doğru cevap/);
});
test('Sınav hazırlığında 280 soru ve seçilen görünüm kayıtla korunur',()=>{
  const context={window:{}};vm.runInNewContext(fs.readFileSync('dist/exam-preparation-data.js','utf8'),context);
  const weeks=context.window.EXAM_PREPARATION_WEEKS;
  assert.match(context.window.EXAM_PREPARATION_WORD_URL,/^https:\/\/github\.com\/bismillah-ikra\/bismillah-ikra\.github\.io\/releases\/download\/ders-word-ornek-hadis-metinleri\/ornek-hadis-metinleri-sinav-sorulari-[a-f0-9]{16}\.docx$/);
  assert.equal(weeks.length,14);assert.equal(weeks.reduce((n,w)=>n+w.questions.length,0),280);assert.ok(weeks.every(w=>w.questions.length===20));
  for(const week of weeks)for(const q of week.questions){assert.equal(q.choices.length,4);assert.ok('ABCD'.includes(q.key));}
  const storage=fakeStorage(),s=M.empty(D.version);s.examPreparation={week:0,answers:{'1-1':'A','13-8':'B'}};
  assert.ok(M.persist(storage,s,true));const saved=M.load(storage,D.version).state.examPreparation;
  assert.equal(saved.week,0);assert.equal(saved.answers['1-1'],'A');assert.equal(saved.answers['13-8'],'B');
});
test('Batıda İslam ek soruları Ek Sorular listesinde ayrı set olarak durur',()=>{
  const h=harness(published,fakeStorage(),true,true);
  h.nav('sorular/ek-sorular');
  assert.match(h.html(),/Batıda İslam Araştırmaları/);
  assert.match(h.html(),/Din-Bilim İlişkisi/);
  h.nav('ders/batida-islam-arastirmalari/bank');
  assert.doesNotMatch(h.html(),/value="extra"/);
  h.nav('ders/batida-islam-arastirmalari-ek/bank');
  assert.match(h.html(),/BATIDA İSLAM ARAŞTIRMALARI · EK SORULAR/);
  assert.doesNotMatch(h.html(),/Sınav için bu sorulardan sorumluyuz\./);
});
test('Yeni ziyaretçide ilerleme varsayılan olarak bu cihazda kaydedilir',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true);
  assert.equal(h.app.getConsent(),true);
  h.app.actions.bookmark(published.questions[0].id);
  assert.equal(storage.getItem('muskam-consent'),'yes');
  const reopened=harness(published,storage,true);
  assert.ok(reopened.app.getState().bookmarks.includes(published.questions[0].id));
});
test('İşaretlenen soruları yalnız bu derste temizler, cevap kayıtlarını korur',()=>{
  const storage=fakeStorage(),h=harness(published,storage,true);
  const [q1,q2]=published.questions;
  h.app.actions.bookmark(q1.id);h.app.actions.bookmark(q2.id);
  M.record(h.app.getState(),q1,q1.correct,1,0);
  h.nav('saved');
  assert.match(h.html(),/data-action="clear-marks"/);
  h.app.actions['clear-marks']();
  assert.match(h.node('confirm-text').textContent,/2 soru/);
  h.node('confirm-ok').click();
  assert.equal(h.app.getState().bookmarks.length,0);
  assert.ok(h.app.getState().records[q1.id]);
  const reopened=harness(published,storage,true);
  assert.equal(reopened.app.getState().bookmarks.length,0);
  assert.ok(reopened.app.getState().records[q1.id]);
});
test('Tefsir ve Kelam 13. hafta soruları ve ders dosyaları doğru bölümlerdedir',()=>{
  const h=harness(published,fakeStorage(),true,true),sets=h.window.PAYLASIM_COURSE_DATA;
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  for(const id of ['tefsir','kelam']){
    const questions=sets[id].questions.filter(question=>question.topic==='hafta-13');
    assert.equal(questions.length,20,id);
    assert.equal(sets[id].topics.filter(topic=>topic.id==='hafta-13').length,1,id);
    assert.deepEqual(Array.from(questions,q=>q.number),Array.from({length:20},(_,i)=>i+1),id);
    assert.ok(questions.every(q=>q.options.length===4&&q.correct>=0&&q.correct<4&&q.explanation),id);
    for(const folder of ['ders-notlari','calisma-dosyalari']){
      const file=files.find(item=>item.course===id&&item.folder===folder&&item.name.startsWith('13.'));
      assert.ok(file?.url&&file.wordUrl&&!file.testUrl,id+' '+folder);
    }
    h.nav(`ders/${id}/lesson/hafta-13`);
    assert.match(h.html(),/13\. Hafta/);
    assert.ok(h.html().includes(questions[0].stem));
  }
});
test('Eksik haftalar doğru derslerde cevaplanabilir',()=>{
  const h=harness(published,fakeStorage(),true,true),sets=h.window.PAYLASIM_COURSE_DATA;
  for(const [id,week] of [['guncel-fikhi-problemler',13],['kelam',12],['tefsir',12],['islam-ticaret-hukuku-ek',13],['klasik-ve-cagdas-islami-dini-akimlar-ek',13],['ornek-hadis-metinleri',13]]){
    const topic='hafta-'+week, questions=sets[id].questions.filter(q=>q.topic===topic);
    assert.equal(sets[id].topics.filter(t=>t.id===topic).length,1,id);
    assert.equal(questions.length,20,id);
    assert.deepEqual(Array.from(questions,q=>q.number),Array.from({length:20},(_,i)=>i+1),id);
    h.nav(`ders/${id}/lesson/${topic}`);
    assert.equal((h.html().match(/class="bank-item"/g)||[]).length,20,id);
    assert.ok(h.html().includes(questions[0].stem),id);
  }
});
test('Ders seçici görünür kapatma işareti ve güvenilir çıkış yolları sunar',()=>{
  const h=harness(published,fakeStorage(),true,true),picker=h.node('course-picker');
  const html=fs.readFileSync('dist/index.html','utf8');
  assert.match(html,/aria-label="Ders seçiciyi kapat"[^>]*><svg/);
  picker.scrollTop=100;
  h.app.actions['switch-course']('din-bilim-iliskisi');
  assert.equal(picker.open,true);assert.equal(picker.scrollTop,0);
  assert.match(h.node('course-picker-options').innerHTML,/<button[^>]*data-picker-current/);
  h.app.actions['switch-course']('din-bilim-iliskisi');assert.equal(picker.open,true);
  picker.closest=()=>null;picker.getBoundingClientRect=()=>({left:10,right:110,top:10,bottom:110});
  picker.click({target:picker,detail:1,clientX:20,clientY:20});assert.equal(picker.open,true);
  picker.click({target:picker,detail:1,clientX:1,clientY:20});assert.equal(picker.open,false);
  h.app.actions['switch-course']('din-bilim-iliskisi');
  picker.click({target:{closest:selector=>selector==='[data-picker-current]'?{}:null}});
  assert.equal(picker.open,false);
});
test('Ek dersler ve ek soru setleri ana listeden doğrudan açılır',()=>{
  const h=harness(published,fakeStorage(),true,true);
  h.nav('sorular');
  const groups=h.html().match(/<section class="extras-group[\s\S]*?<\/section>/g)||[];
  assert.equal(groups.length,2);
  const group=groups[1];
  assert.match(group,/aria-label="Ek dersler"/);assert.doesNotMatch(group,/<h2 id=|Ek Dersler/);
  assert.deepEqual([...group.matchAll(/<a class="course-card" href="#ders\/([^/]+)\/academy">\s*<div><h2>([^<]+)<\/h2>/g)].map(m=>m[1]+' '+m[2]),
    ['hadis Hadis','kelam Kelam','tefsir Tefsir']);
  const panels=groups.slice(0,1);
  assert.match(panels[0],/^<section class="extras-group extras-group-questions"/);
  assert.match(panels[0],/<h2 id="extra-questions-title">Ek Sorular<\/h2>/);
  assert.equal((panels[0].match(/<a class="course-card"/g)||[]).length,5);
  assert.match(panels[0],/Din-Bilim İlişkisi<\/h2><span class="course-card-meta">\d+ soru</);
  assert.doesNotMatch(h.html(),/extra-panel/);
  for(const id of ['din-bilim-iliskisi-4-sikli','batida-islam-arastirmalari-ek','islam-ticaret-hukuku-ek','ornek-hadis-metinleri-ek','klasik-ve-cagdas-islami-dini-akimlar-ek']){
    assert.ok(panels[0].includes(`href="#ders/${id}/academy"`),id);
    h.nav(`ders/${id}/academy`);assert.ok(h.html().includes('<h1>'),id);
  }
  h.nav('sorular/ek-dersler');assert.match(h.html(),/Hadis.*Kelam.*Tefsir/s);
  h.nav('sorular/ek-sorular');assert.match(h.html(),/Din-Bilim İlişkisi/);
});
test('Tefsir 14. hafta soruları ve ders dosyaları doğru bölümlerdedir',()=>{
  const h=harness(published,fakeStorage(),true,true),set=h.window.PAYLASIM_COURSE_DATA.tefsir;
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  const questions=set.questions.filter(question=>question.topic==='hafta-14');
  assert.equal(questions.length,20);
  assert.equal(set.topics.filter(topic=>topic.id==='hafta-14').length,1);
  assert.deepEqual(Array.from(questions,q=>q.number),Array.from({length:20},(_,i)=>i+1));
  assert.ok(questions.every(q=>q.options.length===4&&q.correct>=0&&q.correct<4&&q.explanation));
  for(const folder of ['ders-notlari','calisma-dosyalari']){
    const matches=files.filter(item=>item.course==='tefsir'&&item.folder===folder&&item.name.startsWith('14.'));
    assert.equal(matches.length,1,folder);
    assert.ok(matches[0].url&&matches[0].wordUrl&&!matches[0].testUrl,folder);
  }
  h.nav('ders/tefsir/lesson/hafta-14');
  assert.match(h.html(),/14\. Hafta/);
  assert.equal((h.html().match(/class="bank-item"/g)||[]).length,20);
  assert.ok(h.html().includes(questions[0].stem));
});
test('İslam Ticaret Hukuku 211 soru açıklamaları dosyası çalışma dosyalarında haftalıkların üstündedir',()=>{
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  const record=files.find(file=>file.course==='islam-ticaret-hukuku'&&file.folder==='calisma-dosyalari'&&file.name==='İslam Ticaret Hukuku 211 Soru Açıklamaları.pdf');
  assert.ok(record?.url&&record.size>4000000);
  assert.ok(fs.existsSync('dist'+decodeURIComponent(record.url)));
  const source=fs.readFileSync('site/dersler/archive.js','utf8');
  assert.match(source,/'islam-ticaret-hukuku\/calisma-dosyalari': \[\s*'İslam Ticaret Hukuku 211 Soru Açıklamaları\.pdf'/);
});
test('Güncel Fıkhi Problemler ilave çalışma dosyaları istenen adlarla haftalıkların üstündedir',()=>{
  const names=['Güncel Fıkhi Problemler – Çalışma Dosyası (Açıklamalı ve Haftalık Özetli) – Tüm Haftalar.pdf','Güncel Fıkhi Problemler – Çalışma Dosyası (Renkli ve Şemalı) – Tüm Haftalar.pdf'];
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files.filter(file=>file.course==='guncel-fikhi-problemler'&&file.folder==='calisma-dosyalari');
  const workbook=files.find(file=>file.name==='Güncel Fıkıh - Slayttan Hazırlanmış Çalışma Dosyası.pdf');
  assert.ok(workbook?.url&&workbook.size>1000000);
  assert.ok(fs.existsSync('dist'+decodeURIComponent(workbook.url)));
  const shortSummary=files.find(file=>file.name==='Güncel Fıkıh Kısa Özet.pdf');
  assert.ok(shortSummary?.url&&shortSummary.size>50000);
  assert.ok(fs.existsSync('dist'+decodeURIComponent(shortSummary.url)));
  const summary=files.find(file=>file.name==='Güncel Fıkıh Slayt Özeti.pdf');
  assert.ok(summary?.url&&summary.size>100000);
  assert.ok(fs.existsSync('dist'+decodeURIComponent(summary.url)));
  for(const name of names){
    const record=files.find(file=>file.name===name);
    assert.ok(record?.url&&record.size>1000000,name);
    assert.ok(fs.existsSync('dist'+decodeURIComponent(record.url)),name);
  }
  assert.ok(!files.some(file=>file.name.includes('Sınav Çalışma Dosyası')||file.name.includes('15 Haftalık Özetli')));
  const source=fs.readFileSync('site/dersler/archive.js','utf8'),start=source.indexOf("'guncel-fikhi-problemler/calisma-dosyalari'");
  const ordering=[workbook.name,shortSummary.name,summary.name,...names].map(name=>source.indexOf(name,start));
  assert.ok(start>0&&ordering.every((index,i)=>index>(i===0?start:ordering[i-1])));
});
test('Din-Bilim İlişkisi ezber listesi haftalık çalışma dosyalarının üstündedir',()=>{
  const files=JSON.parse(fs.readFileSync('dist/dersler/files.json','utf8')).files;
  const record=files.find(file=>file.course==='din-bilim-iliskisi'&&file.folder==='calisma-dosyalari'&&file.name==='Din-Bilim İlişkisi - 250 Sorudaki Ezber Listesi.pdf');
  assert.ok(record?.url&&record.size>100000);
  assert.ok(fs.existsSync('dist'+decodeURIComponent(record.url)));
  const source=fs.readFileSync('site/dersler/archive.js','utf8');
  assert.match(source,/'din-bilim-iliskisi\/calisma-dosyalari': \[\s*'Din-Bilim İlişkisi - 250 Sorudaki Ezber Listesi\.pdf'/);
});
test('Ana sayfada sınav çalışma dosyaları çalışma dosyalarının alt satırıdır',()=>{
  const h=harness();h.nav('home');
  assert.match(h.html(),/<li>Çalışma dosyaları<\/li><li class="entry-sub">Sınav çalışma dosyaları<\/li>/);
});
test('Kapanış duyurusu Tamam denince bir daha kendiliğinden açılmaz, düğmeyle açılır',()=>{
  const page=fs.readFileSync('dist/index.html','utf8');
  assert.match(page,/<strong>Site 3 Ocak’ta kapatılacaktır\.<\/strong>/);
  assert.match(page,/<p>İndirmek istediğiniz dosyaları bu tarihten önce indirebilirsiniz\.<\/p>/);
  const storage=fakeStorage(),first=harness(published,storage),dialog=first.node('closing-notice');
  assert.equal(dialog.open,true);
  assert.match(first.html(),/data-action="closing-notice"[^>]*>.*Site 3 Ocak’ta kapatılacaktır\./);
  first.node('closing-notice-ok').click();assert.equal(dialog.open,false);
  first.nav('sorular');first.nav('home');assert.equal(dialog.open,false);
  first.app.actions['closing-notice']();assert.equal(dialog.open,true);
  first.nav('sorular');assert.equal(dialog.open,false);
  const again=harness(published,storage);
  assert.equal(again.node('closing-notice').open,false);
  again.app.actions['closing-notice']();assert.equal(again.node('closing-notice').open,true);
  const ignored=harness(published,fakeStorage());ignored.nav('sorular');
  assert.equal(ignored.node('closing-notice').open,false);assert.doesNotMatch(ignored.html(),/closing-notice/);
});
test('Ders listesinde Ek Dersler kutusu Hadis, Kelam ve Tefsir kutularını doğrudan gösterir',()=>{
  const main={innerHTML:'',addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]};
  const ctx=vm.createContext({console,Intl,URL,location:{hash:'#dersler',href:'http://127.0.0.1/'},fetch:()=>new Promise(()=>{}),document:{getElementById:()=>main,querySelector:()=>null,addEventListener(){}},window:{}});
  ctx.globalThis=ctx;ctx.window=ctx;
  for(const file of ['dersler/courses.js','dersler/archive.js'])vm.runInContext(fs.readFileSync('./dist/'+file,'utf8'),ctx);
  ctx.LessonArchive.render();
  const group=main.innerHTML.match(/<section class="extras-group"[\s\S]*?<\/section>/)?.[0]||'';
  assert.match(group,/<h2 id="extras-title">Ek Dersler<\/h2>/);
  const links=[...group.matchAll(/<a class="course-card" href="([^"]+)">\s*<h2>([^<]+)<\/h2>/g)].map(m=>m[2]+' '+m[1]);
  assert.deepEqual(links,['Hadis #dersler/ek-dersler/hadis','Kelam #dersler/ek-dersler/kelam','Tefsir #dersler/ek-dersler/tefsir']);
  assert.doesNotMatch(main.innerHTML,/extras-card|HADİS · KELAM · TEFSİR/);
  ctx.location.hash='#dersler/ek-dersler/tefsir';ctx.LessonArchive.render();
  assert.match(main.innerHTML,/<a class="back-link" href="#dersler">.*Ders listesine dön<\/a>/);
});
test('Yeni eklenen dosyalar 19 Aralıktan beri eklenenleri ders ders listeler, dosyalar bölümlerinde de kalır',async()=>{
  const main={innerHTML:'',addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]};
  const json=fs.readFileSync('./dist/dersler/files.json','utf8'),{files}=JSON.parse(json);
  const added=files.filter(file=>file.addedAt);
  const ctx=vm.createContext({console,Intl,URL,Date,encodeURIComponent,location:{hash:'#dersler',href:'http://127.0.0.1/'},fetch:async()=>({ok:true,json:async()=>JSON.parse(json)}),document:{getElementById:()=>main,querySelector:()=>null,addEventListener(){}}});
  ctx.window=ctx;
  for(const file of ['dersler/courses.js','assets/bulk-download-data.js','assets/bulk-download.js','dersler/archive.js'])vm.runInContext(fs.readFileSync('./dist/'+file,'utf8'),ctx);
  assert.equal(ctx.NEW_LESSON_COUNT,added.length);
  ctx.LessonArchive.render();
  assert.match(main.innerHTML,new RegExp('<a class="new-files-link" href="#dersler/yeni-eklenenler">[^]*?Yeni eklenen dosyalar<span class="new-files-count" aria-hidden="true">'+added.length+'<[^]*?Tümünü indir'));
  ctx.location.hash='#dersler/yeni-eklenenler';ctx.LessonArchive.render();
  await new Promise(resolve=>setImmediate(resolve));
  const html=main.innerHTML,names=[...html.matchAll(/<div class="file-name"><strong>([^<]+)</g)].map(m=>m[1]);
  assert.equal(names.length,added.length);
  for(const name of ['Din-Bilim İlişkisi - 250 Sorudaki Ezber Listesi.pdf','Güncel Fıkıh - Slayttan Hazırlanmış Çalışma Dosyası.pdf','Güncel Fıkıh Kısa Özet.pdf','Güncel Fıkıh Slayt Özeti.pdf','Güncel Fıkhi Problemler – Çalışma Dosyası (Açıklamalı ve Haftalık Özetli) – Tüm Haftalar.pdf','Güncel Fıkhi Problemler – Çalışma Dosyası (Renkli ve Şemalı) – Tüm Haftalar.pdf'])assert.ok(names.includes(name),name);
  assert.ok(names.includes('İslam Mezhepleri Tarihi - Özet Kitap.pdf'));
  assert.ok(!names.includes('İslam Ticaret Hukuku 211 Soru Açıklamaları.pdf'));
  assert.match(html,/19 Aralık’tan sonra eklenen dosyalar/);assert.match(html,/Eklenme: 24 Aralık · /);assert.doesNotMatch(html,/Örneğin/);
  ctx.location.hash='#dersler/guncel-fikhi-problemler/calisma-dosyalari';ctx.LessonArchive.render();
  for(const file of added.filter(file=>file.course==='guncel-fikhi-problemler'&&file.folder==='calisma-dosyalari'))assert.ok(main.innerHTML.includes(file.name),file.name);
  assert.doesNotMatch(main.innerHTML,/Eklenme:/);
  ctx.location.hash='#dersler/klasik-ve-cagdas-islami-dini-akimlar/calisma-dosyalari';ctx.LessonArchive.render();
  assert.equal(main.innerHTML.match(/<div class="file-name"><strong>([^<]+)</)[1],'İslam Mezhepleri Tarihi - Özet Kitap.pdf');
});
Promise.all(pending).then(()=>console.log(`\n${passed} test grubu geçti. Gerçek tarayıcı render testi yapılmadı.`));

