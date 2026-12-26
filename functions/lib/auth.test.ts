import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateTokenVersion,
  hashPasscode,
  signAdminToken,
  verifyAdminToken,
  verifyPasscodeHash,
} from './auth.ts';

test('hashPasscode produces salted pbkdf2 hashes and verifies accurately', async () => {
  const hash1 = await hashPasscode('kitchen-2026');
  const hash2 = await hashPasscode('kitchen-2026');

  assert.notEqual(hash1, hash2, 'random salt should produce distinct hashes');
  assert.match(hash1, /^pbkdf2_sha256\$100000\$/);
  assert.equal(await verifyPasscodeHash('kitchen-2026', hash1), true);
  assert.equal(await verifyPasscodeHash('kitchen-2026', hash2), true);
  assert.equal(await verifyPasscodeHash('wrong-pass', hash1), false);
  assert.equal(await verifyPasscodeHash('kitchen-2026', 'malformed'), false);
});

test('verifyAdminToken rejects tokens from previous token version', async () => {
  const secret = 'test-secret-key';
  const v1 = generateTokenVersion();
  const v2 = generateTokenVersion();
  assert.notEqual(v1, v2);

  const token = await signAdminToken(secret, v1);
  assert.equal(await verifyAdminToken(token, secret, v1), true);
  assert.equal(await verifyAdminToken(token, secret, v2), false);
  assert.equal(await verifyAdminToken(token, 'other-secret', v1), false);
});
