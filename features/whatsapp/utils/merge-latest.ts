/** Puts the newest page over what is on screen: fresh rows win, and older pages already loaded stay above it. */
export function mergeLatest<T extends { id: string }>(shown: T[], latest: T[]): T[] {
  const fresh = new Set(latest.map((m) => m.id));
  return [...shown.filter((m) => !fresh.has(m.id)), ...latest];
}
