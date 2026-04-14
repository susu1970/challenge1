export const nowIso = (): string => new Date().toISOString();

export const minutesFromNowIso = (minutes: number): string => {
  const dt = new Date(Date.now() + minutes * 60 * 1000);
  return dt.toISOString();
};

export const isExpired = (iso: string): boolean => Date.parse(iso) <= Date.now();
