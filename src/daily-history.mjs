/** Snapshots of the NetEase daily recommendations, kept for a rolling window of days. */
export const DAILY_HISTORY_KEY = 'netease-daily-history-v1';
export const DAILY_HISTORY_DAYS = 30;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function isHistoryDay(day) {
  return typeof day === 'string' && DAY_PATTERN.test(day) && !Number.isNaN(Date.parse(day + 'T00:00:00Z'));
}

const text = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';

/** Keep only the fields needed to show and replay a song; ids are NetEase song ids. */
export function compactHistorySong(song) {
  const id = Number(song?.sourceId ?? song?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return undefined;
  const title = text(song.title);
  if (!title) return undefined;
  const artists = Array.isArray(song.artists)
    ? song.artists.slice(0, 8).flatMap(artist => {
      const artistId = Number(artist?.id);
      const name = text(artist?.name, 100);
      return name ? [{ ...(Number.isSafeInteger(artistId) && artistId > 0 && { id: artistId }), name }] : [];
    })
    : [];
  const albumId = Number(song.albumId);
  const cover = text(song.cover, 500);
  return {
    id, title, artist: text(song.artist), album: text(song.album),
    ...(cover && { cover }),
    duration: Math.max(0, Math.round(Number(song.duration) || 0)),
    ...(Number.isSafeInteger(albumId) && albumId > 0 && { albumId }),
    ...(artists.length && { artists }),
  };
}

function compactSongs(songs) {
  if (!Array.isArray(songs)) return [];
  const seen = new Set();
  return songs.flatMap(song => {
    const compact = compactHistorySong(song);
    if (!compact || seen.has(compact.id)) return [];
    seen.add(compact.id);
    return [compact];
  }).slice(0, 50);
}

/** Stored shape: { days: { 'YYYY-MM-DD': { songs: [...] } } }. */
export function normalizeDailyHistory(value) {
  const days = {};
  const source = value && typeof value === 'object' && value.days && typeof value.days === 'object' ? value.days : {};
  for (const [day, entry] of Object.entries(source)) {
    if (!isHistoryDay(day)) continue;
    const songs = compactSongs(entry?.songs);
    if (songs.length) days[day] = { songs };
  }
  return { days };
}

function shiftDay(day, offset) {
  return new Date(Date.parse(day + 'T00:00:00Z') + offset * DAY_MS).toISOString().slice(0, 10);
}

/** Drop snapshots older than the window ending at `today` (inclusive). */
export function pruneDailyHistory(history, today, keepDays = DAILY_HISTORY_DAYS) {
  const next = normalizeDailyHistory(history);
  if (!isHistoryDay(today)) return next;
  const oldest = shiftDay(today, -(keepDays - 1));
  for (const day of Object.keys(next.days)) {
    if (day < oldest || day > today) delete next.days[day];
  }
  return next;
}

/**
 * Record (or replace) the snapshot for `day`. Empty lists are ignored so a failed
 * or partial fetch never wipes a good snapshot. Returns the new history and
 * whether anything changed.
 */
export function recordDailySnapshot(history, day, songs, today = day, keepDays = DAILY_HISTORY_DAYS) {
  const before = normalizeDailyHistory(history);
  const compact = compactSongs(songs);
  const withSnapshot = isHistoryDay(day) && compact.length
    ? { days: { ...before.days, [day]: { songs: compact } } }
    : before;
  const next = pruneDailyHistory(withSnapshot, today, keepDays);
  return { history: next, changed: JSON.stringify(next) !== JSON.stringify(before) };
}

/** Days with a snapshot, newest first. */
export function listDailyHistoryDays(history) {
  const { days } = normalizeDailyHistory(history);
  return Object.keys(days).sort().reverse().map(day => ({ day, count: days[day].songs.length }));
}

export function dailyHistorySongs(history, day) {
  const { days } = normalizeDailyHistory(history);
  return isHistoryDay(day) ? days[day]?.songs : undefined;
}
