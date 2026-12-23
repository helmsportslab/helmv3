'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getGmailSendStatus } from '@/app/golf/actions/crm-gmail-send';
import { getCrmSettings } from '@/app/golf/actions/crm-settings';
import { listTemplates, type CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import type { WaitingItem } from '@/lib/crm/activity-model';
import { NO_SETTINGS, type CrmSettings } from '@/lib/crm/settings';
import type { Coach } from '../../crm-config';
import { useLoad, type Loaded } from '../results/use-load';

/** Who to write to: a coach, or the person behind something waiting for an answer. */
export interface WriteRequest {
  coachId?: string | null;
  waiting?: WaitingItem;
  /** What it opens with, as a choice in what-to-write.ts. Left out for the one that fits them. */
  start?: string;
}

/**
 * What every screen that writes an email needs. The page loads each part once, so a template or an address changed in
 * one tab is the one the next email uses.
 */
export interface EmailKit {
  coaches: readonly Coach[];
  /** The ones in use. */
  templates: Loaded<CrmEmailTemplate[]>;
  /** The ones put away, which only Templates shows. */
  putAway?: readonly CrmEmailTemplate[];
  details: Loaded<CrmSettings>;
  /** Empty until they load. */
  settings: CrmSettings;
  /** `configured` when the CRM can send from Gmail itself. Otherwise it opens Gmail with the email written. */
  gmail: Loaded<Awaited<ReturnType<typeof getGmailSendStatus>>>;
  /** The template first emails start from, by id. Null for the ready-written one. */
  first: string | null;
  setFirst: (id: string | null) => void;
  /** Opens the writing window. Several people are written to one after another. */
  write: (requests: WriteRequest | WriteRequest[]) => void;
  /** Asks which coaches, then opens the mass email window on this choice. */
  writeMany?: (start?: string) => void;
  /** Opens Templates on this one, or Settings for your own details when there is none. */
  fix: (templateId: string | null) => void;
}

const nothing = () => {};
const IDLE = { data: undefined, error: null, loading: false, reload: nothing };

export const EmailKitContext = createContext<EmailKit>({
  coaches: [], templates: IDLE, details: IDLE, settings: NO_SETTINGS, gmail: IDLE, first: null, setFirst: nothing, write: nothing, fix: nothing,
});
export const useEmailKit = () => useContext(EmailKitContext);

/** Remembered on this device. It used to hold the whole template, so an old value still opens. */
const FIRST_KEY = 'crm_manual_gmail_template';

export function useEmailKitState(coaches: readonly Coach[], write: EmailKit['write'], fix: EmailKit['fix'], writeMany?: EmailKit['writeMany']): EmailKit {
  const every = useLoad(listTemplates);
  const [templates, putAway] = useMemo(
    () => [{ ...every, data: every.data?.filter((t) => !t.archived_at) }, (every.data ?? []).filter((t) => t.archived_at)] as const,
    [every],
  );
  const details = useLoad(getCrmSettings);
  const gmail = useLoad(getGmailSendStatus);
  const [first, setFirst] = useState<string | null>(null);
  // Read after mount: the server has no storage, and the two renders have to match.
  useEffect(() => {
    try {
      setFirst((JSON.parse(window.localStorage.getItem(FIRST_KEY) ?? 'null') as { id?: string } | null)?.id ?? null);
    } catch {
      // Unreadable or blocked storage: start with the ready-written one.
    }
  }, []);
  return useMemo(
    () => ({
      coaches,
      templates,
      putAway,
      details,
      settings: details.data ?? NO_SETTINGS,
      gmail,
      first: templates.data?.some((t) => t.id === first) ? first : null,
      setFirst: (id) => {
        setFirst(id);
        try {
          window.localStorage.setItem(FIRST_KEY, JSON.stringify(id && { id }));
        } catch {
          // It works for this visit, and isn't remembered.
        }
      },
      write,
      writeMany,
      fix,
    }),
    [coaches, templates, putAway, details, gmail, first, write, writeMany, fix],
  );
}
