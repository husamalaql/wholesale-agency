import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/shared/passwords.js';
import { createDeviceToken, hashDeviceToken } from '../src/shared/device-tokens.js';

test('كلمة المرور المجزأة تتحقق من القيمة الصحيحة فقط', async () => {
  const stored = await hashPassword('Correct horse battery staple 2026!');
  assert.equal(await verifyPassword('Correct horse battery staple 2026!', stored), true);
  assert.equal(await verifyPassword('incorrect password', stored), false);
});

test('رمز الجهاز عشوائي ويُخزن على شكل بصمة SHA-256', () => {
  const first = createDeviceToken();
  const second = createDeviceToken();
  assert.notEqual(first, second);
  assert.equal(hashDeviceToken(first).length, 64);
  assert.notEqual(hashDeviceToken(first), first);
});
