/** The live demo's door, and what a template carries. Anyone can use it: it asks for a name, an email and a school, and no password. */
export const DEMO_LINK = 'https://helmsportslabs.com/demo';

/** Our demo's address, however it was pasted: with or without https, www, or anything after it. */
export const isDemoLink = (text: string): boolean => /^(?:https?:\/\/)?(?:www\.)?helmsportslabs\.com\/(?:golf\/)?demo(?:[/?#]|$)/i.test(text.trim());

/** The same in a template, with what older ones have after it: `?ref={email}`. */
const TO_DEMO = /https?:\/\/(?:www\.)?helmsportslabs\.com\/(?:golf\/)?demo(?![\w/-])(\?(?:[\w=&;{}|%@+-]|\.(?=\w))*)?/gi;

/**
 * Any demo link in a template becomes this coach's own, so we know who opened it and the door greets them by name. It
 * names them by id, as the booking link does. An email that goes to many people at once names nobody.
 */
export const withOurDemoLink = (body: string, coachId: string): string =>
  body.replace(TO_DEMO, (_link, query: string | undefined) => {
    const more = [coachId && `c=${coachId}`, query?.includes('destination=coachhelm') && 'destination=coachhelm'].filter(Boolean).join('&');
    return more ? `${DEMO_LINK}?${more}` : DEMO_LINK;
  });
