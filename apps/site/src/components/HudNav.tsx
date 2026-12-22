import { useEffect, useState } from 'react';
import { pad2 } from '@profile/shared/dom';

type Props = { sections: { id: string; nav: string }[] };

/** The header's section links. The one for the section in the middle of the screen gets aria-current. */
export default function HudNav({ sections }: Props) {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setCurrent(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' },
    );
    // The hero is observed too, so scrolling back to the top clears the indicator.
    for (const id of ['top', ...sections.map((s) => s.id)]) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [sections]);

  return (
    <nav className="max-w-full min-w-0 justify-self-center max-xs:justify-self-stretch" aria-label="Sections">
      <ol className="flex [scrollbar-width:none] items-center gap-[clamp(0.25rem,1.4vw,1.75rem)] overflow-x-auto overscroll-x-contain max-2xl:gap-[clamp(0.25rem,1vw,1rem)] max-xs:gap-0 [&::-webkit-scrollbar]:hidden">
        {sections.map(({ id, nav }, i) => (
          <li key={id} className="flex-none max-xs:flex-1">
            <a
              className="hud-link group relative inline-flex items-baseline gap-[0.6em] px-[0.35rem] py-3 whitespace-nowrap text-ink-dim no-underline hover:text-ink aria-[current]:text-ink max-sm:min-w-9 max-sm:justify-center max-sm:gap-0 max-sm:px-[0.45rem] max-sm:text-[0px] max-sm:tracking-normal max-xs:flex max-xs:min-w-0 max-xs:px-0"
              href={`#${id}`}
              data-nav={id}
              aria-current={current === id ? 'true' : undefined}
            >
              <span className="text-ink-faint tabular-nums group-aria-[current]:text-volt max-sm:text-step--2 max-sm:tracking-mono sm:max-md:hidden">
                {pad2(i + 1)}
              </span>
              {nav}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
