import { inLanguage } from '../course/language.js'

/**
 * The robotics widgets' own words, in the course's language (lysark/course.yaml,
 * docs/course-files.md): the transport's button, the toggle's, the comparison's
 * tabs, and the default titles of `curve`, `compare` and `jointgraph`. A title
 * written in the slide (`label:`) is used as written.
 */
export interface RoboticsWords {
  run: string
  pause: string
  /** the toggle's button: which robot is shown solid */
  highlighted(name: string): string
  /** the comparison's title when the slide gives none: the quantity shown over time */
  overTime(quantity: string): string
  quantities: { s: string; v: string; a: string }
  /** a `curve` widget's title when the slide gives none */
  timeScaling(profile: string): string
  /** a `jointgraph` widget's title when the slide gives none */
  jointValues: string
}

const WORDS = {
  en: {
    run: '▶ Run',
    pause: '❚❚ Pause',
    highlighted: (name: string) => `Highlighted: ${name}`,
    overTime: (quantity: string) => `${quantity} vs. time`,
    quantities: { s: 'position', v: 'velocity', a: 'acceleration' },
    timeScaling: (profile: string) => `Time scaling – ${profile}`,
    jointValues: 'Joint values q(s)',
  },
  nb: {
    run: '▶ Kjør',
    pause: '❚❚ Pause',
    highlighted: (name: string) => `Fremhevet: ${name}`,
    overTime: (quantity: string) => `${quantity} vs. tid`,
    quantities: { s: 'posisjon', v: 'hastighet', a: 'akselerasjon' },
    timeScaling: (profile: string) => `Tidsskalering – ${profile}`,
    jointValues: 'Leddverdier q(s)',
  },
} satisfies Record<string, RoboticsWords>

/** the words in the deck's language; read when a widget is made, after start-up has set it */
export function words(): RoboticsWords {
  return inLanguage(WORDS)
}
