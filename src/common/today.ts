const EL_SALVADOR = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/El_Salvador',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar day (`YYYY-MM-DD`) in El Salvador, where the app is used. */
export const today = (now = new Date()): string => EL_SALVADOR.format(now);
