export const words = (s: string) => s.replace(/_/g, ' ');
export const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
