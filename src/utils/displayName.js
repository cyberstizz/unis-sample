/**
 * The name people see for an account: the artist name (spaces allowed,
 * "Midnight Avenue") when one is set, otherwise the username. The username
 * stays the @handle for logins, links and codes.
 */
export function nameOf(user, fallback = '') {
  if (!user || typeof user !== 'object') return fallback;
  const shown = typeof user.displayName === 'string' ? user.displayName.trim() : '';
  return shown || user.username || fallback;
}

/** The @handle line under an artist name, or '' when they'd read the same. */
export function handleUnder(user) {
  if (!user?.username) return '';
  const shown = nameOf(user);
  return shown && shown !== user.username ? `@${user.username}` : '';
}

/** Artist name rules, matching the server: 2 to 40 characters. */
export const ARTIST_NAME_MAX = 40;
const ALLOWED = /^[\p{L}\p{M}\p{N} .'’&\-_$!]+$/u;

/** '' when fine (or blank, which means "use the username"), else the problem. */
export function artistNameProblem(raw) {
  const name = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!name) return '';
  if (name.length < 2 || name.length > ARTIST_NAME_MAX) return 'Your artist name needs 2 to 40 characters.';
  if (!ALLOWED.test(name) || !/[\p{L}\p{N}]/u.test(name)) return "Artist names can use letters, numbers, spaces and . ' & - _ $ !";
  return '';
}
