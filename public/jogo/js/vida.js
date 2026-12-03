/**
 * Vida ambiente por capítulo: animais (GLB), pastor com rebanho e crianças que brincam.
 * Ficam em células livres junto às casas e muros, longe do início e do elenco, e vagam
 * devagar (nunca bloqueiam o roteiro: a separação entre corpos os afasta do caminho).
 */
const A = (especie, n = 1) => Array.from({ length: n }, () => ({ tipo: 'animal', especie, vagar: especie === 'galo' ? 1.6 : 2.4 }));
const PASTOR = { nome: 'Pastor', spec: { humano: 'homem-forte', base: 'homem-c', veste: 'veste3', manto: 'veste4', cabeca: 'lenco', corCabeca: 'linho', barba: 'cabelo', item: 'cajado' }, vagar: 2.2, vel: 0.9, fala: 'O Senhor é o meu pastor; nada me faltará.' };
const CRIANCA = (i) => ({ nome: 'Criança', spec: { crianca: true, base: i % 2 ? 'mulher-c' : 'homem-d', mulher: !!(i % 2), veste: ['veste6', 'veste3', 'veste1', 'linho'][i % 4], manto: null, barba: null, cabeca: 'nada', item: null, altura: 1.12 + (i % 3) * 0.08 }, vagar: 3.2, vel: 1.7 });

export const VIDA = [
  /* 0 entrada em Jerusalém */ [...A('ovelha', 3), ...A('cabra', 2), ...A('galo'), PASTOR, CRIANCA(0), CRIANCA(1), CRIANCA(2)],
  /* 1 noite na cidade */ [...A('cavalo'), ...A('cabra')],
  /* 2 mercado */ [...A('boi'), { tipo: 'jumento', vagar: 1.5, nome: 'Jumento de carga' }, ...A('ovelha', 3), ...A('cabra', 2), ...A('galo', 2), CRIANCA(3), CRIANCA(4)],
  /* 3 a ceia */ [...A('galo'), ...A('ovelha', 2), CRIANCA(5)],
  /* 4 Getsêmani */ [],
  /* 5 pátio de Caifás: "e logo o galo cantou" (Mt 26:74) */ [...A('galo')],
  /* 6 pretório */ [...A('cavalo', 2), CRIANCA(6)],
  /* 7 o caminho e o sepulcro */ [...A('ovelha', 4), ...A('cabra', 2), PASTOR, ...A('boi')],
];

/** Escolhe células livres na beira das ruas e devolve definições de ator. */
export function vidaDoCapitulo(idx, def, fase) {
  const lista = VIDA[idx] || [];
  if (!lista.length) return {};
  const ocupadas = Object.values(def.atores || {}).map((a) => a.cel).filter(Boolean);
  const ini = fase.celDe(fase.inicio);
  const solido = (ch) => ch === 'C' || ch === '#' || ch === '=' || ch === 'M' || ch === 'J';
  const cand = [];
  for (let r = 1; r < fase.H - 2; r++) for (let c = 1; c < fase.W - 1; c++) {
    if (!fase.caminhavel(c, r) || fase.celula(c, r) === 'B') continue;
    if (Math.hypot(c - ini[0], r - ini[1]) < 5) continue;
    if (ocupadas.some(([oc, or]) => Math.abs(oc - c) + Math.abs(or - r) < 3)) continue;
    let viz = 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (solido(fase.celula(c + dc, r + dr))) viz++;
    if (viz === 0) continue;
    let livres = 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (fase.caminhavel(c + dc, r + dr)) livres++;
    if (livres < 3) continue; // nada de bichos em becos estreitos
    cand.push([c, r]);
  }
  // espalha: sorteio determinístico e distância mínima entre grupos
  let s = (idx + 1) * 2654435761 >>> 0;
  const aleat = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out = {};
  const usadas = [];
  lista.forEach((d, i) => {
    let esc = null;
    for (let k = 0; k < 40 && cand.length; k++) {
      const p = cand[Math.floor(aleat() * cand.length)];
      if (usadas.every(([uc, ur]) => Math.abs(uc - p[0]) + Math.abs(ur - p[1]) >= 2)) { esc = p; break; }
    }
    if (!esc) return;
    usadas.push(esc);
    out[`vida_${i}`] = { ...d, cel: esc, ang: aleat() * Math.PI * 2, dx: (aleat() - 0.5) * 0.6, dz: (aleat() - 0.5) * 0.6 };
  });
  return out;
}
