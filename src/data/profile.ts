// Wesley Wang's CV content. Every section renders from this file.
// Source of truth: Wesley's CV, plus the Everest Engineering / Amber Electric
// repos for the current role.
import type { Profile } from './types';

export const profile: Profile = {
  identity: {
    name: 'Wesley Wang',
    title: 'Senior / Lead Software Engineer',
    location: 'Melbourne, VIC · Australian PR',
    tagline: 'I turn messy real-world systems into one platform you can trust.',
    summary:
      'Senior engineer with 10+ years across React, TypeScript, Node.js, Python and AWS. ' +
      'Right now I’m the tech lead on the team that connects home batteries and solar from five manufacturers to Amber Electric’s energy platform, and I built the AI agent harness the team ships with. ' +
      'I make decisions in writing, and I grow engineers through pairing and review.',
    availability: 'Open to senior & lead roles · Available from 2 Jan 2027',
    proof: [
      {
        value: '−40%',
        label: 'operational time from the triage automation I led on Conductor V2',
        href: '#case-conductor-v2',
      },
      {
        value: '5+',
        label: 'battery and solar vendors behind one typed contract at Amber Electric',
        href: '#case-amber-oem-platform',
      },
      {
        value: '18',
        label: 'house-rule skills taught to the developer, tester and reviewer agents I built',
        href: '#case-agentic-harness',
      },
    ],
    email: 'wesleywang5803@gmail.com',
    links: [
      { label: 'GitHub', href: 'https://github.com/wwan5803', icon: 'github' },
      { label: 'LinkedIn', href: 'https://www.linkedin.com/in/wesleywang-tech/', icon: 'linkedin' },
      { label: 'Email', href: 'mailto:wesleywang5803@gmail.com', icon: 'mail' },
      // The plain CV at /cv/ renders from this file too, and its "Download PDF"
      // button prints it. The contact section links there.
    ],
  },

  metrics: [
    {
      value: 10,
      suffix: '+',
      label: 'Years shipping software',
      context: 'From agency full-stack work in 2015 to lead-level platform and product engineering today.',
    },
    {
      value: 40,
      prefix: '−',
      suffix: '%',
      label: 'Operational time',
      context: 'Triage automation in Conductor V2 at OneTwo cut the time operations spent on manual work by 40%.',
    },
    {
      value: 90,
      suffix: '%+',
      label: 'Test coverage',
      context: 'Held above 90% across the Centr front end while it was redesigned and migrated to TypeScript.',
    },
    {
      value: 99,
      suffix: '%+',
      label: 'Crash-free sessions',
      context: 'Centr kept a crash-free rate above 99% through a major front-end modernisation.',
    },
    {
      value: 5,
      suffix: '+',
      label: 'Solar & battery vendors integrated',
      context: 'GoodWe, Sungrow, Deye, HYXI and ESY/Sunhome devices connected to Amber Electric through one set of contracts.',
    },
    {
      value: 6,
      suffix: '+',
      label: 'Companies & teams',
      context: 'Consultancy, fintech, ad-tech, consumer fitness and energy, which means a wide range of codebases, users and constraints.',
    },
  ],

  roles: [
    {
      id: 'everest-amber',
      company: 'Everest Engineering · embedded with Amber Electric',
      title: 'Senior Software Engineer',
      start: '2026-10',
      end: null,
      location: 'Melbourne, VIC',
      summary:
        'Working at Amber Electric through Everest Engineering, where I’m the tech lead for the team that connects customers’ home batteries, inverters and solar to Amber’s SmartShift platform.',
      highlights: [
        'Unblock engineers on vendor APIs, OAuth flows and control logic through pairing, design reviews and quick decisions written down where the team can find them.',
        'Set the team’s coding conventions: Zod at every boundary, test each behaviour once, tightly scoped PRs, a changelog for every change, and a citation for every claim about vendor behaviour.',
        'Turned recurring review feedback into written standards, so a lesson from one review isn’t relearned in the next one.',
        'Wrote the reference patterns and migration guides (including the move to the oem v5 onboarding contracts) that engineers follow to build a new vendor integration.',
        'Designed and built the team’s agentic harness: a developer → tester → reviewer agent loop that runs until tests pass and no critical findings remain.',
        'Aligned the team’s Claude skills into one shared set of 18 house rules, so agents and engineers work to the same standard.',
        'Built a read-only BA agent that answers requirements questions from Notion and Linear with citations. A person approves every ticket change.',
        'Delivered integrations for GoodWe, Sungrow, Deye, HYXI and ESY/Sunhome on shared, typed contracts, so the platform sees one canonical model.',
        'Rebuilt the live dispatch test runner around a vendor-neutral core. Each write to real hardware is dry-run, approved, observed and restored.',
      ],
      stack: [
        'TypeScript',
        'Node.js',
        'Zod',
        'OAuth 2.0',
        'Jest',
        'Vitest',
        'Python',
        'pnpm workspaces',
        'Bruno',
        'Claude Code',
      ],
      caseStudies: ['amber-oem-platform', 'agentic-harness'],
    },
    {
      id: 'onetwo',
      company: 'OneTwo (ANZ)',
      title: 'Senior Software Engineer',
      start: '2023-09',
      end: '2026-09',
      location: 'Melbourne, VIC',
      summary:
        'Led feature delivery on Conductor V2, a workflow automation product spanning React, Node.js, a domain-specific language and backend services.',
      highlights: [
        'Delivered and launched Conductor V2, leading feature implementation and triage automation that reduced operational time by 40%.',
        'Designed complex workflow automation across React, Node.js, a DSL and backend services, working on both sides of the frontend/backend boundary.',
        'Authored RFCs and technical design documents, and ran structured discussions on implementation approaches and trade-offs.',
        'Delivered core capabilities including feedback systems, manual data extraction, AV/FV tools and the data viewer.',
        'Strengthened CI/CD and automated testing with Playwright, Cucumber and GitLab CI/CD.',
        'Mentored engineers through pair programming and code review, and applied AI-assisted workflows with Claude, agents and skills to planning and implementation.',
      ],
      stack: [
        'React',
        'TypeScript',
        'Node.js',
        'Next.js',
        'Python',
        'PostgreSQL',
        'Storybook',
        'Playwright',
        'Cucumber',
        'GitLab CI/CD',
        'Kubernetes',
        'AWS',
        'DSL',
      ],
      caseStudies: ['conductor-v2'],
    },
    {
      id: 'centr',
      company: 'Centr',
      title: 'Senior Front-End Developer',
      start: '2021-08',
      end: '2023-07',
      location: 'Melbourne, VIC',
      summary:
        'Led the front-end redesign and modernisation of Centr’s flagship consumer fitness product.',
      highlights: [
        'Led the front-end redesign and modernisation across the flagship product.',
        'Improved SEO with server-side rendering using Next.js, Express and LiquidJS.',
        'Delivered cancellation offers, Stripe integration, in-app content cards and the Braze SDK.',
        'Established the monorepo structure and led delivery of the Front Porch project.',
        'Ran A/B tests with Google Optimize to lift conversion.',
        'Migrated the codebase to TypeScript, improved CI/CD and held 90%+ test coverage with a 99%+ crash-free rate.',
      ],
      stack: [
        'React',
        'Next.js',
        'TypeScript',
        'Express',
        'REST APIs',
        'LiquidJS',
        'Stripe',
        'Braze SDK',
        'Google Optimize',
        'Google Analytics',
      ],
      caseStudies: ['centr-modernisation'],
    },
    {
      id: 'covaler',
      company: 'Covaler',
      title: 'Software Engineer',
      start: '2019-02',
      end: '2021-08',
      location: 'Melbourne, VIC',
      summary:
        'Built Narratiive’s data products for publishers and advertisers, from dashboards to a two-sided marketplace.',
      highlights: [
        'Developed the Narratiive Dashboard for filtering and visualising publisher data.',
        'Built the Narratiive Marketplace that connects advertisers with publishers.',
        'Worked directly with product managers on feature scoping and delivery.',
        'Implemented CI/CD pipelines with Buildkite, Git hooks and Docker, and integrated AWS services.',
        'Led peer reviews to keep code quality and test coverage high.',
      ],
      stack: ['React', 'Node.js', 'Python', 'Flask', 'AWS', 'Docker', 'Buildkite', '.NET', 'C#'],
    },
    {
      id: 'acy-capital',
      company: 'ACY Capital',
      title: 'Frontend Developer',
      start: '2017-08',
      end: '2019-01',
      location: 'Sydney, NSW',
      summary: 'Built CRM, trading and mobile front ends for a fintech broker.',
      highlights: [
        'Implemented CRM features including email templates, mentions and custom modals.',
        'Built a React component library with webpack, Babel and styled-components.',
        'Redesigned a fintech product with Ant Design, improving performance and UI.',
        'Took an outsourced React Native app to full release with Twilio and Firebase.',
        'Used Redux, ImmutableJS, Normalizr and server-side rendering with Node.js.',
      ],
      stack: [
        'React',
        'Redux',
        'React Native',
        'Node.js',
        'PHP',
        'WordPress',
        'Laravel',
        'Twilio',
        'Firebase',
      ],
    },
    {
      id: 'sk8tech',
      company: 'SK8Tech',
      title: 'Full-Stack Developer',
      start: '2015-06',
      end: '2017-07',
      location: 'Sydney, NSW',
      summary: 'Designed and built client projects end to end at a digital agency.',
      highlights: [
        'Designed databases and led front-end and back-end implementation for client projects.',
        'Built with AngularJS, React, React Native, Node.js and MongoDB.',
        'Integrated Google, PayPal and social-sharing plugins, with Gulp and webpack builds.',
        'Shipped to SEO standards with Open Graph, Twitter Cards and structured data.',
        'Worked in agile cycles alongside clients.',
      ],
      stack: [
        'AngularJS',
        'React',
        'React Native',
        'Node.js',
        'MongoDB',
        'Gulp',
        'webpack',
        'OAuth',
        'Google APIs',
        'PayPal',
      ],
    },
    {
      id: 'early-career',
      company: 'Sincere Real Estate · Posmil Software',
      title: 'Sales Consultant (contract and part-time)',
      start: '2015-02',
      end: '2015-05',
      location: 'Sydney, NSW',
      summary:
        'Client-facing sales roles before moving into engineering, which taught me to start from the customer’s problem.',
      highlights: [
        'Ran software demos and handled client communication.',
        'Carried customer feedback back to developers and closed the loop with clients.',
      ],
      stack: [],

    },
  ],

  caseStudies: [
    {
      id: 'amber-oem-platform',
      title: 'One contract, many inverters',
      client: 'Amber Electric (via Everest Engineering)',
      role: 'Senior Software Engineer',
      period: 'Oct 2026 – present',
      hook: 'Home batteries from many manufacturers, each with its own API, and one platform that has to treat them all the same.',
      problem:
        'Amber Electric’s SmartShift optimises when customers’ home batteries charge and discharge. Every manufacturer exposes its devices differently: different auth, units, sign conventions, rate limits and command semantics. Each new vendor risked becoming a bespoke code path that only its author understood.',
      constraints: [
        'Commands reach real batteries and inverters, often on customers’ homes, so a wrong write has real consequences.',
        'Vendor documentation is incomplete or wrong in places, so behaviour has to be verified rather than assumed.',
        'Telemetry must arrive in one canonical model regardless of vendor units and signs.',
        'Most engineers do not have every vendor’s hardware on hand.',
      ],
      approach: [
        'Implemented each vendor against shared, typed OEM contracts: registration and onboarding, telemetry poller, normaliser, metadata poller and controller.',
        'Kept slow-changing device data (firmware, capacity) in a separate metadata poller so the fast telemetry path stays lean.',
        'Validated every vendor response with Zod schemas instead of ad-hoc type checks, and surfaced failures as translated operational errors.',
        'Required a citation for every claim about vendor behaviour (units, signs, status meanings) in code, comments and PRs.',
        'Tested control paths in the OEM playground and the smart-home simulator first, then on real devices with a dispatch runner that plans, gets approval, writes, observes and always restores.',
      ],
      diagram: {
        nodes: [
          { id: 'vendors', label: 'Vendor clouds', sub: 'GoodWe · Sungrow · Deye · HYXI · ESY', x: 0, y: 3, kind: 'external' },
          { id: 'onboarding', label: 'Onboarding', sub: 'OAuth · registration', x: 3, y: 0, kind: 'service' },
          { id: 'poller', label: 'Telemetry poller', sub: 'raw attributes', x: 3, y: 3, kind: 'service' },
          { id: 'metadata', label: 'Metadata poller', sub: 'firmware · capacity', x: 3, y: 6, kind: 'service' },
          { id: 'contracts', label: 'OEM contracts', sub: 'typed interfaces', x: 6, y: 0, kind: 'store' },
          { id: 'normaliser', label: 'Normaliser', sub: 'units · signs · canonical', x: 6, y: 3, kind: 'service' },
          { id: 'controller', label: 'Controller', sub: 'dispatch commands', x: 6, y: 6, kind: 'service' },
          { id: 'smartshift', label: 'SmartShift', sub: 'Amber optimiser', x: 10, y: 3, kind: 'client' },
          { id: 'harness', label: 'Playground + simulator', sub: 'test without hardware', x: 10, y: 0, kind: 'agent' },
        ],
        edges: [
          { from: 'onboarding', to: 'vendors', label: 'OAuth' },
          { from: 'vendors', to: 'poller', label: 'poll', flow: true },
          { from: 'poller', to: 'normaliser', flow: true },
          { from: 'normaliser', to: 'smartshift', label: 'canonical telemetry', flow: true },
          { from: 'smartshift', to: 'controller', label: 'dispatch', flow: true },
          { from: 'controller', to: 'vendors', label: 'command', flow: true },
          { from: 'metadata', to: 'smartshift' },
          { from: 'contracts', to: 'onboarding' },
          { from: 'contracts', to: 'normaliser' },
          { from: 'harness', to: 'contracts', label: 'exercises' },
        ],
        caption:
          'Each vendor adapter implements the same contracts. Telemetry flows in through poller and normaliser, and dispatch flows back out through the controller.',
      },
      decisions: [
        {
          question: 'Where should slow-changing device data such as firmware and capacity be read?',
          options: [
            'Inside the fast telemetry poller',
            'A standalone metadata poller on its own schedule',
          ],
          chosen: 'A standalone metadata poller on its own schedule',
          why: 'Telemetry runs often and must stay cheap. Firmware and capacity change rarely, so reading them every cycle wastes vendor rate limits.',
          tradeoff: 'One more component per vendor to build and test, and metadata can lag a real change by one schedule interval.',
        },
        {
          question: 'How do we prove a dispatch command really does what it should on a vendor’s hardware?',
          options: [
            'Trust the vendor documentation and unit tests',
            'Ad-hoc manual writes to a test device',
            'A scripted runner: dry-run plan, human approval, write, observe, always restore and read back',
          ],
          chosen: 'A scripted runner: dry-run plan, human approval, write, observe, always restore and read back',
          why: 'Vendor behaviour differs from its documentation. Some settings persist past a schedule, and some restores silently miss a value, so only an observed, read-back result counts as evidence.',
          tradeoff: 'Tests are slower and need a person to approve live writes, but they cannot leave a customer’s battery in a changed state.',
        },
        {
          question: 'How should untyped vendor responses be narrowed?',
          options: ['typeof and null checks at each use', 'Zod schemas at the boundary'],
          chosen: 'Zod schemas at the boundary',
          why: 'One schema documents the vendor shape, validates it and yields a precise type, so malformed data fails loudly at the edge instead of deep in the normaliser.',
          tradeoff: 'Schemas must be kept in step with vendor API changes.',
        },
      ],
      outcomes: [
        { value: '5+', label: 'Solar & battery vendors on shared contracts' },
        { value: '3', label: 'Vendor adapters in the vendor-neutral dispatch runner (Deye, Sungrow, SAJ)' },
        { value: '100%', label: 'Live test writes restored and read back' },
        { value: '0', label: 'Hardware needed to exercise a control path in the simulator' },
      ],
      lessons:
        'Integration work is mostly epistemics. The code is easy once you know what the device really does, so the leverage is in tooling that makes vendor behaviour observable and in rules that make every claim traceable.',
      stack: ['TypeScript', 'Node.js', 'Zod', 'OAuth 2.0', 'Jest', 'Python', 'pnpm'],
    },
    {
      id: 'agentic-harness',
      title: 'An agentic engineering harness with humans on the judgement',
      client: 'Everest Engineering · Amber team',
      role: 'Designer and builder',
      period: 'Oct 2026 – present',
      hook: 'A developer, tester and reviewer agent loop, taught the team’s house rules and kept honest by human approval.',
      problem:
        'Integration tickets follow repeatable patterns, yet review kept catching the same issues: duplicated tests, unverified vendor claims, comment noise and loosely scoped PRs. Generic AI assistants sped up typing but did not know the team’s standards, and they could write to shared systems unchecked.',
      constraints: [
        'Output must meet the same review bar as human code.',
        'Requirements live in Notion and Linear, and the agents must cite them rather than guess.',
        'No agent may change a shared ticket without a human approving it.',
        'The loop must stop and report rather than run forever.',
      ],
      approach: [
        'Wrote a developer → tester → reviewer workflow that loops until tests pass and the review has no critical findings, capped at five rounds.',
        'Gave the reviewer a severity scale: critical findings go back to the developer, while major and minor findings are collected and reported at the end.',
        'Captured the team’s house rules and recurring review feedback as 18 skills, covering registration, pollers, test-once, Zod validation, vendor claims, PR scoping and comment style.',
        'Built a read-only BA agent that answers requirements questions from Notion and Linear with citations and drafts ticket changes for approval.',
        'Kept every Linear write behind an explicit human approval step.',
      ],
      diagram: {
        nodes: [
          { id: 'ticket', label: 'Linear ticket', sub: 'or described task', x: 0, y: 2, kind: 'external' },
          { id: 'notion', label: 'Notion', sub: 'BA source of truth', x: 0, y: 6, kind: 'external' },
          { id: 'workflow', label: 'dev-test-review', sub: 'workflow · ≤5 rounds', x: 3, y: 2, kind: 'service' },
          { id: 'ba', label: 'BA agent', sub: 'read-only · cites sources', x: 3, y: 6, kind: 'agent' },
          { id: 'developer', label: 'Developer agent', sub: 'implements · fixes', x: 6, y: 0, kind: 'agent' },
          { id: 'tester', label: 'Tester agent', sub: 'typecheck · lint · tests', x: 9, y: 0, kind: 'agent' },
          { id: 'reviewer', label: 'Reviewer agent', sub: 'critical · major · minor', x: 9, y: 4, kind: 'agent' },
          { id: 'skills', label: 'House-rule skills', sub: '18 skills', x: 6, y: 4, kind: 'store' },
          { id: 'human', label: 'Wesley', sub: 'approves every write', x: 6, y: 7, kind: 'client' },
        ],
        edges: [
          { from: 'ticket', to: 'workflow', flow: true },
          { from: 'workflow', to: 'developer', flow: true },
          { from: 'developer', to: 'tester', flow: true },
          { from: 'tester', to: 'reviewer', flow: true },
          { from: 'reviewer', to: 'workflow', label: 'critical findings', flow: true },
          { from: 'skills', to: 'developer' },
          { from: 'skills', to: 'reviewer' },
          { from: 'notion', to: 'ba' },
          { from: 'ba', to: 'human', label: 'drafts' },
          { from: 'human', to: 'ticket', label: 'approved writes' },
        ],
        caption:
          'The main loop runs ticket to developer to tester to reviewer, and only critical findings send work back. The BA agent drafts, and a human decides.',
      },
      decisions: [
        {
          question: 'Which review findings should send work back to the developer agent?',
          options: ['Every finding', 'Critical findings only, with major and minor reported at the end'],
          chosen: 'Critical findings only, with major and minor reported at the end',
          why: 'Looping on every nit makes the agent churn and drift from the ticket. Critical issues block, and the rest are judgement calls a human should make.',
          tradeoff: 'Some fixable issues reach the human reviewer rather than being fixed automatically.',
        },
        {
          question: 'How should the agents learn team standards?',
          options: ['One long system prompt', 'Small, named skills loaded when relevant'],
          chosen: 'Small, named skills loaded when relevant',
          why: 'Skills are reviewable, versioned and reusable by humans too. Each one answers a real piece of recurring review feedback, so the rules evolve with the team.',
          tradeoff: 'Skills need curation, and an agent can miss one whose description is too vague.',
        },
        {
          question: 'Should the BA agent write to Linear?',
          options: ['Yes, directly', 'No: it drafts, and a human approves each write'],
          chosen: 'No: it drafts, and a human approves each write',
          why: 'Tickets are shared commitments with the product team. A wrong ticket costs more than the time saved by skipping review.',
          tradeoff: 'A human stays in the loop for every change, which caps throughput.',
        },
      ],
      outcomes: [
        { value: '3', label: 'Specialist agents in one loop' },
        { value: '18', label: 'House-rule and how-to skills' },
        { value: '≤5', label: 'Rounds before the loop stops and reports' },
        { value: '0', label: 'Ticket writes without human approval' },
      ],
      lessons:
        'Agents multiply whatever standards you give them. Writing the house rules down turned tacit review knowledge into something both the agents and new team members can learn from.',
      stack: ['Claude Code', 'Agent workflows', 'Skills', 'Notion', 'Linear', 'JavaScript'],
    },
    {
      id: 'conductor-v2',
      title: 'Conductor V2: workflow automation that removes toil',
      client: 'OneTwo (ANZ)',
      role: 'Senior Software Engineer · feature lead',
      period: 'Sep 2023 – Sep 2026',
      hook: 'Triage automation in a DSL-driven workflow engine cut operational time by 40%.',
      problem:
        'Operational work depended on manual triage and repetitive workflow steps that spanned the front end, Node.js services and backend systems.',
      constraints: [
        'Workflows span a React front end, Node.js services, a DSL and backend services.',
        'Changes affect live operational work, so regressions are expensive.',
        'Several teams contribute, so decisions need to be explicit and shared.',
      ],
      approach: [
        'Led feature implementation and the triage automation for the V2 launch.',
        'Designed workflow automation across the frontend/backend boundary, with the DSL describing the behaviour.',
        'Wrote RFCs and technical design documents and ran structured trade-off discussions before building.',
        'Built confidence with Playwright and Cucumber suites in GitLab CI/CD.',
        'Shipped supporting capabilities: feedback systems, manual data extraction, AV/FV tools and the data viewer.',
      ],
      diagram: {
        nodes: [
          { id: 'ops', label: 'Operations team', x: 0, y: 3, kind: 'client' },
          { id: 'ui', label: 'Conductor UI', sub: 'React · TypeScript', x: 3, y: 3, kind: 'client' },
          { id: 'dsl', label: 'Workflow DSL', sub: 'declarative steps', x: 6, y: 0, kind: 'service' },
          { id: 'api', label: 'Node.js services', x: 6, y: 3, kind: 'service' },
          { id: 'triage', label: 'Triage automation', x: 9, y: 1, kind: 'service' },
          { id: 'backend', label: 'Backend services', sub: 'Python', x: 9, y: 5, kind: 'service' },
          { id: 'db', label: 'PostgreSQL', x: 6, y: 7, kind: 'store' },
          { id: 'ci', label: 'GitLab CI/CD', sub: 'Playwright · Cucumber', x: 2, y: 7, kind: 'queue' },
        ],
        edges: [
          { from: 'ops', to: 'ui', flow: true },
          { from: 'ui', to: 'api', flow: true },
          { from: 'api', to: 'dsl', label: 'interprets' },
          { from: 'api', to: 'triage', flow: true },
          { from: 'triage', to: 'backend', flow: true },
          { from: 'backend', to: 'db' },
          { from: 'api', to: 'db' },
          { from: 'ci', to: 'ui', label: 'E2E' },
        ],
        caption:
          'Operators work in the React UI, Node.js services interpret DSL-defined workflows, and triage automation hands routine work to backend services.',
      },
      decisions: [
        {
          question: 'How should new workflow behaviour be expressed?',
          options: ['Hard-coded per workflow', 'A DSL interpreted by shared services'],
          chosen: 'A DSL interpreted by shared services',
          why: 'A DSL lets workflow changes ship without new bespoke code paths, and it keeps behaviour reviewable in one place.',
          tradeoff: 'The DSL itself becomes a product to design, document and test.',
        },
        {
          question: 'How should significant implementation choices be made?',
          options: ['Decide in the PR', 'Write an RFC and run a structured discussion first'],
          chosen: 'Write an RFC and run a structured discussion first',
          why: 'Writing options down with maintainability, testing and delivery cost made trade-offs visible and let other teams challenge them early.',
          tradeoff: 'More time spent up front before any code was written.',
        },
        {
          question: 'Where should end-to-end confidence come from?',
          options: ['Manual regression before release', 'Playwright and Cucumber in CI'],
          chosen: 'Playwright and Cucumber in CI',
          why: 'Behaviour-style scenarios doubled as shared documentation with product, and running them on every merge caught regressions before release.',
          tradeoff: 'E2E suites need care to stay fast and free of flaky tests.',
        },
      ],
      outcomes: [
        { value: '−40%', label: 'Operational time after triage automation' },
        { value: 'V2', label: 'Launched to production' },
        { value: 'RFCs', label: 'Used for major technical decisions' },
      ],
      lessons:
        'The biggest gains came from removing work rather than speeding it up, and writing decisions down kept the team aligned while doing it.',
      stack: ['React', 'TypeScript', 'Node.js', 'Python', 'PostgreSQL', 'DSL', 'Playwright', 'Cucumber', 'GitLab CI/CD', 'Kubernetes', 'AWS'],
    },
    {
      id: 'centr-modernisation',
      title: 'Modernising Centr’s front end without breaking it',
      client: 'Centr',
      role: 'Senior Front-End Developer · front-end lead',
      period: 'Aug 2021 – Jul 2023',
      hook: 'A redesign, a TypeScript migration and SSR for SEO, all while staying above 99% crash-free.',
      problem:
        'Centr’s flagship product needed a redesign, better organic discovery and new revenue features, on a JavaScript codebase that was getting harder to change safely.',
      constraints: [
        'Live subscription product, so checkout and retention flows could not regress.',
        'Marketing pages needed to be indexable and fast.',
        'Product and marketing teams needed to experiment continuously.',
      ],
      approach: [
        'Introduced server-side rendering with Next.js, Express and LiquidJS to improve SEO.',
        'Set up a monorepo so shared code and tooling lived in one place, and led the Front Porch project.',
        'Migrated the codebase to TypeScript incrementally and strengthened CI/CD.',
        'Delivered cancellation offers, Stripe integration, in-app content cards and the Braze SDK.',
        'Ran A/B tests with Google Optimize and kept test coverage above 90%.',
      ],
      diagram: {
        nodes: [
          { id: 'browser', label: 'Members & visitors', sub: 'web', x: 0, y: 3, kind: 'client' },
          { id: 'express', label: 'Express + LiquidJS', sub: 'server', x: 3, y: 3, kind: 'service' },
          { id: 'next', label: 'Next.js SSR', sub: 'React · TypeScript', x: 6, y: 3, kind: 'service' },
          { id: 'monorepo', label: 'Monorepo', sub: 'shared packages · CI/CD', x: 6, y: 0, kind: 'store' },
          { id: 'api', label: 'Centr REST APIs', x: 10, y: 1, kind: 'external' },
          { id: 'stripe', label: 'Stripe', sub: 'payments', x: 10, y: 4, kind: 'external' },
          { id: 'braze', label: 'Braze', sub: 'content cards', x: 10, y: 7, kind: 'external' },
          { id: 'optimize', label: 'Google Optimize', sub: 'A/B tests', x: 3, y: 7, kind: 'external' },
        ],
        edges: [
          { from: 'browser', to: 'express', flow: true },
          { from: 'express', to: 'next', label: 'render', flow: true },
          { from: 'next', to: 'api', flow: true },
          { from: 'next', to: 'stripe' },
          { from: 'next', to: 'braze' },
          { from: 'monorepo', to: 'next', label: 'builds' },
          { from: 'optimize', to: 'browser', label: 'variants' },
        ],
        caption:
          'Requests are rendered server-side for SEO, while payments, messaging and experiments plug in as external services.',
      },
      decisions: [
        {
          question: 'How should the codebase move to TypeScript?',
          options: ['Big-bang rewrite', 'Incremental migration alongside feature work'],
          chosen: 'Incremental migration alongside feature work',
          why: 'The product kept shipping while type safety grew file by file alongside feature work.',
          tradeoff: 'Mixed JavaScript and TypeScript for a period, with looser types at the seams.',
        },
        {
          question: 'How do we make marketing pages discoverable?',
          options: ['Client-side rendering with pre-rendered snapshots', 'Server-side rendering with Next.js'],
          chosen: 'Server-side rendering with Next.js',
          why: 'Search engines get complete HTML on first request, and the team keeps one React codebase.',
          tradeoff: 'More server infrastructure to run and monitor.',
        },
      ],
      outcomes: [
        { value: '90%+', label: 'Test coverage maintained' },
        { value: '99%+', label: 'Crash-free rate' },
        { value: 'SSR', label: 'Server-side rendering for SEO' },
        { value: 'TS', label: 'Codebase migrated to TypeScript' },
      ],
      lessons:
        'Modernisation succeeds when it pays for itself along the way. Every structural change shipped next to a feature someone was waiting for.',
      stack: ['React', 'Next.js', 'TypeScript', 'Express', 'LiquidJS', 'Stripe', 'Braze SDK', 'Google Optimize', 'Google Analytics'],
    },
  ],

  skills: [
    {
      name: 'Frontend',
      skills: [
        { name: 'React', level: 5, years: 11 },
        { name: 'TypeScript', level: 5, years: 6 },
        { name: 'JavaScript', level: 5, years: 11 },
        { name: 'Next.js', level: 4, years: 5 },
        { name: 'React Native', level: 3, years: 3 },
        { name: 'Redux', level: 4, years: 4 },
        { name: 'Storybook', level: 4, years: 3 },
        { name: 'HTML5 & CSS3', level: 5, years: 11 },
        { name: 'Vite & webpack', level: 4, years: 9 },
      ],
    },
    {
      name: 'Backend & APIs',
      skills: [
        { name: 'Node.js', level: 5, years: 11 },
        { name: 'Express', level: 4, years: 6 },
        { name: 'REST API design', level: 5, years: 9 },
        { name: 'Python', level: 4, years: 6 },
        { name: 'Flask', level: 3, years: 3 },
        { name: 'OAuth 2.0', level: 4 },
        { name: 'Zod & schema validation', level: 4 },
        { name: 'Java', level: 2 },
      ],
    },
    {
      name: 'Data',
      skills: [
        { name: 'PostgreSQL', level: 4, years: 3 },
        { name: 'SQL', level: 4 },
        { name: 'MongoDB', level: 3, years: 2 },
        { name: 'MySQL', level: 3 },
        { name: 'Neo4j', level: 2 },
        { name: 'Telemetry normalisation', level: 4 },
      ],
    },
    {
      name: 'Cloud & DevOps',
      skills: [
        { name: 'AWS', level: 4, years: 7 },
        { name: 'Docker', level: 4, years: 7 },
        { name: 'Kubernetes', level: 3, years: 3 },
        { name: 'GitLab CI/CD', level: 4, years: 3 },
        { name: 'Buildkite', level: 3, years: 2 },
        { name: 'Azure', level: 2 },
      ],
    },
    {
      name: 'Testing & Quality',
      skills: [
        { name: 'Playwright', level: 4, years: 3 },
        { name: 'Jest', level: 5 },
        { name: 'Vitest', level: 4 },
        { name: 'React Testing Library', level: 5 },
        { name: 'Cucumber', level: 4, years: 3 },
        { name: 'Cypress', level: 3 },
        { name: 'Sentry & Bugsnag', level: 4 },
      ],
    },
    {
      name: 'AI-assisted engineering',
      skills: [
        { name: 'Claude & Claude Code', level: 5, years: 2 },
        { name: 'Multi-agent workflows', level: 4, years: 1 },
        { name: 'Skills & house rules', level: 5, years: 1 },
        { name: 'AI-assisted planning', level: 4, years: 2 },
        { name: 'Development harnesses', level: 4, years: 1 },
      ],
    },
    {
      name: 'Leadership',
      skills: [
        { name: 'Technical decision-making & RFCs', level: 5 },
        { name: 'Mentoring & code review', level: 5 },
        { name: 'Release ownership', level: 4 },
        { name: 'Scoping & prioritisation', level: 4 },
        { name: 'Cross-team collaboration', level: 5 },
        { name: 'OKRs', level: 3 },
      ],
    },
  ],

  principles: [
    {
      title: 'Contracts before code',
      statement: 'Agree the shape of the boundary first, and the implementations stay simple.',
      inPractice:
        'At Amber, every vendor integration implements the same typed OEM contracts, so adding a vendor means mapping its API onto them rather than redesigning the platform.',
    },
    {
      title: 'Test each behaviour once, where it is owned',
      statement: 'A behaviour gets one test at the code that owns it, not a copy in every caller.',
      inPractice:
        'In the OEM repos, logic shared by registration and onboarding is tested once in the shared module instead of being duplicated across both paths.',
    },
    {
      title: 'Make the invisible observable',
      statement: 'If you cannot see what a system did, you cannot claim it worked.',
      inPractice:
        'The dispatch test runner reads every setting back after restoring it, because a Deye restore can silently miss a value.',
    },
    {
      title: 'Write the decision down',
      statement: 'RFCs and ADRs turn opinions into options, trade-offs and a record.',
      inPractice:
        'On Conductor V2, RFCs and design documents framed each major choice by maintainability, testing and delivery cost before anyone wrote code.',
    },
    {
      title: 'Automate the loop, keep humans on the judgement',
      statement: 'Machines should do the repetition, and people should make the calls that carry risk.',
      inPractice:
        'The agentic harness loops developer, tester and reviewer agents automatically, while every Linear write and every live battery command waits for human approval.',
    },
    {
      title: 'Pragmatic trade-offs over dogma',
      statement: 'The right answer depends on the constraints, so name them and choose deliberately.',
      inPractice:
        'At Centr, the TypeScript migration ran file by file alongside feature work rather than as a rewrite, because shipping revenue features could not pause.',
    },
  ],

  leadership: [
    {
      title: 'Mentoring through pairing and review',
      body: 'I grow engineers by pairing on real tickets and by reviewing for reasoning, not just style. Good review comments explain the rule behind them, so the next PR needs fewer.',
    },
    {
      title: 'RFCs and structured technical discussion',
      body: 'I write RFCs and design documents that lay out options, trade-offs and a recommendation, then run discussions that end in a decision. This keeps cross-team choices explicit and stops them being reopened later.',
    },
    {
      title: 'Release ownership and scoping',
      body: 'I own releases end to end: scoping with product, splitting PRs so each one is reviewable, and deciding what is out of scope. Conductor V2 launched this way.',
    },
    {
      title: 'Raising the bar with house rules',
      body: 'I turn recurring review feedback into written house rules and agent skills. New team members and AI agents then meet the same standard from their first change.',
    },
    {
      title: 'Partnering with Product & Marketing',
      body: 'At Centr and Covaler I worked directly with product managers and marketing on scope, experiments and conversion. My early career in sales taught me to start from the customer’s problem.',
    },
  ],

  education: [
    {
      school: 'The University of Sydney',
      degree: 'Master of Information Technology',
      period: '2015',
    },
    {
      school: 'Southern Cross University',
      degree: 'Bachelor of Information Technology',
      period: '2013',
    },
  ],
};
