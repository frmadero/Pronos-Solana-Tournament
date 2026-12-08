import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEMO_ACCESS_COOKIE_NAME,
  buildDemoAccessCookie,
  configuredDemoAccessPassword,
  readDemoAccessCookie,
  verifyDemoAccessCookie,
  verifyDemoAccessPassword,
} from './demo-access-gate.js';

function withEnv(patch, fn) {
  const keys = Object.keys(patch);
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(patch)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const key of keys) {
      if (previous[key] == null) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('the demo gate requires a configured password', () => {
  const env = {};
  assert.equal(configuredDemoAccessPassword(env), null);
  const result = verifyDemoAccessPassword('', env);
  assert.equal(result.ok, false);
  assert.equal(result.status, 500);
});

test('the configured demo password is case-insensitive', () => {
  const env = { POINTS_DEMO_PASSWORD: 'example-for-tests' };
  assert.equal(verifyDemoAccessPassword('EXAMPLE-for-tests', env).ok, true);
  assert.equal(verifyDemoAccessPassword(' example-for-tests ', env).ok, true);
  assert.equal(verifyDemoAccessPassword('wrong-password', env).ok, false);
  assert.equal(verifyDemoAccessPassword('', env).ok, false);
  assert.equal(verifyDemoAccessPassword(null, env).ok, false);
});

test('removing the demo password disables existing cookies', () => {
  const env = { POINTS_DEMO_PASSWORD: 'example-for-tests', POINTS_DEMO_SECRET: 'test-signing-fixture' };
  const header = buildDemoAccessCookie({ env });
  const value = readDemoAccessCookie({ cookie: header.split(';')[0] });
  assert.equal(verifyDemoAccessCookie(value, { env }), true);
  assert.equal(verifyDemoAccessCookie(value, { env: { POINTS_DEMO_SECRET: env.POINTS_DEMO_SECRET } }), false);
});

test('a freshly built cookie round-trips through the reader and verifier', () => {
  withEnv({ POINTS_DEMO_PASSWORD: 'example-for-tests', POINTS_DEMO_SECRET: 'test-secret' }, () => {
    const header = buildDemoAccessCookie({ headers: {} });
    const value = readDemoAccessCookie({ cookie: header.split(';')[0] });
    assert.equal(verifyDemoAccessCookie(value), true);
  });
});

test('expired and tampered cookies are rejected', () => {
  withEnv({ POINTS_DEMO_PASSWORD: 'example-for-tests', POINTS_DEMO_SECRET: 'test-secret' }, () => {
    const header = buildDemoAccessCookie({ headers: {} });
    const value = readDemoAccessCookie({ cookie: header.split(';')[0] });

    // Same cookie, evaluated 31 days later — past the 30-day TTL.
    const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
    assert.equal(verifyDemoAccessCookie(value, { now: later }), false);

    const [exp] = value.split('.');
    assert.equal(verifyDemoAccessCookie(`${exp}.forged-signature`), false);
    assert.equal(verifyDemoAccessCookie(''), false);
    assert.equal(verifyDemoAccessCookie(null), false);
  });
});

test('the demo cookie is namespaced away from the video and MVP gate cookies', () => {
  assert.equal(DEMO_ACCESS_COOKIE_NAME, 'pronos_demo_access');
  withEnv({ POINTS_DEMO_SECRET: 'test-secret' }, () => {
    // Neither sibling gate's cookie may unlock the presentation demo.
    assert.equal(readDemoAccessCookie({ cookie: 'pronos_video_access=123.abc' }), null);
    assert.equal(readDemoAccessCookie({ cookie: 'pronos_mvp_access=123.abc' }), null);
  });
});
