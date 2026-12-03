import { AnimSpec, Cam, GROUND, Pose } from '../rig';
import { atNeck, block, both, fkb, ik, planted, rod, slab, wall } from '../kit';
import { plank, upright, walkCycle } from './common';

const RACK = atNeck(3.1, -4.6, 'up');
const OVERHEAD = atNeck(2, 50, 'back');

// Burpee: hands land shoulder-width at x=150, the feet jump back to x=31 (same plank as the push-up).
const HANDS_DOWN = ik(150, 180, 'up', { z: 18 });
const burpeeSquat: Pose = both({ hip: [106, 148], trunk: 60, head: 75, aN: HANDS_DOWN, lN: planted(120, undefined, 10, 0.2) } as Pose);

// Sled: the hands grip the two upright poles, the legs drive in place.
const POLE_Z = 15;
const sled = (near: [number, number], far: [number, number], fN: number, fF: number): Pose => ({
  hip: [86, 118], trunk: 60, head: 70,
  aN: ik(170, 102, 'down', { z: POLE_Z }), aF: ik(168, 104, 'down', { z: POLE_Z }),
  lN: ik(near[0], near[1], undefined, { z: 9 }), lF: ik(far[0], far[1], undefined, { z: 9 }), fN, fF,
});

// Wall ball: the second view looks over the shoulder at the wall and its target.
const BEHIND: Cam = { yaw: -48, pitch: 12, label: 'back' };
const SIDE: Cam = { yaw: -3, label: 'side' };

export const FULL_BODY: Record<string, AnimSpec> = {
  'ex-burpee': {
    mode: 'loop',
    frames: [
      both({ hip: [120, 100], trunk: 0, aN: ik(121, 110, 'back'), lN: planted(121) } as Pose),
      burpeeSquat,
      both({ ...plank([31, 172], [150, 125]), head: 80, aN: HANDS_DOWN, lN: ik(31, 172, undefined, { z: 8 }), fN: 157 } as Pose),
      burpeeSquat,
      both({ hip: [120, 86], trunk: 0, head: 0, aN: ik(124, -6, 'back', { z: 11 }), lN: ik(121, 167), fN: 150 } as Pose),
    ],
    dur: [380, 300, 300, 380, 420],
    hold: [120, 60, 150, 60, 60],
    hl: ['thigh', 'upperTrunk', 'upperArm'],
    zoom: 0.85,
    thumb: 2,
  },
  'ex-kb-swing': {
    frames: [
      // Both hands on the one handle: the arms angle in to the midline.
      both({ hip: [80, 108], trunk: 62, head: 76, aN: fkb(206, 206, -11), lN: planted(100, undefined, 12, 0.15) } as Pose),
      both({ hip: [100, 100], trunk: -4, aN: fkb(88, 90, -11), lN: planted(101, undefined, 12) } as Pose),
    ],
    dur: 520,
    hold: 80,
    gear: [{ kind: 'kettlebell', at: 'hands' }],
    hl: ['glutes', 'thigh'],
    thumb: 1,
  },
  'ex-thruster': {
    frames: [
      both({ hip: [84, 150], trunk: 24, aN: RACK, lN: planted(101, undefined, 12, 0.3) } as Pose),
      upright(100, { aN: OVERHEAD, lN: planted(101, undefined, 12) }),
    ],
    gear: [{ kind: 'dumbbell', at: 'hF' }, { kind: 'dumbbell', at: 'hN' }],
    hl: ['thigh', 'delts'],
    zoom: 0.85,
  },
  'ex-wall-ball': {
    frames: [
      both({ hip: [80, 150], trunk: 26, aN: atNeck(16, -10, 'down', { z: 10 }), lN: planted(97, undefined, 12, 0.3) } as Pose),
      upright(100, { aN: atNeck(8, 50, 'back', { z: 10 }), lN: planted(101, undefined, 12) }),
    ],
    scene: [wall(160), slab([146, 26], [157, 26], 3, 10)],
    gear: [{ kind: 'ball', at: 'hands', size: 11 }],
    hl: ['thigh', 'delts'],
    zoom: 0.85,
    cams: [SIDE, BEHIND],
  },
  'ex-power-clean': {
    mode: 'loop',
    frames: [
      both({ hip: [82, 132], trunk: 60, head: 70, aN: ik(123, 165, 'back', { z: 17 }), lN: planted(114, undefined, 10) } as Pose),
      both({ hip: [112, 94], trunk: -6, aN: ik(108, 100, 'back', { z: 17 }), lN: ik(115, 172, undefined, { z: 10 }), fN: 140, sh: 1 } as Pose),
      // Front rack: elbows high and forward, the bar on the shoulders.
      both({ hip: [98, 118], trunk: 14, aN: ik(112.4, 72.8, 'up', { z: 16, flare: 0.25 }), lN: planted(112, undefined, 12, 0.3) } as Pose),
    ],
    dur: [420, 260, 700],
    hold: [150, 40, 250],
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    hl: ['glutes', 'thigh', 'delts'],
    thumb: 2,
  },
  'ex-farmer-walk': {
    mode: 'loop',
    linear: true,
    // Heavy dumbbells at the sides, handles pointing forward.
    frames: walkCycle(fkb(180, 180, 8)),
    dur: 300,
    hold: 0,
    gear: [{ kind: 'dumbbell', at: 'hF', size: 7.5, axis: 'x' }, { kind: 'dumbbell', at: 'hN', size: 7.5, axis: 'x' }],
    hl: ['forearm', 'delts'],
  },
  'ex-sled-push': {
    mode: 'loop',
    frames: [
      sled([112, 179], [44, 176], 100, 135),
      sled([80, 179], [88, 158], 100, 120),
      sled([44, 176], [112, 179], 135, 100),
      sled([88, 158], [80, 179], 120, 100),
    ],
    dur: 300,
    hold: 0,
    linear: true,
    scene: [
      block([[150, GROUND], [196, GROUND], [196, 164], [150, 164]], 20),
      rod([176, 164, -POLE_Z], [170, 98, -POLE_Z], 5, 'equip'),
      rod([176, 164, POLE_Z], [170, 98, POLE_Z], 5, 'equip'),
    ],
    hl: ['thigh', 'glutes'],
  },
};
