// Wesley Wang's CV content. Every section renders from this file.
// Source of truth: Wesley's CV, plus the Everest Engineering / Amber Electric
// repos for the current role.
import type { Outcome, Profile } from './types';

// Used by a CV section and by the game's Everest world, so each is written once.
const agentSetup =
  'Designed and built my own AI agent setup: a developer agent, a tester agent and a reviewer agent that work in a loop until the tests pass and the review finds no critical problems.';
const hardwareTests: Outcome = {
  value: '100%',
  label: 'Live hardware tests that put the battery back and confirmed it',
};

export const profile: Profile = {
  identity: {
    name: 'Wesley Wang',
    title: 'Senior / Lead Software Engineer',
    location: 'Melbourne, VIC · Australian PR',
    now: 'Now: tech lead on a project connecting home batteries from many manufacturers to Amber Electric’s energy platform, with an AI agent workflow I built.',
    tagline: 'I turn messy real-world systems into one platform you can trust.',
    summary:
      'Senior engineer with 10+ years across React, TypeScript, Node.js, Python and AWS. ' +
      'Right now I’m the tech lead on a project connecting home batteries and solar from many manufacturers to Amber Electric’s energy platform: I map each brand’s API to the platform’s standard, find the gaps, shape the coding conventions and review the code. I deliver my own work with AI agents: I write the spec, set up and steer the agents, and verify every change myself. ' +
      'I make decisions in writing, and I grow engineers through pairing and review.',
    openTo: 'Open to senior & lead roles',
    availableFrom: '2027-01-02',
    proof: [
      {
        value: '40%',
        label: 'less operator time on Conductor V2 than on the old system',
        href: '#case-conductor-v2',
      },
      {
        value: '9',
        label: 'home battery and solar brands whose Amber Electric integrations I built or reviewed',
        href: '#case-amber-oem-platform',
      },
      {
        value: '18',
        label: 'house-rule skills in the agent harness I set up, steer and verify',
        cta: 'Watch one change ship',
        href: '#build',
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
      label: 'Operator time',
      context: 'Operators spent 40% less time working in Conductor V2 at OneTwo than in the old system.',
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
      value: 9,
      label: 'Solar & battery brands worked on',
      context: 'Shipped integration code for four brands at Amber Electric, and reviewed integration code across nine.',
    },
    {
      value: 6,
      suffix: '+',
      label: 'Companies & teams',
      context:
        'Consultancy, fintech, ad-tech, consumer fitness and energy, which means a wide range of codebases, users and constraints.',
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
        'A planned short engagement through Everest Engineering, as tech lead on the project connecting customers’ home batteries and solar systems to SmartShift, Amber’s platform that decides when each battery should charge or discharge. Amber designed the platform, and I lead on fitting manufacturers’ APIs to it.',
      highlights: [
        'Compare each manufacturer’s API with what the platform needs, and sort every gap: what is missing, what has an alternative, and what is a blocker.',
        'Suggest how the shared interfaces should be built and what they are missing, based on what real manufacturers’ APIs can and can’t do.',
        'Helped set the team’s coding conventions: validate all outside data on arrival, test each behaviour once, keep PRs small, write a changelog entry for every change, and back every claim about a manufacturer’s device with a source.',
        'Wrote reference patterns for connecting a new manufacturer, and the guide for moving an integration to the platform’s new device sign-up interfaces.',
        agentSetup,
        'Turned review feedback into written standards and added to the team’s shared Claude skills, so agents and engineers work the same way.',
        'Built a read-only business analyst (BA) agent that answers requirements questions from the team’s Notion docs and Linear tickets, citing its sources. A person approves every ticket change it suggests.',
        'Shipped integration code for four manufacturers and reviewed code across nine, so the platform can read and control every brand in the same way.',
        'Extended a colleague’s tool for testing battery commands on real hardware so it works for more brands. Each test is planned first, approved by a person, watched while it runs, and then puts the battery back exactly as it was.',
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
      caseStudies: ['amber-oem-platform'],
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
        'Delivered and launched Conductor V2, leading the features and the triage automation (automatic sorting and routing of incoming work). Operators spent 40% less time on it than on the old system.',
        'Designed complex workflow automation across React, Node.js, a domain-specific language (DSL) and backend services, working on both the front end and the back end.',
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
      summary: 'Led the front-end redesign and modernisation of Centr’s flagship consumer fitness product.',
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
      stack: ['React', 'Redux', 'React Native', 'Node.js', 'PHP', 'WordPress', 'Laravel', 'Twilio', 'Firebase'],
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
      title: 'Many battery brands, one common language',
      client: 'Amber Electric (via Everest Engineering)',
      role: 'Senior Software Engineer · tech lead',
      period: 'Oct 2026 – present',
      hook: 'Every battery maker’s API speaks a different language. I help map them all to one standard, so the platform can read and control any battery in the same way.',
      problem:
        'Amber Electric’s SmartShift decides when customers’ home batteries should charge and discharge. To do that, it has to read each battery and send it commands. But every manufacturer does this differently: different logins, different units (watts or kilowatts), different signs (one brand reports charging as a positive number, another as negative), different limits on how often you can call them, and different meanings for the same command. The goal is to map every manufacturer’s API to Amber’s standard data points, so a battery or solar command is sent the same way whatever the brand.',
      constraints: [
        'Commands reach real batteries in customers’ homes, so a wrong command has real consequences.',
        'Manufacturers’ documentation is incomplete or wrong in places, so how a device behaves has to be checked, not assumed.',
        'Device readings (telemetry) must reach the platform in one consistent format, whatever units and signs the brand uses.',
        'Most engineers do not have every brand’s hardware on hand.',
        'No agent may write to a shared ticket or a real device without a person approving it.',
      ],
      approach: [
        'Amber’s own tech lead designed the platform and its shared interfaces. As tech lead on the integration project, my part is making real manufacturers’ APIs fit them, and saying clearly where they don’t.',
        'Mapped manufacturers’ data to Amber’s standard data points, converting units and signs so that a reading means the same thing for every brand.',
        'Compared each API with what the platform needs and sorted the gaps: what is missing, what has an alternative, and what is a blocker.',
        'Suggested how the shared interfaces should be built and what they were missing, using what we learned from real APIs and devices.',
        'Helped set the coding conventions: check outside data on arrival, test each behaviour once, keep PRs small, and give a source for every claim about how a device behaves.',
        'Shipped integration code for four brands and reviewed code across nine, so lessons from one brand carried over to the next.',
        'Delivered my own changes with AI agents, spec first: I write the spec, steer the developer, tester and reviewer agents, and verify every change myself before it ships.',
      ],
      diagram: {
        nodes: [
          {
            id: 'vendors',
            label: 'Manufacturer clouds',
            sub: 'a different API per brand',
            x: 0,
            y: 3,
            kind: 'external',
          },
          { id: 'onboarding', label: 'Onboarding', sub: 'device sign-up · OAuth', x: 3, y: 0, kind: 'service' },
          { id: 'poller', label: 'Telemetry poller', sub: 'reads devices often', x: 3, y: 3, kind: 'service' },
          { id: 'metadata', label: 'Metadata poller', sub: 'firmware · capacity', x: 3, y: 6, kind: 'service' },
          { id: 'contracts', label: 'Shared contracts', sub: 'same for every brand', x: 6, y: 0, kind: 'store' },
          { id: 'normaliser', label: 'Normaliser', sub: 'one format · units · signs', x: 6, y: 3, kind: 'service' },
          { id: 'controller', label: 'Controller', sub: 'sends charge commands', x: 6, y: 6, kind: 'service' },
          { id: 'smartshift', label: 'SmartShift', sub: 'decides when to charge', x: 10, y: 3, kind: 'client' },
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
          'Every brand plugs in through the same contracts. Readings flow in through the poller and normaliser, and SmartShift’s charge and discharge commands flow back out through the controller. Amber designed the platform and contracts; my work is in the mapping between them and each brand.',
      },
      decisions: [
        {
          question: 'What should happen when a manufacturer’s API doesn’t offer something the platform expects?',
          options: [
            'Work around it inside that brand’s code',
            'Record the gap, and say whether there is an alternative or it is a blocker',
          ],
          chosen: 'Record the gap, and say whether there is an alternative or it is a blocker',
          why: 'A hidden workaround makes one brand behave differently without anyone knowing. A recorded gap lets the team choose to use an alternative, ask the manufacturer or change the shared interface.',
          tradeoff: 'It takes more analysis and discussion before any code is written.',
        },
        {
          question: 'How do we prove a charge or discharge command really works on a manufacturer’s hardware?',
          options: [
            'Trust the manufacturer’s documentation and unit tests',
            'Ad-hoc manual writes to a test device',
            'A scripted runner: dry-run plan, human approval, write, observe, always restore and read back',
          ],
          chosen: 'A scripted runner: dry-run plan, human approval, write, observe, always restore and read back',
          why: 'Devices do not always behave as documented. Some settings stay on after they should have ended, and some resets silently miss a value, so only a result we watched and read back counts as evidence.',
          tradeoff:
            'Tests are slower and need a person to approve live writes, but they cannot leave a customer’s battery in a changed state.',
        },
        {
          question: 'How should we check the data manufacturers send back?',
          options: ['Ad-hoc checks wherever the data is used', 'One Zod schema, checked the moment the data arrives'],
          chosen: 'One Zod schema, checked the moment the data arrives',
          why: 'One schema documents what the manufacturer sends, checks it and gives the code a precise type, so bad data fails loudly on arrival instead of deep inside the system.',
          tradeoff: 'Schemas must be kept in step when a manufacturer changes its API.',
        },
        {
          question: 'Which review findings should send an agent’s work back to the developer agent?',
          options: ['Every finding', 'Critical findings only, with major and minor reported at the end'],
          chosen: 'Critical findings only, with major and minor reported at the end',
          why: 'Looping on every nit makes the agent churn and drift from the ticket. Critical issues block, and the rest are judgement calls a person should make.',
          tradeoff: 'Some fixable issues reach the human reviewer rather than being fixed automatically.',
        },
      ],
      outcomes: [
        { value: '9', label: 'Battery and solar brands whose integration code I built or reviewed' },
        { value: '4', label: 'Brands I shipped integration code for' },
        hardwareTests,
        { value: '0', label: 'Ticket or device writes without a person approving them' },
      ],
      lessons:
        'Integration work is mostly about finding out what is true. The code is easy once you know what the device really does, so the most useful thing I can give a team is a clear map of what fits the standard, what doesn’t, and what to do about it.',
      stack: ['TypeScript', 'Node.js', 'Zod', 'OAuth 2.0', 'Jest', 'Python', 'pnpm', 'Claude Code'],
    },
    {
      id: 'conductor-v2',
      title: 'Conductor V2: automation that removes manual work',
      client: 'OneTwo (ANZ)',
      role: 'Senior Software Engineer · feature lead',
      period: 'Sep 2023 – Sep 2026',
      hook: 'A new workflow system that sorts and routes incoming work automatically. Operators spent 40% less time on it than on the old system.',
      problem:
        'Operational work depended on manual triage and repetitive workflow steps that spanned the front end, Node.js services and backend systems.',
      constraints: [
        'Workflows span a React front end, Node.js services, a DSL and backend services.',
        'Changes affect live operational work, so regressions are expensive.',
        'Several teams contribute, so decisions need to be explicit and shared.',
      ],
      approach: [
        'Led feature implementation and the triage automation for the V2 launch.',
        'Designed workflow automation across the front end and back end, with each workflow described in a domain-specific language (DSL) rather than hard-coded.',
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
        { value: '−40%', label: 'Operator time compared with the old system' },
        { value: 'V2', label: 'Launched to production' },
        { value: 'RFCs', label: 'Used for major technical decisions' },
      ],
      lessons:
        'The biggest gains came from removing work rather than speeding it up, and writing decisions down kept the team aligned while doing it.',
      stack: [
        'React',
        'TypeScript',
        'Node.js',
        'Python',
        'PostgreSQL',
        'DSL',
        'Playwright',
        'Cucumber',
        'GitLab CI/CD',
        'Kubernetes',
        'AWS',
      ],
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
      stack: [
        'React',
        'Next.js',
        'TypeScript',
        'Express',
        'LiquidJS',
        'Stripe',
        'Braze SDK',
        'Google Optimize',
        'Google Analytics',
      ],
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
        'At Amber, every battery brand plugs in through the same shared interfaces, so adding a new brand means mapping its API onto them rather than redesigning the platform.',
    },
    {
      title: 'Test each behaviour once, where it is owned',
      statement: 'A behaviour gets one test at the code that owns it, not a copy in every caller.',
      inPractice:
        'In the Amber integrations, logic shared by two device sign-up paths is tested once where it lives, instead of being copied into the tests for both paths.',
    },
    {
      title: 'Make the invisible observable',
      statement: 'If you cannot see what a system did, you cannot claim it worked.',
      inPractice:
        'After testing a command on a real battery, the test runner reads every setting back once it has reset them, because one brand’s reset can silently skip a value.',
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
        'The developer, tester and reviewer agents loop automatically, while every ticket change and every live battery command waits for a person to approve it.',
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

  game: {
    everest: {
      vendors: ['Vendor A', 'Vendor B', 'Vendor C', 'Vendor D', 'Vendor E'],
      hazards: {
        units: 'Unit mismatch',
        signs: 'Sign flip',
        rateLimits: 'Rate limit',
        auth: 'Auth expiry',
        commands: 'Command drift',
      },
      highlight: agentSetup,
      outcome: hardwareTests,
    },
  },
};
