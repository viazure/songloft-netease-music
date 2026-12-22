import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyRadioPlayEvent,
  parseMiotPlayerStatus,
  shouldContinueRadio,
} from '../src/radio-continue.mjs';

const session = {
  playlistId: 2988,
  songIds: [11, 22, 33],
  account_id: 'acc',
  device_id: 'dev',
};

test('parseMiotPlayerStatus reads nested playlist and current song', () => {
  const status = parseMiotPlayerStatus({
    success: true,
    data: {
      state: 'stopped',
      playlist_id: 2988,
      is_playing: false,
      current_song: { id: 33, title: '尾曲' },
    },
  });
  assert.equal(status.playlistId, 2988);
  assert.equal(status.state, 'stopped');
  assert.equal(status.isPlaying, false);
  assert.equal(status.currentSongId, 33);
});

test('classifyRadioPlayEvent only checks miot finish on the last batch song', () => {
  assert.equal(
    classifyRadioPlayEvent({ type: 'finish', source: 'miot', song: { id: 33 } }, session),
    'check-continue',
  );
  assert.equal(
    classifyRadioPlayEvent({ type: 'finish', source: 'miot', song: { id: 22 } }, session),
    'ignore',
  );
  assert.equal(
    classifyRadioPlayEvent({ type: 'finish', source: 'songloft-player', song: { id: 33 } }, session),
    'ignore',
  );
  assert.equal(
    classifyRadioPlayEvent({ type: 'skip', source: 'miot', song: { id: 33 } }, session),
    'clear',
  );
  assert.equal(
    classifyRadioPlayEvent({ type: 'skip', source: 'miot', song: { id: 22 } }, session),
    'ignore',
  );
  assert.equal(
    classifyRadioPlayEvent({ type: 'play', source: 'miot', song: { id: 99 } }, session),
    'clear',
  );
  assert.equal(
    classifyRadioPlayEvent({ type: 'play', source: 'miot', song: { id: 22 } }, session),
    'ignore',
  );
});

test('shouldContinueRadio requires matching stopped roaming queue on last finish', () => {
  const event = { type: 'finish', source: 'miot', song: { id: 33 } };
  assert.equal(shouldContinueRadio({
    event,
    session,
    status: { playlistId: 2988, state: 'stopped', isPlaying: false, currentSongId: 33 },
  }), true);
  assert.equal(shouldContinueRadio({
    event,
    session,
    status: { playlistId: 2988, state: 'idle', isPlaying: false },
  }), true);
  assert.equal(shouldContinueRadio({
    event,
    session,
    status: { playlistId: 2988, state: 'playing', isPlaying: true, currentSongId: 33 },
  }), false);
  assert.equal(shouldContinueRadio({
    event,
    session,
    status: { playlistId: 1001, state: 'stopped', isPlaying: false, currentSongId: 33 },
  }), false);
  assert.equal(shouldContinueRadio({
    event,
    session,
    status: { playlistId: 2988, state: 'stopped', isPlaying: false, currentSongId: 22 },
  }), false);
  assert.equal(shouldContinueRadio({
    event,
    session: null,
    status: { playlistId: 2988, state: 'stopped', isPlaying: false, currentSongId: 33 },
  }), false);
  assert.equal(shouldContinueRadio({
    event: { type: 'skip', source: 'miot', song: { id: 33 } },
    session,
    status: { playlistId: 2988, state: 'stopped', isPlaying: false, currentSongId: 33 },
  }), false);
});

test('shouldContinueRadio does not rely on song.type', () => {
  const event = { type: 'finish', source: 'miot', song: { id: 33, title: 'x', artist: 'y' } };
  assert.equal(shouldContinueRadio({
    event,
    session,
    status: { playlistId: 2988, state: 'stopped', currentSongId: 33 },
  }), true);
});
