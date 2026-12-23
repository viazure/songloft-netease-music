import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = { globalThis: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../static/local-radio-window.js', import.meta.url), 'utf8'), context);
const { readHostQueueState, planLocalRadioWindow } = context.globalThis.NeteaseLocalRadioWindow;

const snap = (queue, currentIndex, extra = {}) => readHostQueueState({
  queue: queue.map(id => ({ id })),
  current_index: currentIndex,
  current_song: { id: queue[currentIndex] },
  is_playing: true,
  play_mode: 'order',
  ...extra,
});

test('reads snake_case host state and falls back to a unique current song id', () => {
  const s = readHostQueueState({ queue: [{ id: 5 }, { id: 6 }], current_song: { id: 6 }, current_index: 1 });
  assert.equal(s.currentIndex, 1);
  const stale = readHostQueueState({ queue: [5, 6, 7], currentSong: { id: 7 }, currentIndex: 0 });
  assert.equal(stale.currentIndex, 2);
  const ambiguous = readHostQueueState({ queue: [5, 6, 5], current_song: { id: 5 } });
  assert.equal(ambiguous.currentIndex, -1);
});

test('tops up to two songs after the current one while it is still playing', () => {
  const plan = planLocalRadioWindow({
    host: snap([10, 11], 0),
    session: { active: true, ownedIds: [10, 11] },
  });
  assert.equal(plan.active, true);
  assert.equal(plan.ahead, 1);
  assert.equal(plan.need, 1);
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([]));
});

test('a single locally played roaming song asks for two following songs', () => {
  // Playing one roaming song locally records the session (rememberLocalRadioSession).
  const plan = planLocalRadioWindow({
    host: snap([10], 0),
    session: { active: true, ownedIds: [10] },
    upcomingIds: [11, 12],
  });
  assert.equal(plan.active, true);
  assert.equal(plan.need, 2);
});

test('a whole-list local roaming start keeps sliding after the first song is consumed', () => {
  const plan = planLocalRadioWindow({
    host: snap([10, 11, 12], 0),
    session: { active: true, ownedIds: [10, 11, 12] },
    upcomingIds: [13, 14],
  });
  assert.equal(plan.active, true);
  assert.equal(plan.need, 0);
  const moved = planLocalRadioWindow({
    host: snap([10, 11, 12], 1),
    session: { active: true, ownedIds: [10, 11, 12] },
    upcomingIds: [13, 14],
  });
  assert.equal(moved.active, true);
  assert.equal(JSON.stringify(moved.removeIndexes), JSON.stringify([0]));
});

test('does not adopt a queue that this page did not start from private roaming', () => {
  // Current song is a waiting roaming song, e.g. the same Songloft id played from 日推.
  const currentHit = planLocalRadioWindow({
    host: snap([11, 50, 51], 0),
    session: { active: false, ownedIds: [] },
    upcomingIds: [11, 12, 13],
  });
  assert.equal(currentHit.active, false);
  assert.equal(currentHit.reason, 'not-roaming');
  assert.equal(currentHit.need, 0);
  assert.equal(JSON.stringify(currentHit.removeIndexes), JSON.stringify([]));

  // Next song is a waiting roaming song.
  const nextHit = planLocalRadioWindow({
    host: snap([50, 12, 51], 0),
    session: { active: false, ownedIds: [] },
    upcomingIds: [11, 12, 13],
  });
  assert.equal(nextHit.active, false);
  assert.equal(nextHit.reason, 'not-roaming');
  assert.equal(nextHit.need, 0);

  // A session that was switched away and cleared stays inactive even on a match.
  const cleared = planLocalRadioWindow({
    host: snap([11, 12], 0),
    session: { active: false, ownedIds: [] },
    upcomingIds: [12, 13],
  });
  assert.equal(cleared.active, false);
});

test('does not append when two songs already follow the current one', () => {
  const plan = planLocalRadioWindow({
    host: snap([10, 11, 12], 0),
    session: { active: true, ownedIds: [10, 11, 12] },
  });
  assert.equal(plan.need, 0);
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([]));
});

test('after moving to the next song, removes only songs before the current position', () => {
  const plan = planLocalRadioWindow({
    host: snap([10, 11, 12, 13], 1),
    session: { active: true, ownedIds: [10, 11, 12, 13] },
  });
  assert.equal(plan.active, true);
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([0]));
  assert.equal(plan.need, 0);
  const later = planLocalRadioWindow({
    host: snap([10, 11, 12, 13, 14], 3),
    session: { active: true, ownedIds: [10, 11, 12, 13, 14] },
  });
  assert.equal(JSON.stringify(later.removeIndexes), JSON.stringify([2, 1, 0]));
  assert.ok(later.removeIndexes.every(i => i < 3), 'never removes the current song');
  assert.equal(later.need, 1);
});

test('never removes the song that is playing, even at the end of the queue', () => {
  const plan = planLocalRadioWindow({
    host: snap([10, 11, 12], 2),
    session: { active: true, ownedIds: [10, 11, 12] },
  });
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([1, 0]));
  assert.ok(!plan.removeIndexes.includes(2));
  assert.equal(plan.need, 2);
});

test('leaves earlier songs that this roaming session does not own', () => {
  const plan = planLocalRadioWindow({
    host: snap([99, 10, 11, 12], 2),
    session: { active: true, ownedIds: [10, 11, 12] },
  });
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([1]));
});

test('does not touch a queue that is not this roaming session', () => {
  const other = planLocalRadioWindow({
    host: snap([50, 51, 52], 1),
    session: { active: true, ownedIds: [10, 11, 12] },
    upcomingIds: [13, 14],
  });
  assert.equal(other.active, false);
  assert.equal(other.reason, 'switched-away');
  assert.equal(JSON.stringify(other.removeIndexes), JSON.stringify([]));
  assert.equal(other.need, 0);

  const foreign = planLocalRadioWindow({
    host: snap([50, 51], 0),
    session: { active: false, ownedIds: [] },
    upcomingIds: [10, 11],
  });
  assert.equal(foreign.active, false);
  assert.equal(foreign.reason, 'not-roaming');
});

test('does not remove by position while shuffle is on', () => {
  const plan = planLocalRadioWindow({
    host: snap([10, 11, 12], 1, { play_mode: 'shuffle' }),
    session: { active: true, ownedIds: [10, 11, 12] },
  });
  assert.equal(plan.active, true);
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([]));
});

test('does nothing when the current position cannot be determined', () => {
  const host = readHostQueueState({ queue: [10, 11, 10], current_song: { id: 10 } });
  const plan = planLocalRadioWindow({ host, session: { active: true, ownedIds: [10, 11] } });
  assert.equal(plan.active, false);
  assert.equal(JSON.stringify(plan.removeIndexes), JSON.stringify([]));
});
