/** What a visitor typed, on one line. A line break in a name could pass for a second line of our own email. */
export function oneLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
}

/** The same words with nothing in them a mail app turns into a link: anybody can type one, and the email comes from us. */
export function withoutLinks(value: string): string {
  return value.replace(/:\/\//g, ': //').replace(/\.(?=[\p{L}\p{N}])/gu, '. ');
}
