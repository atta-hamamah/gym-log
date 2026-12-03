import { ANGLE_CAM, AnimSpec, ANKLE_Y, FRONT_CAM, GROUND, Limb, Pose, SIDE_CAM, Shape } from '../rig';
import { atNeck, both, cableTower, fk, fkb, frame, ik, planted, posts, pullupBar, rod, seat, slab } from '../kit';
import { plank } from './common';

/** Shift scenery sideways (z). */
const shiftZ = (shapes: Shape[], dz: number): Shape[] =>
  shapes.map(sh => (sh.t === 'L3' ? { ...sh, a: [sh.a[0], sh.a[1], sh.a[2] + dz], b: [sh.b[0], sh.b[1], sh.b[2] + dz] } : sh));

const BACK_HL: AnimSpec['hl'] = ['upperTrunk', 'upperArm'];

const pullup = (top: Pose['hip'], topTrunk: number, extra: Partial<Pose> = {}): Pose[] => [
  both({ hip: [99, 122], trunk: -2, aN: ik(100, 18, 'fwd'), lN: fk(165, 255), ...extra } as Pose),
  both({ hip: top, trunk: topTrunk, head: 0, aN: ik(100, 18, 'fwd'), lN: fk(160, 250), ...extra } as Pose),
];

const hingeRow = (gear: AnimSpec['gear']): AnimSpec => ({
  frames: [
    both({ hip: [88, 108], trunk: 70, head: 80, aN: ik(131, 147, 'back'), lN: planted(100) } as Pose),
    both({ hip: [88, 108], trunk: 70, head: 80, aN: ik(114, 114, 'up'), lN: planted(100) } as Pose),
  ],
  gear,
  hl: BACK_HL,
});

const pulldown = (bottom: [number, number], bottomTrunk: number, grip?: { z: number; flare: number; bar: AnimSpec['gear'] }): AnimSpec => {
  const o = grip ? { z: grip.z, flare: grip.flare } : {};
  const legs = grip ? ik(130, ANKLE_Y, 'fwd', { z: 12 }) : ik(130, ANKLE_Y, 'fwd');
  return {
    frames: [
      both({ hip: [95, 130], trunk: -5, aN: ik(95, 25, 'fwd', o), lN: legs } as Pose),
      both({ hip: [95, 130], trunk: bottomTrunk, aN: ik(bottom[0], bottom[1], 'down', o), lN: legs } as Pose),
    ],
    scene: grip
      ? [...seat(78, 110, 140), rod([60, 10, 0], [60, GROUND, 0], 7), rod([60, 10, 0], [100, 8, 0], 4), rod([123, 114, -16], [123, 114, 16], 8, 'equip')]
      : [...seat(78, 110, 140), frame([[60, 10], [60, GROUND]], 6), frame([[60, 10], [100, 8]], 4), { t: 'c', c: [123, 114], rad: 5, r: 'equip' }],
    gear: [{ kind: 'cable', at: 'hands', from: [98, 8] }, ...(grip?.bar ?? [])],
    hl: BACK_HL,
  };
};

const deadlift = (ankleX: number, bottomHip: [number, number], bottomTrunk: number, gear: AnimSpec['gear'], extra: Partial<AnimSpec> = {}, arms: Limb = fk(180, 180), feet?: number): AnimSpec => ({
  frames: [
    both({ hip: bottomHip, trunk: bottomTrunk, head: bottomTrunk + 10, aN: arms, lN: planted(ankleX, ANKLE_Y, feet) } as Pose),
    both({ hip: [ankleX - 1, 100], trunk: 0, aN: arms, lN: planted(ankleX, ANKLE_Y, feet) } as Pose),
  ],
  gear,
  hl: ['lowerTrunk', 'glutes', 'thigh'],
  ...extra,
});

const shrugPose = (sh: number, arm: Limb): Pose => both({ hip: [100, 100], trunk: 0, aN: arm, lN: planted(101, ANKLE_Y, 10), sh } as Pose);

export const BACK: Record<string, AnimSpec> = {
  'ex-deadlift': deadlift(114, [82, 132], 60, [{ kind: 'barbell', at: 'hands', size: 12 }]),
  // Standing inside the hexagonal bar, handles at the sides: a more upright, squat-like pull.
  'ex-trap-bar-deadlift': deadlift(104, [84, 138], 45, [{ kind: 'trapbar', at: 'hands', size: 12 }], {}, fkb(180, 180, 9, 9), 11),
  // Bar starts on the rack pins just below the knees: only the top half of the pull.
  'ex-rack-pull': deadlift(112, [92, 112], 35, [{ kind: 'barbell', at: 'hands', size: 12 }], {
    scene: [
      ...posts(146, 40, 52, 5),
      rod([116, 142, -52], [146, 142, -52], 3), rod([116, 142, 52], [146, 142, 52], 3),
    ],
  }, fkb(180, 180, 7, 7), 10),
  // Very wide stance with the toes and knees turned out, hands inside the knees, chest up.
  'ex-sumo-deadlift': {
    frames: [
      both({ hip: [84, 140], trunk: 34, head: 40, aN: fkb(180, 180, -2, -2), lN: planted(101, ANKLE_Y, 34, 1.4) } as Pose),
      both({ hip: [99, 104], trunk: 0, aN: fkb(180, 180, -2, -2), lN: planted(101, ANKLE_Y, 34, 1.4) } as Pose),
    ],
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    hl: ['thigh', 'glutes'],
    cams: [{ yaw: 76, pitch: 6, label: 'front' }, SIDE_CAM],
  },
  'ex-pull-ups': {
    frames: pullup([104, 82], -10),
    scene: pullupBar(100, 14),
    hl: BACK_HL,
    noGround: true,
  },
  'ex-chinups': {
    frames: pullup([102, 82], -4),
    scene: pullupBar(100, 14),
    hl: ['upperArm', 'upperTrunk'],
    noGround: true,
  },
  // Knees on the assist pad, wide overhand grip: elbows drive down and out.
  'ex-assisted-pullup': {
    frames: [
      both({ hip: [99, 122], trunk: -2, aN: ik(100, 18, 'fwd', { z: 30, flare: 1.4 }), lN: fk(180, 270) } as Pose),
      both({ hip: [104, 84], trunk: -8, head: 0, aN: ik(100, 18, 'fwd', { z: 30, flare: 1.4 }), lN: fk(180, 270) } as Pose),
    ],
    scene: [...pullupBar(100, 14), frame([[150, 8], [150, GROUND]], 6)],
    gear: [{ kind: 'platform', at: 'kN', off: [-14, 7], ang: 90, size: 40 }],
    hl: BACK_HL,
  },
  'ex-lat-pulldown': pulldown([101, 84], -15),
  // Close neutral grip on a V-handle, pulled to the upper chest with the elbows tight.
  'ex-close-grip-pulldown': pulldown([104, 92], -20, {
    z: 5, flare: 0.2,
    bar: [{ kind: 'stick', at: 'hands', axis: 'x', size: 14 }],
  }),
  // Arms stay straight: the bar sweeps from eye level down to the thighs.
  'ex-straight-arm-pulldown': {
    frames: [
      both({ hip: [92, 100], trunk: 25, aN: fkb(40, 40, 3, 3), lN: planted(100, ANKLE_Y, 10) } as Pose),
      both({ hip: [92, 100], trunk: 25, aN: fkb(172, 172, 3, 3), lN: planted(100, ANKLE_Y, 10) } as Pose),
    ],
    scene: cableTower(180, 28),
    gear: [{ kind: 'cable', at: 'hands', from: [174, 28] }, { kind: 'stick', at: 'hands', axis: 'z', size: 52 }],
    hl: ['upperTrunk'],
  },
  'ex-bent-rows': hingeRow([{ kind: 'barbell', at: 'hands' }]),
  'ex-tbar-row': hingeRow([{ kind: 'landmine', at: 'hands', from: [12, GROUND] }]),
  // Far knee and hand on the bench, near foot on the floor beside it: the dumbbell rows up to the hip.
  'ex-db-row': {
    frames: [
      { hip: [80, 100], trunk: 80, head: 90, aN: ik(126, 152, 'back'), aF: ik(127, 145, 'back'), lN: ik(66, ANKLE_Y, undefined, { z: 24 }), lF: ik(48, 143, 'down') },
      { hip: [80, 100], trunk: 80, head: 90, aN: ik(108, 108, 'up'), aF: ik(127, 145, 'back'), lN: ik(66, ANKLE_Y, undefined, { z: 24 }), lF: ik(48, 143, 'down') },
    ],
    scene: [
      ...shiftZ([...posts(48, 150, 8), ...posts(132, 150, 8)], -10),
      slab([40, 152], [140, 152], 8, 12, 'equip', -10),
    ],
    gear: [{ kind: 'dumbbell', at: 'hN' }],
    hl: BACK_HL,
  },
  'ex-chest-supported-row': {
    frames: [
      both({ hip: [84, 132], trunk: 55, head: 70, aN: ik(122, 160, 'back', { z: 17 }), lN: ik(30, 178, undefined, { z: 12 }), fN: 150 } as Pose),
      both({ hip: [84, 132], trunk: 55, head: 70, aN: ik(110, 128, 'up', { z: 19, flare: 0.5 }), lN: ik(30, 178, undefined, { z: 12 }), fN: 150 } as Pose),
    ],
    scene: [
      frame([[100, 136], [100, GROUND]], 3),
      frame([[130, 112], [150, GROUND]], 3),
      { t: 'l', a: [78, 148], b: [138, 106], w: 8, r: 'equip' },
    ],
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: BACK_HL,
  },
  'ex-seated-row': {
    frames: [
      both({ hip: [80, 154], trunk: 20, aN: ik(148, 120, 'down'), lN: ik(142, 158, 'up'), fN: 10 } as Pose),
      both({ hip: [80, 154], trunk: -5, aN: ik(98, 126, 'back'), lN: ik(142, 158, 'up'), fN: 10 } as Pose),
    ],
    scene: [
      frame([[56, 164], [106, 164]], 7),
      frame([[80, 164], [80, GROUND]], 4),
      frame([[149, 134], [149, 168]], 5),
      ...cableTower(184, 140, 90),
    ],
    gear: [{ kind: 'cable', at: 'hands', from: [178, 140] }],
    hl: BACK_HL,
  },
  'ex-machine-row': {
    frames: [
      both({ hip: [85, 130], trunk: 0, aN: ik(140, 100, 'down', { z: 18 }), lN: ik(122, ANKLE_Y, undefined, { z: 12 }) } as Pose),
      both({ hip: [85, 130], trunk: -3, aN: ik(104, 104, 'back', { z: 20, flare: 0.3 }), lN: ik(122, ANKLE_Y, undefined, { z: 12 }) } as Pose),
    ],
    scene: [...seat(68, 100, 140), slab([104, 78], [104, 112], 8, 12), frame([[104, 112], [104, 140]], 4)],
    gear: [{ kind: 'lever', at: 'hF', from: [158, 168] }, { kind: 'lever', at: 'hN', from: [158, 168] }],
    hl: BACK_HL,
  },
  'ex-band-row': {
    frames: [
      both({ hip: [70, 176], trunk: 12, aN: ik(126, 142, 'down', { z: 11 }), lN: ik(150, 178, undefined, { z: 9 }) } as Pose),
      both({ hip: [70, 176], trunk: -4, aN: ik(90, 146, 'back', { z: 17 }), lN: ik(150, 178, undefined, { z: 9 }) } as Pose),
    ],
    gear: [{ kind: 'band', at: 'hF', from: [163, 174] }, { kind: 'band', at: 'hN', from: [163, 174] }],
    hl: BACK_HL,
  },
  // Hanging under a bar with the body straight, pulling the chest up to it.
  'ex-inverted-row': {
    frames: [
      both({ ...plank([8, 176], [140, 147]), aN: ik(140, 96, 'down', { z: 25, flare: 0.6 }), lN: ik(8, 176, undefined, { z: 8 }), fN: 30 } as Pose),
      both({ ...plank([8, 176], [138, 104]), aN: ik(140, 96, 'down', { z: 25, flare: 0.6 }), lN: ik(8, 176, undefined, { z: 8 }), fN: 30 } as Pose),
    ],
    scene: [
      ...posts(164, 40, 48, 6),
      rod([140, 92, -48], [164, 92, -48], 3), rod([140, 92, 48], [164, 92, 48], 3),
      rod([140, 92, -50], [140, 92, 50], 5, 'equip'),
    ],
    hl: BACK_HL,
    zoom: 0.85,
  },
  // Arms stay straight: only the shoulders lift up towards the ears, then lower.
  'ex-shrug': {
    frames: [shrugPose(0, fkb(174, 174, 5, 5)), shrugPose(1.8, fkb(174, 174, 5, 5))],
    hold: [200, 400],
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    hl: ['delts'],
    cams: [FRONT_CAM, ANGLE_CAM],
  },
  'ex-db-shrug': {
    frames: [shrugPose(0, fkb(180, 180, 2, 2)), shrugPose(1.8, fkb(180, 180, 2, 2))],
    hold: [200, 400],
    gear: [{ kind: 'dumbbell', at: 'hN', axis: 'x' }, { kind: 'dumbbell', at: 'hF', axis: 'x' }],
    hl: ['delts'],
    cams: [FRONT_CAM, ANGLE_CAM],
  },
  'ex-back-extension': {
    frames: [
      both({ hip: [100, 118], trunk: 135, head: 150, aN: atNeck(6, -14, 'down'), lN: ik(42, 176) } as Pose),
      both({ hip: [100, 118], trunk: 45, head: 55, aN: atNeck(6, -14, 'down'), lN: ik(42, 176) } as Pose),
    ],
    scene: [
      frame([[34, GROUND], [44, 182], [98, 130]], 5),
      { t: 'c', c: [40, 172], rad: 5, r: 'equip' },
      { t: 'c', c: [108, 126], rad: 7, r: 'equip' },
      frame([[108, 126], [120, GROUND]], 4),
    ],
    hl: ['lowerTrunk', 'glutes'],
  },
  // Face down, arms reaching forward in a slight V: chest, arms and legs lift off the floor together.
  'ex-superman': {
    frames: [
      { hip: [95, 177], trunk: 90, head: 90, aN: fkb(90, 90, 12, 12), aF: fkb(91, 91, 12, 12), lN: fkb(270, 270, 3, 3), lF: fkb(269, 269, 3, 3), fN: 262, fF: 262 },
      { hip: [95, 177], trunk: 78, chest: 64, head: 58, aN: fkb(62, 62, 12, 12), aF: fkb(63, 63, 12, 12), lN: fkb(282, 282, 3, 3), lF: fkb(281, 281, 3, 3), fN: 262, fF: 262 },
    ],
    hl: ['lowerTrunk', 'glutes'],
    zoom: 0.8,
    thumb: 1,
  },
};

