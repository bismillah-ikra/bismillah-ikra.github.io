const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
global.window = global;
require(path.join(root, 'site/data.js'));
require(path.join(root, 'site/course-data.js'));
require(path.join(root, 'site/din-bilim-preparation.js'));
require(path.join(root, 'site/dersler/courses.js'));
const sets = global.PAYLASIM_COURSE_DATA;
const data = global.PaylasimCatalog.courses.map(([id, name]) => {
  const main = id === 'din-bilim-iliskisi'
    ? { topics: MUSKAM_DATA.topics, questions: [...MUSKAM_DATA.questions, ...sets[id].questions].sort((a,b) => Number(a.topic.split('-')[1])-Number(b.topic.split('-')[1]) || a.number-b.number) }
    : sets[id];
  if (!main) throw Error(`${name} için soru verisi bulunamadı.`);
  const extraSets = Object.values(sets).filter(set => set.parentCourse === id);
  if (id === 'din-bilim-iliskisi') return { id, name, sets: [
    { name: 'Haftalara göre sorular', topics: DIN_BILIM_PREPARATION.topics, questions: DIN_BILIM_PREPARATION.questions }
  ], archive: [
    { name: 'Önceki haftalık sorular', topics: main.topics, questions: main.questions },
    ...extraSets.map(set => ({ name: 'Ek soru setleri', topics: set.topics, questions: set.questions }))
  ] };
  if (id === 'batida-islam-arastirmalari') return { id, name: name + ' - Ek Sorular', sets: [
    { name: 'Ek sorular', topics: main.topics, questions: main.questions }
  ] };
  // Örnek Hadis'in Sayılar seti sitede Sınava hazırlık bölümünde yer alır.
  const extraName = id === 'ornek-hadis-metinleri' ? 'Sınava hazırlık' : 'Ek sorular';
  return { id, name, sets: [
    { name: extraSets.length && extraName === 'Ek sorular' ? 'Ana sorular' : 'Haftalık sorular', topics: main.topics, questions: main.questions },
    ...extraSets.map(set => ({ name: extraName, topics: set.topics, questions: set.questions }))
  ] };
});
const dinBilim = data.find(course => course.id === 'din-bilim-iliskisi');
data.push({ id: dinBilim.id + '-ek-sorular', name: dinBilim.name + ' - Ek Sorular', sets: dinBilim.archive });
delete dinBilim.archive;
fs.writeFileSync(path.join(process.argv[2], 'question-data.json'), JSON.stringify(data));
