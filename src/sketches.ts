import type { MuscleGroup } from './catalog';
import { svg } from './dom';
import { nameKey } from './names';

// Small line sketches of each movement, shown next to exercise names.
// One drawing per movement pattern, not per exercise: at this size an
// incline dumbbell press and an incline barbell press look the same.
// The figure is drawn in ink; the weight is the one red seal (a plate seen
// from the side), keeping the app's single-accent rule. All decorative.

export type SketchKind =
  | 'lyingPress'
  | 'inclinePress'
  | 'fly'
  | 'pushUp'
  | 'dip'
  | 'overheadPress'
  | 'raise'
  | 'row'
  | 'pullUp'
  | 'shrug'
  | 'hinge'
  | 'squat'
  | 'legPress'
  | 'lunge'
  | 'hipThrust'
  | 'legMachine'
  | 'calfRaise'
  | 'curl'
  | 'triceps'
  | 'plank'
  | 'crunch'
  | 'run'
  | 'bike'
  | 'rower'
  | 'swim'
  | 'weight';

/** Drawn on a 24 × 24 grid. */
interface Drawing {
  /** Figure and furniture, in ink. */
  ink: string;
  /** Heads: [cx, cy, r], ink outlines. */
  heads: [number, number, number][];
  /** Weights: [cx, cy, r], solid red discs. */
  discs?: [number, number, number][];
  /** Bars, cables, handles: red lines. */
  red?: string;
}

const DRAWINGS: Record<SketchKind, Drawing> = {
  lyingPress: {
    ink: 'M7 15H14L17 11.5L18.5 20M3 16.8H18M5.5 16.8V20M15.5 16.8V20M8.5 15V8.7',
    heads: [[5, 14, 1.6]],
    discs: [[8.5, 6.3, 2.2]],
  },
  inclinePress: {
    ink: 'M9 18.5H17M9 18.5L4.5 11.5M13 18.5V21M10.5 17L6.3 10.5M10.5 17L15.5 15.5L17 21M7 11.5L8.6 5.3',
    heads: [[5.1, 8.6, 1.6]],
    discs: [[9, 3.1, 2]],
  },
  fly: {
    ink: 'M12 6.5V14M12 14L10 21M12 14L14 21M12 8C8.5 7.6 5.8 9 6 12.3M12 8C15.5 7.6 18.2 9 18 12.3',
    heads: [[12, 4.5, 1.7]],
    discs: [
      [6.1, 13.7, 1.3],
      [17.9, 13.7, 1.3],
    ],
  },
  pushUp: {
    ink: 'M7 9.8L20.5 17.4M7 9.8L7.6 17.6M2.5 18.3H21.5',
    heads: [[5.1, 8.3, 1.5]],
  },
  dip: {
    ink: 'M12 6V13M12 13L10.5 17.5M12 13L13.5 17.5M12 6.8L8.5 7.6V12M12 6.8L15.5 7.6V12M6.5 12V20.5M17.5 12V20.5',
    heads: [[12, 4, 1.7]],
    red: 'M5.5 12H10M14 12H18.5',
  },
  overheadPress: {
    ink: 'M12 9.3V15.5M12 15.5L10.5 21M12 15.5L13.5 21M12.3 9.8L14 4.9',
    heads: [[10.9, 7, 1.6]],
    discs: [[14.3, 2.9, 2]],
  },
  raise: {
    ink: 'M12 6.8V14M12 14L10 21M12 14L14 21M12 8.5H5.6M12 8.5H18.4',
    heads: [[12, 4.8, 1.7]],
    discs: [
      [4.3, 8.5, 1.3],
      [19.7, 8.5, 1.3],
    ],
  },
  row: {
    ink: 'M8 17.5V10.2M8 17.5L12.5 16L17 17.5M8.2 11L5.6 12.4L8.8 12.6M4.5 18.6H18.5M17.6 14.5V18.6',
    heads: [[8, 8.2, 1.6]],
    red: 'M8.8 12.6H19.6',
    discs: [[20.4, 12.6, 1.1]],
  },
  pullUp: {
    ink: 'M12 8.5V15M12 15L11 21M12 15L13 21M12 9L7.5 9.5V3M12 9L16.5 9.5V3',
    heads: [[12, 6.2, 1.7]],
    red: 'M3.5 3H20.5',
  },
  shrug: {
    ink: 'M12 7.5V14.5M12 14.5L10 21M12 14.5L14 21M12 8.5L8.5 14M12 8.5L15.5 14M6.5 7L7.75 5.75L9 7M15 7L16.25 5.75L17.5 7',
    heads: [[12, 5.5, 1.7]],
    discs: [
      [8, 15.3, 1.4],
      [16, 15.3, 1.4],
    ],
  },
  hinge: {
    ink: 'M9.5 12L15.5 7.3M9.5 12L12.8 16L11.2 21M15.3 7.6V16.3',
    heads: [[17.2, 5.8, 1.6]],
    discs: [[15.3, 18.6, 2.4]],
  },
  squat: {
    ink: 'M8 15.5L11.4 7.2M8 15.5L13.5 14.5L12 21',
    heads: [[12.6, 5.4, 1.6]],
    discs: [[9.6, 7.6, 2.1]],
  },
  legPress: {
    ink: 'M3 11L7 18.5H11.5M8.3 17L5 11.3M8.3 17L10.3 10.8L15.2 9.6',
    heads: [[4, 9.3, 1.5]],
    red: 'M13.6 7.3L17.9 11.5',
    discs: [[19.4, 8, 1.5]],
  },
  lunge: {
    ink: 'M11 6.4V13M11 13L15 16.5V21M11 13L7.8 19L4.5 21M11 7.5L9.4 10.6',
    heads: [[11, 4.4, 1.7]],
    discs: [[9, 11.9, 1.25]],
  },
  hipThrust: {
    ink: 'M2 13H6.5M4 13V20.5M6 12L13 11.5L17 12L17.5 20.5',
    heads: [[3.8, 10.4, 1.5]],
    discs: [[12.8, 9.2, 2]],
  },
  legMachine: {
    ink: 'M5 16.5H13.5M5 16.5L4.5 7M9.5 16.5V21M6.6 15V6.6M6.6 15H13L18.5 12.5',
    heads: [[6.6, 4.6, 1.6]],
    discs: [[19.7, 12, 1.3]],
  },
  calfRaise: {
    ink: 'M12 5.6V13M12 13L12.2 18.6L14.5 20.4M13.5 20.6H20M12 7L14 11.8M8.5 20V15.5M7.2 16.8L8.5 15.5L9.8 16.8',
    heads: [[12, 3.6, 1.6]],
    discs: [[14.6, 13.1, 1.3]],
  },
  curl: {
    ink: 'M11 6.4V14M11 14L9.5 21M11 14L12.5 21M11 7.5L11.3 12.5L15 9.5',
    heads: [[11, 4.4, 1.7]],
    discs: [[15.9, 8.7, 1.35]],
  },
  triceps: {
    ink: 'M10 6.4V14M10 14L8.5 21M10 14L11.5 21M10 7.5L10.6 12L13.5 15.2',
    heads: [[10, 4.4, 1.7]],
    red: 'M17 2.5L13.8 14.8',
    discs: [[17, 2.5, 1.1]],
  },
  plank: {
    ink: 'M6.3 13.6L20.5 17.5M6.6 13.8L7 17.6H3.8M2 18.3H22',
    heads: [[4.4, 12.2, 1.5]],
  },
  crunch: {
    ink: 'M2 20H22M13 19.2L16.5 13.5L20 19.2M13 19.2Q8.5 19.5 7.2 15.2M8.5 15.8L12.5 14',
    heads: [[6.6, 13.2, 1.5]],
  },
  // Cardio: the red is the moving part (belt, flywheel, chain, water).
  run: {
    ink: 'M13 6.2L11 12.5M11 12.5L14.3 15.4L13.6 20.4M11 12.5L9.4 16.4L6 17.4M12.6 7.6L10 9.8L8.2 8.6M12.6 7.6L14.8 10.3L16.9 9',
    heads: [[13.7, 4.3, 1.6]],
    red: 'M3.5 21.2H20.5',
  },
  bike: {
    ink: 'M6.5 11.5L9.5 6.4M9.6 7L15.6 8.6M6.5 11.5L11.6 11.2L11 16.6M5 11.8H8M6.8 12L9.6 17.5L15.8 8.8M9.6 17.5L7.5 21M4.5 21H19.5M16.4 18.4L17.6 21',
    heads: [[10.6, 4.5, 1.6]],
    discs: [[16.4, 16, 2.4]],
  },
  rower: {
    ink: 'M8 17.5L6.8 11.2M8 17.5L12.4 13.4L16 17.5M6.9 12L5.6 14.6L8.6 14.8M2.5 19.5H20.5M18.8 17V19.5',
    heads: [[6.3, 9.2, 1.6]],
    red: 'M8.6 14.8H17.2',
    discs: [[19.2, 14.8, 2]],
  },
  swim: {
    ink: 'M7 13L18.5 14.3L21.5 13M8 13Q9.6 7.8 4.4 9.2',
    heads: [[5.2, 12.8, 1.5]],
    red: 'M2 17.5Q4.5 16 7 17.5T12 17.5T17 17.5T22 17.5',
  },
  weight: {
    ink: 'M8.5 12H15.5',
    heads: [],
    red: 'M6 8.5V15.5M8.5 9.5V14.5M15.5 9.5V14.5M18 8.5V15.5',
  },
};

/**
 * Keyword rules, checked in order: the first that matches the exercise name
 * wins. Order matters ("leg curl" is a leg machine, not a curl; "push press"
 * is overhead, not a bench press).
 */
const RULES: [SketchKind, RegExp][] = [
  ['calfRaise', /\bcalf|\bcalves/],
  ['legMachine', /leg curl|leg extension|hamstring curl|nordic|abduction|adduction|abductor|adductor/],
  ['legPress', /leg press|hack squat/],
  ['hipThrust', /hip thrust|glute bridge|\bbridge/],
  ['lunge', /lunge|split squat|step[- ]?up/],
  // Cardio comes after lunges ("walking lunge") and before presses ("incline walk").
  ['bike', /\bbike|cycling|\bcycle\b|\bspin\b|spinning/],
  ['rower', /rowing|\brower\b|\berg\b|ski[- ]?erg/],
  ['swim', /swim/],
  ['run', /\brun|\bjog|sprint|treadmill|\bwalk|stair|elliptical|cross[- ]?trainer|\bhik(e|ing)/],
  ['squat', /squat/],
  ['hinge', /deadlift|\brdl\b|good morning|rack pull|back extension|hyperextension|kettlebell swing/],
  ['crunch', /crunch|sit[- ]?up|leg raise|knee raise|rollout|\bab\b|russian twist|pallof|dead bug|v[- ]?up|hollow|toes to bar/],
  ['plank', /plank/],
  ['shrug', /shrug/],
  ['pullUp', /pull[- ]?ups?\b|chin[- ]?ups?\b|pull[- ]?down|straight[- ]arm/],
  ['raise', /upright row|face pull|reverse fly|reverse pec|rear delt|lateral|front raise|\braise/],
  ['row', /\brows?\b/],
  ['dip', /\bdips?\b/],
  ['triceps', /tricep|push[- ]?down|skull|kickback|french press/],
  ['curl', /curl/],
  ['fly', /\bfly|\bflyes?\b|pec deck|crossover/],
  ['pushUp', /push[- ]?ups?\b|press[- ]?ups?\b/],
  ['overheadPress', /overhead|shoulder press|military|arnold|push press|\bohp\b|landmine/],
  ['inclinePress', /incline/],
  ['lyingPress', /bench|chest press|floor press|decline|\bpress/],
];

/** When the name matches nothing: a typical movement for the muscle group. */
const GROUP_SKETCH: Record<MuscleGroup, SketchKind> = {
  Chest: 'lyingPress',
  Back: 'row',
  Shoulders: 'overheadPress',
  Biceps: 'curl',
  Triceps: 'triceps',
  Quads: 'squat',
  Hamstrings: 'hinge',
  Glutes: 'hipThrust',
  Calves: 'calfRaise',
  Core: 'crunch',
  Cardio: 'run',
};

/**
 * The sketch for an exercise name; failing that, one for its muscle group;
 * a plain dumbbell when neither helps.
 */
export function sketchFor(name: string, group?: MuscleGroup): SketchKind {
  const key = nameKey(name);
  return RULES.find(([, pattern]) => pattern.test(key))?.[0] ?? (group ? GROUP_SKETCH[group] : 'weight');
}

/** The sketch as an inline SVG, `size` px square. */
export function sketchIcon(kind: SketchKind, size = 32): SVGSVGElement {
  const d = DRAWINGS[kind];
  const stroke = { fill: 'none', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  return svg(
    'svg',
    { class: 'sketch', width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    ...(d.discs ?? []).map(([cx, cy, r]) => svg('circle', { class: 'sketch-seal', cx, cy, r })),
    d.red ? svg('path', { class: 'sketch-red', d: d.red, ...stroke }) : null,
    svg('path', { d: d.ink, stroke: 'currentColor', ...stroke }),
    ...d.heads.map(([cx, cy, r]) => svg('circle', { cx, cy, r, stroke: 'currentColor', ...stroke })),
  );
}

export const SKETCH_KINDS = Object.keys(DRAWINGS) as SketchKind[];
