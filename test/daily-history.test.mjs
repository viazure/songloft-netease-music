import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DAILY_HISTORY_DAYS, dailyHistorySongs, listDailyHistoryDays, recordDailySnapshot,
} from '../src/daily-history.mjs';

const song = (id, extra = {}) => ({ id, title: '歌' + id, artist: '歌手', album: '专辑', duration: 200.4, cover: 'https://p.music.126.net/a.jpg', ...extra });
const shift = (day, offset) => new Date(Date.parse(day + 'T00:00:00Z') + offset * 86_400_000).toISOString().slice(0, 10);

test('daily history records a non-empty snapshot with compact fields', () => {
  const { history, changed } = recordDailySnapshot(undefined, '2026-12-20', [
    song(1, { sourceId: undefined, albumId: 9, artists: [{ id: 3, name: '歌手' }], vip: true, url: 'x' }),
    song(1),
  ]);
  assert.equal(changed, true);
  assert.deepEqual(dailyHistorySongs(history, '2026-12-20'), [{
    id: 1, title: '歌1', artist: '歌手', album: '专辑', cover: 'https://p.music.126.net/a.jpg',
    duration: 200, albumId: 9, artists: [{ id: 3, name: '歌手' }],
  }]);
});

test('daily history uses the NetEase id from management rows and skips empty lists', () => {
  const fromManage = recordDailySnapshot(undefined, '2026-12-20', [{ id: 555, sourceId: 42, title: 'A' }]);
  assert.equal(dailyHistorySongs(fromManage.history, '2026-12-20')[0].id, 42);
  const empty = recordDailySnapshot(fromManage.history, '2026-12-20', []);
  assert.equal(empty.changed, false);
  assert.equal(dailyHistorySongs(empty.history, '2026-12-20')[0].id, 42);
});

test('daily history replaces the snapshot when the same day is fetched again', () => {
  const first = recordDailySnapshot(undefined, '2026-12-20', [song(1), song(2)]);
  const second = recordDailySnapshot(first.history, '2026-12-20', [song(3)]);
  assert.equal(second.changed, true);
  assert.deepEqual(dailyHistorySongs(second.history, '2026-12-20').map(item => item.id), [3]);
  assert.deepEqual(listDailyHistoryDays(second.history), [{ day: '2026-12-20', count: 1 }]);
  const same = recordDailySnapshot(second.history, '2026-12-20', [song(3)]);
  assert.equal(same.changed, false);
});

test('daily history keeps the latest 30 days and drops older snapshots', () => {
  assert.equal(DAILY_HISTORY_DAYS, 30);
  let history;
  const today = '2026-12-20';
  for (let offset = 34; offset >= 0; offset--) {
    history = recordDailySnapshot(history, shift(today, -offset), [song(100 + offset)], today).history;
  }
  const days = listDailyHistoryDays(history).map(entry => entry.day);
  assert.equal(days.length, 30);
  assert.equal(days[0], today);
  assert.equal(days.at(-1), shift(today, -29));
  assert.equal(dailyHistorySongs(history, shift(today, -30)), undefined);
});

test('daily history listing ignores malformed stored data', () => {
  assert.deepEqual(listDailyHistoryDays('broken'), []);
  assert.deepEqual(listDailyHistoryDays({ days: { bad: { songs: [song(1)] }, '2026-12-19': { songs: [] } } }), []);
});
