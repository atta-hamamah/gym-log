import { AnimSpec, FRONT_CAM, Pose, SIDE_CAM } from '../rig';
import { atHip, both, fk, fkb, frame, ik, planted } from '../kit';
import { SHIN_BACK, allFours, kneelHip, upright } from './common';

// Arm circles: both arms straight out to the sides, the hands tracing small circles
// (abduction 70 keeps the arm 20 degrees off horizontal; the angle turns it around).
const circle = (a: number): Pose => upright(100, { aN: fkb(a, a, 70), aF: fkb(a, a, 70) });
const CIRCLE_STEPS = [0, 45, 90, 135, 180, 225, 270, 315];

// Child's pose: sitting back on the heels, chest down, arms long.
const childsPose = (hipX: number, trunk: number): Pose =>
  both({ hip: [hipX, 150], trunk, head: trunk + 28, aN: ik(182, 178, 'up'), lN: ik(68, 178, 'fwd'), fN: 265 } as Pose);

const downDog = (hip: [number, number], trunk: number): Pose =>
  both({ hip, trunk, head: trunk + 18, aN: ik(162, 180, 'up'), lN: ik(58, 181) } as Pose);

const cobra = (trunk: number, chest: number, head: number): Pose =>
  both({ hip: [100, 177], trunk, chest, head, aN: ik(138, 180, 'back'), lN: fk(270, 270), fN: 270 } as Pose);

// Half-kneeling hip flexor stretch: back (far) knee on the floor at x=80.
const halfKneel = (thigh: number, trunk: number): Pose => ({
  hip: kneelHip(80, thigh), trunk, aN: atHip(4, 8, 'back'), aF: atHip(3, 8, 'back'),
  lN: planted(134), lF: SHIN_BACK(80), fF: 268,
});

const quadStretch = (thigh: number): Pose => ({
  hip: [100, 100], trunk: 2, aN: ik(85, 106, 'back'), aF: fk(110, 100),
  lN: fk(thigh, 345), lF: planted(99), fN: 300,
});

// Pigeon: the front (near) shin lies across the body, knee forward and out, foot in front of
// the far hip; the back leg stays long behind.
const pigeon = (trunk: number, hand: [number, number]): Pose => ({
  hip: [104, 160], trunk, head: trunk + 10,
  aN: ik(hand[0], hand[1], 'back', { z: 18 }), aF: ik(hand[0] - 2, hand[1], 'back', { z: 18 }),
  lN: ik(122, 177, 'fwd', { wz: -18, flare: 0.8 }), lF: fk(254, 260), fN: 262, fF: 270,
});

export const MOBILITY: Record<string, AnimSpec> = {
  'ex-arm-circles': {
    mode: 'loop',
    linear: true,
    frames: CIRCLE_STEPS.map(circle),
    dur: 110,
    hold: 0,
    hl: ['delts'],
    cams: [FRONT_CAM, { yaw: 34, pitch: 12, label: 'angle' }],
    thumb: 0,
  },
  'ex-leg-swings': {
    frames: [
      both({ hip: [98, 100], trunk: -4, aN: ik(150, 74, 'down'), lN: fk(136, 146), lF: planted(97), fN: 70 } as Pose),
      both({ hip: [98, 100], trunk: 6, aN: ik(150, 74, 'down'), lN: fk(214, 218), lF: planted(97), fN: 140 } as Pose),
    ],
    dur: 600,
    hold: 40,
    scene: [frame([[156, 60], [156, 184]], 6)],
    hl: ['thigh'],
  },
  'ex-cat-cow': {
    frames: [
      // Cat: spine rounded up, head tucked. Cow: belly drops, chest and head lift.
      allFours(80, { trunk: 58, chest: 120, head: 160 }),
      allFours(80, { trunk: 116, chest: 64, head: 30 }),
    ],
    dur: 1100,
    hold: 300,
    hl: ['lowerTrunk', 'upperTrunk'],
  },
  'ex-childs-pose': {
    frames: [childsPose(78, 108), childsPose(74, 112)],
    dur: 1600,
    hl: ['lowerTrunk', 'upperTrunk'],
  },
  'ex-downward-dog': {
    frames: [downDog([90, 108], 135), downDog([86, 106], 138)],
    dur: 1400,
    hl: ['thigh', 'shin'],
  },
  'ex-cobra': {
    frames: [cobra(90, 90, 96), cobra(62, 26, 12)],
    dur: 1100,
    hold: 300,
    hl: ['lowerTrunk'],
    thumb: 1,
  },
  'ex-hip-flexor-stretch': {
    frames: [halfKneel(0, 0), halfKneel(22, -6)],
    dur: 1200,
    hold: 300,
    hl: ['thigh'],
    thumb: 1,
  },
  'ex-hamstring-stretch': {
    frames: [
      both({ hip: [92, 100], trunk: 0, aN: ik(93, 110, 'back'), lN: planted(100) } as Pose),
      both({ hip: [90, 100], trunk: 138, head: 165, aN: ik(110, 176, 'back'), lN: planted(100) } as Pose),
    ],
    dur: 1200,
    hold: 400,
    hl: ['thigh'],
    thumb: 1,
  },
  'ex-quad-stretch': {
    frames: [quadStretch(182), quadStretch(192)],
    dur: 1300,
    hl: ['thigh'],
  },
  'ex-pigeon-stretch': {
    frames: [pigeon(20, [132, 174]), pigeon(76, [186, 178])],
    // Raised front three-quarter view: shows the front shin folded across the body.
    cams: [SIDE_CAM, { yaw: 62, pitch: 32, label: 'angle' }],
    dur: 1300,
    hold: 300,
    hl: ['glutes'],
    thumb: 1,
  },
};
