import { AnimSpec, ANKLE_Y, FRONT_CAM, GROUND, HIGH_CAM, Limb, Pose, SIDE_CAM } from '../rig';
import { atNeck, bench, both, box, cableTower, fk, fkb, frame, frame3Pair, ik, inclineBench, planted, rod, seat, slab, sym, wide } from '../kit';
import { ON_INCLINE, lyingOnBench, plank } from './common';

/** Grip width (hand distance from the midline) at the top and bottom of a press, plus elbow flare. */
type Grip = { top: number; bottom: number; flare?: number };
const gripped = (l: Limb, z: number | undefined, flare?: number): Limb => (z === undefined ? l : wide(l, z, flare));

const PRESS_HL: AnimSpec['hl'] = ['upperTrunk', 'upperArm'];

const flatPress = (gear: AnimSpec['gear'], extra: Partial<AnimSpec> = {}, grip?: Grip): AnimSpec => ({
  frames: [
    lyingOnBench(gripped(ik(78, 84, 'down'), grip?.top, grip?.flare)),
    lyingOnBench(gripped(ik(84, 124, 'down'), grip?.bottom, grip?.flare)),
  ],
  scene: bench(42, 138),
  gear,
  hl: PRESS_HL,
  ...extra,
});

const inclinePose = (hand: [number, number], z?: number, flare?: number): Pose =>
  both({ ...ON_INCLINE, aN: gripped(ik(hand[0], hand[1], 'down'), z, flare) } as Pose);
const inclinePress = (gear: AnimSpec['gear'], grip?: Grip): AnimSpec => ({
  frames: [inclinePose([82, 52], grip?.top, grip?.flare), inclinePose([93, 98], grip?.bottom, grip?.flare)],
  scene: inclineBench(112, 142, 150, 50),
  gear,
  hl: PRESS_HL,
});

// Decline bench: hips higher than the head, legs hooked over the foot pad.
const declinePose = (hand: [number, number]): Pose =>
  both({ hip: [118, 128], trunk: -105, head: -108, aN: ik(hand[0], hand[1], 'down'), lN: ik(150, 150, 'up') } as Pose);

// Hands a little wider than the shoulders (handZ), elbows bending out and back.
const pushup = (ankle: [number, number], hand: [number, number], top: [number, number], bottom: [number, number], extra: Partial<AnimSpec> = {}, handZ = 21, flare = 0.5): AnimSpec => ({
  frames: [
    both({ ...plank(ankle, top), aN: ik(hand[0], hand[1], 'up', { z: handZ, flare }), lN: ik(ankle[0], ankle[1], undefined, { z: 7 }), fN: 157 }),
    both({ ...plank(ankle, bottom), aN: ik(hand[0], hand[1], 'up', { z: handZ, flare }), lN: ik(ankle[0], ankle[1], undefined, { z: 7 }), fN: 157 }),
  ],
  hl: PRESS_HL,
  ...extra,
});

export const CHEST: Record<string, AnimSpec> = {
  'ex-bench-press': flatPress([{ kind: 'barbell', at: 'hands' }]),
  // Hands about shoulder width apart, elbows tucked along the sides.
  'ex-close-grip-bench': flatPress([{ kind: 'barbell', at: 'hands' }], { hl: ['upperArm', 'upperTrunk'] }, { top: 12, bottom: 13, flare: 0.1 }),
  // Dumbbells come together over the chest and lower wide beside it.
  'ex-db-bench': flatPress([{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }], {}, { top: 17, bottom: 27, flare: 0.9 }),
  // Bar fixed in the Smith machine's rails at both ends.
  'ex-smith-bench': flatPress([{ kind: 'barbell', at: 'hands' }], {
    scene: [
      rod([81, 18, -54], [81, GROUND, -54], 4), rod([81, 18, 54], [81, GROUND, 54], 4),
      rod([81, 18, -56], [81, 18, 56], 4),
      ...bench(42, 138),
    ],
  }, { top: 23, bottom: 25, flare: 0.7 }),
  'ex-incline-bench': inclinePress([{ kind: 'barbell', at: 'hands' }], { top: 23, bottom: 25, flare: 0.7 }),
  'ex-incline-db': inclinePress([{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }]),
  'ex-decline-bench': {
    frames: [declinePose([77, 82]), declinePose([84, 122])],
    scene: [
      frame([[52, 156], [52, GROUND]], 3),
      frame([[122, 140], [122, GROUND]], 3),
      { t: 'l', a: [40, 160], b: [132, 136], w: 8, r: 'equip' },
      { t: 'c', c: [152, 156], rad: 5, r: 'equip' },
      frame([[152, 156], [140, GROUND]], 3),
    ],
    gear: [{ kind: 'barbell', at: 'hands' }],
    hl: PRESS_HL,
  },
  // Lying on the floor: the upper arms stop when the elbows touch the floor, out at about 45°.
  'ex-floor-press': {
    frames: [
      both({ hip: [122, 176], trunk: -90, head: -92, aN: ik(80, 122, 'down', { z: 18, flare: 0.8 }), lN: ik(150, ANKLE_Y, 'up', { z: 12 }) } as Pose),
      both({ hip: [122, 176], trunk: -90, head: -92, aN: ik(86, 152, 'down', { z: 30, flare: 1.4 }), lN: ik(150, ANKLE_Y, 'up', { z: 12 }) } as Pose),
    ],
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: PRESS_HL,
  },
  // Handles beside the chest with the elbows back and out, pressed straight forward.
  'ex-machine-chest-press': {
    frames: [
      both({ hip: [95, 131], trunk: -6, aN: atNeck(8, -14, 'back', { z: 26, flare: 1.2 }), lN: ik(132, ANKLE_Y, undefined, { z: 12 }) } as Pose),
      both({ hip: [95, 131], trunk: -6, aN: atNeck(54, -12, 'down', { z: 18, flare: 0.4 }), lN: ik(132, ANKLE_Y, undefined, { z: 12 }) } as Pose),
    ],
    scene: [
      ...seat(80, 112, 140, { x: 82, top: 58, lean: 6 }),
      ...frame3Pair([[72, GROUND], [72, 24], [96, 24]], 5, 30),
    ],
    gear: [
      { kind: 'lever', at: 'hF', from: [96, 24] },
      { kind: 'lever', at: 'hN', from: [96, 24] },
      { kind: 'handle', at: 'hF', size: 3.5 }, { kind: 'handle', at: 'hN', size: 3.5 },
    ],
    hl: PRESS_HL,
  },
  // Flyes seen from the side: the arms swing towards the camera, so they shorten and flip below the shoulder.
  'ex-db-fly': {
    frames: [lyingOnBench(fk(2, 6), { kN: 1, kF: 1 }), lyingOnBench(fk(2, 10), { kN: -0.2, kF: -0.2, jN: -0.5, jF: -0.5 })],
    scene: bench(42, 138),
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: ['upperTrunk'],
  },
  // Arms sweep in a wide arc: together above the chest, then open out to the sides with soft elbows.
  // The arms point at 40° (square to the 50° incline) and abduct out of that plane.
  'ex-incline-db-fly': {
    frames: [
      both({ ...ON_INCLINE, aN: fkb(40, 40, 8, -8) } as Pose),
      both({ ...ON_INCLINE, aN: fkb(40, 52, 98, 84) } as Pose),
    ],
    scene: inclineBench(112, 142, 150, 50),
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: ['upperTrunk'],
    cams: [{ yaw: 50, pitch: 8, label: 'angle' }, SIDE_CAM],
  },
  'ex-cable-cross': {
    view: 'front',
    frames: [
      sym({ hip: [100, 100], trunk: 0, aN: fk(-58, -50), lN: planted(91) }),
      sym({ hip: [100, 100], trunk: 0, aN: fk(158, 172), kN: 0.95, lN: planted(91) }),
    ],
    scene: [...cableTower(10, 36), ...cableTower(190, 36)],
    gear: [{ kind: 'cable', at: 'hN', from: [16, 36] }, { kind: 'cable', at: 'hF', from: [184, 36] }],
    hl: ['upperTrunk'],
  },
  // Low pulleys on both sides: the hands sweep from low and wide up to meet in front of the upper chest.
  'ex-low-cable-fly': {
    frames: [
      both({ hip: [100, 100], trunk: 4, aN: fkb(180, 180, 46, 52), lN: planted(101, ANKLE_Y, 13) } as Pose),
      both({ hip: [100, 100], trunk: 4, aN: fkb(102, 86, 16, -6), lN: planted(101, ANKLE_Y, 13) } as Pose),
    ],
    scene: [...cableTower(84, 172, 22, -64), ...cableTower(84, 172, 22, 64)],
    gear: [{ kind: 'cable', at: 'hF', from: [84, 172, -64] }, { kind: 'cable', at: 'hN', from: [84, 172, 64] }],
    hl: ['upperTrunk'],
    cams: [FRONT_CAM, SIDE_CAM],
    thumb: 1,
  },
  // Seated, upper arms level with the shoulders and forearms upright on the pads: the arms swing
  // from out to the sides until the pads meet in front of the chest.
  'ex-pec-deck': {
    frames: [
      both({ hip: [92, 131], trunk: -3, aN: fkb(90, 0, 86, 0), lN: ik(130, ANKLE_Y, undefined, { z: 13 }) } as Pose),
      both({ hip: [92, 131], trunk: -3, aN: fkb(90, 0, 5, 0), lN: ik(130, ANKLE_Y, undefined, { z: 13 }) } as Pose),
    ],
    scene: [
      ...seat(78, 108, 140, { x: 80, top: 50, lean: 4 }),
      slab([72, 140], [72, 22], 6, 4, 'equipLight'),
      rod([72, 30, -30], [72, 30, 30], 5),
    ],
    gear: [
      { kind: 'pad', at: 'eF', off: [0, -8], size: 5.5 }, { kind: 'pad', at: 'eN', off: [0, -8], size: 5.5 },
      { kind: 'lever', at: 'eF', off: [0, -8], from: [72, 30, -30], size: 2 },
      { kind: 'lever', at: 'eN', off: [0, -8], from: [72, 30, 30], size: 2 },
    ],
    hl: ['upperTrunk'],
    cams: [FRONT_CAM, HIGH_CAM],
  },
  'ex-chest-dips': {
    frames: [
      both({ hip: [84, 78], trunk: 20, aN: ik(100, 88, 'back'), lN: fk(172, 245) } as Pose),
      both({ hip: [81, 116], trunk: 30, aN: ik(100, 88, 'back'), lN: fk(175, 250) } as Pose),
    ],
    scene: [frame([[100, 92], [124, 92], [124, GROUND]], 4), { t: 'c', c: [100, 92], rad: 3.5, r: 'equip' }],
    hl: PRESS_HL,
  },
  'ex-pushup': pushup([31, 172], [150, 180], [150, 125], [160, 165]),
  // Hands together under the chest (thumbs and index fingers forming a diamond), elbows bend out.
  'ex-diamond-pushup': { ...pushup([35, 172], [142, 180], [143, 125], [152, 165], {}, 3, 1.3), hl: ['upperArm', 'upperTrunk'] },
  'ex-incline-pushup': pushup([50, 176], [152, 140], [141, 85], [158, 106], { scene: box(130, 55, 34) }),
  'ex-decline-pushup': pushup([30, 126], [150, 180], [150, 122], [158, 160], { scene: box(8, 45, 55) }),
  // One dumbbell held over the chest with both hands, lowered in an arc behind the head.
  'ex-db-pullover': {
    frames: [lyingOnBench(fkb(4, 10, -13, -15)), lyingOnBench(fkb(-112, -100, -13, -15))],
    scene: bench(42, 138),
    gear: [{ kind: 'dumbbell', at: 'hands', size: 8, axis: 'x' }],
    hl: ['upperTrunk', 'upperArm'],
  },
};

