import { ANGLE_CAM, AnimSpec, FRONT_CAM, GROUND, HIGH_CAM, Limb, Pose, Vec } from '../rig';
import { atHead, atNeck, both, cableTower, fk, fkb, frame, ik, planted, post, rod, seat, slab, sym, wide } from '../kit';
import { upright } from './common';

/** Seated upright on a bench with a back pad (3D). */
const seated3 = (aN: Limb, over: Partial<Pose> = {}): Pose =>
  both({ hip: [92, 131], trunk: -2, aN, lN: ik(128, 181, undefined, { z: 14 }), ...over } as Pose);
const BACK_PAD: AnimSpec['scene'] = seat(74, 110, 140, { x: 78, top: 50, lean: 3 });

/** Standing (3D), feet hip-width. */
const stand3 = (aN: Limb, over: Partial<Pose> = {}): Pose =>
  both({ hip: [100, 100], trunk: 0, aN, lN: planted(101, 181, 10), ...over } as Pose);

const BACK_VIEW = { yaw: -145, pitch: 14, label: 'back' as const };

const DELTS: AnimSpec['hl'] = ['delts', 'upperArm'];

const RACK = atNeck(9, -1, 'down');
const LOCKOUT = atNeck(1, 50, 'back');

// Seated front view on an upright bench (dumbbell and Arnold presses).
const seatedFront = (aN: Limb, over: Partial<Pose> = {}): Pose =>
  sym({ hip: [100, 128], trunk: 0, aN, lN: ik(82, 181), qN: 0.45, ...over });
const UPRIGHT_BENCH: AnimSpec['scene'] = [
  { t: 'p', pts: [[80, 50], [120, 50], [120, 132], [80, 132]], r: 'equipLight' },
  frame([[100, 140], [100, GROUND]], 5),
  { t: 'l', a: [74, 140], b: [126, 140], w: 8, r: 'equip' },
];
const TWO_DB: AnimSpec['gear'] = [{ kind: 'dumbbell', at: 'hN' }, { kind: 'dumbbell', at: 'hF' }];

const standFront = (aN: Limb, over: Partial<Pose> = {}): Pose =>
  sym({ hip: [100, 100], trunk: 0, aN, lN: planted(92), ...over });

// Landmine: the bar end moves on a circle around the floor pivot.
const LM_PIVOT: Vec = [188, GROUND];
const lmEnd = (elev: number): Limb => {
  const r = (elev * Math.PI) / 180;
  return ik(LM_PIVOT[0] - 150 * Math.cos(r), LM_PIVOT[1] - 150 * Math.sin(r), 'down');
};

// Bent-over hinge used by the rear delt fly.
const bentOver = (aN: Limb, k: number): Pose =>
  both({ hip: [84, 104], trunk: 72, head: 84, aN, lN: planted(100), kN: k, kF: k } as Pose);

export const SHOULDERS: Record<string, AnimSpec> = {
  'ex-ohp': {
    frames: [upright(100, { aN: RACK }), upright(100, { aN: LOCKOUT })],
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    hl: DELTS,
    zoom: 0.85,
    thumb: 1,
  },
  // Short knee dip, then the legs drive the bar overhead to lockout.
  'ex-push-press': {
    mode: 'loop',
    frames: [
      upright(100, { aN: wide(RACK, 20, 0.3), lN: planted(101, 181, 11) }),
      both({ hip: [100, 112], trunk: 0, aN: wide(RACK, 20, 0.3), lN: planted(101, 181, 11, 0.3) } as Pose),
      upright(100, { aN: wide(LOCKOUT, 21, 0.2), lN: planted(101, 181, 11) }),
    ],
    dur: [550, 300, 750],
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    hl: DELTS,
    zoom: 0.85,
    thumb: 2,
  },
  // Dumbbells start at ear height with the elbows out (slightly forward), pressed up until they nearly meet overhead.
  'ex-db-shoulder-press': {
    frames: [seated3(fkb(90, 0, 72, 0)), seated3(fkb(0, 0, 18, 3))],
    scene: BACK_PAD,
    gear: TWO_DB,
    hl: ['delts'],
    cams: [FRONT_CAM, ANGLE_CAM],
  },
  'ex-arnold-press': {
    view: 'front',
    frames: [
      seatedFront(fk(150, 0), { kN: 0.3, jN: 1 }),
      seatedFront(fk(272, 0)),
      seatedFront(fk(-14, 6)),
    ],
    scene: UPRIGHT_BENCH,
    gear: TWO_DB,
    hl: ['delts'],
  },
  'ex-machine-shoulder-press': {
    frames: [
      // Handles just above the shoulders, pressed straight up; the lever arms pivot behind the seat.
      both({ hip: [92, 130], trunk: -4, aN: atNeck(10, 4, 'down', { z: 23, flare: 1 }), lN: ik(128, 181, undefined, { z: 13 }) } as Pose),
      both({ hip: [92, 130], trunk: -4, aN: atNeck(5, 50, 'back', { z: 20, flare: 0.5 }), lN: ik(128, 181, undefined, { z: 13 }) } as Pose),
    ],
    scene: [
      ...seat(72, 110, 140, { x: 76, top: 40, lean: 6 }),
      rod([46, 52, -26], [46, GROUND, -26], 6), rod([46, 52, 26], [46, GROUND, 26], 6),
    ],
    gear: [
      { kind: 'lever', at: 'hF', from: [46, 56], size: 4, layer: 'back' },
      { kind: 'lever', at: 'hN', from: [46, 56], size: 4, layer: 'back' },
    ],
    hl: DELTS,
  },
  // Bar end held at the shoulder with both hands, pressed up and forward along its arc around the floor pivot.
  'ex-landmine-press': {
    frames: [
      both({ hip: [88, 100], trunk: 8, aN: wide(lmEnd(54), 4, 0.6), lN: planted(104, 181, 10), lF: ik(70, 177, undefined, { z: 10 }), fF: 135 } as Pose),
      both({ hip: [90, 100], trunk: 10, aN: wide(lmEnd(72), 4, 0.3), lN: planted(104, 181, 10), lF: ik(70, 177, undefined, { z: 10 }), fF: 135 } as Pose),
    ],
    gear: [{ kind: 'landmine', at: 'hands', from: LM_PIVOT, size: -18 }],
    hl: ['delts', 'upperTrunk'],
  },
  // Hips high in an inverted V: the head lowers towards the floor between the hands.
  'ex-pike-pushup': {
    frames: [
      both({ hip: [88, 104], trunk: 132, head: 160, aN: ik(146, 180, 'back', { z: 19, flare: 0.6 }), lN: ik(46, 178, undefined, { z: 9 }), fN: 125 } as Pose),
      both({ hip: [92, 106], trunk: 160, head: 182, aN: ik(146, 180, 'back', { z: 19, flare: 0.6 }), lN: ik(46, 178, undefined, { z: 9 }), fN: 125 } as Pose),
    ],
    hl: DELTS,
  },
  'ex-lateral-raise': {
    view: 'front',
    frames: [standFront(fk(186, 184)), standFront(fk(268, 274))],
    gear: TWO_DB,
    hl: ['delts'],
    thumb: 1,
  },
  // Low pulley on the far side: the cable crosses in front of the body and the near arm raises out to the side.
  // The far hand holds the machine for balance.
  'ex-cable-lateral-raise': {
    frames: [
      { ...stand3(fkb(176, 176, -14, -16)), aF: ik(98, 98, 'down', { wz: -50 }) },
      { ...stand3(fkb(176, 176, 86, 90)), aF: ik(98, 98, 'down', { wz: -50 }) },
    ],
    scene: cableTower(96, 176, 22, -62),
    gear: [{ kind: 'cable', at: 'hN', from: [96, 176, -56] }],
    cams: [FRONT_CAM, ANGLE_CAM],
    hl: ['delts'],
    thumb: 1,
  },
  'ex-front-raise': {
    frames: [upright(100, { aN: fk(170, 172) }), upright(100, { aN: fk(88, 90) })],
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: ['delts'],
    thumb: 1,
  },
  // Narrow grip: the bar rises close to the body to chest height, elbows leading up and out above the hands.
  'ex-upright-row': {
    frames: [stand3(atNeck(10, -62, 'up', { z: 11, flare: 2.5 })), stand3(atNeck(11, -16, 'up', { z: 11, flare: 2.5 }))],
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    cams: [FRONT_CAM, ANGLE_CAM],
    hl: ['delts'],
    thumb: 1,
  },
  'ex-rear-delt-fly': {
    frames: [bentOver(fk(180, 182), 1), bentOver(fk(186, 190), 0.2)],
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: ['delts'],
  },
  // Facing the machine with the chest on the pad: straight arms sweep from in front of the chest back out to a T.
  'ex-reverse-pec-deck': {
    frames: [
      both({ hip: [92, 131], trunk: 6, aN: fkb(92, 92, 5, 2), lN: ik(124, 181, undefined, { z: 13 }) } as Pose),
      both({ hip: [92, 131], trunk: 6, aN: fkb(92, 92, 90, 92), lN: ik(124, 181, undefined, { z: 13 }) } as Pose),
    ],
    scene: [
      post(93, 140, 0, 4), slab([76, 142], [110, 142], 8, 13),
      slab([116, 132], [113, 64], 8, 11), rod([128, 34, 0], [128, GROUND, 0], 6),
    ],
    gear: [
      { kind: 'lever', at: 'hF', from: [128, 40, -4], size: 4 },
      { kind: 'lever', at: 'hN', from: [128, 40, 4], size: 4 },
    ],
    cams: [BACK_VIEW, HIGH_CAM],
    hold: [150, 350],
    hl: ['delts', 'upperTrunk'],
    thumb: 1,
  },
  'ex-face-pull': {
    frames: [
      both({ hip: [92, 100], trunk: -6, aN: ik(146, 52, 'down'), lN: planted(96) } as Pose),
      both({ hip: [92, 100], trunk: -8, aN: atHead(6, -2, 'back'), lN: planted(96), kN: 0.6, kF: 0.6 } as Pose),
    ],
    scene: cableTower(182, 46),
    gear: [{ kind: 'cable', at: 'hands', from: [176, 46] }],
    hl: ['delts', 'upperTrunk'],
    thumb: 1,
  },
  // Straight arms hold the band in front at shoulder height, then pull it apart until it touches the chest.
  'ex-band-pull-apart': {
    frames: [stand3(fkb(92, 92, 4, 2)), stand3(fkb(92, 92, 88, 90))],
    cams: [FRONT_CAM, HIGH_CAM],
    gear: [{ kind: 'span', at: 'hN', to: 'hF', size: 3 }],
    hold: [150, 350],
    hl: ['delts', 'upperTrunk'],
    thumb: 1,
  },
};
