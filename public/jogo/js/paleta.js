/**
 * VIGÍLIA — paleta travada.
 * Fonte única de cor do projeto: cena 3D, luzes, UI e bíblia de arte leem daqui.
 * Não adicione cores novas; derive misturas com `misturar()` e documente na bíblia.
 */
import * as THREE from 'three';

export const PALETA = Object.freeze({
  // Valores (85–90% da imagem)
  tinta: '#1E1B1A', //  valor mais escuro permitido — nunca #000
  ardosia: '#2E3236', // lado em sombra da arquitetura, névoa
  pedra: '#55575A', //  pisos e paredes
  poeira: '#8C877E', // pedra iluminada, tecido
  osso: '#CFC6B4', //   texto, realces, luz neutra
  // Acentos (≤ 10–15% da imagem, cada um com um único significado)
  brasa: '#D9893B', //  a chama do jogador e tudo que ela pode acender
  azinhavre: '#6F9C93', // luz do mundo: fachos, rota, saída
  sangue: '#8A3B34', // ameaça: sombras, perda de chama
});

export function cor(nome) {
  return new THREE.Color(PALETA[nome]);
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Mistura em sRGB entre duas cores da paleta (mesmo resultado do color-mix(in srgb) da UI). */
export function misturar(a, b, t) {
  const ca = rgb(PALETA[a]);
  const cb = rgb(PALETA[b]);
  const m = ca.map((v, i) => v + (cb[i] - v) * t);
  return new THREE.Color().setRGB(m[0], m[1], m[2], THREE.SRGBColorSpace);
}

/** Cores derivadas — as únicas misturas permitidas. */
export const DERIVADAS = Object.freeze({
  nevoa: misturar('tinta', 'ardosia', 0.45), // fundo + névoa exponencial
  topoParede: misturar('tinta', 'ardosia', 0.3), // tampa dos volumes (corte de cenário)
  luzLua: misturar('azinhavre', 'osso', 0.45), // luz-chave fria do mundo
  ceuHemi: misturar('ardosia', 'azinhavre', 0.35), // preenchimento
  cobre: misturar('azinhavre', 'pedra', 0.55), // portão de cobre oxidado
  ferro: misturar('tinta', 'pedra', 0.35), // lampiões, vara
  manto: misturar('poeira', 'osso', 0.15), // tecido do acendedor
  corpoSombra: misturar('tinta', 'ardosia', 0.2), // corpo das sombras (neutro escuro; o sangue fica só no olho)
  // --- Jerusalém, século I
  pele: misturar('poeira', 'brasa', 0.28), // tom de pele mediterrâneo, sem saturar
  peleEscura: misturar('pedra', 'brasa', 0.3),
  cabelo: misturar('tinta', 'pedra', 0.22),
  grisalho: misturar('pedra', 'osso', 0.4),
  linho: misturar('osso', 'poeira', 0.2), // veste clara (Jesus, sacerdotes, toga)
  calcario: misturar('pedra', 'poeira', 0.62), // pedra de Jerusalém ao dia
  terra: misturar('poeira', 'tinta', 0.42), // chão de terra batida
  folha: misturar('azinhavre', 'tinta', 0.42), // oliveiras, palmeiras, ramos
  madeira: misturar('poeira', 'tinta', 0.55),
  barro: misturar('brasa', 'pedra', 0.55), // jarros, telhas
  tunicaRomana: misturar('sangue', 'tinta', 0.4), // única veste em tom de sangue: o inimigo armado
  bronze: misturar('brasa', 'tinta', 0.45),
  ceuDia: misturar('pedra', 'poeira', 0.35), // fundo e névoa ao dia
  veste1: misturar('poeira', 'pedra', 0.45),
  veste2: misturar('azinhavre', 'pedra', 0.5),
  veste3: misturar('brasa', 'pedra', 0.62),
  veste4: misturar('pedra', 'tinta', 0.25),
  veste5: misturar('sangue', 'pedra', 0.6),
  veste6: misturar('osso', 'pedra', 0.45),
});
