const modes = new Set(['all', 'selected', 'off']);

export function playlistPreferences(input) {
  if (!input || !modes.has(input.mode) || !Array.isArray(input.ids) ||
      !input.ids.every(id => Number.isSafeInteger(id) && id > 0) ||
      !input.names || typeof input.names !== 'object' || Array.isArray(input.names)) return undefined;
  const names = {};
  for (const [id, raw] of Object.entries(input.names)) {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) || typeof raw !== 'string') return undefined;
    const name = raw.trim();
    if (name.length > 100) return undefined;
    if (name) names[id] = name;
  }
  return { mode: input.mode, ids: [...new Set(input.ids)], names };
}

export function shouldSyncPlaylist(preferences, id) {
  return preferences.mode === 'all' || (preferences.mode === 'selected' && preferences.ids.includes(id));
}
