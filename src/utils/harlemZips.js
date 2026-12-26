// Harlem's eight ZIP codes and which side of 125th St each is on. East Harlem
// (10029, 10035) counts as Harlem until it has its own area. The server checks
// the same list (backend util/HarlemZips.java): change both together.

const AREA_BY_ZIP = {
  10026: 'downtown-harlem',
  10029: 'downtown-harlem',
  10030: 'uptown-harlem',
  10031: 'uptown-harlem',
  10037: 'uptown-harlem',
  10039: 'uptown-harlem',
  // 125th St runs through these two, so the person says which side.
  10027: 'ask',
  10035: 'ask',
};

/** Digits only, five at most: what the ZIP box holds while typing. */
export const cleanZip = (value) => String(value || '').replace(/\D/g, '').slice(0, 5);

/** 'uptown-harlem' | 'downtown-harlem' | 'ask' | 'outside', or null until there are five digits. */
export const harlemAreaForZip = (zip) => (/^\d{5}$/.test(zip || '') ? AREA_BY_ZIP[zip] || 'outside' : null);
