// Whether a request comes from a phone (not a tablet or computer), by its
// User-Agent. Only for skipping work a phone never shows: when unsure, false.
export function isPhone(userAgent: string | null): boolean {
  return !!userAgent && /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(userAgent) && !/iPad|Tablet/i.test(userAgent);
}
