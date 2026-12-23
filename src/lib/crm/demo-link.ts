/** The live demo's door. Anyone can use it: it asks for a name, an email and a school, and no password. */
export const DEMO_LINK = 'https://helmsportslabs.com/golf/demo';

/** What an email carries. It fills in their address at the door, which is also how a visit finds its coach. */
export const DEMO_IN_EMAIL = `${DEMO_LINK}?ref={email}`;

/** Our demo's address, however it was pasted: with or without https, www, or anything after it. */
export const isDemoLink = (text: string): boolean => /^(?:https?:\/\/)?(?:www\.)?helmsportslabs\.com\/(?:golf\/)?demo(?:[/?#]|$)/i.test(text.trim());

/** The link for an email many people share, which can't name one of them. */
export const withoutTheirAddress = (text: string): string => text.replaceAll(DEMO_IN_EMAIL, DEMO_LINK);
