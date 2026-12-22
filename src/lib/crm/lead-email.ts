/**
 * An address a visitor typed. Stricter than the standard on purpose: it ends up
 * in `mailto:` links, where `?`, `%`, `,` or `;` could add a hidden recipient.
 */
export const LEAD_EMAIL = /^[^\s@?%,;<>]+@[^\s@?%,;<>]+\.[^\s@?%,;<>]+$/;
