const ADMIN_ACCESS_CLICKS = 5;
const ADMIN_ACCESS_WINDOW_MS = 3000;

export function advanceAdminAccessSequence(sequence, now) {
  const inWindow = sequence.count > 0
    && now - sequence.firstClickAt <= ADMIN_ACCESS_WINDOW_MS
    && now - sequence.lastClickAt <= ADMIN_ACCESS_WINDOW_MS;

  const next = inWindow
    ? { count: sequence.count + 1, firstClickAt: sequence.firstClickAt, lastClickAt: now }
    : { count: 1, firstClickAt: now, lastClickAt: now };

  if (next.count < ADMIN_ACCESS_CLICKS) return { ...next, triggered: false };
  return { count: 0, firstClickAt: 0, lastClickAt: now, triggered: true };
}
