import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('daily word rolls over at Jakarta midnight regardless of browser timezone', () => {
  const source = readFileSync('word-of-the-day.js', 'utf8');
  assert.ok(source.endsWith('})();'), 'expected word-of-the-day closure');
  const instrumented = source.slice(0, -5) + 'globalThis.__dailyTest = {dayNumber, keyFor};})();';
  const storage = {getItem: () => null, setItem: () => {}};
  const context = {localStorage: storage, window: {addEventListener: () => {}}, document: {readyState: 'loading', addEventListener: () => {}}, console};
  vm.runInNewContext(instrumented, context);
  const {dayNumber, keyFor} = context.__dailyTest;
  assert.equal(keyFor(dayNumber(Date.parse('2026-12-06T16:59:59Z'))), '2026-12-06');
  assert.equal(keyFor(dayNumber(Date.parse('2026-12-06T17:00:00Z'))), '2026-12-07');
  assert.equal(keyFor(dayNumber(Date.parse('2026-12-07T16:59:59Z'))), '2026-12-07');
  assert.equal(keyFor(dayNumber(Date.parse('2026-12-07T17:00:00Z'))), '2026-12-08');
});
