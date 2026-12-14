export const SYNC_SELECTION_KEY = 'netease-playlist-sync-selection-v1';

export function normalizeSelectedIds(raw) {
  const values = Array.isArray(raw) ? raw : Array.isArray(raw?.selectedIds) ? raw.selectedIds : [];
  const ids = [];
  const seen = new Set();
  for (const value of values) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function filterPlaylistsForSync(playlists, selectedIds) {
  const allowed = new Set(normalizeSelectedIds(selectedIds));
  if (!allowed.size) return [];
  return (playlists || []).filter(list => allowed.has(Number(list?.id)));
}

export function ownPlaylistDescription(id) {
  return '网易云音乐歌单 ID ' + id;
}

export function ownPlaylistName(cloudName) {
  return '网易云 · ' + cloudName;
}
