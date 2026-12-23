import { ownWords } from '@/lib/crm/opt-out';

const spaced = (text: string) => text.trim().replace(/\n\s*\n+/g, '\n\n');

/** What someone wrote. The email they answered is folded away under it. */
export function MailText({ text, empty }: { text: string | null; empty: string }) {
  const { own, rest } = ownWords(text);
  return (
    <>
      <p className="whitespace-pre-line crm-text wrap-anywhere">{spaced(own) || empty}</p>
      {rest && (
        <details className="crm-fold mt-2">
          <summary>Show the email they answered</summary>
          <p className="whitespace-pre-line crm-card__note wrap-anywhere">{spaced(rest)}</p>
        </details>
      )}
    </>
  );
}
