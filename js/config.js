// Shared game configuration. Owned by the integrator (main). Other modules may import, never edit.
export const GAME_TITLE = 'Kart do Betão';

// stats are 1..5. speed = top speed, accel = acceleration, handling = steering/drift, weight = bump strength
export const CHARACTERS = [
  {
    id: 'p1', name: 'Caio', isHuman: true,
    quote: 'Não é querendo me gabar em web design, mas até o Google pesquisa como eu faço!',
    faceUrl: 'assets/face1.jpg', portraitUrl: 'assets/portrait1.jpg',
    skinColor: 0xd9a27e, hairColor: 0x1a1412, shirtColor: 0xf2f2f2, accentColor: 0x7a1f2b,
    kartColor: 0x1e88e5, kartAccent: 0xffffff,
    features: { hair: 'curly-short', glasses: 'round-black', beard: 'stubble', earrings: false, necklace: false },
    stats: { speed: 3, accel: 4, handling: 4, weight: 2 },
  },
  {
    id: 'p2', name: 'Andreia', isHuman: true,
    quote: 'Vou rezar um terço antes de correr!',
    faceUrl: 'assets/face2.jpg', portraitUrl: 'assets/portrait2.jpg',
    skinColor: 0xd8a17f, hairColor: 0x9a9894, shirtColor: 0xc98a80, accentColor: 0xd4a24a,
    kartColor: 0xe91e63, kartAccent: 0xffd54f,
    features: { hair: 'long-straight-silver', glasses: null, beard: null, earrings: 'gold-hoops', necklace: 'gold' },
    stats: { speed: 3, accel: 3, handling: 5, weight: 2 },
  },
  {
    id: 'p3', name: 'Roberto', isHuman: true,
    quote: 'Se correr o bicho pega... se ficar, eu pego vocês!',
    faceUrl: 'assets/face3.jpg', portraitUrl: 'assets/portrait3.jpg',
    skinColor: 0xc08a68, hairColor: 0x1a1714, shirtColor: 0x151515, accentColor: 0xb0b0b0,
    kartColor: 0x212121, kartAccent: 0xff5722,
    features: { hair: 'slicked-back-dark', glasses: null, beard: 'stubble', earrings: false, necklace: false },
    stats: { speed: 5, accel: 2, handling: 2, weight: 5 },
  },
  {
    id: 'p4', name: 'Cauê', isHuman: true,
    quote: 'Sou tão bom no volante que até o Waze pede carona!',
    faceUrl: 'assets/face4.jpg', portraitUrl: 'assets/portrait4.jpg',
    skinColor: 0xd29b78, hairColor: 0x111111, shirtColor: 0x1f3a33, accentColor: 0xc9a227,
    kartColor: 0x43a047, kartAccent: 0x111111,
    features: { hair: 'short-crop', glasses: null, beard: 'goatee', earrings: 'small-left', necklace: 'thin-gold' },
    stats: { speed: 4, accel: 4, handling: 3, weight: 3 },
  },
  {
    id: 'p5', name: 'Nicolli', isHuman: true,
    quote: 'Não sou piloto profissional porque ainda não descobriram meu talento!',
    faceUrl: 'assets/face5.jpg', portraitUrl: 'assets/portrait5.jpg',
    skinColor: 0xe8bea3, hairColor: 0xc4a46a, shirtColor: 0x1c2135, accentColor: 0xc0392b,
    kartColor: 0x8e44ad, kartAccent: 0xffffff,
    features: { hair: 'long-straight-blonde', glasses: null, beard: null, earrings: false, necklace: null },
    stats: { speed: 4, accel: 4, handling: 4, weight: 2 },
  },
];

// Filler CPU racers (helmeted, no photo) so a race has 8 karts.
export const BOTS = [
  { id: 'b1', name: 'Faísca', isHuman: false, faceUrl: null, helmetColor: 0xffc107, shirtColor: 0x333333, skinColor: 0xc99070, kartColor: 0xffc107, kartAccent: 0x222222, features: { helmet: true }, stats: { speed: 3, accel: 4, handling: 3, weight: 3 } },
  { id: 'b3', name: 'Cometa', isHuman: false, faceUrl: null, helmetColor: 0x00bcd4, shirtColor: 0x004d57, skinColor: 0xe0b090, kartColor: 0x00bcd4, kartAccent: 0xff4081, features: { helmet: true }, stats: { speed: 3, accel: 3, handling: 4, weight: 2 } },
  { id: 'b4', name: 'Brasa', isHuman: false, faceUrl: null, helmetColor: 0xff5722, shirtColor: 0x3e1a10, skinColor: 0x8d5a3b, kartColor: 0xff5722, kartAccent: 0xffeb3b, features: { helmet: true }, stats: { speed: 4, accel: 3, handling: 2, weight: 4 } },
];

// cc classes: max speed multiplier and AI skill
export const CC_CLASSES = {
  50: { label: '50cc', speedMul: 0.78, aiSkill: 0.45 },
  100: { label: '100cc', speedMul: 0.9, aiSkill: 0.7 },
  150: { label: '150cc', speedMul: 1.0, aiSkill: 0.92 },
};

export const TOTAL_KARTS = 8;
export const DEFAULT_LAPS = 3;
export const GP_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];
export const CUP_NAME = 'Copa do Betão';
