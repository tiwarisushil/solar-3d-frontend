import assert from 'node:assert/strict';
import test from 'node:test';

import { netAfterSubsidy, subsidyOf } from '../src/lib/subsidy.js';

test('a central-only subsidy is included in proposal totals', () => {
  assert.deepEqual(subsidyOf({ enabled: true, central: 78000, state: 0 }), {
    on: true,
    central: 78000,
    state: 0,
    total: 78000,
  });
  assert.equal(netAfterSubsidy(200000, { enabled: true, central: 78000, state: 0 }), 122000);
});

test('a state-only subsidy is included in proposal totals', () => {
  assert.deepEqual(subsidyOf({ enabled: true, central: 0, state: 15000 }), {
    on: true,
    central: 0,
    state: 15000,
    total: 15000,
  });
  assert.equal(netAfterSubsidy(200000, { enabled: true, central: 0, state: 15000 }), 185000);
});

test('a saved subsidy amount remains printable when the enabled flag is absent', () => {
  assert.equal(subsidyOf({ central: 78000 }).on, true);
  assert.equal(subsidyOf({ state: 15000 }).on, true);
  assert.equal(subsidyOf({ enabled: false, central: 0, state: 0 }).on, false);
});
