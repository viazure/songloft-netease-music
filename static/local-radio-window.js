/**
 * Local-player sliding window for 私人漫游 (private FM).
 *
 * Runs only inside the plugin page, which is the only place that can read and
 * edit the client player's queue. The queue keeps the current song plus about
 * two upcoming roaming songs:
 *   - while fewer than two songs follow the current one, fresh roaming songs
 *     are appended to the end;
 *   - songs before the current position are removed only after the player has
 *     already moved past them, never the song that is playing;
 *   - a queue that is not this roaming session is left untouched;
 *   - the queue is never replaced with setQueue, which would restart playback.
 *
 * Plain script (no imports) so the plugin page can load it directly; Node tests
 * evaluate it and read globalThis.NeteaseLocalRadioWindow.
 */
(function (root) {
  const AHEAD = 2;

  function toId(value) {
    const n = Number(value && typeof value === 'object' ? (value.id ?? value.songId) : value);
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }

  function idList(values) {
    return (Array.isArray(values) ? values : []).map(toId);
  }

  /** Normalize the host getState() payload (snake_case, camelCase fallback). */
  function readHostQueueState(state) {
    if (!state || typeof state !== 'object') return null;
    const raw = state.queue ?? state.songs ?? state.song_ids ?? state.songIds;
    if (!Array.isArray(raw)) return null;
    const queue = idList(raw);
    const song = state.current_song ?? state.currentSong;
    const currentId = toId(song);
    const indexRaw = state.current_index ?? state.currentIndex;
    let currentIndex = Number.isInteger(Number(indexRaw)) && indexRaw !== null && indexRaw !== '' ? Number(indexRaw) : -1;
    if (currentIndex < 0 || currentIndex >= queue.length || (currentId && queue[currentIndex] !== currentId)) {
      // Index missing or stale: fall back to the current song id, only if it is unambiguous.
      const hits = [];
      queue.forEach((id, i) => { if (currentId && id === currentId) hits.push(i); });
      currentIndex = hits.length === 1 ? hits[0] : -1;
    }
    const mode = state.play_mode ?? state.playMode;
    return {
      queue,
      currentId,
      currentIndex,
      isPlaying: typeof (state.is_playing ?? state.isPlaying) === 'boolean' ? (state.is_playing ?? state.isPlaying) : null,
      playMode: mode == null || mode === '' ? '' : String(mode).toLowerCase(),
    };
  }

  function isShuffle(mode) {
    return /shuffle|random/.test(mode || '');
  }

  /**
   * Decide whether the host queue is this local roaming session.
   * session: { active: boolean, ownedIds: number[] } ownedIds = every song this session put in the queue.
   * upcomingIds: Songloft ids of the roaming songs still waiting on the plugin side.
   */
  function recognizeSession(host, session, upcomingIds) {
    if (!host || host.currentIndex < 0) return { active: false, reason: 'no-current' };
    const owned = new Set(idList(session?.ownedIds));
    const upcoming = new Set(idList(upcomingIds));
    const current = host.queue[host.currentIndex];
    if (session?.active) {
      if (owned.has(current) || upcoming.has(current)) return { active: true, reason: 'owned' };
      return { active: false, reason: 'switched-away' };
    }
    // Not started from this page: adopt only when the playing song itself is a waiting roaming song.
    if (upcoming.has(current)) return { active: true, adopt: true, reason: 'adopted' };
    // Whole-list local start consumes the first roaming song, so it is no longer
    // "upcoming"; it is still roaming when the song right after it is a waiting roaming song.
    const next = host.queue[host.currentIndex + 1];
    if (next && upcoming.has(next)) return { active: true, adopt: true, reason: 'adopted-next' };
    return { active: false, reason: 'not-roaming' };
  }

  /**
   * Plan one sliding step from a host snapshot.
   * Returns { active, adopt, removeIndexes (descending), ahead, need, reason }.
   */
  function planLocalRadioWindow(input) {
    const host = input?.host;
    const session = input?.session || { active: false, ownedIds: [] };
    const ahead = Number.isInteger(input?.ahead) ? input.ahead : AHEAD;
    const seen = recognizeSession(host, session, input?.upcomingIds);
    if (!seen.active) {
      return { active: false, adopt: false, removeIndexes: [], ahead: 0, need: 0, reason: seen.reason };
    }
    const owned = new Set([...idList(session.ownedIds), ...idList(input?.upcomingIds)]);
    const removeIndexes = [];
    if (!isShuffle(host.playMode)) {
      for (let i = host.currentIndex - 1; i >= 0; i--) {
        // Only drop songs this roaming session owns; anything the user queued earlier stays.
        if (owned.has(host.queue[i])) removeIndexes.push(i);
      }
    }
    const following = host.queue.length - 1 - host.currentIndex;
    return {
      active: true,
      adopt: !!seen.adopt,
      removeIndexes,
      ahead: following,
      need: Math.max(0, ahead - following),
      reason: seen.reason,
    };
  }

  root.NeteaseLocalRadioWindow = { AHEAD, readHostQueueState, recognizeSession, planLocalRadioWindow };
})(globalThis);
