/**
 * Host keep-alive whitelist registration.
 *
 * SongLoft unloads idle JS plugins after ~10 minutes and clears onPlayEvent
 * subscriptions. Play events do not wake unloaded plugins, so background
 * private-FM continuation needs `daily-recommendation` on
 * `/api/v1/settings/plugin-keep-alive` (same mechanism as lastfm / podcast / miot).
 */
import { ENTRY_PATH, withKeepAliveEntry } from './keepalive.mjs';

export { ENTRY_PATH, withKeepAliveEntry };

export type KeepAliveSetting = { plugins?: string[] };

export type EnsureKeepAliveResult =
  | { ok: true; already: boolean; plugins: string[] }
  | { ok: false; reason: string; status?: number };

/**
 * Best-effort: read + optionally PUT host keep-alive whitelist via plugin JWT.
 * Failures are non-fatal (caller logs); admin may have set the list manually.
 */
export async function ensureHostKeepAlive(
  entryPath: string = ENTRY_PATH
): Promise<EnsureKeepAliveResult> {
  try {
    const token = await songloft.plugin.getToken();
    const host = (await songloft.plugin.getHostUrl()).replace(/\/$/, '');
    const url = `${host}/api/v1/settings/plugin-keep-alive`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };

    const getResp = await fetch(url, { method: 'GET', headers });
    if (!getResp.ok) {
      return {
        ok: false,
        reason: `GET keep-alive HTTP ${getResp.status}`,
        status: getResp.status,
      };
    }
    let body: KeepAliveSetting = {};
    try {
      body = (await getResp.json()) as KeepAliveSetting;
    } catch {
      body = {};
    }

    const { plugins, changed } = withKeepAliveEntry(body, entryPath);
    if (!changed) {
      return { ok: true, already: true, plugins };
    }

    const putResp = await fetch(url, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ plugins }),
    });
    if (!putResp.ok) {
      return {
        ok: false,
        reason: `PUT keep-alive HTTP ${putResp.status}`,
        status: putResp.status,
      };
    }
    return { ok: true, already: false, plugins };
  } catch (e) {
    return { ok: false, reason: String(e) };
  }
}
