(function(){
  'use strict';
  const M=window.MuskamModel,main=document.getElementById('main');
  const navigation=document.getElementById('nav');
  const extraNavigation=document.getElementById('extra-question-nav');
  const courseSidebar=document.getElementById('course-sidebar');
  const menuToggle=document.getElementById('course-menu-toggle');
  const filterToggle=document.getElementById('course-filter-toggle');
  const coursePicker=document.getElementById('course-picker');
  const { courses, extraCourseIds } = globalThis.PaylasimCatalog;
  const courseById = new Map(courses);
  const defaultCourse = 'din-bilim-iliskisi';
  const datasets={...window.PAYLASIM_COURSE_DATA};
  const original=window.MUSKAM_DATA, additions=datasets[defaultCourse];
  datasets[defaultCourse]=original;
  if(original.weekly&&additions){
    const weeks=new Map(original.topics.map((topic,index)=>[topic.id,index]));
    const questions=[...original.questions,...additions.questions]
      .sort((a,b)=>weeks.get(a.topic)-weeks.get(b.topic)||a.number-b.number)
      .map((question,index)=>({...question,number:index+1}));
    datasets[defaultCourse]={...original,questions,source:additions.source};
  }
  const preparation=window.DIN_BILIM_PREPARATION;
  const legacy=preparation?datasets[defaultCourse]:null;
  if(preparation)datasets[defaultCourse]={...preparation,version:preparation.revision||legacy.version};
  const legacyTopic=id=>'eski-'+id, legacyId=id=>'eski-'+id;
  // Ek Sorular: questions outside a course's exam set, listed on their own under Çalışma Soruları.
  const extraQuestionSets=new Map();
  const dinBilimExtraId='din-bilim-iliskisi-4-sikli';
  if(preparation&&datasets[dinBilimExtraId]){
    const set=datasets[dinBilimExtraId];
    const oldTopics=legacy.topics.filter(t=>legacy.questions.some(q=>q.topic===t.id))
      .map(t=>({...t,id:legacyTopic(t.id),name:'Önceki sorular · '+t.name,shortName:t.name,group:'Önceki haftalık sorular'}));
    const oldQuestions=legacy.questions.map(q=>({...q,id:legacyId(q.id),topic:legacyTopic(q.topic)}));
    datasets[dinBilimExtraId]={...set,topics:[...oldTopics,...set.topics.map(t=>({...t,group:'Ek soru setleri'}))],
      questions:[...oldQuestions,...set.questions]};
    extraQuestionSets.set(dinBilimExtraId,'Din-Bilim İlişkisi');
  }
  // Batıda İslam'ın sınav dışındaki 94 sorusu Ek sorular listesinde ayrı set olarak durur.
  const batidaExtraId='batida-islam-arastirmalari-ek';
  if(datasets[batidaExtraId]?.questions.length)extraQuestionSets.set(batidaExtraId,'Batıda İslam Araştırmaları');
  // İslam Ticaret Hukuku'nun önceki haftalık soruları da Ek sorular listesinde ayrı set olarak durur.
  const islamExtraId='islam-ticaret-hukuku-ek';
  if(datasets[islamExtraId]?.questions.length)extraQuestionSets.set(islamExtraId,'İslam Ticaret Hukuku');
  // Örnek Hadis Metinleri'nin sınav tarzına uymayan önceki haftalık soruları da Ek sorular listesinde durur.
  const ornekHadisExtraId='ornek-hadis-metinleri-ek';
  if(datasets[ornekHadisExtraId]?.questions.length)extraQuestionSets.set(ornekHadisExtraId,'Örnek Hadis Metinleri');
  // Klasik ve Çağdaş İslami Dini Akımlar'ın bütün soruları da Ek sorular listesindedir.
  const akimExtraId='klasik-ve-cagdas-islami-dini-akimlar-ek';
  if(datasets[akimExtraId]?.questions.length)extraQuestionSets.set(akimExtraId,'Klasik ve Çağdaş İslami Dini Akımlar');
  const courseQuestions=dataset=>[...dataset.questions,...dataset.reinforcement];
  const inPreparation=()=>!!preparation&&activeCourse===defaultCourse;
  const listsExtras=id=>extraSetsByCourse.has(id)&&!prepExtraCourses.has(id);
  // Ek sorusu Ek sorular listesinde ayrı set olan dersin Tüm sorular ve Sınav ekranında ek kaynak seçeneği gösterilmez.
  const extraListedElsewhere=id=>[...extraQuestionSets.keys()].some(setId=>datasets[setId]?.parentCourse===id);
  // Ek soru seti Ek sorular listesi yerine ders içinde gösterilen dersler.
  const prepExtraCourses=new Set();
  const extraSetsByCourse=new Map();
  for(const [id,set] of Object.entries(datasets)){
    if(courseById.has(set.parentCourse)&&set.questions.length&&!extraQuestionSets.has(id))extraSetsByCourse.set(set.parentCourse,id);
  }
  let activeCourse=defaultCourse,D=datasets[defaultCourse],topics,lookup,weekOrTopic;
  const rememberLabel = 'İlerlememi bu cihazda kaydet';
  const letters='ABCDE';
  let storage;try{storage=window.localStorage;}catch{storage={getItem:()=>null,setItem:()=>{throw Error()},removeItem:()=>{}};}
  const restored=M.load(storage,D.version);
  let state=restored.state,consent=restored.consent,theme=window.SiteTheme.get();
  if(restored.previousVersion==='din-bilim-9-hafta-v1')M.migrateFourChoices(state,courseQuestions(D));
  if(['din-bilim-9-hafta-v1','din-bilim-four-choice-v1'].includes(restored.previousVersion))M.migrateChoiceOrder(state,courseQuestions(D));
  // Sınav sorularının yeni sürümü: eski cevap kayıtlarını değişen şıklara uyarla.
  const revisedPreparation=!!preparation?.revision&&!!restored.previousVersion&&restored.previousVersion!==D.version;
  if(revisedPreparation)M.migrateRevisedQuestions(state,D.questions);
  const courseProgress=new Map([[defaultCourse,state]]);
  const courseRuns=new Map();
  let run=null,route='',renderedHash='',lessonLevel=1,teacherContext=null,confirmAction=null,toastTimer=null;
  const cardAnswers=new Map();
  let paletteFilter='all',paletteOpen=false;
  let bankStatus='';
  const bankWeeks=new Set();
  const bankSources=new Set(['main']);
  const extraBankTopics=new Set();
  const examWeeks=new Set();
  const examExtraTopics=new Set();
  const examPrepWeeks=new Set();
  const examSources=new Set(['main']);
  let examConfig={topic:'',count:Math.min(20,D.questions.length),minutes:0};
  function loadQuestions(){
    topics=Object.fromEntries(D.topics.map(t=>[t.id,t]));
    weekOrTopic=D.topicLabel|| (D.weekly?'Hafta':'Konu');
    const questions=courseQuestions(D);
    for(const q of questions)q.topicName=topics[q.topic].name;
    lookup=Object.fromEntries(questions.map(q=>[q.id,q]));
    const extraId=extraSetsByCourse.get(activeCourse),extra= datasets[extraId];
    if(extra){
      const label=prepExtraCourses.has(activeCourse)?'Sınava hazırlık · ':'Ek sorular · ';
      for(const t of extra.topics)topics['extra:'+t.id]={...t,id:'extra:'+t.id,name:label+t.name};
      for(const q of extra.questions)lookup['extra:'+q.id]={...q,id:'extra:'+q.id,originalId:q.id,owner:extraId,topic:'extra:'+q.topic,topicName:label+(extra.topics.find(t=>t.id===q.topic)?.name||'')};
    }
    // Kayıtlar, soru kümesi geçici olarak değişse bile saklanır.
  }
  function restoreRun(saved){
    if(!saved||!['quick','exam','reinforce'].includes(saved.type)||!Array.isArray(saved.ids)||!saved.ids.length||
       new Set(saved.ids).size!==saved.ids.length||saved.ids.some(id=>typeof id!=='string')||
       !Number.isInteger(saved.index)||saved.index<0||saved.index>=saved.ids.length||
       !saved.answers||typeof saved.answers!=='object'||Array.isArray(saved.answers)||
       !saved.times||typeof saved.times!=='object'||Array.isArray(saved.times)||
       !Array.isArray(saved.flags)||!Number.isFinite(saved.elapsed)||saved.elapsed<0||
       (saved.deadline!==null&&!Number.isFinite(saved.deadline)))return null;
    const savedIds=new Set(saved.ids);
    const available=id=>Object.hasOwn(lookup,id);
    for(const [id,choice] of Object.entries(saved.answers)){
      if(!savedIds.has(id))return null;
      if(!available(id))continue;
      const q=lookup[id];
      if(!M.isRetiredAnswer(q,choice)&&(!Number.isInteger(choice)||choice<0||choice>=q.options.length))return null;
    }
    const ids=saved.ids.filter(available);
    // Completed work keeps its original score in the history.
    if(!ids.length||(saved.finished&&ids.length!==saved.ids.length))return null;
    const retained=new Set(ids);
    const keepEntries=entries=>Object.fromEntries(Object.entries(entries).filter(([id])=>retained.has(id)));
    const index=Math.min(saved.ids.slice(0,saved.index).filter(available).length,ids.length-1);
    const restoredRun={...saved,ids,index,answers:keepEntries(saved.answers),times:keepEntries(saved.times),
      flags:saved.flags.filter(id=>retained.has(id))};
    if(saved.recordBaselines)restoredRun.recordBaselines=keepEntries(saved.recordBaselines);
    if(!restoredRun.finished&&(restoredRun.type!=='exam'||!Number.isFinite(restoredRun.tickAt)))restoredRun.tickAt=Date.now();
    return restoredRun;
  }
  loadQuestions();
  run=restoreRun(state.activeRun);
  const progressKey=id=>id===defaultCourse?'muskam-progress':'muskam-progress:'+id;
  // Each tab keeps its own copy of the progress. knownRaw holds the stored text this tab last read or wrote,
  // so a save from another tab (or an older tab woken up on a phone) is merged instead of overwritten.
  const knownRaw=new Map();
  const readRaw=key=>{try{return storage.getItem(key);}catch{return null;}};
  if(consent)knownRaw.set(progressKey(defaultCourse),readRaw(progressKey(defaultCourse)));
  // Batıda sınav sorularında yalnız şık sırası değişenlerin kayıtları yeni sıraya çevrilir (eski sürümden geçişte).
  const choiceOrderVersions=new Map([['batida-islam-arastirmalari','ders-testleri-v1']]);
  function loadStored(id,key){
    const restored=M.load(storage,datasets[id].version,key);
    if(choiceOrderVersions.get(id)===restored.previousVersion)M.migrateChoiceOrder(restored.state,courseQuestions(datasets[id]));
    return restored;
  }
  // Sınav dışında kalan sorular Ek sorular setine taşınır; kayıtları da birlikte taşınır.
  // Örnek Hadis Metinleri'nde iki yönlü taşıma: önceki haftalık sorular Ek'e, Sayılar ana sete.
  const splitCourses=new Map([['batida-islam-arastirmalari','batida-islam-arastirmalari-ek'],
    ['ornek-hadis-metinleri','ornek-hadis-metinleri-ek'],['ornek-hadis-metinleri-ek','ornek-hadis-metinleri'],
    ['islam-ticaret-hukuku','islam-ticaret-hukuku-ek'],
    ['klasik-ve-cagdas-islami-dini-akimlar','klasik-ve-cagdas-islami-dini-akimlar-ek']]);
  // Ek set ilk açılan olsa da ana dersteki eski kayıtlar buraya taşınsın.
  const movedFrom=new Map(['islam-ticaret-hukuku','klasik-ve-cagdas-islami-dini-akimlar'].map(id=>[splitCourses.get(id),id]));
  // Ana sette kalan iki eski soru: eski bir çalışma yalnız bunlara kırpılıp kaydedilmiş olabilir.
  const keptOldIds=new Set(['S-05-15','S-14-03']);
  const persistProgress=id=>{const p=courseProgress.get(id);if(consent&&M.persist(storage,p,true,progressKey(id)))knownRaw.set(progressKey(id),JSON.stringify(p));};
  // Sorularının bir kısmı başka sete taşınmış yarım çalışma, kalan birkaç soruyla açılmaz.
  function dropSplitRun(from,ids){
    const source=courseProgress.get(from),runIds=source.activeRun?.ids;
    if(!Array.isArray(runIds)||source.activeRun.finished)return;
    const cut=from==='ornek-hadis-metinleri'&&runIds.length>1&&runIds.every(id=>keptOldIds.has(id));
    if(!cut&&!runIds.some(id=>ids.has(id)))return;
    delete source.activeRun;persistProgress(from);
  }
  function moveSplitProgress(from){
    const to=splitCourses.get(from),ids=new Set(datasets[to].questions.map(q=>q.id));
    const source=courseProgress.get(from);
    dropSplitRun(from,ids);
    const moved=Object.keys(source.records).filter(id=>ids.has(id)),marks=source.bookmarks.filter(id=>ids.has(id));
    // Yalnız taşınan sorulardan oluşan eski denemeler de sorularla birlikte gider.
    const past=(source.history||[]).filter(entry=>entry?.ids?.length&&entry.ids.every(id=>ids.has(id)));
    if(!moved.length&&!marks.length&&!past.length)return;
    const target=loadCourseProgress(to);
    for(const id of moved){
      const record=source.records[id],other=target.records[id];
      if(!other||(record?.lastAt||0)>(other?.lastAt||0))target.records[id]=record;
      delete source.records[id];
    }
    target.bookmarks=[...new Set([...target.bookmarks,...marks])];
    source.bookmarks=source.bookmarks.filter(id=>!ids.has(id));
    if(source.studyPosition&&ids.has(source.studyPosition.id))delete source.studyPosition;
    if(past.length){
      target.history=[...new Map([...target.history,...past].map(e=>[e.at+'/'+e.type,e])).values()].sort((a,b)=>a.at-b.at);
      source.history=source.history.filter(entry=>!past.includes(entry));
    }
    persistProgress(from);persistProgress(to);
  }
  // Kaldırılan Sınava hazırlık sayfasındaki cevaplar, aynı soruların ana set kayıtlarına aktarılır.
  function movePreparationAnswers(progress){
    const answers=progress.examPreparation?.answers;
    if(!answers)return;
    const byId=new Map(datasets['ornek-hadis-metinleri'].questions.map(q=>[q.id,q]));
    for(const [key,letter] of Object.entries(answers)){
      const [week,number]=key.split('-').map(Number),q=byId.get(`OHM-${String(week).padStart(2,'0')}-${String(number).padStart(2,'0')}`);
      const choice='ABCD'.indexOf(letter);
      if(q&&choice>=0&&!progress.records[q.id])M.record(progress,q,choice,0);
    }
    delete progress.examPreparation;
    if(consent&&M.persist(storage,progress,true,progressKey('ornek-hadis-metinleri')))knownRaw.set(progressKey('ornek-hadis-metinleri'),JSON.stringify(progress));
  }
  function loadCourseProgress(id){
    if(!courseProgress.has(id)){
      const progress=consent?loadStored(id,progressKey(id)).state:M.empty(datasets[id].version);
      if(consent)knownRaw.set(progressKey(id),readRaw(progressKey(id)));
      courseProgress.set(id,progress);
      if(splitCourses.has(id))moveSplitProgress(id);
      if(id==='ornek-hadis-metinleri')movePreparationAnswers(progress);
      if(movedFrom.has(id))loadCourseProgress(movedFrom.get(id));
    }
    return courseProgress.get(id);
  }
  function mergeProgress(stored,local,keepLocal){
    for(const [id,record] of Object.entries(local.records||{})){
      const other=stored.records[id];
      if(!other||(record?.lastAt||0)>(other?.lastAt||0))stored.records[id]=record;
    }
    if(keepLocal){
      stored.bookmarks=[...new Set([...stored.bookmarks,...(local.bookmarks||[])])];
      if((local.history?.length||0)>(stored.history?.length||0))stored.history=local.history;
      if(Object.hasOwn(local,'activeRun'))stored.activeRun=local.activeRun;
      if(local.studyPosition)stored.studyPosition=local.studyPosition;
      if(local.examPreparation)stored.examPreparation={...stored.examPreparation,...local.examPreparation,
        answers:{...stored.examPreparation?.answers,...local.examPreparation.answers}};
    }
    stored.theme=local.theme||stored.theme;
    return stored;
  }
  function syncCourse(id,keepLocal=false){
    const key=progressKey(id),local=courseProgress.get(id),raw=readRaw(key);
    if(!local||raw===null||raw===knownRaw.get(key))return false;
    const merged=mergeProgress(loadStored(id,key).state,local,keepLocal);
    if(id===defaultCourse)moveLegacyProgress(merged);
    knownRaw.set(key,raw);
    courseProgress.set(id,merged);
    if(splitCourses.has(id))moveSplitProgress(id);
    if(id===activeCourse){state=merged;if(!keepLocal)run=restoreRun(state.activeRun);}
    else if(!keepLocal)courseRuns.delete(id);
    return true;
  }
  function syncFromOtherTabs(key=null){
    let changed=false;
    const enabled=!consent&&readRaw('muskam-consent')==='yes';
    if(enabled)consent=true;
    if(!consent)return;
    for(const id of [...courseProgress.keys()])if(!key||key===progressKey(id))changed=syncCourse(id)||changed;
    if(enabled)save(true);
    if(!changed&&!enabled)return;
    refreshChrome();
    if(!document.getElementById('confirm-dialog')?.open&&!coursePicker?.open)render(false);
  }
  function moveLegacyProgress(from){
    if(!extraQuestionSets.has(dinBilimExtraId))return false;
    const oldIds=new Set(legacy.questions.map(q=>q.id));
    const oldRun=from.activeRun,position=from.studyPosition;
    const legacyRun=oldRun&&Array.isArray(oldRun.ids)&&oldRun.ids.length&&oldRun.ids.every(id=>oldIds.has(id));
    const moved=Object.keys(from.records).filter(id=>oldIds.has(id));
    const marks=from.bookmarks.filter(id=>oldIds.has(id));
    const legacyPosition=position&&oldIds.has(position.id);
    if(!moved.length&&!marks.length&&!legacyRun&&!legacyPosition)return false;
    const target=loadCourseProgress(dinBilimExtraId);
    for(const id of moved){
      const record=from.records[id],other=target.records[legacyId(id)];
      if(!other||(record?.lastAt||0)>(other?.lastAt||0))target.records[legacyId(id)]=record;
      delete from.records[id];
    }
    target.bookmarks=[...new Set([...target.bookmarks,...marks.map(legacyId)])];
    from.bookmarks=from.bookmarks.filter(id=>!oldIds.has(id));
    const mapKeys=entries=>Object.fromEntries(Object.entries(entries||{}).map(([id,value])=>[legacyId(id),value]));
    if(legacyRun){
      if(!target.activeRun||target.activeRun.finished)target.activeRun={...oldRun,ids:oldRun.ids.map(legacyId),answers:mapKeys(oldRun.answers),
        times:mapKeys(oldRun.times),flags:(oldRun.flags||[]).map(legacyId),...(oldRun.recordBaselines?{recordBaselines:mapKeys(oldRun.recordBaselines)}:{})};
      delete from.activeRun;
    }
    if(legacyPosition){
      if(!target.studyPosition)target.studyPosition={...position,id:legacyId(position.id)};
      delete from.studyPosition;
    }
    return true;
  }
  if(revisedPreparation&&consent&&M.persist(storage,state,true,progressKey(defaultCourse)))knownRaw.set(progressKey(defaultCourse),JSON.stringify(state));
  if(moveLegacyProgress(state)){
    run=restoreRun(state.activeRun);
    if(consent){
      for(const id of [defaultCourse,dinBilimExtraId]){
        const progress=courseProgress.get(id);
        if(M.persist(storage,progress,true,progressKey(id)))knownRaw.set(progressKey(id),JSON.stringify(progress));
      }
    }
  }
  function activateCourse(id){
    if(id===activeCourse)return;
    if(run&&!run.finished)M.tick(run);
    save();courseRuns.set(activeCourse,run);
    activeCourse=id;
    D=datasets[id];
    state=loadCourseProgress(id);
    loadQuestions();
    run=courseRuns.has(id)?courseRuns.get(id):restoreRun(state.activeRun);
    if(run&&!run.finished){if(run.type==='exam')M.tick(run);else run.tickAt=Date.now();}
    bankStatus='';
    bankWeeks.clear();
    extraBankTopics.clear();
    bankSources.clear();
    bankSources.add('main');
    examWeeks.clear();
    examExtraTopics.clear();examPrepWeeks.clear();examSources.clear();examSources.add('main');
    examConfig={topic:'',count:Math.min(20,D.questions.length),minutes:0};
    teacherContext=null;
    lessonLevel=1;
  }
  const icon=(name)=>{const paths={home:'M3 10 10 4l7 6v8H6v-8M8 18v-6h4v6',bolt:'M11 2 4 12h6l-1 7 7-11h-6z',book:'M10 5C6 2 2 4 2 4v14s4-2 8 1c4-3 8-1 8-1V4s-4-2-8 1ZM10 5v14',grid:'M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z',exam:'M6 4H3v14h14V4h-3M7 2h6v4H7zM6 10h8M6 14h5',wrong:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM7 7l6 6M13 7l-6 6',save:'M5 3h10v15l-5-3-5 3z',chart:'M3 3v14h15M7 13V9M11 13V5M15 13V8',moon:'M16 12A7 7 0 0 1 8 3a7 7 0 1 0 8 9Z',sun:'M10 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM10 1v2M10 17v2M1 10h2M17 10h2M4 4l1 1M15 15l1 1M4 16l1-1M15 5l1-1',arrow:'M4 10h12M11 5l5 5-5 5',flag:'M4 19V3h11l-2 4 2 4H4',back:'M15 10H4M9 5l-5 5 5 5',check:'M4 10l4 4 8-9'};return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${paths[name]||paths.book}"/></svg>`;};
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rich=s=>esc(s).replace(/\p{Script=Arabic}[\p{Script=Arabic}\p{M}\u200c\u200d]*(?:[ \t]+\p{Script=Arabic}[\p{Script=Arabic}\p{M}\u200c\u200d]*)*/gu,x=>`<bdi lang="ar" dir="rtl">\u2067${x}\u2069</bdi>`);
  const btn=(label,action,id='',cls='primary')=>`<button class="${cls}" data-action="${action}"${id?` data-id="${esc(id)}"`:''}>${label}</button>`;
  const time=s=>{s=Math.max(0,Math.floor(s));return `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;};
  const date=ms=>new Date(ms).toLocaleDateString('tr-TR',{day:'numeric',month:'short'});
  const wrongIds=(dataset=D,progress=state)=>dataset.questions.filter(q=>progress.records[q.id]?.lastCorrect===false).map(q=>q.id);
  function save(allCourses=false,clearStorage=false){
    if(run||Object.hasOwn(state,'activeRun'))state.activeRun=run;
    if(!consent&&!clearStorage){refreshChrome();return true;}
    const ids=allCourses?(consent?[...courseProgress.keys()]:Object.keys(datasets)):[activeCourse];
    let saved=true;
    for(const id of ids){
      if(consent)syncCourse(id,true);
      const progress=courseProgress.get(id);
      if(progress)progress.theme=theme;
      if(!M.persist(storage,progress,consent,progressKey(id)))saved=false;
      else if(consent&&progress)knownRaw.set(progressKey(id),JSON.stringify(progress));
    }
    if(!consent)knownRaw.clear();
    if(!saved)toast('Yeni değişiklik kaydedilemedi. Önceki kayıtlar korunuyor; tarayıcıda yeterli alan olduğundan emin ol.');
    refreshChrome();
    return saved;
  }
  function finishBackgroundExams(){
    for(const [id,examRun] of courseRuns){
      if(id===activeCourse||!examRun||examRun.finished||examRun.type!=='exam'||!examRun.deadline||Date.now()<examRun.deadline)continue;
      const dataset=datasets[id],progress=loadCourseProgress(id);
      const questions=Object.fromEntries(courseQuestions(dataset).map(q=>[q.id,q]));
      const extraId=extraSetsByCourse.get(id),extra=datasets[extraId];
      if(extra)for(const q of extra.questions)questions['extra:'+q.id]={...q,id:'extra:'+q.id,originalId:q.id,owner:extraId,topic:'extra:'+q.topic};
      M.finish(examRun,progress,questions);
      for(const qid of examRun.ids){const q=questions[qid];if(q.owner&&Object.hasOwn(examRun.answers,qid)){
        const extraProgress=loadCourseProgress(q.owner);
        M.record(extraProgress,{...q,id:q.originalId},examRun.answers[qid],examRun.times[qid]||0);
        delete progress.records[qid];if(consent)M.persist(storage,extraProgress,true,progressKey(q.owner));
      }}
      progress.activeRun=examRun;
      if(consent&&!M.persist(storage,progress,true,progressKey(id)))toast('Deneme sonucu kaydedilemedi. Tarayıcı depolama alanını kontrol et.');
    }
  }
  function toast(text){const el=document.getElementById('toast');el.textContent=text;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),4000);}
  function confirm(title,text,callback){const dialog=document.getElementById('confirm-dialog');document.getElementById('confirm-title').textContent=title;document.getElementById('confirm-text').textContent=text;confirmAction=callback;dialog.showModal();}
  const backLink=(href,label)=>`<a class="back-link" href="${esc(href)}"><span class="back-link-icon">${icon('back')}</span>${esc(label)}</a>`;
  const practicePath=(path,id=activeCourse)=>id===defaultCourse?path:`ders/${id}/${path}`;
  const practiceHref=(path,id=activeCourse)=>'#'+practicePath(path,id);
  function navigate(path){location.hash=practicePath(path);}
  const hasCourseQuestions=id=>Object.hasOwn(datasets,id)&&datasets[id].questions.length>0;
  const coursePath=id=>hasCourseQuestions(id)?practicePath(datasets[id].noAcademy?'bank':'academy',id):`sorular/${id}`;
  function courseCount(id){
    if(!hasCourseQuestions(id))return 'Soru seti henüz yok';
    const count=`${datasets[id].questions.length} soru`;
    const extraId=listsExtras(id)&&extraSetsByCourse.get(id);
    const extraCount=datasets[extraId]?.questions.length||0;
    return extraCount?`${count} · ${extraCount} ek soru`:count;
  }
  const catalogId=()=>D.parentCourse??activeCourse;
  const isExtraSet=()=>catalogId()!==activeCourse;
  const inExtraQuestions=()=>extraQuestionSets.has(activeCourse);
  const courseTitle=(showSet=true)=>esc(courseById.get(catalogId()).toLocaleUpperCase('tr-TR'))+
    (showSet&&isExtraSet()?' · EK SORULAR':'');
  const navItems=[
    ['quick','bolt','Tek tek soru çöz'],
    ['academy','book','Haftalara göre sorular'],['exam','exam','Deneme sınavı'],
    ['bank','grid','Tüm sorular'],['wrong','wrong','Yanlışlarım'],
    ['saved','save','Tekrar defterim'],['analysis','chart','Başarı analizi']
  ];
  let menuOpen=false;
  let bankFiltersOpen=false;
  function setBankFilters(open,restoreFocus=false){
    bankFiltersOpen=open;
    document.documentElement.dataset.bankFilters=open?'open':'closed';
    filterToggle.setAttribute('aria-expanded',String(open));
    if(open)setCourseMenu(false);
    if(restoreFocus)filterToggle.focus();
  }
  function setCourseMenu(open,restoreFocus=false){
    menuOpen=open;
    if(open)setBankFilters(false);
    menuToggle.setAttribute('aria-expanded',String(open));
    for(const button of document.querySelectorAll?.('[data-action="run-menu"]')||[])button.setAttribute('aria-expanded',String(open));
    if(restoreFocus)(menuToggle.getClientRects().length?menuToggle:document.querySelector('[data-action="run-menu"]')||menuToggle).focus();
  }
  const practicePages = new Set(['quick','academy','lesson','bank','extras','exam','sinav-hazirligi','wrong','saved','analysis','settings','about','run','result','review','inspect','history']);
  function refreshChrome(){
    const page=route.split('/')[0];
    filterToggle.hidden=!['bank','about'].includes(page);
    document.documentElement.dataset.page=page;
    const inPractice=practicePages.has(page);
    document.documentElement.dataset.view=inPractice?'practice':'portal';
    document.getElementById('archive-nav').setAttribute('aria-current',page==='dersler'?'page':'false');
    document.getElementById('practice-nav').setAttribute('aria-current',page==='sorular'||inPractice?'page':'false');
    document.getElementById('home-nav').setAttribute('aria-current',page==='home'?'page':'false');
    let active=page;
    if(active==='lesson')active='academy';
    if(active==='sinav-hazirligi')active='academy';
    if(active==='history')active='analysis';
    if(['run','result','review'].includes(active))active=run?.type==='exam'?'exam':'quick';
    const navLink=([id,ic,label],course,count=0,current='')=>{
      return `<a href="${practiceHref(id,course)}"${current?` class="active" aria-current="${current}"`:''}>${icon(ic)}<span>${label}</span>${count?`<span class="nav-count">${count}</span>`:''}</a>`;
    };
    const parentId=catalogId(),navCourse=inExtraQuestions()?activeCourse:parentId;
    if(inPractice){
      const mainSet=datasets[navCourse],mainProgress=loadCourseProgress(navCourse);
      const wrongCount=wrongIds(mainSet,mainProgress).length;
      const courseNav=navItems.flatMap(item=>{
        if(inExtraQuestions()&&item[0]==='academy')return [['academy','book','Ek soru başlıkları']];
        if(mainSet.noAcademy&&item[0]==='academy')return [];
        return [item];
      });
      navigation.innerHTML=courseNav.map(([id,ic,label])=>{
        const otherCount=listsExtras(navCourse)?datasets[extraSetsByCourse.get(navCourse)].questions.length:0;
        const count=id==='bank'?mainSet.questions.length+otherCount:id==='wrong'?wrongCount:0;
        const name=id==='academy'&&!mainSet.weekly?'Akademi':label;
        const current=navCourse===activeCourse&&id===active?'page':'';
        const divider=id==='wrong'?'<div class="nav-divider" aria-hidden="true"></div>':'';
        return divider+navLink([id,ic,name],navCourse,count,current);
      }).join('');
    }else navigation.innerHTML='';
    extraNavigation.hidden=true;
    extraNavigation.innerHTML='';
    const courseName=courseById.get(parentId);
    document.getElementById('current-course-name').textContent=courseName;
    document.getElementById('course-switch').setAttribute('aria-label',courseName+', ders değiştir');
    document.getElementById('course-switch-caption').textContent=isExtraSet()?'Ek sorular · Değiştir':'Ders değiştir';
    const settings=document.getElementById('course-settings');
    settings.setAttribute('href',practiceHref('settings'));
    settings.setAttribute('aria-current',active==='settings'?'page':'false');
    document.getElementById('footer-settings').setAttribute('href',practiceHref('settings'));
    const storageStatus=document.getElementById('storage-status');
    storageStatus.textContent=consent?'Bu tarayıcıda kayıt açık':'Yalnızca bu oturum';
    storageStatus.dataset.saved=String(consent);
    document.documentElement.dataset.theme=theme;
    const themeButton=document.getElementById('theme');
    themeButton.hidden=page!=='home';
    themeButton.innerHTML=icon(theme==='dark'?'sun':'moon');
    themeButton.setAttribute('aria-label',theme==='dark'?'Açık temayı aç':'Koyu temayı aç');
  }
  const heading=(label,title,text='',extra='')=>`<div class="page-head">${label?`<div class="eyebrow">${label}</div>`:''}<div class="heading-row"><h1>${title}</h1>${extra}</div>${text?`<p>${text}</p>`:''}</div>`;
  const emptyContent=(label,title,text)=>heading(label,title)+`<div class="empty"><p>${text}</p></div>`;
  const stats=items=>`<div class="stat-grid">${items.map(([value,label])=>`<div class="stat"><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>`;
  const originalImage=(url,alt)=>`<img class="original-source-image" src="${esc(url)}" alt="${esc(alt)}" loading="lazy">`;
  const questionContent=q=>q.sourceImage?originalImage(q.sourceImage,`${q.number}. sorunun PDF görüntüsü`):q.preparation||q.arabicStem?`<span class="prep-exam-stem" lang="ar" dir="rtl">${esc(q.stem)}</span>`:rich(q.stem);
  const lessonLabel=i=>`${i+1}. Ders`;
  function weekQuestions(id){
    return D.questions.filter(q=>q.topic===id);
  }
  function weekCard(name,href,solved,total){
    const percent=total?solved/total*100:0;
    return `<a class="week-card${total&&solved===total?' is-done':''}" href="${href}">
        <span class="week-card-title"><strong>${esc(name)}</strong>${icon('arrow')}</span>
        <span class="week-card-count">${solved}/${total}<span class="week-card-word"> çözüldü</span></span>
        <span class="progress" aria-hidden="true"><span style="width:${percent}%"></span></span>
      </a>`;
  }
  function weeklyCard(topic,questions,progress,course=activeCourse){
    return weekCard(topic.name,practiceHref('lesson/'+topic.id,course),questions.filter(q=>progress.records[q.id]).length,questions.length);
  }
  function weekCards(){
    const cards=D.topics.map(t=>{
      const questions=D.questions.filter(q=>q.topic===t.id);
      return weekCard(t.shortName||t.name,practiceHref('lesson/'+t.id),questions.filter(q=>state.records[q.id]).length,questions.length);
    });
    const groups=[...new Set(D.topics.map(t=>t.group).filter(Boolean))];
    if(groups.length)return groups.map(group=>`<h2 class="week-sets-title">${esc(group)}</h2><div class="week-grid">${
      cards.filter((_card,index)=>D.topics[index].group===group).join('')}</div>`).join('');
    const extraId=extraSetsByCourse.get(activeCourse), extra=datasets[extraId], sets=[];
    if(!inPreparation()&&!isExtraSet()&&activeCourse===defaultCourse&&extra){
      const progress=loadCourseProgress(extraId);
      for(const id of ['50-calisma-sorusu-gruba-atilan','245-soru-bankasi']){
        const topic=extra.topics.find(t=>t.id===id);
        if(!topic)continue;
        const questions=extra.questions.filter(q=>q.topic===topic.id);
        sets.push(weekCard(topic.name,practiceHref('lesson/'+topic.id,extraId),questions.filter(q=>progress.records[q.id]).length,questions.length));
      }
    }
    return `<div class="week-grid">${cards.join('')}</div>`+
      (sets.length?`<h2 class="week-sets-title">Gruba atılan soru setleri</h2><div class="week-grid week-sets">${sets.join('')}</div>`:'');
  }
  function runContinuation(){
    if(!run||run.finished)return null;
    return {question:lookup[run.ids[run.index]],index:run.index};
  }
  function singleWeekRun(){
    if(!D.weekly||run?.type!=='quick'||!run.ids.length)return false;
    const first=lookup[run.ids[0]];
    return !!first&&!first.owner&&run.ids.every(id=>lookup[id]&&!lookup[id].owner&&lookup[id].topic===first.topic);
  }
  function runQuestionNumber(index){
    return singleWeekRun()?lookup[run.ids[index]].number:index+1;
  }
  function weekContinuation(id){
    const questions=weekQuestions(id);
    const fromList=state.studyPosition?.kind==='list'&&lookup[state.studyPosition.id]?.topic===id;
    if(!fromList&&run?.type==='quick'&&!run.finished&&run.ids.every(qid=>lookup[qid]?.topic===id))return runContinuation();
    const pending=questions.filter(q=>!state.records[q.id]);
    return pending.length?{question:pending[0],ids:pending.map(q=>q.id)}:null;
  }
  function weekSolveLabel(id){
    const next=weekContinuation(id),questions=weekQuestions(id);
    if(!next)return 'Soruları yeniden çöz';
    if(next.index!==undefined)return `${runQuestionNumber(next.index)}. sorudan devam et`;
    return next.ids.length===questions.length?'Soruları sırayla çöz':`Kalan ${next.ids.length} soruyu çöz`;
  }
  function continuation(){
    if(run?.type==='exam'&&!run.finished)return runContinuation();
    if(state.studyPosition?.kind==='run'&&run&&!run.finished)return runContinuation();
    let latest=null;
    for(const q of D.questions){
      const record=state.records[q.id];
      if(record&&(!latest||(record.lastAt??0)>=(state.records[latest.id].lastAt??0)))latest=q;
    }
    const listed=state.studyPosition?.kind==='list'&&D.questions.find(q=>q.id===state.studyPosition.id);
    if(listed)latest=listed;
    if(!listed&&run&&!run.finished&&(!latest||(state.records[latest.id].lastAt??0)<=(run.activityAt??run.startedAt)))return runContinuation();
    if(!latest)return null;
    const startWeek=D.topics.findIndex(t=>t.id===latest.topic);
    const weeks=[...D.topics.slice(startWeek),...D.topics.slice(0,startWeek)];
    for(const {id} of weeks){
      const pending=D.questions.filter(q=>q.topic===id&&!state.records[q.id]);
      if(pending.length)return {question:pending[0],ids:pending.map(q=>q.id)};
    }
    return null;
  }
  const prayers = window.PAYLASIM_PRAYERS;
  let prayerIndex = -1;
  function nextPrayer() {
    if (prayerIndex < 0) {
      try {
        const saved = window.localStorage.getItem('dua-card-index');
        const last = saved === null ? NaN : Number(saved);
        prayerIndex = Number.isInteger(last) && last >= 0 && last < prayers.length
          ? last : Math.floor(Math.random() * prayers.length);
      } catch { prayerIndex = Math.floor(Math.random() * prayers.length); }
    }
    prayerIndex = (prayerIndex + 1) % prayers.length;
    try { window.localStorage.setItem('dua-card-index', String(prayerIndex)); } catch {}
    return prayers[prayerIndex];
  }
  function prayerContent(prayer) {
    return `<span class="ayet-sus" aria-hidden="true"><span></span></span>
      <span class="ayet-arapca${prayer.arabic.length > 70 ? ' uzun' : ''}" lang="ar" dir="rtl">${esc(prayer.arabic)}</span>
      <span class="ayet-anlam">“${esc(prayer.meaning)}”</span>
      <span class="ayet-kaynak">${esc(prayer.source)}</span>
      <span class="ayet-ipucu" aria-hidden="true">Başka bir dua için dokun <span>↻</span></span>`;
  }
  const examSchedule = [
    ['18.12.2026', 'Cuma', '18:00–18:25', 'İslam Ticaret Hukuku'],
    ['19.12.2026', 'Cumartesi', '11:00–11:25', 'Batı’da İslam Araştırmaları'],
    ['19.12.2026', 'Cumartesi', '12:00–12:25', 'Örnek Hadis Metinleri'],
    ['25.12.2026', 'Cuma', '20:00–20:25', 'Din-Bilim İlişkisi'],
    ['26.12.2026', 'Cumartesi', '12:00–12:25', 'Klasik ve Çağdaş İslami Dinî Akımlar'],
    ['26.12.2026', 'Cumartesi', '13:00–13:25', 'Güncel Fıkhî Problemler']
  ];
  function examTable(rows){
    return `<div class="exam-table-card"><table aria-labelledby="exam-calendar-title">
      <colgroup><col class="exam-date"><col class="exam-day"><col class="exam-time"><col></colgroup>
      <thead><tr>${['Tarih','Gün','Saat','Ders'].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row=>`<tr>${row.map(value=>`<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }
  function examCalendar(){
    return `<section class="exam-calendar" aria-labelledby="exam-calendar-title">
      <h2 id="exam-calendar-title"><span>3.</span> Sınıf Sınav Takvimi</h2>
      ${examTable(examSchedule.slice(0,3))}
      <div class="exam-calendar-divider" aria-hidden="true"><span></span></div>
      ${examTable(examSchedule.slice(3))}
    </section>`;
  }
  // Kapanış duyurusu: Tamam'a basan ziyaretçiye bir daha kendiliğinden açılmaz.
  const closingNotice=document.getElementById('closing-notice'),closingNoticeKey='closing-notice-seen';
  let closingNoticeSeen=readRaw(closingNoticeKey)==='1';
  function dismissClosingNotice(){
    closingNoticeSeen=true;
    try{storage.setItem(closingNoticeKey,'1');}catch{}
    if(closingNotice.open)closingNotice.close();
  }
  function showClosingNotice(){if(!closingNotice.open)closingNotice.showModal();}
  function home(){
    main.innerHTML=`<button type="button" class="closing-open" data-action="closing-notice" aria-haspopup="dialog"><span class="closing-mark" aria-hidden="true">!</span><span>Site 26 Aralık’ta kapatılacaktır.</span></button>
    <section class="portal-intro">
      <h1><span class="portal-grade">3</span>. Sınıf <em>Dersleri</em></h1>
    </section>
    <div class="entry-grid">
      <a class="entry-card" href="#dersler">
        <h2>Ders <span>Dosyaları</span></h2>
        <ul class="entry-details"><li>Ders notları</li><li>Çalışma dosyaları</li><li class="entry-sub">Sınav çalışma dosyaları</li></ul>
        <span class="entry-go" aria-hidden="true">${icon('arrow')}</span>
      </a>
      <a class="entry-card entry-card-questions" href="#sorular">
        <h2>Çalışma <span>Soruları</span></h2>
        <ul class="entry-details"><li>Haftalık sorular</li><li>Denemeler</li><li>Tekrar</li></ul>
        <span class="entry-go" aria-hidden="true">${icon('arrow')}</span>
      </a>
    </div>
    <section class="ayet-karti" aria-label="Dua kartı">
      <button type="button" class="dua-degistir" data-action="next-prayer" aria-label="Başka bir dua göster">
        <span class="dua-icerik" aria-live="polite" aria-atomic="true">${prayerContent(nextPrayer())}</span>
      </button>
      <div class="dua-islemler">
        <button type="button" class="dua-kopyala" data-action="toggle-prayer-copy" aria-label="Kopyalama seçenekleri" aria-expanded="false" aria-controls="prayer-copy-menu" title="Kopyala"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2"></rect><path d="M16 8V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1"></path></svg></button>
        <div class="dua-kopya-menu" id="prayer-copy-menu" hidden><strong>Seçenekler</strong>
          <button type="button" data-action="copy-prayer-image"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="8" cy="9" r="1.5"></circle><path d="m4 17 5-5 4 4 3-3 4 4"></path></svg>Kart olarak kopyala</button>
          <button type="button" data-action="copy-prayer-text"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2"></rect><path d="M16 8V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1"></path></svg>Metin olarak kopyala</button>
          <button type="button" data-action="download-prayer-image"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v3h14v-3"></path></svg>Dua kartını indir</button>
        </div>
        <div class="dua-kart-yardim" id="prayer-image-help" hidden>
          <p id="prayer-image-message" role="status"></p>
          <div><button type="button" data-action="save-prayer-image">Kartı kaydet</button></div>
        </div>
      </div>
    </section>${examCalendar()}`;
    if(!closingNoticeSeen)showClosingNotice();
  }

  function extraQuestionCards(){
    return [...extraQuestionSets].map(([id,name])=>`<a class="course-card" href="#${practicePath('academy',id)}">
        <div><h2>${esc(name)}</h2><span class="course-card-meta">${datasets[id].questions.length} soru</span></div>
        <span class="course-card-arrow">${icon('arrow')}</span></a>`).join('');
  }
  function chooseCourse(id){
    if(id==='ek-sorular'){
      main.innerHTML=backLink('#sorular','Ders listesine dön')+'<h1 class="course-list-heading">Ek Sorular</h1>'+
        questionBulk('questions/extra/all','Tüm ek sorular')+
        (extraQuestionSets.size?`<section class="course-grid" aria-label="Ek soru listesi">${extraQuestionCards()}</section>`
          :'<div class="empty"><p>Henüz ek soru eklenmedi.</p></div>');
      return;
    }
    const inExtras=id==='ek-dersler';
    const course=courseById.get(id);
    if(course){
      const isExtra=extraCourseIds.has(id);
      const back=isExtra?'#sorular/ek-dersler':'#sorular';
      const archive=isExtra?'ek-dersler/':'';
      main.innerHTML=backLink(back,isExtra?'Ek derslere dön':'Ders listesine dön')+
        heading('ÇALIŞMA SORULARI',esc(course),'',`<button class="secondary" type="button" data-action="switch-course" data-id="${esc(id)}" aria-haspopup="dialog" aria-controls="course-picker">Ders değiştir</button>`)+
        `<div class="empty"><p>Bu dersin çalışma soruları henüz eklenmedi.</p>
          <a class="secondary" href="#dersler/${archive}${id}">Ders dosyalarını aç</a></div>`;
      return;
    }
    const courseCard=([id,name])=>`<a class="course-card" href="#${coursePath(id)}">
        <div><h2>${esc(name)}</h2><span class="course-card-meta">${courseCount(id)}</span></div>
        <span class="course-card-arrow">${icon('arrow')}</span></a>`;
    const cards=courses.filter(([id])=>extraCourseIds.has(id)===inExtras).map(courseCard).join('');
    // Ek dersler, Ders Dosyaları listesindeki gibi krem kutu içinde ayrı kutulardır.
    const extraCourses=`<section class="extras-group" aria-labelledby="extra-courses-title">
      <h2 id="extra-courses-title">Ek Dersler</h2>
      <div class="course-grid">${courses.filter(([courseId])=>extraCourseIds.has(courseId)).map(courseCard).join('')}</div>
    </section>`;
    const questionRows=[...extraQuestionSets].map(([setId,name])=>
      `<li><a href="#${practicePath('academy',setId)}"><span>${esc(name)}</span>${icon('arrow')}</a></li>`).join('');
    const extras=`<div class="extra-sections extra-sections-single">
      <section class="extra-panel" aria-labelledby="extra-questions-title">
        <div class="extra-panel-head"><h2 id="extra-questions-title">Ek Sorular</h2></div>
        ${questionRows?`<ul>${questionRows}</ul>`:'<p class="extra-panel-empty">Henüz ek soru eklenmedi.</p>'}
      </section>
    </div>`;
    main.innerHTML=(inExtras?backLink('#sorular','Ders listesine dön'):'')+
      `<h1 class="course-list-heading">${inExtras?'Ek Dersler':'Çalışma Soruları'}</h1>`+
      questionBulk(inExtras?'questions/extra-courses':'questions/all',inExtras?'Ek derslerin soruları':'Tüm derslerin soruları')+
      `<section class="course-grid" aria-label="Ders listesi">${cards}${inExtras?'':extraCourses}</section>${inExtras?'':extras}`;
  }

  function openCoursePicker(currentCourse=inExtraQuestions()?activeCourse:catalogId()){
    if(coursePicker.open)return;
    function courseGroup(title,extras){
      const options=courses.filter(([id])=>extraCourseIds.has(id)===extras).map(([id,name])=>{
        const label=`<span><strong>${esc(name)}</strong><small>${courseCount(id)}</small></span>`;
        const row=id===currentCourse
          ?`<button type="button" class="course-picker-option is-current" aria-current="true" data-picker-current>${label}<span class="tag">Açık ders</span></button>`
          :`<a class="course-picker-option" href="#${coursePath(id)}">${label}${icon('arrow')}</a>`;
        return `<li>${row}</li>`;
      }).join('');
      return `<section class="course-picker-group"><h3>${title}</h3><ul>${options}</ul></section>`;
    }
    const extraOptions=[...extraQuestionSets].map(([id,name])=>{
      const label=`<span><strong>${esc(name)}</strong><small>${datasets[id].questions.length} soru</small></span>`;
      return `<li>${id===currentCourse?`<button type="button" class="course-picker-option is-current" aria-current="true" data-picker-current>${label}<span class="tag">Açık</span></button>`
        :`<a class="course-picker-option" href="#${practicePath('academy',id)}">${label}${icon('arrow')}</a>`}</li>`;
    }).join('');
    document.getElementById('course-picker-options').innerHTML=courseGroup('Dersler',false)+courseGroup('Ek Dersler',true)+
      (extraOptions?`<section class="course-picker-group"><h3>Ek Sorular</h3><ul>${extraOptions}</ul></section>`:'');
    coursePicker.scrollTop=0;
    coursePicker.showModal();
  }

  function studyControls(){
    const canResume=D.weekly?continuation():run&&!run.finished;
    const resumeLabel=run?.type==='exam'&&!run.finished?'Denemeye devam et':canResume&&D.weekly
      ?`${esc(canResume.question.topicName)} · ${canResume.ids?`Kalan ${canResume.ids.length} soruyu çöz`:`${runQuestionNumber(canResume.index)}. sorudan devam et`}`
      :'Kaldığın yerden devam et';
    return `<div class="study-controls">
      ${!consent?`<label class="device-save" for="remember">
        <span><strong>${rememberLabel}</strong><small class="sr-only" id="remember-location">Cevapların ve devam eden çalışmaların bu cihazın tarayıcısında saklanır. Sayfayı kapatıp açtığında kaldığın yerden devam edebilirsin. Gizlilik ve tercihlerden kapatabilirsin.</small></span>
        <input class="toggle" id="remember" type="checkbox" aria-label="${rememberLabel}" aria-describedby="remember-location"${consent?' checked':''}>
      </label>`:''}
      ${canResume?btn(`${resumeLabel} ${icon('arrow')}`,'resume'):''}
    </div>`;
  }
  // Örnek Hadis Metinleri: sınav açıklaması ve sınav sorularının Word/PDF dosyaları haftalık sayfanın başında durur.
  function ornekHadisExamInfo(){
    const base='./materials/ornek-hadis-metinleri/sinav-hazirligi/';
    const filename=encodeURIComponent('Örnek Hadis Metinleri Sınav Soruları');
    const pdf=base+filename+'.pdf', word=base+filename+'.docx';
    const viewer='./dersler/pdf.html?file='+encodeURIComponent(pdf)+'&back='+encodeURIComponent(practiceHref('academy','ornek-hadis-metinleri'));
    return `<section class="panel prep-toolbar">
      <div class="prep-downloads"><a class="secondary" href="${viewer}">PDF aç</a><a class="secondary" href="${pdf}" download>PDF indir</a><a class="secondary" href="${esc(window.EXAM_PREPARATION_WORD_URL||word)}" download>Word indir</a></div>
        <details class="exam-format">
          <summary><span>Sınav nasıl olacak?</span><span class="exam-format-toggle" aria-hidden="true"><span class="exam-format-show">Göster</span><span class="exam-format-hide">Gizle</span><svg viewBox="0 0 20 20"><path d="m5 7 5 5 5-5"></path></svg></span></summary>
          <div class="exam-format-content">
            <p><strong>13. derste yapılan açıklamaya göre</strong> sınavda 20 kısa, dört şıklı soru olacak. Her sorunun tek doğru cevabı var.</p>
            <ul>
              <li><strong>Çeviri ağırlıklı.</strong> Birbirine yakın şıklar arasından Arapça ibarenin kelime dizilişine ve anlamına uygun Türkçeyi seçin. Hocanın verdiği örnekte <bdi lang="ar" dir="rtl">الْيَدُ الْعُلْيَا خَيْرٌ مِنَ الْيَدِ السُّفْلَى</bdi> ifadesi “Üstteki el alttaki elden hayırlıdır” anlamına gelir.</li>
              <li><strong>Sıra sayıları.</strong> Örneğin <bdi lang="ar" dir="rtl">السَّادِسُ وَالْعِشْرُونَ</bdi> “yirmi altıncı” demektir.</li>
              <li><strong>Râvi adları ve kaynak ibareleri.</strong> Câbir b. Abdullah gibi râvi adlarını tanıyın ve Dârimî ile Dârekutnî gibi kaynak adlarını ayırt edin. <bdi lang="ar" dir="rtl">رَوَاهُ مُسْلِمٌ</bdi> ibaresi “Müslim rivayet etti” demektir.</li>
            </ul>
            <p><strong>14. derste yapılan açıklamaya göre:</strong></p>
            <ul>
              <li><strong>Kısa cümlenin tercümesi.</strong> Hadisten kısa ve öz bir cümle verilecek ve “Bu cümlenin Türkçe tercümesi aşağıdakilerden hangisidir?” diye sorulacak. Hocanın ifadesine göre soruların yarısı bu türden olacak.</li>
              <li><strong>Tertibe dikkat.</strong> Doğru şık, Arapçadaki kelime ve cümle sırasını korur. <bdi lang="ar" dir="rtl">رُفِعَتِ الْأَقْلَامُ وَجَفَّتِ الصُّحُفُ</bdi> “Kalemler kaldırıldı ve sayfalar kurudu” demektir. “Sayfalar kurudu ve kalemler kaldırıldı” şıkkı yarı doğrudur ama sıra bozulduğu için cevap değildir. “Kalemler yazmaz oldu ve sayfalar dürüldü” de istenen cevap değildir. Hocanın verdiği diğer örnekte <bdi lang="ar" dir="rtl">إِنَّ اللَّهَ وَمَلَائِكَتَهُ يُصَلُّونَ عَلَى النَّبِيِّ</bdi> ibaresinde Allah önce, melekler sonra gelir. “Melekler ve Allah…” diye başlayan şık yanlıştır.</li>
              <li><strong>Kaynak ve hüküm ibaresi.</strong> <bdi lang="ar" dir="rtl">رَوَاهُ التِّرْمِذِيُّ وَقَالَ: حَدِيثٌ حَسَنٌ صَحِيحٌ</bdi> “Tirmizî rivayet etti ve ‘hasen sahih bir hadistir’ dedi” demektir. “Sahih hasen” diyen şık hatalıdır: önce hasen, sonra sahih gelir. Tirmizî yerine Dârekutnî, Dârekutnî yerine Tirmizî yazan şıklar da yanlıştır.</li>
              <li><strong>Sıra sayıları.</strong> Örneğin <bdi lang="ar" dir="rtl">التَّاسِعُ وَالْعِشْرُونَ</bdi> için 27, 28, 29 ve 30 gibi yakın şıklar verilebilir; doğrusu “yirmi dokuzuncu”dur. Bunun için 1’den 10’a kadar sıra sayılarını iyi bilin: <bdi lang="ar" dir="rtl">الْأَوَّلُ، الثَّانِي، الثَّالِثُ … الْعَاشِرُ</bdi>. Bu sayılardan sonra gelen <bdi lang="ar" dir="rtl">عَشَرَ</bdi> 11–19 arasını, <bdi lang="ar" dir="rtl">وَالْعِشْرُونَ</bdi> ise 21–29 arasını gösterir.</li>
              <li><strong>Ezber sorusu yok.</strong> “Bu hadisi hangi râvi, hangi sahâbî rivayet etti?” gibi ezbere dayanan bir soru sorulmayacak. Verilen metindeki kelime veya ibarenin anlamı sorulacak.</li>
            </ul>
            <p><strong>15. derste yapılan açıklamaya göre:</strong></p>
            <ul>
              <li><strong>30. hadisten sorumlu değilsiniz.</strong> Hoca, son hadis olan zulmün haram kılınmasıyla ilgili kudsî hadisi okuduktan sonra “Bu hadisten sorumlu tutmayacağım” dedi. Sınav 1–29. hadislerden olacak.</li>
              <li><strong>Örnek sorular.</strong> Hoca, sınavda bu soruların aynısının değil benzerinin çıkacağını söyleyerek üç örnek soru gösterdi. Bu sorular 15. Hafta’nın 21–23. sorularıdır.</li>
              <li><strong>Sayılardan birkaç soru.</strong> Örneğin <bdi lang="ar" dir="rtl">التَّاسِعُ وَالْعِشْرُونَ</bdi> ifadesinin hangi sayıya denk geldiği sorulur; şıklarda 16., 19., 26. ve 29. gibi yakın sayılar bulunur. <bdi lang="ar" dir="rtl">عِشْرُونَ</bdi> yirmi demektir; doğrusu “yirmi dokuzuncu”dur.</li>
              <li><strong>Rivayet ibaresinin tercümesi.</strong> <bdi lang="ar" dir="rtl">رَوَاهُ أَحْمَدُ وَالدَّارِمِيُّ</bdi> “Ahmed ve Dârimî onu rivayet etti” demektir. “Dârimî ve Ahmed” diyen şık sırayı bozar; Dârekutnî’yi anan şıklar da ibarede olmayan bir adı getirir. Dârimî ile Dârekutnî ayrı kişilerdir.</li>
              <li><strong>Metinden tertibe uygun tercüme.</strong> <bdi lang="ar" dir="rtl">مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلْيُكْرِمْ ضَيْفَهُ</bdi> “Allah’a ve ahiret gününe iman eden kimse, misafirine ikram etsin” demektir. <bdi lang="ar" dir="rtl">ضَيْفٌ</bdi> misafir, <bdi lang="ar" dir="rtl">جَارٌ</bdi> komşudur; “Ahiret gününe ve Allah’a” diye başlayan şık tertibi bozar.</li>
              <li><strong>Vav ile gelen sonra çevrilir.</strong> İlk zikredilen önce, <bdi lang="ar" dir="rtl">وَ</bdi> ile gelen sonra çevrilir; ikinci bir <bdi lang="ar" dir="rtl">وَ</bdi> varsa o da üçüncü sırada gelir. <bdi lang="ar" dir="rtl">رَوَاهُ الْبُخَارِيُّ وَمُسْلِمٌ</bdi> gibi rivayet ibareleri de bu sırayla tercüme edilir. Hoca, bu inceliğe dikkat edilirse soruların hepsinin doğru yapılabileceğini söyledi.</li>
            </ul>
          </div>
        </details>
    </section>`;
  }
  // Güncel Fıkhi Problemler: 15. dersteki sınav açıklaması haftalık sayfanın başında durur.
  function guncelFikihExamInfo(){
    return `<section class="panel prep-toolbar">
        <details class="exam-format">
          <summary><span>Sınav nasıl olacak?</span><span class="exam-format-toggle" aria-hidden="true"><span class="exam-format-show">Göster</span><span class="exam-format-hide">Gizle</span><svg viewBox="0 0 20 20"><path d="m5 7 5 5 5-5"></path></svg></span></summary>
          <div class="exam-format-content">
            <p><strong>15. derste yapılan açıklamaya göre:</strong></p>
            <ul>
              <li><strong>Anlatılan konulardan sorulacak.</strong> Bir öğrenci, sınavda her konu için bütün mezheplerin görüşlerinin sorulup sorulmayacağını sordu. Hoca, kitabı olanların kitaptan, videoları izleyenlerin videolardan takip ettiği şekilde derste neyi anlattıysa onu soracağını ve soruları genellikle bu şekilde ifade edeceğini söyledi: “Endişeye mahal yok.”</li>
              <li><strong>Ağırlık Hanefî mezhebinde.</strong> Sorular genellikle Hanefî ağırlıklı olacak. Örneğin “Aşağıdakilerden hangisi Hanefî mezhebine göre caizdir?” diye sorulabilir.</li>
              <li><strong>Diğer mezhepler, dikkat çekici bir görüş varsa.</strong> Mâlikî mezhebinde can alıcı, vurucu bir görüş bulunan meselelerde diğer mezheplere daha çok başvurulacak. Hiçbir mezhebin cevaz vermediği bir meseleye yalnız Zâhirî mezhebi cevaz veriyorsa “Aşağıdakilerden hangisi şu meseleye cevaz verir?” gibi bir soru gelebilir.</li>
              <li><strong>Amaç dikkatli okumak.</strong> Hoca, bunun daha dikkatli okumayı sağlamak için olduğunu söyledi. Dipnottan soru sorarak öğrencileri ağır bir imtihana tabi tutmak gibi bir niyeti olmadığını da ekledi.</li>
            </ul>
          </div>
        </details>
    </section>`;
  }
  function academy(){
    if(!D.topics.length){main.innerHTML=emptyContent('AKADEMİ','Henüz ders eklenmedi','Dersler eklendiğinde burada listelenecek.');return;}
    if(D.weekly){
      const title=isExtraSet()?'Ek sorular':'Haftalara göre sorular';
      const back=inExtraQuestions()?backLink('#sorular/ek-sorular','Ek sorulara dön'):isExtraSet()?backLink(practiceHref('academy',catalogId()),'Ana sorulara dön'):'';
      const groupLabel=D.topicLabel?'başlık':'hafta';
      // Güncel Fıkhi Problemler'de 14. hafta iptal; hafta sayısı gösterilmez.
      const weekCount=catalogId()==='guncel-fikhi-problemler'?'':activeCourse==='ornek-hadis-metinleri'?` · ${D.topics.filter(t=>t.id.startsWith('hafta-')).length} hafta ve Sayılar`:` · ${D.topics.length} ${groupLabel}`;
      const examInfo=activeCourse==='ornek-hadis-metinleri'?ornekHadisExamInfo():catalogId()==='guncel-fikhi-problemler'&&!isExtraSet()?guncelFikihExamInfo():'';
      main.innerHTML=back+heading(courseTitle(false),title,`${D.questions.length} soru${weekCount}`)+currentQuestionBulk()+examInfo+studyControls()+weekCards();
      return;
    }
    main.innerHTML=heading('AKADEMİ','Konu anlatımları','Ders anlatımlarını oku ve pekiştirme sorularıyla çalış.')+currentQuestionBulk()+studyControls()+`<div class="lesson-grid">${D.topics.map((t,i)=>`<section class="lesson-card"><div class="meta-line"><span class="eyebrow lesson-number">${lessonLabel(i)}</span><span class="tag">${D.questions.filter(q=>q.topic===t.id).length} soru</span></div><h2>${t.name}</h2><small>${t.subtitle}</small><p>${rich(t.summary)}</p><a class="secondary" href="${practiceHref('lesson/'+t.id)}">Konuyu öğren ${icon('arrow')}</a></section>`).join('')}</div>`;
  }
  function sourceBox(t){return `<div class="source-box"><strong>Belge dayanağı</strong><br>${esc(t.source)}<br>${esc(D.source.title)}${t.links.map(([label,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`).join('')}</div>`;}
  function lesson(id){const t=topics[id];if(!t)return academy();
    if(D.weekly){
      const questions=weekQuestions(id);
      const groupWord = activeCourse==='din-bilim-iliskisi-4-sikli' && ['50-calisma-sorusu-gruba-atilan','245-soru-bankasi'].includes(id)
        ? `<div class="actions"><a class="secondary" href="./soru-word/${esc(id)}.docx${document.querySelector('meta[name="site-release"]')?.content?'?v='+encodeURIComponent(document.querySelector('meta[name="site-release"]').content):''}" download="${esc(t.name)}.docx">Word olarak indir ↓</a></div>` : '';
      main.innerHTML=backLink(practiceHref('academy'),D.topicLabel?'Başlık listesine dön':'Hafta listesine dön')+
        heading(isExtraSet()?['EK SORULAR',t.group].filter(Boolean).map(x=>esc(x.toLocaleUpperCase('tr-TR'))).join(' · '):'HAFTALIK SORU SETİ',esc(t.shortName||t.name),`${questions.length} soru`)+
        groupWord+`<div class="actions week-study-action" id="week-study-action">${btn(weekSolveLabel(id),'topic-quick',id)}</div><div class="bank-list">${questions.map((q,i)=>(q.note&&!questions[i-1]?.note?`<h2 class="week-sets-title">${esc(q.note.replace(/ sorularından$/,' soruları').replace(/^./,c=>c.toLocaleUpperCase('tr-TR')))}</h2>`:'')+card(q)).join('')}</div><div class="actions" style="margin-top:24px">${btn('Bu testi PDF indir','pdf-topic',id,'secondary')}</div>`;
      return;
    }
    const context=lookup[teacherContext];const record=context&&state.records[context.id];
    main.innerHTML=backLink(practiceHref('academy'),'Konu listesine dön')+heading('AKADEMİ',t.name,t.subtitle)+`
    <div class="lesson-layout"><article class="lesson-body"><div class="tabs" role="group" aria-label="Anlatım seviyesi">${['Kısa Özet','Konuyu Öğren','Ayrıntılı Anlatım'].map((v,i)=>`<button class="${lessonLevel===i?'active':''}" data-action="level" data-id="${i}" aria-pressed="${lessonLevel===i}">${v}</button>`).join('')}</div>
    ${context?.topic===id&&record?.lastCorrect===false?`<div class="notice"><strong>Cevabından öğren</strong><p>${rich(context.options[record.lastAnswer].explanation)}</p><p class="small-copy">Çalışma hedefi: ${esc(context.objective)}. Bu bağlantı bir öğrenme önerisidir.</p></div>`:''}
    <div class="panel"><h3>Temel fikir</h3><p>${rich(t.summary)}</p></div>
    ${lessonLevel>0?t.sections.map(([title,text])=>`<section class="lesson-section"><h2>${title}</h2><p>${rich(text)}</p></section>`).join(''):''}
    ${lessonLevel===2?t.details.map(([title,text])=>`<section class="lesson-section"><h2>${title}</h2><p>${rich(text)}</p></section>`).join(''):''}
    ${lessonLevel>0?D.excerpts.filter(x=>x.topic===id).map(x=>`<details class="source-excerpt"><summary>Kaynak metni ve tam Türkçe anlamı aç</summary><h3 style="margin:20px 0 10px">${x.title}</h3><div class="arabic-block" lang="ar" dir="rtl">${esc(x.arabic)}</div><p>${esc(x.translation)}</p></details>`).join(''):''}
    <section class="lesson-section"><h2>Birlikte uygulayalım</h2><p>${rich(t.example)}</p></section><div class="notice"><strong>Sık karıştırılan nokta</strong><p>${rich(t.confusion)}</p></div>
    <div class="actions">${btn('2 pekiştirme sorusunu çöz','reinforce',id)}${btn('Bu konunun ana soruları','topic-quick',id,'secondary')}${btn('Bu testi PDF indir','pdf-topic',id,'secondary')}</div>${sourceBox(t)}</article>
    <aside class="lesson-aside"><div class="panel"><h3>Öğrenme hedefleri</h3><ul class="goals">${t.goals.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><div class="concepts">${t.concepts.map(x=>`<span class="tag">${rich(x)}</span>`).join('')}</div></div>
    <div class="panel"><h3>Konuyu sınayalım</h3><p class="small-copy">Bu konuya bağlı ${D.questions.filter(q=>q.topic===id).length} ana soru var. Pekiştirme soruları ayrı bir grupta bulunur.</p><a href="${practiceHref('bank')}" class="text-button">Tüm sorulara git →</a></div></aside></div>`;
  }
  function saveButton(id,owner=activeCourse){const saved=loadCourseProgress(owner).bookmarks.includes(id);return `<button class="icon-button ${saved?'save-active':''}" data-action="${owner===activeCourse?'bookmark':'extra-bookmark'}" data-id="${id}" aria-label="${saved?'Yer imini kaldır':'Soruyu tekrar defterine kaydet'}" aria-pressed="${saved}" title="${saved?'Kaydedildi':'Kaydet'}">${icon('save')}</button>`;}
  function card(q,owner=activeCourse){
    return `<article class="bank-item">${cardContents(q,owner)}</article>`;
  }
  function cardContents(q,owner=activeCourse){
    const extra=owner!==activeCourse;
    const r=loadCourseProgress(owner).records[q.id];
    const answerKey=extra?owner+'/'+q.id:q.id;
    const chosen=cardAnswers.get(answerKey),answered=cardAnswers.has(answerKey);
    return `<div class="bank-content">
        <div class="meta-line"><span class="badge">${esc(q.topicName)}</span><span class="number">${q.number}. soru${q.note?` (${esc(q.note)})`:''}</span>${extra&&listsExtras(activeCourse)?'<span class="tag">Ek sorular</span>':''}${q.difficulty?`<span class="tag">${esc(q.difficulty)}</span>`:''}${q.id.startsWith('P')?'<span class="tag">Pekiştirme</span>':''}</div>
        <h3 id="question-${extra?'extra-':''}${q.id}">${questionContent(q)}</h3>
        ${optionList(q,chosen,{reveal:answered,disabled:answered,inline:true,extra})}
        ${answered?answerReview(q,chosen,true):''}
        ${r?`<div class="actions">${answered?btn('Yeniden çöz',extra?'extra-retry-card':'retry-card',q.id,'text-button'):extra?`<a class="text-button" href="${practiceHref('inspect/'+q.id,owner)}">Cevabımı incele</a>`:btn('Cevabımı incele','inspect',q.id,'text-button')}</div>`:''}
      </div>${saveButton(q.id,owner)}`;
  }
  function topicOptions(value){return `<option value="">${D.weekly?'Tüm haftalar':'Tüm konular'}</option>${D.topics.map(t=>`<option value="${t.id}"${value===t.id?' selected':''}>${esc(t.name)}</option>`).join('')}`;}
  const questionsForWeeks=weeks=>weeks.size?D.questions.filter(q=>weeks.has(q.topic)):D.questions;
  function filtered(){return !isExtraSet()&&!bankSources.has('main')?[]:M.filter(questionsForWeeks(bankWeeks),state,{status:bankStatus});}
  function filteredExtras(){
    if(inPreparation())return [];
    const id=extraSetsByCourse.get(activeCourse);
    if(isExtraSet()||!listsExtras(activeCourse)||!bankSources.has('extra'))return [];
    const set=datasets[id],progress=loadCourseProgress(id);
    const names=Object.fromEntries(set.topics.map(topic=>[topic.id,topic.name]));
    const questions=set.questions.filter(q=>!extraBankTopics.size||extraBankTopics.has(q.topic))
      .map(q=>({...q,topicName:names[q.topic]}));
    return M.filter(questions,progress,{status:bankStatus});
  }
  const weekSummary=weeks=>weeks.size?weeks.size+' hafta seçildi':'Tüm haftalar';
  function weekPicker(scope,weeks,resetLabel,choices=D.topics,title='Hafta seç'){
    const byWeek=title==='Hafta seç'||scope==='exam-prep';
    return `<details class="week-filter"${weeks.size?' open':''}>
      <summary id="${scope}-week-toggle">${title} <span class="week-filter-summary" id="${scope}-week-summary" aria-live="polite">${byWeek?weekSummary(weeks):weeks.size?weeks.size+' başlık seçildi':'Tüm başlıklar'}</span></summary>
      <p class="small-copy">${byWeek?'Birden fazla hafta seçebilirsin. Seçim yapmazsan tüm haftalar dahil edilir.':'Birden fazla başlık seçebilirsin. Seçim yapmazsan tüm başlıklar dahil edilir.'}</p>
      <div class="week-filter-options" role="group" aria-label="${esc(title)}">${choices.map(({id,name})=>`
        <label class="week-filter-option"><input type="checkbox" name="${scope}-week" value="${esc(id)}"${weeks.has(id)?' checked':''}> ${esc(name)}</label>`).join('')}</div>
      <button class="text-button" type="button" id="clear-${scope}-weeks" data-action="clear-${scope}-weeks"${weeks.size?'':' disabled'}>${resetLabel}</button>
    </details>`;
  }
  function changeWeek(scope,weeks,input){
    if(input.checked)weeks.add(input.value);
    else weeks.delete(input.value);
    document.getElementById(scope+'-week-summary').textContent=scope==='extra-bank'||scope==='exam-extra'||(D.topicLabel&&scope!=='exam-prep')
      ?(weeks.size?weeks.size+' başlık seçildi':'Tüm başlıklar'):weekSummary(weeks);
    document.getElementById('clear-'+scope+'-weeks').disabled=!weeks.size;
  }
  function bankResults(){
    const list=filtered(),extras=filteredExtras(),extraId=extraSetsByCourse.get(activeCourse);
    const results=document.getElementById('bank-results');if(!results)return;
    const total=list.length+extras.length;
    const solve=list.length?btn(extras.length?'Ana soruları sırayla çöz':'Listelenen soruları çöz','filtered','','secondary'):'';
    const extraTopics=new Set(extras.map(q=>q.topic));
    const testLinks=(datasets[extraId]?.topics||[])
      .filter(topic=>topic.kind==='test'&&extraTopics.has(topic.id))
      .map(topic=>`<a class="secondary" href="${esc(practiceHref('lesson/'+topic.id,extraId))}">${esc(topic.name)} ${icon('arrow')}</a>`).join('');
    results.innerHTML=`<div class="list-summary"><span>${total} soru listeleniyor</span><div class="actions">${solve}${testLinks}</div></div><div class="bank-list">${total?list.map(q=>card(q)).join('')+extras.map(q=>card(q,extraId)).join(''):'<div class="empty"><h3>Eşleşen soru yok</h3><p>Filtreleri değiştirerek diğer soruları görebilirsin.</p></div>'}</div>`;
  }
  // Sınav dosyası olan derslerde kullanıcının verdiği Word dosyası ve onun PDF hâli indirilir.
  const sinavDosyalari=new Map([['batida-islam-arastirmalari',{base:'./sinav-sorulari/batida-islam-arastirmalari-sinav',name:'Batıda İslam Araştırmaları- Cevaplar Soruların Altında (sınav için)',title:'Sınav için bu sorulardan sorumluyuz.',description:'Soruların tamamını cevapları soruların altında olacak şekilde indirebilirsin.'}],['islam-ticaret-hukuku',{base:'./sinav-sorulari/Islam%20Ticaret%20Hukuku%20Tam%20Set',name:'Islam Ticaret Hukuku Tam Set',title:'Sınav için bu sorulardan sorumluyuz.',description:'Soruların tamamını cevaplarıyla indirebilirsin.'}]]);
  function questionBulk(key,title){
    return window.BulkDownload?.render(key,title) || '';
  }
  function currentQuestionBulk(){
    return inExtraQuestions()
      ? questionBulk('questions/extra/'+catalogId(),'Bu dersin ek soruları')
      : questionBulk('questions/'+catalogId(),'Bu dersin tüm soru dosyaları');
  }
  function questionDownloads(id,name,title,description,note='',files={pdf:`./soru-pdf/${id}.pdf`,word:`./soru-word/${id}.docx`}){
    const filename=esc(name);
    const release = document.querySelector('meta[name="site-release"]')?.content;
    const downloadVersion = release ? '?v=' + encodeURIComponent(release) : '';
    return `<section class="question-downloads${note?' exam-note':''}"${note?' role="note"':''}>
      <div>${note?`<span class="exam-note-label">${note}</span>`:''}<strong>${title}</strong><p>${description}</p></div>
      <div class="question-download-actions">
        <a class="secondary" href="${esc(files.pdf)}${downloadVersion}" download="${filename}.pdf">PDF indir ↓</a>
        <a class="secondary" href="${esc(files.word)}${downloadVersion}" download="${filename}.docx">Word indir ↓</a>
      </div>
    </section>`;
  }
  function bank(){
    if(!D.questions.length){main.innerHTML=emptyContent('TÜM SORULAR','Henüz soru eklenmedi','Yeni sorular burada listelenecek.');return;}
    const course=catalogId(),dinExtra=activeCourse===dinBilimExtraId&&inExtraQuestions(),extraPage=inExtraQuestions();
    const label=extraPage?'Ek Sorular':'Tüm Sorular';
    // Sınav soruları: kullanıcının verdiği dosya olduğu gibi indirilir.
    const examFile='./sinav-sorulari/din-bilim-iliskisi-250-soru-sinav-icin';
    const sinav=sinavDosyalari.get(course);
    const downloads=inPreparation()?questionDownloads(course,'Din-Bilim İlişkisi - 250 Soru (sınav için)',
        'Sınav için bu 250 sorudan sorumluyuz.','Soruların tamamını cevap anahtarı ve açıklamalarıyla indirebilirsin.','Not',
        {pdf:examFile+'.pdf',word:examFile+'.docx'}):
      // Nerede hangi sorular varsa indirme dosyası da yalnız onları içerir: ana sayfada ana sorular, Ek sorular sayfasında o setin soruları.
      !extraPage&&sinav?questionDownloads(course,sinav.name,sinav.title,sinav.description,'Not',{pdf:sinav.base+'.pdf',word:sinav.base+'.docx'}):
      questionDownloads(extraPage?course+'-ek-sorular':course,courseById.get(course)+' - '+label,
        'Tüm sorular bir arada','Sorular, cevap anahtarı ve açıklamalar.');
    main.innerHTML=heading(courseTitle(),'Tüm sorular')+currentQuestionBulk()+downloads+`
    <section class="bank-filters" id="bank-filters" aria-label="Soruları filtrele">
    ${!inPreparation()&&!isExtraSet()&&!extraListedElsewhere(activeCourse)?`<fieldset class="bank-sources"><legend>Soru türü</legend><label><input type="checkbox" name="bank-source" value="main"${bankSources.has('main')?' checked':''}> Ana sorular</label><label><input type="checkbox" name="bank-source" value="extra"${bankSources.has('extra')?' checked':''}${listsExtras(activeCourse)?'':' disabled'}> Ek sorular</label>${listsExtras(activeCourse)?'':'<small>Bu derse henüz ek soru eklenmedi.</small>'}</fieldset>`:''}
    <label class="form-field bank-filter">Çözüm durumu
      <select id="bank-status">${[['','Tüm sorular'],['new','Henüz çözülmeyen'],['wrong','Son cevabı yanlış'],['saved','Kaydedilen']].map(([v,l])=>`<option value="${v}"${bankStatus===v?' selected':''}>${l}</option>`).join('')}</select>
    </label>
    ${D.weekly&&D.topics.length&&(isExtraSet()||bankSources.has('main'))?D.topicLabel?weekPicker('bank',bankWeeks,'Tüm başlıkları göster',D.topics,'Başlık seç'):weekPicker('bank',bankWeeks,'Tüm haftaları göster'):''}
    ${!isExtraSet()&&bankSources.has('extra')&&listsExtras(activeCourse)?weekPicker('extra-bank',extraBankTopics,'Tüm başlıkları göster',datasets[extraSetsByCourse.get(activeCourse)].topics,'Ek soru başlığı seç'):''}
    <button type="button" class="primary close-bank-filters" data-action="close-bank-filters">Seçimi tamamla</button></section>
    <div id="bank-results"></div>
    ${D.source.title?`<p class="source-box">Soru kaynağı · ${D.source.url?`<a href="${esc(D.source.url)}" target="_blank" rel="noopener noreferrer">${esc(D.source.title)}</a>`:esc(D.source.title)}</p>`:''}`;bankResults();}
  function collection(kind){const isWrong=kind==='wrong',ids=isWrong?wrongIds():state.bookmarks;const list=ids.filter(id=>lookup[id]).map(id=>lookup[id]);
    main.innerHTML=heading(isWrong?'':'TEKRAR DEFTERİM',isWrong?'Yanlışlarım':'Yeniden dönmek istediklerin.',isWrong?'Son cevabı yanlış olan ana sorular burada. Yeniden doğru çözdüğün soru bu listeden çıkar.':'Kaydettiğin sorular burada görünür. Yer imleri, yanlışlar listesinden bağımsız tutulur.')+
    (list.length?`<div class="list-summary"><span>${list.length} soru</span>${btn(isWrong?'Yanlışları yeniden çöz':'Kaydedilenleri çöz',isWrong?'retry-wrongs':'retry-saved','','secondary')}${isWrong?'':btn('İşaretlenenleri temizle','clear-marks','','secondary')}</div><div class="bank-list">${list.map(q=>card(q)).join('')}</div>`:`<div class="empty">${icon(isWrong?'check':'save')}<h3>${isWrong?'Henüz yanlış soru yok':'Defterin henüz boş'}</h3><p>${isWrong?'Cevaplarından sonra gerek duyduğun sorular burada görünecek.':'Soru kartındaki yer imi simgesini kullanarak bir soruyu kaydedebilirsin.'}</p><a href="${practiceHref('bank')}" class="secondary">Tüm sorulara git</a></div>`);
  }
  function markRunPosition(){
    state.studyPosition={kind:'run',id:run.ids[run.index]};
    run.activityAt=Date.now();
  }
  function continueStudy(next){
    if(!next)return;
    if(next.ids){
      const sameWeek=run?.type==='quick'&&!run.finished&&run.ids.every(id=>lookup[id]?.topic===next.question.topic);
      return start('quick',next.ids,0,sameWeek);
    }
    run.index=next.index;run.tickAt=Date.now();markRunPosition();save();navigate('run');
  }
  function start(type,ids,minutes=0,replaceSameWeek=false){
    if(!ids.length)return toast('Bu seçimde çözülecek soru bulunmuyor.');
    const begin=()=>{paletteFilter='all';paletteOpen=false;run=M.createRun(type,ids,Date.now(),minutes);markRunPosition();teacherContext=null;save();navigate('run');if(route==='run')render(false);};
    if(run&&!run.finished&&!replaceSameWeek)return confirm('Yeni çalışma başlatılsın mı?', 'Devam eden çalışma kapanır; kaydedilmiş cevapların ve diğer sonuçların korunur.',begin);
    begin();
  }
  // "Tek tek soru çöz" dersin bütün sorularını açar. Yarım kalan küçük çalışma varsa
  // cevapları, süreleri ve kalınan soru korunarak bütün sorulara genişletilir.
  function solveAll(){
    const ids=D.questions.map(q=>q.id);
    if(!run||run.finished)return start('quick',ids);
    const open=new Set(run.ids);
    if(ids.every(id=>open.has(id)))return navigate('run');
    const all=new Set(ids),keep=entries=>Object.fromEntries(Object.entries(entries||{}).filter(([id])=>all.has(id)));
    run={...run,type:'quick',ids,index:Math.max(0,ids.indexOf(run.ids[run.index])),answers:keep(run.answers),times:keep(run.times),
      flags:run.flags.filter(id=>all.has(id)),recordBaselines:keep(run.recordBaselines),tickAt:Date.now()};
    paletteFilter='all';paletteOpen=false;teacherContext=null;markRunPosition();save();navigate('run');
  }
  function explanation(q,inline=false,noBack=false){
    if(q.explanation)return `<section class="explanations"><h3>Cevap açıklaması</h3><p>${rich(q.explanation)}</p>${inline||noBack?'':`<div class="actions">${backLink(practiceHref('lesson/'+q.topic),D.topicLabel?'Başlığın sorularına dön':D.weekly?'Haftanın sorularına dön':'Konuya dön')}</div>`}</section>`;
    if(!q.options.some(option=>option.explanation)){
      return `<section class="explanations"><h3>Doğru cevap</h3><p>${letters[q.correct]} · ${rich(q.options[q.correct].text)}</p><p class="small-copy">Kaynak testte bu soru için açıklama yok.</p></section>`;
    }
    return `<section class="explanations"><h3>Dört seçenekten öğren</h3>${q.options.map((o,i)=>`<details class="explanation" open><summary>${i===q.correct?'<span class="answer-tag">DOĞRU</span>':'<span class="tag">YANLIŞ</span>'} ${letters[i]} · ${rich(o.text)}</summary><p>${rich(o.explanation)}</p></details>`).join('')}<div class="notice"><strong>Konunun özeti</strong><p>${rich(topics[q.topic].summary)}</p></div><div class="actions">${btn('Konuyu öğren','learn',q.id,'secondary')}${btn('Pekiştirmeye geç','reinforce',q.topic,'secondary')}</div>${sourceBox(topics[q.topic])}</section>`;
  }
  function optionList(q,chosen,{reveal,disabled,inline,extra=false}){
    const action=inline?(extra?'extra-answer-card':'answer-card'):'answer';
    const prefix=inline?q.id+'/':'';
    const label=inline?`aria-labelledby="question-${extra?'extra-':''}${q.id}"`:'aria-label="Cevap seçenekleri"';
    return `<div class="options" role="group" ${label}>${q.options.map((o,i)=>{
      let cls=chosen===i?' selected':'';
      if(reveal&&i===q.correct)cls+=' correct';
      else if(reveal&&chosen===i)cls+=' wrong';
      return `<button class="option${cls}" data-action="${action}" data-id="${prefix}${i}" aria-pressed="${chosen===i}"${disabled?' disabled':''}>${o.sourceImage?'':`<span class="letter">${letters[i]}</span>`}<span class="option-copy"><span>${o.sourceImage?originalImage(o.sourceImage,`${letters[i]} seçeneğinin PDF görüntüsü`):rich(o.text)}</span>${reveal&&i===q.correct?'<span class="status-text">✓ Doğru cevap</span>':reveal&&chosen===i?'<span class="status-text">× Yanlış seçimin</span>':''}</span></button>`;
    }).join('')}</div>`;
  }
  function answerReview(q,chosen,inline=false,noBack=false){
    const outcome=chosen===undefined?'blank':chosen===q.correct?'correct':'wrong';
    const retired=M.isRetiredAnswer(q,chosen);
    const message=outcome==='blank'?`Soru boş bırakıldı. Doğru cevap ${letters[q.correct]}.`
      :outcome==='correct'?'✓ Doğru cevap.':`${retired?'Önceki seçeneğin kaldırıldı. ':'× '}Doğru cevap ${letters[q.correct]}.`;
    return `<div class="answer-review" data-outcome="${outcome}">
      <div class="feedback${outcome==='blank'||retired?'':' sr-only'}"${inline?'':' id="run-answer-feedback"'} role="status" tabindex="-1"><strong>${message}</strong></div>
      ${explanation(q,inline,noBack)}
    </div>`;
  }
  function question(q,answers,indexLabel,reveal=false,readonly=false,{hideTopic=false,noBack=false}={}){
    const chosen=answers[q.id],answered=Object.hasOwn(answers,q.id);
    return `<div class="question-panel"><div class="question-top">${hideTopic?'':`<span class="badge">${esc(q.topicName)}</span>`}${q.difficulty?`<span class="tag">${esc(q.difficulty)}</span>`:''}${q.id.startsWith('P')?'<span class="tag">Pekiştirme</span>':''}<span class="tag">${indexLabel}</span>${q.note?`<span class="tag">(${esc(q.note)})</span>`:''}${saveButton(q.originalId||q.id,q.owner||activeCourse)}</div><h2 class="question-stem">${questionContent(q)}</h2>${optionList(q,chosen,{reveal,disabled:readonly})}
    ${reveal?answerReview(q,chosen,false,noBack):''}${!readonly&&answered?`<div class="actions">${btn('Cevabı kaldır','clear-answer','','text-button')}<span class="small-copy">Cevabını başka bir seçenekle değiştirebilirsin.</span></div>`:''}</div>`;
  }
  function runView(review=false){if(!run)return navigate('academy');const q=lookup[run.ids[run.index]],isExam=run.type==='exam',reveal=review||(!isExam&&Object.hasOwn(run.answers,q.id));
    const previousPalette=document.querySelector('.palette'), previousScroll=previousPalette?.scrollTop || 0;
    const paletteItem=(id,i)=>{
      const answered=Object.hasOwn(run.answers,id),marked=run.flags.includes(id),current=i===run.index;
      const outcome=!answered?'blank':isExam&&!review?'answered':run.answers[id]===lookup[id].correct?'correct':'wrong';
      const status={blank:'boş',answered:'cevaplandı',correct:'doğru',wrong:'yanlış'}[outcome];
      return `<button type="button" data-action="jump" data-id="${i}" class="palette-${outcome}${current?' current':''}${marked?' flagged':''}" aria-label="${runQuestionNumber(i)}. soru, ${status}${marked?', tekrar bakılacak':''}"${current?' aria-current="step"':''}>${runQuestionNumber(i)}${current&&(outcome==='correct'||outcome==='wrong')?`<span class="palette-result-mark ${outcome}" aria-hidden="true">${outcome==='correct'?'✓':'×'}</span>`:''}${marked?'<span class="palette-review-mark" aria-hidden="true">↻</span>':''}</button>`;
    };
    if(isExam&&!review&&paletteFilter==='wrong')paletteFilter='all';
    const paletteItems=run.ids.map((id,i)=>({id,i})).filter(({id})=>{
      const answered=Object.hasOwn(run.answers,id);
      return paletteFilter==='all'||(paletteFilter==='blank'&&!answered)||
        (paletteFilter==='wrong'&&answered&&run.answers[id]!==lookup[id].correct)||
        (paletteFilter==='review'&&run.flags.includes(id));
    });
    const filters=[['all','Tümü'],['blank','Boş'],...(!isExam||review?[['wrong','Yanlış']]:[]),['review','Tekrar bak']];
    const filterButtons=filters.map(([key,label])=>`<button type="button" data-action="palette-filter" data-id="${key}" aria-pressed="${paletteFilter===key}">${label}</button>`).join('');
    const weekRun=singleWeekRun();
    const runContext=review?'Cevap incelemesi':isExam?'Deneme sınavı':run.type==='reinforce'?'Pekiştirme':weekRun?q.topicName:'Çalışma';
    const chevron='<svg class="run-bar-chevron" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7 5 5 5-5"></path></svg>';
    main.innerHTML=`<div class="run-bar"><div class="run-bar-info"><strong>${esc(runContext)} · ${run.index+1} / ${run.ids.length}</strong><small>${esc(courseById.get(catalogId()))} · <span class="timer" id="run-timer">${clock()}</span></small></div><div class="run-bar-actions"><button type="button" class="run-bar-button" data-action="palette-toggle" aria-expanded="${paletteOpen}" aria-controls="palette-details">Sorular ${chevron}</button><button type="button" class="run-bar-button run-bar-menu" data-action="run-menu" aria-expanded="${menuOpen}" aria-controls="course-menu">Menü ${chevron}</button></div></div><div class="progress run-progress"><span style="width:${Object.keys(run.answers).length/run.ids.length*100}%"></span></div>
    <div class="question-layout"><section>${question(q,run.answers,`${runQuestionNumber(run.index)}. soru`,reveal,review,{hideTopic:weekRun,noBack:true})}<div class="question-bottom"><button class="secondary" data-action="previous"${run.index===0?' disabled':''}>${icon('back')} Önceki</button><div class="actions">${!review?`<button type="button" class="secondary review-toggle" data-action="flag" aria-pressed="${run.flags.includes(q.id)}">↻ ${run.flags.includes(q.id)?'Tekrar bak işaretini kaldır':'Tekrar bak'}</button>`:''}${run.index===run.ids.length-1?btn(review?'Sonuca dön':'Çalışmayı bitir',review?'result':'finish'):btn('Sonraki '+icon('arrow'),'next')}</div></div></section>
    <aside class="panel palette-panel" aria-label="Soru seçimi"><div class="palette-details" id="palette-details" data-open="${paletteOpen}"><div class="palette-desktop-heading"><h3>Sorular</h3><p class="small-copy">${Object.keys(run.answers).length} cevaplandı · ${run.ids.length-Object.keys(run.answers).length} boş · ${run.ids.length} soru</p></div><div class="palette-filters" aria-label="Soruları filtrele">${filterButtons}</div><div class="palette" aria-label="Sorular">${paletteItems.map(({id,i})=>paletteItem(id,i)).join('')}</div>${paletteItems.length?'':'<p class="palette-empty">Bu seçimde soru yok.</p>'}<div class="palette-legend"><span><i class="legend-current"></i>Açık soru</span><span><i class="legend-blank"></i>Boş</span>${isExam&&!review?'<span><i class="legend-answered"></i>Cevaplandı</span>':'<span><i class="legend-correct"></i>Doğru</span><span><i class="legend-wrong"></i>Yanlış</span>'}<span><i class="legend-review">↻</i>Tekrar bak</span></div>${paletteItems.length>20?'<p class="palette-hint">Diğer sorular için listeyi kaydır.</p>':''}${btn(review?'Sonuç ekranı':'Çalışmayı bitir',review?'result':'finish','','secondary')}</div></aside></div>`;
    const panel=main.querySelector?.('.palette-panel'),host=document.getElementById('question-navigator-host');
    if(host)host.replaceChildren?.();
    if(panel&&host&&window.matchMedia?.('(min-width: 801px)').matches)host.replaceChildren(panel);
    if(panel&&window.matchMedia?.('(max-width: 800px)').matches)main.querySelector('.question-layout')?.prepend(panel);
    const palette=document.querySelector('.palette');
    if(palette){
      palette.scrollTop=previousScroll;
      const current=palette.querySelector?.('.current');
      if(current?.getBoundingClientRect&&palette.getBoundingClientRect){
        const box=palette.getBoundingClientRect(),item=current.getBoundingClientRect();
        if(item.top<box.top)palette.scrollTop-=box.top-item.top;
        else if(item.bottom>box.bottom)palette.scrollTop+=item.bottom-box.bottom;
      }
    }
  }
  function clock(){if(!run)return '';if(run.finished)return time(run.elapsed);if(run.deadline)return 'Kalan '+time(Math.max(0,Math.ceil((run.deadline-Date.now())/1000)));return time(run.elapsed);}
  const examPool=()=>{
    if(inPreparation())return questionsForWeeks(examWeeks);
    const main=examSources.has('main')?(D.weekly?questionsForWeeks(examWeeks):D.questions.filter(q=>!examConfig.topic||q.topic===examConfig.topic)):[];
    const extraId=extraSetsByCourse.get(activeCourse),extra=datasets[extraId];
    const extras=examSources.has('extra')&&extra?extra.questions.filter(q=>!examExtraTopics.size||examExtraTopics.has(q.topic)).map(q=>lookup['extra:'+q.id]):[];
    return [...main,...extras];
  };
  const examPresets=[10,20,30,40];
  function examPreset(action,value,label=value){
    return `<button type="button" data-action="${action}" data-id="${value}">${label}</button>`;
  }
  const examCountNote=count=>count?'1 ile '+count+' arasında bir sayı yaz.':D.topicLabel?'Seçilen başlıklarda soru yok.':'Seçilen haftalarda soru yok.';
  function examCountPresets(count){
    if(!count)return '';
    return examPresets.filter(n=>n<count).map(n=>examPreset('exam-count',n)).join('')+
      examPreset('exam-count',count,'Tümü');
  }
  function updateExamCountLimit(){
    const count=examPool().length;
    if(count&&examConfig.count>count){examConfig.count=count;document.getElementById('exam-count').value=String(count);}
    document.getElementById('exam-count').max=String(count);
    document.getElementById('exam-count-note').textContent=examCountNote(count);
    document.getElementById('exam-count-presets').innerHTML=examCountPresets(count);
    document.getElementById('exam-start').disabled=!count;
  }
  function exam(){
    if(!D.questions.length){main.innerHTML=emptyContent('DENEME SINAVI','Henüz soru eklenmedi','Sorular eklendiğinde deneme oluşturabilirsin.');return;}
    const count=examPool().length;
    main.innerHTML=heading(courseTitle(),'Deneme sınavı')+
      (run?.type==='exam'?(run.finished?`<div class="notice exam-resume">Denemen tamamlandı. ${btn('Deneme sonucunu gör','result','','secondary')}</div>`:`<div class="notice exam-resume"><strong>Devam eden denemen var.</strong> Süreli denemede sayaç işlemeye devam eder. ${btn('Denemeye devam et','resume','','secondary')}</div>`):'')+
      `<form class="panel exam-setup" id="exam-form">
        <h2>Denemeni oluştur</h2>
        ${inPreparation()||inExtraQuestions()||extraListedElsewhere(activeCourse)?'':`<fieldset class="bank-sources"><legend>Soru türü</legend><label><input type="checkbox" name="exam-source" value="main"${examSources.has('main')?' checked':''}> Ana sorular</label><label><input type="checkbox" name="exam-source" value="extra"${examSources.has('extra')?' checked':''}${listsExtras(activeCourse)?'':' disabled'}> Ek sorular</label></fieldset>`}
        ${examSources.has('main')?(D.weekly?D.topicLabel?weekPicker('exam',examWeeks,'Tüm başlıkları dahil et',D.topics,'Başlık seç'):weekPicker('exam',examWeeks,'Tüm haftaları dahil et'):D.noAcademy?'':`<label class="form-field exam-field">${weekOrTopic}<select id="exam-topic">${topicOptions(examConfig.topic)}</select></label>`):''}
        ${examSources.has('extra')&&listsExtras(activeCourse)?weekPicker('exam-extra',examExtraTopics,'Tüm ek başlıkları dahil et',datasets[extraSetsByCourse.get(activeCourse)].topics,'Ek soru başlığı seç'):''}
        <div class="form-grid exam-fields">
          <div>
            <label class="form-field exam-field">Soru sayısı
              <input id="exam-count" type="number" inputmode="numeric" min="1" max="${count}" step="1" value="${examConfig.count}" aria-describedby="exam-count-note" required>
            </label>
            <p class="small-copy" id="exam-count-note">${examCountNote(count)}</p>
            <div class="exam-numbers" id="exam-count-presets" role="group" aria-label="Hazır soru sayıları">${examCountPresets(count)}</div>
          </div>
          <div>
            <label class="form-field exam-field">Süre (dakika)
              <input id="exam-minutes" type="number" inputmode="numeric" min="1" step="1" value="${examConfig.minutes||''}" aria-describedby="exam-minutes-note">
            </label>
            <p class="small-copy" id="exam-minutes-note">Süresiz çözmek için boş bırak.</p>
            <div class="exam-numbers" role="group" aria-label="Hazır süreler">${examPresets.map(n=>examPreset('exam-minutes',n)).join('')}${examPreset('exam-minutes',0,'Süresiz')}</div>
          </div>
        </div>
        <p class="small-copy exam-policy">Süre dolduğunda deneme otomatik biter. Yanlışlar doğruları götürmez.</p>
        <button class="primary" id="exam-start" type="submit"${count?'':' disabled'}>Denemeyi başlat</button>
      </form>`;
  }
  function topicTable(byTopic){return `<div class="table-scroll"><table><thead><tr><th scope="col">${weekOrTopic}</th><th scope="col">Doğru</th><th scope="col">Yanlış</th><th scope="col">Boş</th><th scope="col">Başarı</th></tr></thead><tbody>${Object.entries(byTopic).map(([id,g])=>`<tr><td><a href="${practiceHref(id.startsWith('prep:')?'sinav-hazirligi':id.startsWith('extra:')||D.noAcademy?'bank':'lesson/'+id)}">${esc(topics[id]?.name||id)}</a></td><td>${g.correct}</td><td>${g.wrong}</td><td>${g.blank}</td><td>${Math.round(g.correct/g.total*100)}%<div class="bar-track"><div class="bar-fill" style="width:${g.correct/g.total*100}%"></div></div></td></tr>`).join('')}</tbody></table></div>`;}
  function result(){if(!run?.finished)return navigate(run?'run':'academy');const r=M.score(run,lookup),wrongs=run.ids.filter(id=>Object.hasOwn(run.answers,id)&&run.answers[id]!==lookup[id].correct);
    main.innerHTML=`<div class="result-heading"><div>${heading(courseTitle(),run.type==='exam'?'Deneme sonucu':'Çalışma sonucu',`${r.total} soruluk ${run.type==='exam'?'deneme':run.type==='reinforce'?'pekiştirme':'çalışma'} tamamlandı.`)}</div><div class="score-big">${r.percent}<small> / 100</small></div></div>`+
      stats([[r.correct,'Doğru'],[r.wrong,'Yanlış'],[r.blank,'Boş'],[time(r.time),'Toplam oturum süresi']])+`<div class="actions">${btn('Tüm cevapları incele','review','','secondary')}${wrongs.length?btn('Yanlışları yeniden çöz','run-wrongs'):''}<a href="${practiceHref('exam')}" class="secondary">Yeni deneme oluştur</a>${backLink('#home','Ana sayfaya dön')}</div>
      <section class="panel" style="margin-top:28px"><div class="section-head"><h2>${weekOrTopic} bazında sonuç</h2><span class="small-copy">Ortalama çözüm: ${time(r.average)}</span></div>${topicTable(r.byTopic)}</section>
      <section style="margin-top:28px"><div class="section-head"><h2>Bir sonraki adım</h2></div>${wrongs.length?`<p class="small-copy" style="margin-bottom:18px">Yanlış cevapladığın soruların açıklamalarını oku ve soruları yeniden çöz.</p><div class="bank-list">${wrongs.map(id=>{const q=lookup[id];return q.owner?card({...q,id:q.originalId},q.owner):card(q);}).join('')}</div>`:r.blank?'<div class="notice">Boş bıraktığın soruları cevap incelemesinden açarak çalışabilirsin.</div>':'<div class="notice">Bu çalışmada bütün soruları doğru cevapladın. Başka bir konuyu çalışabilir veya daha kapsamlı deneme oluşturabilirsin.</div>'}</section><div class="actions" style="margin-top:24px">${btn('Bu testi PDF indir','pdf-run','','secondary')}</div>`;
  }
  function inspect(id){const q=lookup[id];if(!q)return navigate('bank');const r=state.records[id];const ans=r?{[id]:r.lastAnswer}:{};main.innerHTML=heading('SORU İNCELEMESİ',`Soru ${q.number}`,q.topicName)+question(q,ans,'İnceleme',true,true)+`<div class="actions" style="margin-top:20px">${btn('Yeniden çöz','single',id)}${backLink(practiceHref('wrong'),'Yanlışlarıma dön')}</div>`;}
  function analysis(){const records=D.questions.filter(q=>state.records[q.id]);
    if(!records.length&&!state.history.length){main.innerHTML=heading('BAŞARI ANALİZİ','İlerlemen, kendi cevaplarından.','Buradaki bilgiler gerçek çözüm kayıtlarından hesaplanır.')+`<div class="empty"><h3>Henüz analiz için çözüm yok</h3><p>Bir soru veya deneme çözdüğünde sonuçların burada görünecek.</p><a href="${practiceHref('bank')}" class="secondary">Çalışmaya başla</a></div>`;return;}
    const attempts=records.reduce((s,q)=>s+state.records[q.id].attempts,0),correct=records.reduce((s,q)=>s+state.records[q.id].correctCount,0),totalTime=records.reduce((s,q)=>s+state.records[q.id].totalTime,0);
    const timedAttempts=records.reduce((sum,q)=>sum+(state.records[q.id].timedAttempts??state.records[q.id].attempts),0);
    const timedLast=records.filter(q=>Number.isFinite(state.records[q.id].lastTime)).sort((a,b)=>state.records[b.id].lastTime-state.records[a.id].lastTime).slice(0,5);
    const byTopic={};records.forEach(q=>{const r=state.records[q.id],g=byTopic[q.topic]||(byTopic[q.topic]={total:0,correct:0,wrong:0,blank:0});g.total++;g[r.lastCorrect?'correct':'wrong']++;});
    const weak=Object.entries(byTopic).filter(([,g])=>g.wrong).sort((a,b)=>b[1].wrong/b[1].total-a[1].wrong/a[1].total);
    main.innerHTML=heading('BAŞARI ANALİZİ','Nerede ilerledin, nerede durmalısın?','Son cevapların ve tüm çözüm denemelerin ayrı hesaplanır.')+
      stats([[`${Math.round(correct/(attempts||1)*100)}%`,'Tüm denemelerde doğruluk'],[records.length,'Çözülen farklı ana soru'],[attempts,'Toplam çözüm denemesi'],[timedAttempts?time(totalTime/timedAttempts):'—','Ortalama çözüm süresi']])+
      `<section class="panel"><h3>${weekOrTopic} bazında son cevaplar</h3>${topicTable(byTopic)}</section><div class="home-bottom"><section class="panel"><h3>Çalışma önerileri</h3>${weak.length?weak.map(([id,g])=>`<div class="topic-row"><div><strong>${topics[id].name}</strong><p class="small-copy">${g.total} çözülmüş soruda ${g.wrong} son yanlış cevap. ${g.total<3?'Bu konu için veri henüz sınırlı.':''}</p></div>${D.noAcademy?'':`<a class="text-button" href="${practiceHref('lesson/'+id)}">Öğren →</a>`}</div>`).join(''):'<p class="small-copy">Çözdüğün soruların son cevaplarında yanlış yok. Henüz çözmediğin konuları inceleyebilirsin.</p>'}<div class="notice">Bu öneriler çözüm kayıtlarına dayanır; akademik yeterlilik teşhisi değildir.</div></section>
      <section class="panel"><h3>En uzun süren son çözümler</h3>${timedLast.length?timedLast.map(q=>`<div class="history-row"><span>${q.id} · ${q.topicName}</span><strong>${time(state.records[q.id].lastTime)}</strong></div>`).join(''):'<p class="small-copy">Henüz süresi ölçülen son çözüm yok.</p>'}</section></div>
      <section class="panel" style="margin-top:25px"><h3>Son çalışmalar</h3>${state.history.length?state.history.map((h,index)=>({h,index})).reverse().map(({h,index})=>`<div class="history-row"><span>${date(h.at)} · ${h.type==='exam'?'Deneme':h.type==='reinforce'?'Pekiştirme':'Sırayla çözüm'} · ${h.total} soru</span><strong>${h.correct} doğru · ${h.wrong} yanlış · ${h.blank} boş · %${h.percent}</strong>${Array.isArray(h.ids)&&h.answers?btn('İncele','view-history',String(index),'text-button'):''}${btn('Sil','remove-history',String(index),'text-button')}</div>`).join(''):'<p class="small-copy">Tek tek çözdüğün sorular analizde görünür. Çalışmayı bitirdiğinde oturum sonucu da bu listeye eklenir.</p>'}</section>`;
  }
  function historyDetail(id){
    const entry=state.history[Number(id)];
    if(!entry||!Array.isArray(entry.ids)||!entry.answers)return navigate('analysis');
    const rows=entry.ids.map((questionId,index)=>{
      const q=lookup[questionId],choice=entry.answers[questionId];
      if(!q)return `<div class="bank-item"><span class="number">${index+1}</span><div class="bank-content"><h3>Bu soru güncel soru listesinde bulunmuyor.</h3></div></div>`;
      const selected=Number.isInteger(choice)&&q.options[choice] ? `${letters[choice]} · ${rich(q.options[choice].text)}`
        : M.isRetiredAnswer(q,choice) ? 'Önceki sürümde kaldırılan seçenek' : 'Boş bırakıldı';
      return `<div class="bank-item"><span class="number">${index+1}</span><div class="bank-content"><h3>${rich(q.stem)}</h3><p class="small-copy">Cevabın: ${selected}</p><p class="small-copy">Doğru cevap: ${letters[q.correct]} · ${rich(q.options[q.correct].text)}</p></div></div>`;
    }).join('');
    main.innerHTML=backLink(practiceHref('analysis'),'Başarı analizine dön')+heading('ÇALIŞMA GEÇMİŞİ','Cevapların',`${date(entry.at)} · ${entry.correct} doğru · ${entry.wrong} yanlış · ${entry.blank} boş`)+`<div class="bank-list">${rows}</div>`;
  }
  function settings(){main.innerHTML=heading('GİZLİLİK VE TERCİHLER','Çalışmanın kontrolü sende.','Uygulama öğrenci hesabı, kimlik bilgisi veya merkezi sonuç kaydı istemez.')+`<div class="settings"><section class="panel"><div class="setting-row"><div><h3>${rememberLabel}</h3><p>Açıkken cevap kayıtların, yer imlerin, tüm çalışma sonuçların, devam eden çalışman ve tema tercihin yalnızca şu anda kullandığın cihaz ve tarayıcıda saklanır. Tarayıcı verilerini silersen kayıtlar kaybolabilir.</p></div><input class="toggle" id="remember" type="checkbox" aria-label="${rememberLabel}"${consent?' checked':''}></div>
    <div class="setting-row"><div><h3>${consent?'Bu cihazda saklama açık':'Yalnız bu oturumda çalışıyorsun'}</h3><p>Bu seçeneği kapatmak kalıcı kayıtları kaldırır; mevcut oturumdaki çalışman devam eder. Ortak cihazda yerel kayıtları başkaları görebilir. Uygulama diğer ziyaretçilere sonuçlarını göstermez.</p></div><span class="tag">${consent?'YEREL KAYIT':'OTURUM'}</span></div>
    <div class="setting-row"><div><h3>Kayıtları temizle</h3><p>Bu uygulamanın yerel kayıtları ve oturumdaki çözüm verileri silinir; yanlışlar, yer imleri ve sonuç geçmişi sıfırlanır.</p></div>${btn('Kayıtları temizle','clear','','secondary')}</div></section>
    <section class="lesson-section"><h2>Gizlilik bildirimi</h2><p>Uygulama cevaplarını, puanlarını veya yer imlerini herhangi bir merkezi API’ye göndermez. Uygulamada reklam, analiz pikseli, harici yazı tipi çağrısı ve canlı yapay zekâ bağlantısı yoktur.</p></section></div>`;}
  function finishNow(showResult=true){
    const wasFinished=run.finished;M.finish(run,state,lookup);
    if(!wasFinished&&run.type==='exam')for(const id of run.ids){const q=lookup[id];if(q.owner&&Object.hasOwn(run.answers,id)){M.record(loadCourseProgress(q.owner),{...q,id:q.originalId},run.answers[id],run.times[id]||0);delete state.records[id];}}
    save(true);if(showResult)navigate('result');
  }
  function render(scroll=true){
    const hash=location.hash.slice(1)||'home';
    let next=hash,nextCourse=activeCourse;
    const [section,key,...parts]=hash.split('/');
    if(section==='ders'){
      if(hasCourseQuestions(key)&&practicePages.has(parts[0])){
        nextCourse=key;
        next=parts.join('/');
      }else next='sorular';
    }else if(section==='sorular'&&hasCourseQuestions(key)){
      nextCourse=key;
      next='academy';
    }else if(practicePages.has(section)){
      nextCourse=defaultCourse;
    }
    if(renderedHash!==hash){
      const host=document.getElementById('question-navigator-host');if(host)host.innerHTML='';
      if(coursePicker.open)coursePicker.close();
      cardAnswers.clear();
      setCourseMenu(false);
      setBankFilters(false);
      renderedHash=hash;
    }
    activateCourse(nextCourse);
    route=next;
    refreshChrome();
    const [page,id]=route.split('/');
    if(page!=='home'&&closingNotice.open)closingNotice.close();
    if(page==='home')home();
    else if(page==='dersler')window.LessonArchive.render();
    else if(page==='sorular')chooseCourse(id);
    else if(page==='quick'){
      if(!D.questions.length)main.innerHTML=emptyContent('HIZLI ÇÖZÜM','Henüz soru eklenmedi','Yeni sorular eklendiğinde burada çözebilirsin.');
      else if(run?.type==='exam'&&!run.finished)main.innerHTML=heading(courseTitle(),'Tek tek soru çöz')+`<section class="panel"><p>Devam eden bir denemen var. İstersen denemene dönebilir veya soruları liste üzerinden çözebilirsin.</p><div class="actions">${btn('Denemeye devam et','resume')} <a class="secondary" href="${practiceHref('bank')}">Soruları listele</a> ${btn('Yeni çalışma başlat','start-quick-anyway','','secondary')}</div></section>`;
      else solveAll();
    }
    else if(D.noAcademy&&(page==='academy'||page==='lesson')){location.replace(practiceHref('bank'));return;}
    else if(page==='academy')academy();else if(page==='lesson')lesson(id);else if(page==='bank'||page==='about')bank();
    else if(page==='sinav-hazirligi')academy();
    else if(page==='extras'){if(inPreparation())chooseCourse('ek-sorular');else main.innerHTML=emptyContent(courseTitle(false),'Ek sorular','Bu ders için henüz ek soru eklenmedi.');}
    else if(page==='wrong'||page==='saved')collection(page);else if(page==='exam')exam();else if(page==='analysis')analysis();
    else if(page==='settings')settings();else if(page==='run'){if(run?.finished)navigate('result');else runView();}
    else if(page==='result')result();else if(page==='review'){if(run?.finished)runView(true);else navigate('run');}
    else if(page==='inspect')inspect(id);else if(page==='history')historyDetail(id);else home();
    if(scroll){window.scrollTo({top:0,behavior:'instant'});main.focus({preventScroll:true});}
  }
  async function exportTest(questions,title,target){
    const label=target.textContent;
    if(target.pdfLink){target.pdfLink.remove();URL.revokeObjectURL(target.pdfUrl);target.pdfLink=null;}
    target.disabled=true;target.textContent='PDF hazırlanıyor…';
    try{
      const file=await window.QuestionPDF.download(questions,title);
      if(file){
        const link=document.createElement('a');link.href=file.url;link.download=file.filename;link.className='secondary';link.textContent='PDF hazır · İndir';
        target.insertAdjacentElement('afterend',link);target.pdfLink=link;target.pdfUrl=file.url;link.click();
        setTimeout(()=>{link.remove();URL.revokeObjectURL(file.url);},600000);
      }
      toast('PDF hazır. İndirme başlamazsa PDF hazır · İndir bağlantısına dokun.');
    }
    catch{toast('PDF hazırlanamadı. Bağlantını kontrol edip tekrar dene.');}
    finally{target.disabled=false;target.textContent=label;}
  }
  async function copyPrayer(){
    const prayer=prayers[prayerIndex];
    if(!prayer)return;
    const text=`${prayer.arabic}\n\n${prayer.meaning}\n\n${prayer.source}`;
    try {
      if(!window.navigator?.clipboard?.writeText)throw new Error('Clipboard unavailable');
      await window.navigator.clipboard.writeText(text);
      toast('Dua, anlamı ve kaynağı kopyalandı.');
    } catch {
      let field;
      try {
        field=document.createElement('textarea');
        field.value=text;field.setAttribute('readonly','');
        field.style.cssText='position:fixed;left:-9999px;top:0';
        document.body.appendChild(field);field.focus();field.select();field.setSelectionRange(0,field.value.length);
        if(!document.execCommand('copy'))throw new Error('Copy failed');
        toast('Dua, anlamı ve kaynağı kopyalandı.');
      } catch { toast('Kopyalanamadı. Tarayıcının kopyalama iznini kontrol et.'); }
      finally {field?.remove();}
    }
  }
  function closePrayerMenu(){
    const menu=document.getElementById('prayer-copy-menu');
    if(!menu)return;
    menu.hidden=true;
    document.querySelector('.dua-kopyala')?.setAttribute('aria-expanded','false');
  }
  let preparedPrayer=null,preparedImage=null,prepareRequest=0;
  function resetPrayerImage(){
    preparedPrayer=null;preparedImage=null;prepareRequest++;
    const help=document.getElementById('prayer-image-help');if(help)help.hidden=true;
  }
  async function preparePrayerImage(){
    const prayer=prayers[prayerIndex],request=++prepareRequest;
    if(!prayer)return;
    if(preparedPrayer===prayer&&preparedImage)return;
    preparedPrayer=prayer;preparedImage=null;
    const button=document.querySelector('[data-action="copy-prayer-image"]');
    const download=document.querySelector('[data-action="download-prayer-image"]');
    if(button){button.disabled=true;button.lastChild.textContent='Kart hazırlanıyor…';}
    if(download)download.disabled=true;
    try{
      const blob=await window.PrayerCardImage.render(prayer);
      if(request!==prepareRequest||prayers[prayerIndex]!==prayer)return;
      preparedImage=blob;
      if(button?.isConnected){button.disabled=false;button.lastChild.textContent='Kart olarak kopyala';}
      if(download?.isConnected)download.disabled=false;
    }catch{
      if(request!==prepareRequest)return;
      preparedPrayer=null;
      if(button?.isConnected){button.disabled=false;button.lastChild.textContent='Kart olarak kopyala';}
      if(download?.isConnected)download.disabled=false;
      toast('Kart hazırlanamadı. Lütfen tekrar dene.');
    }
  }
  function showImageHelp(copied){
    const help=document.getElementById('prayer-image-help'),message=document.getElementById('prayer-image-message');
    if(!help||!message)return;
    message.textContent=copied?'Kart kopyalandı. Yapıştıramazsan kaydedebilirsin.':'Bu tarayıcıda görsel kopyalanamadı. Kartı kaydedebilirsin.';
    help.hidden=false;
  }
  async function copyPrayerImage(){
    if(preparedPrayer!==prayers[prayerIndex]||!preparedImage){toast('Kart hazırlanıyor. Lütfen tekrar dene.');return;}
    const prayer=preparedPrayer,blob=preparedImage;
    try{
      if(!window.navigator?.clipboard?.write||!window.ClipboardItem)throw new Error('Image clipboard unavailable');
      await window.navigator.clipboard.write([new window.ClipboardItem({'image/png':blob})]);
      if(preparedPrayer!==prayer||preparedImage!==blob)return;
      toast('Dua kartı görsel olarak kopyalandı.');showImageHelp(true);
    }catch{if(preparedPrayer!==prayer||preparedImage!==blob)return;showImageHelp(false);toast('Görsel kopyalanamadı; kartı kaydetmeyi deneyebilirsin.');}
  }
  function savePrayerImage(){
    if(preparedPrayer!==prayers[prayerIndex]||!preparedImage){toast('Kart hazırlanamadı. Menüyü yeniden açıp tekrar dene.');return;}
    try{
      const url=URL.createObjectURL(preparedImage),link=document.createElement('a');
      link.href=url;link.download='dua-karti.png';document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);toast('Kart indirme için hazırlandı.');
    }catch{toast('Kart kaydedilemedi. Lütfen tekrar dene.');}
  }
  const actions={
    'toggle-prayer-copy':(_id,target)=>{const menu=document.getElementById('prayer-copy-menu');menu.hidden=!menu.hidden;target.setAttribute('aria-expanded',String(!menu.hidden));if(!menu.hidden)preparePrayerImage();},
    'copy-prayer-text':()=>{closePrayerMenu();return copyPrayer();},
    'copy-prayer-image':()=>{closePrayerMenu();return copyPrayerImage();},
    'download-prayer-image':()=>{closePrayerMenu();return savePrayerImage();},
    'save-prayer-image':savePrayerImage,
    'start-quick-anyway':()=>start('quick',D.questions.map(q=>q.id)),
    'palette-toggle':()=>{paletteOpen=!paletteOpen;if(paletteOpen)setCourseMenu(false);runView(route==='review');document.querySelector('.run-bar [data-action="palette-toggle"]')?.focus();},
    'run-menu':()=>{const open=!menuOpen;if(open&&paletteOpen){paletteOpen=false;runView(route==='review');}setCourseMenu(open);document.querySelector('.run-bar [data-action="run-menu"]')?.focus();},
    'palette-filter':id=>{if(['all','blank','wrong','review'].includes(id)){paletteFilter=id;runView(route==='review');document.querySelector(`[data-action="palette-filter"][data-id="${id}"]`)?.focus();}},
    'next-prayer':(_id,target)=>{closePrayerMenu();resetPrayerImage();target.querySelector('.dua-icerik').innerHTML=prayerContent(nextPrayer());},
    'pdf-topic':(id,target)=>exportTest(weekQuestions(id),`${courseTitle(false)} - ${topics[id].name}`,target),
    'pdf-run':(id,target)=>{if(run?.finished)exportTest(run.ids.map(qid=>lookup[qid]),`${courseTitle(false)} - ${run.type==='exam'?'Deneme sınavı':'Çalışma testi'}`,target);},
    'switch-course':openCoursePicker,'closing-notice':showClosingNotice,
    resume:()=>{
      if(!D.weekly)return navigate('run');
      continueStudy(continuation());
    },
    single:id=>start('quick',[id]),'topic-quick':id=>{
      const next=D.weekly&&weekContinuation(id);
      if(next)return continueStudy(next);
      start('quick',weekQuestions(id).map(q=>q.id));
    },
    reinforce:id=>start('reinforce',D.reinforcement.filter(q=>q.topic===id).map(q=>q.id)),
    filtered:()=>start('quick',filtered().map(q=>q.id)),
    'clear-bank-weeks':()=>{
      bankWeeks.clear();
      bank();
      document.getElementById('bank-week-toggle').focus();
    },
    'clear-extra-bank-weeks':()=>{
      extraBankTopics.clear();
      bank();
      document.getElementById('extra-bank-week-toggle').focus();
    },
    'clear-exam-weeks':()=>{
      examWeeks.clear();
      exam();
      document.getElementById('exam-week-toggle').focus();
    },
    'clear-exam-extra-weeks':()=>{examExtraTopics.clear();exam();document.getElementById('exam-extra-week-toggle').focus();},
    'clear-exam-prep-weeks':()=>{examPrepWeeks.clear();exam();document.getElementById('exam-prep-week-toggle').focus();},
    'close-bank-filters':()=>setBankFilters(false,true),
    'retry-wrongs':()=>start('quick',wrongIds()),'retry-saved':()=>start('quick',state.bookmarks),
    'clear-marks':()=>{const count=state.bookmarks.length;confirm('İşaretlenenleri temizle?',`${courseById.get(catalogId())} dersinde işaretlenen ${count} soru tekrar defterinden kaldırılacak. Cevapların ve sonuçların silinmez.`,()=>{state.bookmarks=[];save();render(false);toast('İşaretlenen sorular temizlendi.');});},
    bookmark:id=>{state.bookmarks=state.bookmarks.includes(id)?state.bookmarks.filter(x=>x!==id):[...state.bookmarks,id];save();render(false);toast(state.bookmarks.includes(id)?'Soru tekrar defterine kaydedildi.':'Yer imi kaldırıldı.');},
    level:id=>{lessonLevel=Number(id);lesson(route.split('/')[1]);},
    learn:id=>{teacherContext=id;lessonLevel=1;navigate('lesson/'+lookup[id].topic);},
    inspect:id=>navigate('inspect/'+id),
    'answer-card':(value,target)=>{
      const [id,option]=value.split('/');
      const q=lookup[id],choice=Number(option),item=target.closest('.bank-item');
      if(!item||!q?.options[choice]||cardAnswers.has(id))return;
      cardAnswers.set(id,choice);
      M.record(state,q,choice);
      state.studyPosition={kind:'list',id:q.id};
      save();
      item.innerHTML=cardContents(q);
      const weekAction=document.getElementById('week-study-action');
      if(route==='lesson/'+q.topic&&weekAction)weekAction.innerHTML=btn(weekSolveLabel(q.topic),'topic-quick',q.topic);
      item.querySelector('.feedback').focus();
    },
    'retry-card':(id,target)=>{
      const item=target.closest('.bank-item');
      if(!item||!cardAnswers.delete(id))return;
      item.innerHTML=cardContents(lookup[id]);
      item.querySelector('.option').focus();
    },
    'extra-answer-card':(value,target)=>{
      const [id,option]=value.split('/'),owner=extraSetsByCourse.get(activeCourse);
      const set=datasets[owner],question=set?.questions.find(q=>q.id===id),choice=Number(option);
      const item=target.closest('.bank-item'),key=owner+'/'+id;
      if(!item||!question?.options[choice]||cardAnswers.has(key))return;
      const q={...question,topicName:set.topics.find(topic=>topic.id===question.topic)?.name||''};
      cardAnswers.set(key,choice);
      M.record(loadCourseProgress(owner),q,choice);
      save(true);
      item.innerHTML=cardContents(q,owner);
      item.querySelector('.feedback').focus();
    },
    'extra-retry-card':(id,target)=>{
      const owner=extraSetsByCourse.get(activeCourse),set=datasets[owner],item=target.closest('.bank-item');
      const question=set?.questions.find(q=>q.id===id);
      if(!item||!question||!cardAnswers.delete(owner+'/'+id))return;
      const q={...question,topicName:set.topics.find(topic=>topic.id===question.topic)?.name||''};
      item.innerHTML=cardContents(q,owner);
      item.querySelector('.option').focus();
    },
    'extra-bookmark':id=>{
      const owner=extraSetsByCourse.get(activeCourse),set=datasets[owner];
      if(!set?.questions.some(q=>q.id===id))return;
      const progress=loadCourseProgress(owner),saved=progress.bookmarks.includes(id);
      progress.bookmarks=saved?progress.bookmarks.filter(value=>value!==id):[...progress.bookmarks,id];
      save(true);if(route==='run'||route==='review')runView(route==='review');else bankResults();toast(saved?'Yer imi kaldırıldı.':'Soru tekrar defterine kaydedildi.');
    },
    answer:id=>{
      if(!run||run.finished||route!=='run')return;
      M.tick(run);
      const q=lookup[run.ids[run.index]],choice=Number(id);
      const progress=q.owner?loadCourseProgress(q.owner):state,recordId=q.originalId||q.id;
      const previous=run.answers[q.id];
      const changed=M.answer(run,q,choice);
      const showFeedback=changed&&run.type!=='exam';
      if(showFeedback&&previous!==choice){
        const token=String(run.startedAt)+'/'+q.id;
        run.recordBaselines ||= {};
        if(previous===undefined||progress.records[recordId]?.runAnswerToken!==token){
          run.recordBaselines[q.id]=progress.records[recordId]?{...progress.records[recordId]}:null;
        } else if(run.recordBaselines[q.id])progress.records[recordId]={...run.recordBaselines[q.id]};
        else delete progress.records[recordId];
        M.record(progress,{...q,id:recordId},choice,run.times[q.id]||0);
        progress.records[recordId].runAnswerToken=token;
      }
      if(changed){markRunPosition();save(!!q.owner);}
      runView();
      if(showFeedback)document.getElementById('run-answer-feedback')?.focus();
    },
    'clear-answer':()=>{
      if(!run||run.finished||route!=='run')return;
      const id=run.ids[run.index];
      const q=lookup[id],progress=q.owner?loadCourseProgress(q.owner):state,recordId=q.originalId||id;
      if(!Object.hasOwn(run.answers,id))return;
      if(run.type!=='exam'){
        const token=String(run.startedAt)+'/'+id;
        if(progress.records[recordId]?.runAnswerToken===token){
          if(run.recordBaselines?.[id])progress.records[recordId]={...run.recordBaselines[id]};
          else delete progress.records[recordId];
        }
        if(run.recordBaselines)delete run.recordBaselines[id];
      }
      delete run.answers[id];save(!!q.owner);runView();
      toast('Cevap kaldırıldı. İstersen yeniden seçebilirsin.');
    },
    next:()=>move(Math.min(run.ids.length-1,run.index+1)),previous:()=>move(Math.max(0,run.index-1)),jump:id=>move(Number(id)),
    flag:()=>{const id=run.ids[run.index];run.flags=run.flags.includes(id)?run.flags.filter(x=>x!==id):[...run.flags,id];save();runView();},
    finish:()=>{if(!run||run.finished)return;const blank=run.ids.length-Object.keys(run.answers).length;confirm('Çalışmayı bitir?',blank?`${blank} soruyu boş bıraktın. Mevcut cevaplarınla sonuç hesaplanacak.`:'Cevapların değerlendirilecek ve sonuç ekranı açılacak.',finishNow);},
    result:()=>navigate('result'),review:()=>{run.index=0;navigate('review');},
    'run-wrongs':()=>{const ids=run.ids.filter(id=>Object.hasOwn(run.answers,id)&&run.answers[id]!==lookup[id].correct);start(run.type==='reinforce'?'reinforce':'quick',ids);},
    'view-history':id=>navigate('history/'+id),
    'remove-history':id=>{
      const index=Number(id);
      if(!Number.isInteger(index)||index<0||index>=state.history.length)return;
      confirm('Bu çalışma sonucunu sil?', 'Yalnızca seçtiğin sonuç geçmişten silinir. Cevap kayıtların ve diğer sonuçların korunur.',()=>{
        state.history.splice(index,1);save();analysis();toast('Çalışma sonucu silindi.');
      });
    },
    'exam-count':id=>{
      examConfig.count=Number(id);
      document.getElementById('exam-count').value=id;
    },
    'exam-minutes':id=>{
      examConfig.minutes=Number(id);
      document.getElementById('exam-minutes').value=examConfig.minutes?id:'';
    },
    'start-exam':()=>{
      const pool=examPool(),{count,minutes}=examConfig;
      if(!Number.isSafeInteger(count)||count<1||count>pool.length)return toast(`Soru sayısı 1 ile ${pool.length} arasında olmalı.`);
      if(!Number.isSafeInteger(minutes)||minutes<0||!Number.isSafeInteger(Date.now()+minutes*60000))return toast('Süreyi dakika olarak tam sayı gir.');
      start('exam',M.shuffle(pool).slice(0,count).map(q=>q.id),minutes);
    },
    theme:()=>{theme=theme==='dark'?'light':'dark';window.SiteTheme.set(theme);save(true);},
    clear:()=>confirm('Tüm çalışma kayıtlarını temizle?','Tüm derslerdeki cevapların, yer imlerin ve sonuç geçmişin bu oturumdan ve bu tarayıcıdan kaldırılacak.',()=>{
      courseProgress.clear();
      courseRuns.clear();
      cardAnswers.clear();
      state=M.empty(D.version);
      courseProgress.set(activeCourse,state);
      run=null;
      save(true,!consent);
      render(false);
      toast('Çalışma kayıtları temizlendi.');
    })
  };
  function move(index){if(!run||index<0||index>=run.ids.length)return;M.tick(run);run.index=index;if(!run.finished)markRunPosition();save();runView(route==='review');window.scrollTo({top:0,behavior:'instant'});main.focus({preventScroll:true});}
  menuToggle.addEventListener('click',()=>setCourseMenu(!menuOpen));
  filterToggle.addEventListener('click',()=>setBankFilters(!bankFiltersOpen));
  main.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&bankFiltersOpen){
      e.preventDefault();
      setBankFilters(false,true);
    }
  });
  coursePicker.addEventListener('click',e=>{
    if(e.target.closest('[data-picker-current]')){coursePicker.close();return;}
    if(e.target===coursePicker&&e.detail>0){
      const rect=coursePicker.getBoundingClientRect();
      if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom){coursePicker.close();return;}
    }
    if(e.target.closest('a[href]')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)coursePicker.close();
  });
  courseSidebar.addEventListener('click',e=>{
    if(menuOpen&&e.target.closest('#course-menu a')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
      setCourseMenu(false,menuToggle.getClientRects().length>0||!!document.querySelector('[data-action="run-menu"]')?.getClientRects().length);
    }
  });
  courseSidebar.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!menuOpen)return;
    e.preventDefault();
    setCourseMenu(false,true);
  });
  document.addEventListener('click',e=>{if(!e.target.closest('.dua-islemler'))closePrayerMenu();const target=e.target.closest('[data-action]');if(!target||target.disabled)return;const fn=actions[target.dataset.action];if(fn)fn(target.dataset.id,target);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closePrayerMenu();});
  function readExamInput(el){
    if(el.id==='exam-count')examConfig.count=el.value===''?'':Number(el.value);
    else if(el.id==='exam-minutes')examConfig.minutes=Number(el.value);
  }
  document.addEventListener('input',e=>readExamInput(e.target));
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='bank-status'){
      bankStatus=el.value;
      bankResults();
    }else if(el.name==='bank-source'){
      if(el.checked)bankSources.add(el.value);else bankSources.delete(el.value);
      bank();
      document.querySelector(`input[name="bank-source"][value="${el.value}"]`)?.focus();
    }else if(el.name==='bank-week'){
      changeWeek('bank',bankWeeks,el);
      bankResults();
    }else if(el.name==='extra-bank-week'){
      changeWeek('extra-bank',extraBankTopics,el);
      bankResults();
    }else if(el.name==='exam-week'){
      changeWeek('exam',examWeeks,el);
      updateExamCountLimit();
    }else if(el.name==='exam-extra-week'){
      changeWeek('exam-extra',examExtraTopics,el);
      updateExamCountLimit();
    }else if(el.name==='exam-prep-week'){
      changeWeek('exam-prep',examPrepWeeks,el);
      updateExamCountLimit();
    }else if(el.name==='exam-source'){
      if(el.checked)examSources.add(el.value);else examSources.delete(el.value);
      const count=examPool().length;if(count&&examConfig.count>count)examConfig.count=count;
      exam();document.querySelector(`input[name="exam-source"][value="${el.value}"]`)?.focus();
    }else if(el.id==='exam-topic'){
      examConfig.topic=el.value;
      if(examConfig.count>examPool().length)examConfig.count=examPool().length;
      exam();
      document.getElementById('exam-topic').focus();
    }else if(el.id==='remember'){
      if(consent&&!el.checked)for(const id of Object.keys(datasets))loadCourseProgress(id);
      const previousConsent=consent;
      consent=el.checked;
      const saved=save(true,!consent);
      if(!saved){consent=previousConsent;el.checked=previousConsent;refreshChrome();return;}
      el.checked=consent;
      if(route==='settings'){
        settings();
        document.getElementById('remember').focus();
      }else if(consent&&route==='academy')academy();
      if(saved)toast(consent?'İlerlemen bu cihazda ve tarayıcıda kaydedilecek.':'Kalıcı kayıt kapatıldı. Çalışman bu oturumda devam ediyor.');
    }else readExamInput(el);
  });
  document.addEventListener('submit',e=>{
    if(e.target.id!=='exam-form')return;
    e.preventDefault();
    readExamInput(document.getElementById('exam-count'));
    readExamInput(document.getElementById('exam-minutes'));
    actions['start-exam']();
  });
  document.getElementById('theme').addEventListener('click',actions.theme);
  document.getElementById('closing-notice-ok').addEventListener('click',dismissClosingNotice);
  closingNotice.addEventListener('cancel',dismissClosingNotice);
  document.getElementById('confirm-cancel').addEventListener('click',()=>{document.getElementById('confirm-dialog').close();confirmAction=null;});
  document.getElementById('confirm-ok').addEventListener('click',()=>{document.getElementById('confirm-dialog').close();const fn=confirmAction;confirmAction=null;if(fn)fn();});
  document.addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea')||coursePicker.open||document.getElementById('confirm-dialog').open)return;if(route==='run'&&run&&!run.finished&&/^[1-5]$/.test(e.key)){e.preventDefault();actions.answer(String(Number(e.key)-1));}});
  window.addEventListener('storage',event=>{
    if(event.key===window.SiteTheme.key){theme=window.SiteTheme.get();refreshChrome();}
    if(event.key==='muskam-consent'&&event.newValue==='no'&&consent){
      consent=false;
      knownRaw.clear();
      refreshChrome();
      if(route==='academy')academy();
      else if(route==='settings')settings();
    }else if(event.key==='muskam-consent'&&event.newValue==='yes'&&!consent)syncFromOtherTabs();
    else if(event.key?.startsWith('muskam-progress')&&consent)syncFromOtherTabs(event.key);
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncFromOtherTabs();});
  window.addEventListener('pageshow',event=>{if(event.persisted)syncFromOtherTabs();});
  window.matchMedia?.('(min-width: 801px)').addEventListener?.('change',()=>{if(['run','review'].includes(route.split('/')[0])&&run)runView(route==='review');});
  window.addEventListener('hashchange',()=>render());
  window.addEventListener('pagehide',()=>{if(run&&!run.finished&&route==='run'&&!document.hidden)M.tick(run);save();});
  setInterval(()=>{finishBackgroundExams();if(!run||run.finished)return;if(run.type==='exam'||(route==='run'&&!document.hidden))M.tick(run);else run.tickAt=Date.now();if(run.deadline&&Date.now()>=run.deadline){document.getElementById('confirm-dialog').close();confirmAction=null;finishNow(route==='run');toast('Süre doldu. Deneme mevcut cevaplarınla tamamlandı.');return;}const el=document.getElementById('run-timer');if(el)el.textContent=clock();},1000);
  render();
  window.SiteRelease?.start(() => {
    const page=route.split('/')[0];
    if (['run','review','exam'].includes(page) || cardAnswers.size || coursePicker.open ||
        document.getElementById('confirm-dialog').open) return false;
    if (consent) return save(true);
    return ![...courseProgress.values()].some(progress =>
      progress.activeRun || Object.keys(progress.records).length || progress.bookmarks.length || progress.history.length);
  });
  // QA hook exposes existing in-memory actions only, no personal identity or network access.
  window.MuskamApp={actions,render,getState:()=>state,getRun:()=>run,getConsent:()=>consent};
})();
