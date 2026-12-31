'use client';

import type { ReactNode } from 'react';
import { useChPhone } from '../../lib/use-phone';
import { LargeTitle, LargeTitleContext } from '../../ui/LargeTitle';
import { PageHeader } from '../../ui/Header';

/**
 * The one head of a CoachHelm view (SYS-5), so Team, Brief and Ask can't drift apart. On a phone: the large title, its scope line, then
 * the view switch. On a desk: the page's own head, as every other desk page draws it (#2860, DESIGN_LANGUAGE.md:25): the 40 px title
 * "CoachHelm" in the forest title ink, the scope as its one meta line, and the view switch, if any, as its action. The page used to
 * open on its content with the title hidden, so the only visible name was the 14 px top-bar label.
 */
export function CoachHelmHead({ title, context, scope, tabs }: { title: ReactNode; context?: ReactNode; scope?: ReactNode; tabs?: ReactNode }) {
  const phone = useChPhone();
  if (!phone) return <PageHeader look="home" tight title="CoachHelm" meta={scope ?? context} toolbar={tabs} className="ch-chd is-desk" />;
  return (
    <header className="ch-chd is-phone ch-head--home">
      <div className="ch-chd__t">
        <LargeTitle>{title}</LargeTitle>
        {context && <LargeTitleContext>{context}</LargeTitleContext>}
      </div>
      {tabs && <div className="ch-chd__sw">{tabs}</div>}
    </header>
  );
}
