import test from 'node:test';
import assert from 'node:assert/strict';
import { alignWords, countWords, isClose, wordErrorRate } from '../lab/score.js';

test('alignWords: right, close, wrong, missed and extra words', () => {
  const steps = alignWords('Buy oat milk, batteries and a birthday card.', 'buy old milk battery and the birthday card please');
  assert.deepEqual(steps.map((s) => s.type), ['right', 'wrong', 'right', 'close', 'right', 'wrong', 'right', 'right', 'extra']);
  assert.equal(steps[1].heard, 'old');
  assert.equal(steps[1].expected, 'oat');
  assert.equal(steps[3].expected, 'batteries');
  assert.deepEqual(countWords(steps), { right: 5, close: 1, wrong: 2, missed: 0, extra: 1 });
});

test('alignWords: words it skipped are marked missed, punctuation ignored', () => {
  const steps = alignWords('I felt calm after the walk.', 'I felt calm, walk');
  assert.deepEqual(steps.map((s) => s.type), ['right', 'right', 'right', 'missed', 'missed', 'right']);
  assert.equal(steps[2].heard, 'calm,');
});

test('alignWords agrees with the word error rate', () => {
  const ref = 'This morning I want to finish the report';
  const heard = 'this morning want to finish a report today';
  const n = countWords(alignWords(ref, heard));
  assert.equal((n.close + n.wrong + n.missed + n.extra) / 8, wordErrorRate(ref, heard));
});

test('isClose: near spellings yes, different words no', () => {
  assert.equal(isClose('batteries', 'battery'), true);
  assert.equal(isClose('report', 'reports'), true);
  assert.equal(isClose('birthday', 'burden'), false);
  assert.equal(isClose('a', 'the'), false);
});
