import { SectionHead } from '../SectionHead';

/** The section's heading and the note that the walkthrough is an example. */
export default function Intro() {
  return (
    <>
      <SectionHead
        section="build"
        title={
          <>
            Agents write the code. <em>I own</em> the engineering.
          </>
        }
        lede="This is how I deliver with AI at Amber, as a walkthrough of about a minute. I write the spec and set up the agent harness. While the agents build, I review their progress, challenge their decisions and steer the design. Then I verify the result myself, with my own code review, tests and a live check, before anything ships."
      />
      <p className="mb-s text-step--1 text-ink-dim" data-reveal>
        <strong className="font-medium text-ink">Illustrative walkthrough.</strong> The steps are how I work. The
        tickets, code and readings are simplified examples, not recordings. The real work is written up in the{' '}
        <a className="text-flow" href="#case-amber-oem-platform">
          Amber case study
        </a>
        .
      </p>
    </>
  );
}
