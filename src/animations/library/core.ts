import { ANGLE_CAM, AnimSpec, FRONT_CAM, HIGH_CAM, Pose, Vec } from '../rig';
import { atHead, atNeck, both, cableTower, fk, ik, planted, pullupBar } from '../kit';
import { SHIN_BACK, allFours, kneelHip, plank, supine } from './common';

const ABS: AnimSpec['hl'] = ['lowerTrunk'];
const ABS_HIPS: AnimSpec['hl'] = ['lowerTrunk', 'thigh'];

// Forearm plank: elbows under the shoulders, the body in one line from the ankles.
const forearmPlank = (shoulderY: number): Pose =>
  both({ ...plank([28, 177], [153.5, shoulderY]), head: 100, aN: ik(180.5, 179, 'down'), lN: ik(28, 177), fN: 157 } as Pose);

// Side plank: the body leans over sideways (roll) onto the far forearm, feet stacked out on the near side,
// top arm reaching up.
const sidePlank = (hipY: number, roll: number): Pose => ({
  hip: [100, hipY], trunk: 0, roll,
  aN: fk(0, 0), aF: fk(180, 90),
  lN: ik(100, 177, undefined, { wz: 74 }), lF: ik(100, 181, undefined, { wz: 70 }),
});

// Hanging from the bar (scene is zoomed and panned up so straight legs fit).
const hanging = (legs: [number, number], trunk = -2, fN = 160): Pose =>
  both({ hip: [99, 122], trunk, aN: ik(100, 18, 'fwd'), lN: fk(legs[0], legs[1]), fN } as Pose);

// High plank on the hands (mountain climbers).
const HIGH_PLANK = plank([31, 172], [150, 125]);
const climber = (near: [number, number], far: [number, number]): Pose => ({
  ...HIGH_PLANK, head: 80,
  aN: ik(150, 180, 'up'), aF: ik(148, 180, 'up'),
  lN: ik(near[0], near[1]), lF: ik(far[0], far[1]),
  fN: near[0] > 60 ? 120 : 157, fF: far[0] > 60 ? 120 : 157,
});

// Russian twist: sitting on the floor leaning back, feet up; the shoulders turn the weight from side to side.
const twist = (side: 1 | -1): Pose =>
  both({
    hip: [100, 172], trunk: -38, head: -30, twist: 44 * side,
    aN: atNeck(26, -22, 'down', { z: 3, flare: 0.6 }),
    lN: { a: [52, 104], b: [6, 4] }, fN: 110,
  } as Pose);

// Ab wheel: knees on the floor at x=45, feet raised behind.
const rollout = (thigh: number, trunk: number, wheel: Vec): Pose =>
  both({ hip: kneelHip(45, thigh), trunk, head: trunk + 14, aN: ik(wheel[0], wheel[1], 'down'), lN: ik(10.4, 157, 'down'), fN: 300 } as Pose);

const cableCrunch = (thigh: number, trunk: number, chest: number, head: number): Pose =>
  both({ hip: kneelHip(96, thigh), trunk, chest, head, aN: atHead(3, -7, 'down'), lN: SHIN_BACK(96), fN: 210 } as Pose);

// Pallof press: side-on to a cable at chest height; the hands press straight out and resist the sideways pull.
const pallof = (reach: number): Pose =>
  both({ hip: [100, 102], trunk: 0, aN: atNeck(reach, -16, 'down', { z: 3, flare: 0.5 }), lN: planted(101, 181, 17, 0.3) } as Pose);

export const CORE: Record<string, AnimSpec> = {
  'ex-plank': {
    frames: [forearmPlank(149), forearmPlank(147.5)],
    dur: 1500,
    hl: ABS,
  },
  'ex-side-plank': {
    frames: [sidePlank(150, -68), sidePlank(152.5, -69.5)],
    dur: 1500,
    hl: ['lowerTrunk', 'upperTrunk'],
    cams: [FRONT_CAM, { yaw: 28, pitch: 30, label: 'angle' }],
  },
  'ex-hollow-hold': {
    frames: [
      both({ hip: [106, 176], trunk: -72, head: -66, aN: fk(-74, -74), lN: fk(76, 76), fN: 76 } as Pose),
      both({ hip: [106, 176], trunk: -69, head: -63, aN: fk(-71, -71), lN: fk(73, 73), fN: 73 } as Pose),
    ],
    dur: 1400,
    hl: ABS_HIPS,
    zoom: 0.85,
  },
  'ex-crunch': {
    frames: [
      supine(118, { aN: atNeck(8, -16, 'up'), lN: planted(150) }),
      supine(118, { trunk: -80, chest: -52, head: -40, aN: atNeck(8, -16, 'up'), lN: planted(150) }),
    ],
    hl: ABS,
    thumb: 1,
  },
  'ex-situp': {
    frames: [
      supine(118, { aN: atNeck(8, -16, 'up'), lN: planted(146) }),
      supine(118, { trunk: -10, chest: -4, head: 4, aN: atNeck(8, -16, 'fwd'), lN: planted(146) }),
    ],
    hl: ABS_HIPS,
    thumb: 1,
  },
  // Hands behind the head, elbows wide: the shoulders twist so each elbow meets the opposite knee.
  'ex-bicycle-crunch': {
    frames: [
      { hip: [100, 176], trunk: -74, chest: -58, head: -46, twist: -34, aN: atHead(-6, -2, 'up', { z: 9, flare: 2 }), aF: atHead(-6, -2, 'up', { z: 9, flare: 2 }), lN: fk(24, 112), lF: fk(72, 74), fN: 110, fF: 74 },
      { hip: [100, 176], trunk: -74, chest: -58, head: -46, twist: 34, aN: atHead(-6, -2, 'up', { z: 9, flare: 2 }), aF: atHead(-6, -2, 'up', { z: 9, flare: 2 }), lN: fk(72, 74), lF: fk(24, 112), fN: 74, fF: 110 },
    ],
    dur: 480,
    hold: 60,
    hl: ['lowerTrunk', 'upperTrunk'],
  },
  'ex-russian-twist': {
    frames: [twist(1), twist(-1)],
    dur: 650,
    gear: [{ kind: 'ball', at: 'hands', size: 8 }],
    hl: ['lowerTrunk', 'upperTrunk'],
    cams: [FRONT_CAM, HIGH_CAM],
  },
  'ex-leg-raise': {
    frames: [
      supine(100, { lN: fk(84, 84), fN: 84 }),
      supine(100, { lN: fk(4, 4), fN: 4 }),
    ],
    hl: ABS_HIPS,
    thumb: 1,
  },
  'ex-flutter-kicks': {
    frames: [
      { hip: [100, 176], trunk: -84, head: -70, aN: fk(98, 94), aF: fk(98, 94), lN: fk(74, 74), lF: fk(86, 86), fN: 74, fF: 86 },
      { hip: [100, 176], trunk: -84, head: -70, aN: fk(98, 94), aF: fk(98, 94), lN: fk(86, 86), lF: fk(74, 74), fN: 86, fF: 74 },
    ],
    dur: 260,
    hold: 0,
    hl: ABS_HIPS,
  },
  'ex-dead-bug': {
    mode: 'loop',
    frames: [
      supine(110, { aN: fk(0, 0), lN: fk(0, 90), fN: 10 }),
      { ...supine(110, { aN: fk(0, 0), lN: fk(84, 86), fN: 86 }), aF: fk(-84, -84), lF: fk(0, 90) },
      supine(110, { aN: fk(0, 0), lN: fk(0, 90), fN: 10 }),
      { ...supine(110, { aN: fk(-84, -84), lN: fk(0, 90), fN: 10 }), aF: fk(0, 0), lF: fk(84, 86), fF: 86 },
    ],
    dur: 650,
    hl: ABS,
    zoom: 0.85,
    thumb: 1,
  },
  'ex-bird-dog': {
    mode: 'loop',
    frames: [
      allFours(88),
      allFours(88, { aN: fk(84, 84), lF: fk(272, 272), fF: 270 }),
      allFours(88),
      allFours(88, { aF: fk(84, 84), lN: fk(272, 272), fN: 270 }),
    ],
    dur: 650,
    hl: ['lowerTrunk', 'glutes'],
    zoom: 0.85,
    thumb: 1,
  },
  'ex-mountain-climber': {
    frames: [climber([102, 168], [31, 172]), climber([31, 172], [102, 168])],
    dur: 300,
    hold: 0,
    hl: ['lowerTrunk', 'thigh'],
  },
  'ex-hanging-knee-raise': {
    frames: [
      { ...hanging([174, 182]), aN: ik(100, 18, 'fwd', { z: 25, flare: 0.5 }), aF: ik(100, 18, 'fwd', { z: 25, flare: 0.5 }) },
      { ...hanging([86, 178], -6, 150), aN: ik(100, 18, 'fwd', { z: 25, flare: 0.5 }), aF: ik(100, 18, 'fwd', { z: 25, flare: 0.5 }) },
    ],
    scene: pullupBar(100, 14),
    hl: ABS_HIPS,
    noGround: true,
    zoom: 0.85,
    pan: [0, -14],
    thumb: 1,
  },
  'ex-hanging-raise': {
    frames: [hanging([174, 178]), hanging([84, 86], -8, 86)],
    scene: pullupBar(100, 14),
    hl: ABS_HIPS,
    noGround: true,
    zoom: 0.85,
    pan: [0, -14],
    thumb: 1,
  },
  'ex-ab-rollout': {
    frames: [rollout(15, 70, [102, 170]), rollout(62, 84, [183, 170])],
    gear: [{ kind: 'wheel', at: 'hands' }],
    hl: ABS,
    zoom: 0.9,
    thumb: 1,
  },
  'ex-cable-crunch': {
    frames: [cableCrunch(-4, 0, 0, 0), cableCrunch(6, 36, 82, 112)],
    scene: cableTower(184, 26),
    gear: [{ kind: 'cable', at: 'hands', from: [178, 26] }],
    hl: ABS,
    thumb: 1,
  },
  // Cable tower on the near side: hands start at the sternum, press straight out and hold without rotating.
  'ex-pallof-press': {
    frames: [pallof(12), pallof(50)],
    hold: [200, 700],
    scene: cableTower(104, 72, 22, 86),
    gear: [{ kind: 'cable', at: 'hands', from: [104, 72, 80] }, { kind: 'handle', at: 'hands', size: 4 }],
    cams: [{ yaw: 40, pitch: 26, label: 'angle' }, FRONT_CAM],
    hl: ['lowerTrunk', 'upperTrunk'],
    thumb: 1,
  },
  // High pulley on the near side: both hands pull the handle diagonally down across the body to the far knee,
  // the shoulders rotating with it and the feet pivoting.
  'ex-woodchopper': {
    frames: [
      both({ hip: [100, 103], hz: 4, trunk: 0, twist: -42, head: -6, aN: ik(104, 50, 'down', { wz: 46 }), lN: planted(101, 181, 18) } as Pose),
      both({ hip: [100, 108], hz: -4, trunk: 18, twist: 40, head: 20, aN: ik(116, 146, 'down', { wz: -34 }), lN: planted(101, 181, 18, 0.3) } as Pose),
    ],
    scene: cableTower(96, 26, 20, 84),
    gear: [{ kind: 'cable', at: 'hands', from: [96, 26, 78] }, { kind: 'handle', at: 'hands', size: 4 }],
    cams: [FRONT_CAM, ANGLE_CAM],
    hl: ['lowerTrunk', 'upperTrunk'],
  },
};

