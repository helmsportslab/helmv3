import type { ReactNode } from 'react';

/**
 * Words in waiting: a bar the size of the words that will land there, set in the loaded line's own type, so a line is
 * as tall loading as loaded at any width and any text size. The sample words are never read out.
 */
export function Words({ children }: { children: ReactNode }) {
  return (
    <span className="ch-skel ch-qf-words" aria-hidden="true">
      {children}
    </span>
  );
}

/** A button in waiting, at the button's own height, as wide as its words. */
export function ButtonWords({ children, small = false }: { children: ReactNode; small?: boolean }) {
  return (
    <span className={'ch-skel ch-qf-words ch-qf-words--btn' + (small ? ' is-sm' : '')} aria-hidden="true">
      {children}
    </span>
  );
}

/** A card's head in waiting: its title is known, the line under it is not. */
export function PanelHead({ title, line }: { title: ReactNode; line?: string }) {
  return (
    <div className="ch-qf-panel__head">
      <div>
        <h2 aria-hidden={typeof title === 'string' ? undefined : true}>{title}</h2>
        {line && (
          <p className="ch-num">
            <Words>{line}</Words>
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * A page's title in waiting: the shared large title's block (ui/LargeTitle.tsx), so the phone's bar stays as it will be
 * once the page lands. `large` is false for one qualifier: its name is not a large title, so the phone's bar keeps
 * "Qualifier" all the way through.
 */
export function TitleWords({ children, large = true }: { children: ReactNode; large?: boolean }) {
  return (
    <div className={large ? 'ch-large-title ch-qf-skel-title' : 'ch-qf-skel-title'} aria-hidden="true" data-ch-large-title={large ? '' : undefined} data-qf-title="">
      {children}
    </div>
  );
}
