// Track layouts: closed-loop control points [x, z] (Y is computed from `hills`).
// The first two points define the start straight; index 0 of the sampled track is the start line.
// hills: [amplitude, cycles per lap, phase] sinusoids (flattened near the start line).
// Designed with a checker (lap 1090-1290 m, min corner radius >= ~18 m, no near-overlaps).

export const LAYOUTS = {
  // Interlagos-inspired: long pit straight, "S" after the line, back straight, twisty infield, uphill sweep home.
  sunshine: {
    halfWidth: 9.5,
    ctrl: [
      [-120, 0], [0, 0], [120, 0], [168, -14], [185, -50], [172, -85], [185, -118], [222, -142], [252, -182],
      [240, -230], [195, -248], [150, -228], [110, -200], [60, -205], [25, -243], [-20, -255], [-62, -232],
      [-62, -185], [-35, -148], [-55, -110], [-115, -98], [-162, -78], [-185, -40], [-170, -8],
    ],
    hills: [[3.8, 1, 0.6], [1.4, 3, 2.0]],
  },
  // European hill circuit: fast sweepers and elevation.
  canyon: {
    halfWidth: 9,
    ctrl: [
      [-60, 0], [60, 0], [160, 10], [230, 50], [250, 110], [215, 160], [150, 165], [110, 130], [60, 120],
      [10, 160], [-30, 220], [-100, 235], [-160, 200], [-170, 140], [-145, 90], [-170, 40], [-140, 5],
    ],
    hills: [[6.0, 1, 2.4], [2.0, 2, 0.3]],
  },
  // Street circuit: right angles, long straights, walls close to the road.
  snow: {
    halfWidth: 8.8,
    ctrl: [
      [-100, 0], [20, 0], [140, 0], [175, 10], [185, 45], [185, 140], [170, 175], [130, 180], [60, 180],
      [40, 165], [30, 140], [0, 125], [-60, 125], [-80, 140], [-110, 175], [-150, 180], [-185, 160],
      [-190, 110], [-190, 40], [-170, 8],
    ],
    hills: [[1.6, 1, 4.0], [0.6, 3, 1.0]],
  },
  // City circuit under grey skies.
  neon: {
    halfWidth: 9.5,
    ctrl: [
      [-80, 0], [40, 0], [140, -5], [200, -40], [215, -100], [180, -140], [120, -130], [80, -100], [30, -110],
      [0, -160], [-30, -210], [-90, -225], [-150, -200], [-165, -145], [-130, -100], [-152, -55], [-140, -12],
    ],
    hills: [[3.0, 1, 1.0], [1.5, 2, 3.0]],
  },
};
