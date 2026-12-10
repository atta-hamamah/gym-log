/**
 * Fixed brand colors shared with repai.shop. These stay the same in light and dark mode,
 * like the landing page's bright buttons and always-dark Aura cards.
 */
export const BRAND = {
  sky: '#4FB8FF',
  skyLight: '#8AD1FF',
  skyDeep: '#2E9BEF',
  violet: '#9B8CFF',
  amber: '#FFA94D',
  orange: '#FF8A3D',
  gold: '#FFC24A',
  mint: '#3DD68C',
  /** Text on the bright sky button. */
  ink: '#06121F',
} as const;

export type AuraCharacter = 'coach' | 'chad' | 'kevin';

/** Card backgrounds and accents of the three Aura characters (same as the landing page). */
export const AURA_STYLE: Record<AuraCharacter, { stops: [string, string, string]; accent: string }> = {
  coach: { stops: ['#0F2D55', '#1A1F4D', '#2B1C63'], accent: '#4FB8FF' },
  chad: { stops: ['#4A1606', '#7C2508', '#3A0C05'], accent: '#FF8A3D' },
  kevin: { stops: ['#1E1A44', '#1A2F3A', '#122A24'], accent: '#3DD68C' },
};
