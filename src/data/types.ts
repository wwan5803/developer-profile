// Content model for the whole site. Every section renders from these types,
// so replacing src/data/profile.ts is all it takes to update the CV.

export interface Link {
  label: string;
  href: string;
  /** Icon key rendered by src/ui/icons.ts. */
  icon?: 'github' | 'linkedin' | 'mail' | 'web' | 'pdf' | 'phone';
}

export interface Identity {
  name: string;
  title: string;
  location: string;
  /** One-line positioning statement shown in the hero. */
  tagline: string;
  /** Two or three sentences shown under the hero. */
  summary: string;
  availability: string;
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
  outcomes: { value: string; label: string }[];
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

export interface Profile {
  identity: Identity;
  metrics: Metric[];
  roles: Role[];
  caseStudies: CaseStudy[];
  skills: SkillGroup[];
  principles: Principle[];
  leadership: LeadershipItem[];
  education: { school: string; degree: string; period: string; placeholder?: boolean }[];
}
