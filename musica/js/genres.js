/**
 * Catálogo de estilos. Cada estilo combina:
 *  - audius: gênero oficial do Audius e/ou termos de busca (faixas sob demanda)
 *  - radio:  etiquetas do Radio Browser (rádios ao vivo), opcionalmente só do Brasil.
 *            exclude: descarta rádios com estas etiquetas; must: exige uma destas;
 *            prefer: rádios cujo nome combina com esta expressão vêm primeiro.
 *  - audius: null = estilo só de rádios (ex.: anos 80, cujos sucessos originais só
 *            tocam nas rádios — no Audius só há artistas independentes).
 */

const g = (id, name, section, colors, audius, radio, desc = '') => ({ id, name, section, colors, audius, radio, desc });

export const SECTIONS = [
  { id: 'anos80', name: 'Anos 80 internacional' },
  { id: 'mundo', name: 'Estilos do mundo' },
  { id: 'momentos', name: 'Para cada momento' },
  { id: 'brasil', name: 'Estilos do Brasil' },
];

/** Etiquetas que não combinam com "sucessos internacionais da época". */
const X80 = ['sertanejo', 'sertaneja', 'mpb', 'musica brasileira', 'brazilian', 'español', 'espanol', 'gospel', 'christian',
  'news', 'talk', 'sport', 'heavy metal', 'black metal', 'death metal', 'religio'];

export const GENRES = [
  // ---- Anos 80 internacional (só rádios: tocam os sucessos originais) ----
  g('anos80', 'Sucessos dos Anos 80', 'anos80', ['#7e22ce', '#22d3ee'], null, { tags: ['80s', '80s hits', 'eighties', '80er'], exclude: X80, prefer: '80|eighties' }, 'Só os hits internacionais que bombaram na época'),
  g('flashback', 'Flashback', 'anos80', ['#be185d', '#f59e0b'], null, { tags: ['flashback', 'classic hits', '80s'], exclude: X80, prefer: 'flash|80|classic' }, 'Os clássicos internacionais que marcaram época'),
  g('pop80', 'Pop dos Anos 80', 'anos80', ['#ec4899', '#8b5cf6'], null, { tags: ['80s pop', '80s'], must: ['pop', 'hits', 'top 40', 'chart'], exclude: X80, prefer: '80' }),
  g('rock80', 'Rock dos Anos 80', 'anos80', ['#991b1b', '#f97316'], null, { tags: ['80s rock', 'glam rock', 'hair metal', '80s'], must: ['rock', 'glam', 'hair metal'], exclude: X80, prefer: '80' }),
  g('newwave', 'New Wave e Synthpop', 'anos80', ['#0e7490', '#e879f9'], null, { tags: ['new wave', 'synthpop', 'synth pop'], exclude: X80 }),
  g('dance80', 'Dance e Disco 80', 'anos80', ['#c026d3', '#facc15'], null, { tags: ['80s', 'italo disco', 'disco'], must: ['dance', 'disco', 'italo'], exclude: X80, prefer: '80' }),
  g('italo', 'Italo Disco', 'anos80', ['#16a34a', '#ef4444'], null, { tags: ['italo disco', 'italo dance'], exclude: X80 }),
  g('baladas80', 'Baladas Românticas', 'anos80', ['#be123c', '#fda4af'], null, { tags: ['love songs', '80s', 'power ballads'], must: ['love', 'ballad', 'romantic', 'soft', 'adult contemporary'], exclude: X80 }, 'Love songs que marcaram os anos 70, 80 e 90'),
  g('anos70', 'Anos 70', 'anos80', ['#a16207', '#f472b6'], null, { tags: ['70s'], exclude: X80, prefer: '70' }),
  g('anos90', 'Anos 90', 'anos80', ['#0f766e', '#f472b6'], null, { tags: ['90s'], exclude: X80, prefer: '90' }),

  // ---- Brasil ----
  g('funk', 'Funk', 'brasil', ['#be185d', '#7c3aed'], { search: ['funk brasileiro', 'baile funk', 'funk mandelão'] }, { tags: ['funk'], country: 'BR' }, 'O pancadão do baile'),
  g('pagode', 'Pagode', 'brasil', ['#047857', '#facc15'], { search: ['pagode'] }, { tags: ['pagode'], country: 'BR' }, 'Roda de pagode e samba'),
  g('samba', 'Samba', 'brasil', ['#15803d', '#eab308'], { search: ['samba', 'samba de raiz'] }, { tags: ['samba'], country: 'BR' }),
  g('mpb', 'MPB', 'brasil', ['#0e7490', '#f97316'], { search: ['mpb', 'música popular brasileira'] }, { tags: ['mpb'], country: 'BR' }, 'Música popular brasileira'),
  g('forro', 'Forró', 'brasil', ['#c2410c', '#fde047'], { search: ['forró', 'forro'] }, { tags: ['forró', 'forro'], country: 'BR' }, 'Xote, baião e arrasta-pé'),
  g('piseiro', 'Piseiro e Arrocha', 'brasil', ['#9d174d', '#fb923c'], { search: ['piseiro', 'arrocha'] }, { tags: ['piseiro', 'arrocha', 'forró'], country: 'BR' }),
  g('gospel', 'Gospel', 'brasil', ['#1d4ed8', '#a5b4fc'], { genre: 'Devotional', search: ['louvor', 'gospel'] }, { tags: ['gospel'], country: 'BR' }, 'Louvor e adoração'),
  g('axe', 'Axé', 'brasil', ['#ea580c', '#fde047'], { search: ['axé', 'axe music'] }, { tags: ['axe', 'axé'], country: 'BR' }),
  g('bossa', 'Bossa Nova', 'brasil', ['#334155', '#94a3b8'], { search: ['bossa nova'] }, { tags: ['bossa nova'] }),
  g('rapbr', 'Rap Nacional', 'brasil', ['#18181b', '#ef4444'], { search: ['rap nacional', 'trap brasileiro', 'rap brasileiro'] }, { tags: ['rap', 'hip hop'], country: 'BR' }),
  g('brega', 'Brega', 'brasil', ['#db2777', '#f472b6'], { search: ['brega funk', 'tecnobrega', 'brega'] }, { tags: ['brega'], country: 'BR' }),
  g('rocknac', 'Rock Nacional', 'brasil', ['#7f1d1d', '#f97316'], { search: ['rock nacional', 'rock brasileiro'] }, { tags: ['rock nacional', 'rock'], country: 'BR' }),
  g('hitsbr', 'Hits do Brasil', 'brasil', ['#16a34a', '#2563eb'], { search: ['brasil'] }, { tags: ['hits', 'pop'], country: 'BR', exclude: ['sertanejo', 'sertaneja'] }, 'As mais tocadas nas rádios'),
  g('sertanejo', 'Sertanejo', 'brasil', ['#b45309', '#f59e0b'], { search: ['sertanejo', 'sertanejo universitário'] }, { tags: ['sertanejo'], country: 'BR' }, 'Modão, universitário e sofrência'),

  // ---- Mundo ----
  g('pop', 'Pop', 'mundo', ['#db2777', '#8b5cf6'], { genre: 'Pop' }, { tags: ['pop', 'top 40'] }),
  g('rock', 'Rock', 'mundo', ['#991b1b', '#1f2937'], { genre: 'Rock' }, { tags: ['rock', 'classic rock'] }),
  g('hiphop', 'Hip-Hop e Rap', 'mundo', ['#a16207', '#111827'], { genre: 'Hip-Hop/Rap' }, { tags: ['hip hop', 'rap'] }),
  g('eletronica', 'Eletrônica', 'mundo', ['#0891b2', '#7c3aed'], { genre: 'Electronic' }, { tags: ['electronic', 'dance'] }),
  g('house', 'House', 'mundo', ['#7c3aed', '#ec4899'], { genre: 'House' }, { tags: ['house', 'deep house'] }),
  g('techno', 'Techno', 'mundo', ['#111827', '#06b6d4'], { genre: 'Techno' }, { tags: ['techno'] }),
  g('trap', 'Trap', 'mundo', ['#4c1d95', '#f43f5e'], { genre: 'Trap' }, { tags: ['trap', 'hip hop'] }),
  g('lofi', 'Lo-Fi', 'mundo', ['#6d28d9', '#f9a8d4'], { genre: 'Lo-Fi' }, { tags: ['lofi', 'chillhop'] }, 'Batidas tranquilas'),
  g('jazz', 'Jazz', 'mundo', ['#78350f', '#fbbf24'], { genre: 'Jazz' }, { tags: ['jazz', 'smooth jazz'] }),
  g('blues', 'Blues', 'mundo', ['#1e3a8a', '#60a5fa'], { genre: 'Blues' }, { tags: ['blues'] }),
  g('classica', 'Clássica', 'mundo', ['#44403c', '#d6d3d1'], { genre: 'Classical' }, { tags: ['classical'] }),
  g('rnb', 'R&B e Soul', 'mundo', ['#831843', '#fb7185'], { genre: 'R&B/Soul' }, { tags: ['rnb', 'soul'] }),
  g('reggae', 'Reggae', 'mundo', ['#15803d', '#dc2626'], { genre: 'Reggae' }, { tags: ['reggae'] }),
  g('latina', 'Latina e Reggaeton', 'mundo', ['#dc2626', '#f59e0b'], { genre: 'Latin' }, { tags: ['reggaeton', 'latin'] }),
  g('kpop', 'K-Pop', 'mundo', ['#ec4899', '#22d3ee'], { search: ['kpop', 'k-pop'] }, { tags: ['kpop', 'k-pop'] }),
  g('metal', 'Metal', 'mundo', ['#0a0a0a', '#71717a'], { genre: 'Metal' }, { tags: ['metal', 'heavy metal'] }),
  g('indie', 'Indie e Alternativo', 'mundo', ['#0f766e', '#a3e635'], { genre: 'Alternative' }, { tags: ['indie', 'alternative'] }),
  g('country', 'Country', 'mundo', ['#92400e', '#fcd34d'], { genre: 'Country' }, { tags: ['country'] }),
  g('folk', 'Folk e Acústico', 'mundo', ['#3f6212', '#d9f99d'], { genre: 'Folk' }, { tags: ['folk', 'acoustic'] }),
  g('dnb', 'Drum & Bass', 'mundo', ['#065f46', '#22d3ee'], { genre: 'Drum & Bass' }, { tags: ['drum and bass', 'dnb'] }),
  g('dubstep', 'Dubstep', 'mundo', ['#3b0764', '#84cc16'], { genre: 'Dubstep' }, { tags: ['dubstep'] }),
  g('disco', 'Disco e Funk Soul', 'mundo', ['#a21caf', '#facc15'], { genre: 'Disco' }, { tags: ['disco', 'funk'] }),
  g('punk', 'Punk', 'mundo', ['#be123c', '#000000'], { genre: 'Punk' }, { tags: ['punk'] }),
  g('trilhas', 'Trilhas Sonoras', 'mundo', ['#1e293b', '#f59e0b'], { genre: 'Soundtrack' }, { tags: ['soundtrack', 'film music'] }),
  g('world', 'Músicas do Mundo', 'mundo', ['#0369a1', '#facc15'], { genre: 'World' }, { tags: ['world music', 'world'] }),

  // ---- Momentos ----
  g('relax', 'Relaxar', 'momentos', ['#0e7490', '#a7f3d0'], { genre: 'Ambient', search: ['relax'] }, { tags: ['chillout', 'relax', 'ambient'] }),
  g('foco', 'Foco e Estudo', 'momentos', ['#312e81', '#818cf8'], { genre: 'Lo-Fi', search: ['study'] }, { tags: ['lofi', 'instrumental'] }),
  g('treino', 'Treino', 'momentos', ['#b91c1c', '#f97316'], { genre: 'Electronic', search: ['workout', 'gym'] }, { tags: ['dance', 'workout'] }),
  g('festa', 'Festa', 'momentos', ['#c026d3', '#f59e0b'], { genre: 'House', search: ['party'] }, { tags: ['dance', 'party', 'hits'] }),
  g('dormir', 'Dormir', 'momentos', ['#020617', '#4338ca'], { genre: 'Ambient', search: ['sleep'] }, { tags: ['sleep', 'ambient', 'meditation'] }),
  g('romantica', 'Romântica', 'momentos', ['#be123c', '#fda4af'], { search: ['love song', 'romantic'] }, { tags: ['romantic', 'love songs'] }),
  g('infantil', 'Infantil', 'momentos', ['#0284c7', '#fde047'], { genre: 'Kids' }, { tags: ['kids', 'children', 'infantil'] }),
];

export const genreById = (id) => GENRES.find((x) => x.id === id) ?? null;

/** Busca estilos pelo nome (ignora acentos e maiúsculas). */
export function matchGenres(query) {
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(String(query ?? '').trim());
  if (!q) return [];
  return GENRES.filter((x) => norm(x.name).includes(q) || norm(x.id).includes(q)
    || (x.radio?.tags ?? []).some((t) => norm(t).includes(q)));
}

/** Estilo correspondente a um gênero do Audius (para a "rádio infinita"). */
export function genreForAudius(audiusGenre) {
  if (!audiusGenre) return null;
  return GENRES.find((x) => x.audius?.genre === audiusGenre) ?? null;
}
