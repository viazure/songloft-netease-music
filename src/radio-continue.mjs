/**
 * Pure helpers for private-FM (私人漫游) speaker auto-continue.
 *
 * Identification does NOT use event.song.type: the SDK PlayEventSong only
 * declares id/title/artist. Roaming tracks are recognized via the RADIO_QUEUE
 * speaker session this plugin records when it starts a batch.
 */

/**
 * @typedef {{
 *   playlistId: number,
 *   songIds: number[],
 *   account_id: string,
 *   device_id: string,
 * }} RadioSpeakerSession
 */

/**
 * @typedef {{
 *   playlistId: number,
 *   state: string,
 *   currentSongId?: number | null,
 *   isPlaying?: boolean,
 * }} MiotPlayerStatus
 */

/**
 * @param {unknown} body
 * @returns {MiotPlayerStatus | null}
 */
export function parseMiotPlayerStatus(body) {
  const root = body && typeof body === 'object' ? /** @type {Record<string, unknown>} */ (body) : {};
  const nested =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? /** @type {Record<string, unknown>} */ (root.data)
      : root;
  const playlistId = Number(nested.playlist_id ?? nested.playlistId ?? 0);
  const state = String(nested.state || '').trim().toLowerCase();
  const currentRaw = nested.current_song ?? nested.currentSong;
  const current =
    currentRaw && typeof currentRaw === 'object' && !Array.isArray(currentRaw)
      ? /** @type {Record<string, unknown>} */ (currentRaw)
      : {};
  const currentId = Number(current.id);
  const isPlayingRaw = nested.is_playing ?? nested.isPlaying;
  /** @type {MiotPlayerStatus} */
  const out = {
    playlistId: Number.isFinite(playlistId) && playlistId > 0 ? Math.round(playlistId) : 0,
    state,
  };
  if (Number.isFinite(currentId) && currentId > 0) out.currentSongId = Math.round(currentId);
  if (typeof isPlayingRaw === 'boolean') out.isPlaying = isPlayingRaw;
  else if (state) out.isPlaying = state === 'playing';
  return out;
}

/**
 * Decide whether a play-event should clear the roaming speaker session
 * without continuing (user skipped the last track, or switched away).
 *
 * @param {{
 *   type?: string,
 *   source?: string,
 *   song?: { id?: number },
 * }} event
 * @param {RadioSpeakerSession | null | undefined} session
 * @returns {'ignore' | 'clear' | 'check-continue'}
 */
export function classifyRadioPlayEvent(event, session) {
  if (!session || !Array.isArray(session.songIds) || !session.songIds.length) return 'ignore';
  if (!session.playlistId || session.playlistId <= 0) return 'ignore';
  const source = typeof event?.source === 'string' ? event.source : '';
  if (source !== 'miot') return 'ignore';
  const songId = Number(event?.song?.id);
  if (!Number.isSafeInteger(songId) || songId <= 0) return 'ignore';
  const type = event?.type;
  const lastId = session.songIds[session.songIds.length - 1];
  const inBatch = session.songIds.includes(songId);

  if (type === 'play') {
    // Another playlist / song started on the speaker.
    return inBatch ? 'ignore' : 'clear';
  }
  if (type === 'skip') {
    // User skipped. Never auto-continue; if it was the last track the batch is over.
    return songId === lastId ? 'clear' : 'ignore';
  }
  if (type === 'finish') {
    return songId === lastId ? 'check-continue' : 'ignore';
  }
  return 'ignore';
}

/**
 * Confirm the speaker is still on our roaming queue, finished the last track,
 * and is no longer actively playing before fetching the next FM batch.
 *
 * @param {{
 *   event: { type?: string, source?: string, song?: { id?: number } },
 *   session: RadioSpeakerSession | null | undefined,
 *   status: MiotPlayerStatus | null | undefined,
 * }} input
 */
export function shouldContinueRadio({ event, session, status }) {
  if (classifyRadioPlayEvent(event, session) !== 'check-continue') return false;
  if (!status || !session) return false;
  if (status.playlistId !== session.playlistId) return false;
  const lastId = session.songIds[session.songIds.length - 1];
  const eventSongId = Number(event?.song?.id);
  if (eventSongId !== lastId) return false;
  // If status still names a current song, it must be the last batch track.
  if (status.currentSongId != null && status.currentSongId !== lastId) return false;
  const playing = status.isPlaying === true || status.state === 'playing';
  if (playing) return false;
  return true;
}
