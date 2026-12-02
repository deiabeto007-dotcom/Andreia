/**
 * Fases desenhadas em grade. Cada caractere = uma célula de 2 × 2 m.
 * Norte (topo do texto) fica longe da câmera; a última linha é a "boca de cena".
 *
 *   #  parede alta (5 m) — na última linha vira parede baixa de corte
 *   X  portão de saída (sempre na linha 0)
 *   =  muro baixo (0,9 m) — bloqueia o jogador; sombras flutuam por cima
 *   |  coluna (5,5 m)
 *   L  lampião apagado
 *   B  facho de luz vindo do alto (recarrega a chama)
 *   S  ponto de surgimento de uma sombra
 *   P  início do jogador
 *   .  piso      (espaço) vazio
 */
export const FASES = [
  {
    numero: 'I',
    nome: 'O Vestíbulo',
    instrucao: 'Acenda os lampiões. Fique na luz para recuperar a chama.',
    mapa: [
      '#####X#####',
      '#.........#',
      '#.|.....|.#',
      '#....L....#',
      '#.........#',
      '#==.....==#',
      '#.........#',
      '#..L..B...#',
      '#.......L.#',
      '#|...P...|#',
      '###########',
    ],
  },
  {
    numero: 'II',
    nome: 'A Cisterna',
    instrucao: 'As sombras bebem a chama. Elas não entram na luz.',
    mapa: [
      '#######X#######',
      '#.............#',
      '#..L..|.|..L..#',
      '#.............#',
      '#.S.........B.#',
      '#....=====....#',
      '#.............#',
      '#.|...L.....|.#',
      '#.........S...#',
      '#===.......===#',
      '#......B......#',
      '#.L...........#',
      '#|....P......|#',
      '###############',
    ],
  },
  {
    numero: 'III',
    nome: 'O Coro',
    instrucao: 'Cada lampião aceso é um refúgio. Avance de luz em luz.',
    mapa: [
      '########X########',
      '#...............#',
      '#.|..L.....L..|.#',
      '#.......B.......#',
      '#..S.........S..#',
      '#.|...........|.#',
      '#=====.....=====#',
      '#...............#',
      '#.L....|.|....L.#',
      '#.......S.......#',
      '#|.............|#',
      '#...B.......B.S.#',
      '#.......L.......#',
      '#...............#',
      '#|......P......|#',
      '#################',
    ],
  },
];

/** Valida o desenho das fases (linhas iguais, um P, um X na linha 0, colunas sem tapar lampiões). */
export function validarFases(fases = FASES) {
  const erros = [];
  fases.forEach((f, i) => {
    const w = f.mapa[0].length;
    f.mapa.forEach((linha, r) => {
      if (linha.length !== w) erros.push(`fase ${i}: linha ${r} tem ${linha.length} colunas (esperado ${w})`);
    });
    const todos = f.mapa.join('');
    if ((todos.match(/P/g) || []).length !== 1) erros.push(`fase ${i}: precisa de exatamente um P`);
    if (!f.mapa[0].includes('X')) erros.push(`fase ${i}: o portão X deve estar na linha 0`);
    if (!todos.includes('L')) erros.push(`fase ${i}: sem lampiões`);
    // Regra da bíblia: nenhuma coluna alta a menos de 2 células ao sul de um lampião na mesma coluna.
    f.mapa.forEach((linha, r) => [...linha].forEach((ch, c) => {
      if (ch !== '|') return;
      for (let dr = 1; dr <= 2; dr++) {
        if (f.mapa[r - dr]?.[c] === 'L') erros.push(`fase ${i}: coluna (${c},${r}) tapa o lampião ao norte`);
      }
    }));
  });
  return erros;
}
