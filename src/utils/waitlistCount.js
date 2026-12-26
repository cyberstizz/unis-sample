// The waitlist's two numbers and how a count is said out loud.
//
// OPENS_AT: the sign-ups any area needs before it can open. Same everywhere.
// SHOWN_FROM: an area's count is only given from here up; before that it's
// "Under 100". The server follows the same rule and never sends a smaller number
// (PreRegistrationService.OPENS_AT / SHOWN_FROM): change both together.

export const OPENS_AT = 1000;
export const SHOWN_FROM = 100;

export const num = (n) => Number(n || 0).toLocaleString('en-US');

/** True once there's a number to show. */
export const hasCount = (n) => n != null && Number(n) >= SHOWN_FROM;

/** "142", or "Under 100". */
export const countLabel = (n) => (hasCount(n) ? num(n) : `Under ${SHOWN_FROM}`);

/** 0 to 100; 0 while the count is under 100. */
export const percentOf = (n) => (hasCount(n) ? Math.min(100, (Number(n) / OPENS_AT) * 100) : 0);

/** What happens next for an area, in one sentence. */
export const nextLine = (place, n) => {
  if (!hasCount(n)) return `${place} can open at ${num(OPENS_AT)} people.`;
  if (Number(n) >= OPENS_AT) return `${place} hit ${num(OPENS_AT)}. It’s in line to open.`;
  return `${num(OPENS_AT - Number(n))} more people and ${place} can open.`;
};
