import test from 'node:test';
import assert from 'node:assert/strict';

import {
  VIDEO_ACCESS_COOKIE_NAME,
  buildVideoAccessCookie,
  configuredVideoAccessPassword,
  readVideoAccessCookie,
  verifyVideoAccessCookie,
  verifyVideoAccessPassword,
} from './video-access-gate.js';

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

test('the video gate requires a configured password', () => {
  const env = {};
  assert.equal(configuredVideoAccessPassword(env), null);
  const result = verifyVideoAccessPassword('', env);
  assert.equal(result.ok, false);
  assert.equal(result.status, 500);
});

test('the configured video password is case-insensitive', () => {
  const env = { VIDEO_ACCESS_PASSWORD: 'example-for-tests' };
  assert.equal(verifyVideoAccessPassword('EXAMPLE-for-tests', env).ok, true);
  assert.equal(verifyVideoAccessPassword(' example-for-tests ', env).ok, true);
  assert.equal(verifyVideoAccessPassword('wrong-password', env).ok, false);
  assert.equal(verifyVideoAccessPassword('', env).ok, false);
  assert.equal(verifyVideoAccessPassword(null, env).ok, false);
});

test('removing the video password disables existing cookies', () => {
  const env = { VIDEO_ACCESS_PASSWORD: 'example-for-tests', VIDEO_ACCESS_SECRET: 'test-signing-fixture' };
  const header = buildVideoAccessCookie({ env });
  const value = readVideoAccessCookie({ cookie: header.split(';')[0] });
  assert.equal(verifyVideoAccessCookie(value, { env }), true);
  assert.equal(verifyVideoAccessCookie(value, { env: { VIDEO_ACCESS_SECRET: env.VIDEO_ACCESS_SECRET } }), false);
});

test('a freshly built cookie round-trips through the reader and verifier', () => {
  withEnv({ VIDEO_ACCESS_PASSWORD: 'example-for-tests', VIDEO_ACCESS_SECRET: 'test-secret' }, () => {
    const header = buildVideoAccessCookie({ headers: {} });
    const value = readVideoAccessCookie({ cookie: header.split(';')[0] });
    assert.equal(verifyVideoAccessCookie(value), true);
  });
});

test('expired and tampered cookies are rejected', () => {
  withEnv({ VIDEO_ACCESS_PASSWORD: 'example-for-tests', VIDEO_ACCESS_SECRET: 'test-secret' }, () => {
    const header = buildVideoAccessCookie({ headers: {} });
    const value = readVideoAccessCookie({ cookie: header.split(';')[0] });

    // Same cookie, evaluated 31 days later — past the 30-day TTL.
    const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
    assert.equal(verifyVideoAccessCookie(value, { now: later }), false);

    const [exp] = value.split('.');
    assert.equal(verifyVideoAccessCookie(`${exp}.forged-signature`), false);
    assert.equal(verifyVideoAccessCookie(''), false);
    assert.equal(verifyVideoAccessCookie(null), false);
  });
});

test('the video cookie is namespaced away from the MVP gate cookie', () => {
  assert.equal(VIDEO_ACCESS_COOKIE_NAME, 'pronos_video_access');
  withEnv({ VIDEO_ACCESS_SECRET: 'test-secret' }, () => {
    // An MVP cookie sitting in the same jar must not unlock the video page.
    assert.equal(readVideoAccessCookie({ cookie: 'pronos_mvp_access=123.abc' }), null);
  });
});
