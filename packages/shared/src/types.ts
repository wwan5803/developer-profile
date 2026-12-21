// Content model for the whole site. Every section renders from these types,
// so replacing profile.ts is all it takes to update the CV.

/** The inline icons the site draws (apps/site/src/ui/icons.ts). */
export type IconName = 'github' | 'linkedin' | 'mail' | 'web' | 'pdf' | 'phone';

export interface Link {
  label: string;
  href: string;
  icon?: IconName;
}

export interface Identity {
  name: string;
  title: string;
  location: string;
  /** One line on the current job, shown near the top of the hero. */
  now: string;
  /** One-line positioning statement shown in the hero. */
  tagline: string;
  /** Two or three sentences shown under the hero. */
  summary: string;
  /** The kind of role wanted, shown beside the availability. */
  openTo: string;
  /** First available day, as YYYY-MM-DD. availability.ts turns it into words. */
  availableFrom: string;
  /** Three receipts shown under the hero tagline: a number, what it measures, and where the proof lives. */
  proof?: Proof[];
  links: Link[];
  email: string;
}

export interface Proof {
  value: string;
  label: string;
  /** In-page link to the evidence, such as #case-amber-oem-platform. */
  href?: string;
  /** Link text for the interactive hero. The printed CV leaves it out. */
  cta?: string;
}

export interface Metric {
  /** Numeric value that is animated as a counter. */
  value: number;
  prefix?: string;
  suffix?: string;
  label: string;
  /** Short context sentence revealed on hover or focus. */
  context: string;
  placeholder?: boolean;
}

export interface Role {
  id: string;
  company: string;
  title: string;
  start: string; // YYYY-MM
  end: string | null; // null = present
  location: string;
  summary: string;
  highlights: string[];
  stack: string[];
  /** Ids of CaseStudy entries that belong to this role. */
  caseStudies?: string[];
  placeholder?: boolean;
}

export interface DiagramNode {
  id: string;
  label: string;
  sub?: string;
  /** Grid coordinates on a 12 x 8 board. */
  x: number;
  y: number;
  kind: 'external' | 'service' | 'store' | 'queue' | 'client' | 'agent';
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  /** Animate a pulse travelling along the edge. */
  flow?: boolean;
}

export interface Decision {
  question: string;
  options: string[];
  chosen: string;
  why: string;
  tradeoff: string;
}

export interface Outcome {
  value: string;
  label: string;
}

export interface CaseStudy {
  id: string;
  title: string;
  client: string;
  role: string;
  period: string;
  hook: string;
  problem: string;
  constraints: string[];
  approach: string[];
  diagram: { nodes: DiagramNode[]; edges: DiagramEdge[]; caption: string };
  decisions: Decision[];
  outcomes: Outcome[];
  lessons: string;
  stack: string[];
  placeholder?: boolean;
}

export interface SkillGroup {
  name: string;
  /** Proficiency on a 1 to 5 scale, used by the skill-constellation visual. */
  skills: { name: string; level: number; years?: number }[];
}

export interface Principle {
  title: string;
  statement: string;
  inPractice: string;
}

export interface LeadershipItem {
  title: string;
  body: string;
}

/** Text the game shows in a world that isn't simply a role's own summary or stack. */
export interface GameContent {
  everest: {
    /** Labels for the energy streams. Generic, so no manufacturer is named. */
    vendors: string[];
    /** One label per way that manufacturers' APIs differ, named for the failure it causes. */
    hazards: Record<'units' | 'signs' | 'rateLimits' | 'auth' | 'commands', string>;
    highlight: string;
    outcome: Outcome;
  };
}

export interface Profile {
  identity: Identity;
  metrics: Metric[];
  roles: Role[];
  caseStudies: CaseStudy[];
  skills: SkillGroup[];
  principles: Principle[];
  leadership: LeadershipItem[];
  education: { school: string; degree: string; period: string; placeholder?: boolean }[];
  game: GameContent;
}
