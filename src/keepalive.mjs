/**
 * Host keep-alive whitelist helpers (pure).
 * SongLoft unloads idle JS plugins after ~10 minutes and clears onPlayEvent
 * subscriptions; play events do not wake unloaded plugins.
 */
export const ENTRY_PATH = 'daily-recommendation';

/** Ensure entryPath is in the whitelist (deduped, order preserved). */
export function withKeepAliveEntry(current, entryPath = ENTRY_PATH) {
  const list = Array.isArray(current?.plugins)
    ? current.plugins.filter((p) => typeof p === 'string' && p.length > 0)
    : [];
  if (list.includes(entryPath)) {
    return { plugins: list, changed: false };
  }
  return { plugins: [...list, entryPath], changed: true };
}
