import { AnimSpec, FRONT_CAM, HIGH_CAM, Limb, Pose, Vec } from '../rig';
import { atHip, bench, both, cableTower, fk, fkb, ik, planted } from '../kit';
import { allFours, hipFromNeck } from './common';
import { ADDUCTOR, adductor } from './legs';

const GLUTES: AnimSpec['hl'] = ['glutes', 'thigh'];

// Hip thrust: upper back on the bench edge, the body pivots around the shoulders.
const THRUST_NECK: Vec = [68, 131];
const thrust = (trunk: number): Pose =>
  both({ hip: hipFromNeck(THRUST_NECK, trunk), trunk, head: trunk + 32, aN: atHip(13, 6, 'down', { z: 24 }), lN: planted(146, 181, 13) } as Pose);

// Glute bridge: shoulders stay on the floor.
const BRIDGE_NECK: Vec = [54, 176];
const bridge = (trunk: number, lF?: Limb): Pose =>
  both({ hip: hipFromNeck(BRIDGE_NECK, trunk), trunk, head: -92, aN: fkb(94, 92, 10, 10), lN: planted(138, 181, 12), ...(lF ? { lF } : {}) } as Pose);

export const GLUTE_ANIMS: Record<string, AnimSpec> = {
  'ex-hip-thrust': {
    frames: [thrust(-48), thrust(-88)],
    scene: bench(14, 74, 136),
    gear: [{ kind: 'barbell', at: 'hands', size: 12 }],
    hl: GLUTES,
    thumb: 1,
  },
  'ex-glute-bridge': {
    frames: [bridge(-90), bridge(-112)],
    hl: GLUTES,
    thumb: 1,
  },
  'ex-single-leg-bridge': {
    frames: [bridge(-90, fk(40, 42)), bridge(-112, fk(52, 54))],
    hl: GLUTES,
    thumb: 1,
  },
  // Facing away from a low pulley: the rope runs back between the legs, the hips drive forward to stand tall.
  'ex-cable-pull-through': {
    frames: [
      both({ hip: [72, 106], trunk: 70, head: 82, aN: fkb(200, 200, -13, -13), lN: planted(98, 181, 19, 0.4) } as Pose),
      both({ hip: [96, 100], trunk: -2, aN: fkb(168, 168, -13, -13), lN: planted(98, 181, 19, 0.4) } as Pose),
    ],
    scene: cableTower(12, 170),
    gear: [{ kind: 'cable', at: 'hands', from: [18, 170] }],
    hl: GLUTES,
  },
  'ex-cable-kickback': {
    frames: [
      { hip: [106, 100], trunk: 22, aN: ik(168, 74, 'down'), aF: ik(167, 76, 'down'), lN: fk(176, 182), lF: planted(108) },
      { hip: [106, 100], trunk: 26, aN: ik(168, 74, 'down'), aF: ik(167, 76, 'down'), lN: fk(214, 228), lF: planted(108), fN: 150 },
    ],
    scene: cableTower(184, 176),
    gear: [{ kind: 'cable', at: 'aN', from: [178, 176] }],
    hl: ['glutes'],
    thumb: 1,
  },
  'ex-donkey-kick': {
    frames: [
      allFours(80),
      allFours(80, { lN: fk(282, 12), fN: 100 }),
    ],
    hl: ['glutes'],
    thumb: 1,
  },
  // Seated with pads on the outside of the knees, pushing the legs apart.
  'ex-hip-abduction': {
    frames: [adductor(4), adductor(40)],
    scene: ADDUCTOR,
    gear: [
      { kind: 'pad', at: 'kF', off: [-4, -1, -5], size: 5.5 }, { kind: 'pad', at: 'kN', off: [-4, -1, 5], size: 5.5 },
      { kind: 'lever', at: 'kF', off: [-4, -1, -5], from: [100, 148, -4], size: 1 },
      { kind: 'lever', at: 'kN', off: [-4, -1, 5], from: [100, 148, 4], size: 1 },
    ],
    cams: [FRONT_CAM, HIGH_CAM],
    hl: ['glutes', 'thigh'],
    thumb: 1,
  },
};
