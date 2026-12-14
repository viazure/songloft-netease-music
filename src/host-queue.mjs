export const HOST_UNAVAILABLE_MESSAGE = '宿主播放器不可用。请在 Songloft 客户端的插件页内打开后再整单播放；当前标签页仍可使用单曲「本地播放」。';

export function hostPlayerAvailable(bridge) {
  try {
    return !!(bridge?.host?.isAvailable?.() && typeof bridge?.player?.setQueue === 'function');
  } catch {
    return false;
  }
}

export function canPlayPlaylistById(bridge, playlistId) {
  return hostPlayerAvailable(bridge)
    && typeof bridge?.player?.playPlaylistById === 'function'
    && Number.isSafeInteger(Number(playlistId))
    && Number(playlistId) > 0;
}

/** Decide how the plugin page should hand a list to the host player. */
export function chooseHostQueuePlan({ playlistId, songIds }) {
  const ids = (songIds || []).map(Number).filter(id => Number.isSafeInteger(id) && id > 0);
  const listId = Number(playlistId);
  if (Number.isSafeInteger(listId) && listId > 0) {
    return { mode: 'playlist', playlistId: listId, songIds: ids };
  }
  return { mode: 'queue', playlistId: undefined, songIds: ids };
}

export async function playHostQueue(bridge, plan) {
  if (!hostPlayerAvailable(bridge)) {
    const error = new Error('host_unavailable');
    error.code = 'host_unavailable';
    throw error;
  }
  if (plan.mode === 'playlist' && canPlayPlaylistById(bridge, plan.playlistId)) {
    await bridge.player.playPlaylistById(plan.playlistId);
    return { method: 'playPlaylistById', playlistId: plan.playlistId };
  }
  if (!plan.songIds.length) {
    const error = new Error('empty_queue');
    error.code = 'empty_queue';
    throw error;
  }
  const options = { startIndex: 0 };
  if (Number.isSafeInteger(plan.playlistId) && plan.playlistId > 0) {
    options.sourcePlaylistId = plan.playlistId;
  }
  await bridge.player.setQueue(plan.songIds, options);
  return { method: 'setQueue', songIds: plan.songIds, playlistId: plan.playlistId };
}
