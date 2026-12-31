import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/shared/passwords.js';
import { createDeviceToken, hashDeviceToken } from '../src/shared/device-tokens.js';
import { requireAuthentication, requireUserSession } from '../src/middleware/auth.js';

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

test('جلسة المستخدم مطلوبة قبل السماح بعمليات التهيئة المقيدة', () => {
  const response = { statusCode: 0, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  let continued = false;
  requireUserSession({ session: {} }, response, () => { continued = true; });
  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, 'AUTHENTICATION_REQUIRED');
  assert.equal(continued, false);
});

test('الجلسة غير المعتمدة لا تصل إلى مسارات النظام المحمية', () => {
  const response = { statusCode: 0, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  let continued = false;
  requireAuthentication({ session: { userId: 7, deviceReplacementPending: true } }, response, () => { continued = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error, 'DEVICE_APPROVAL_REQUIRED');
  assert.equal(continued, false);
});

test('الجلسة المسجلة على جهاز معتمد تمر عبر وسيط الحماية', () => {
  let continued = false;
  const response = { status() { throw new Error('Unexpected response'); }, json() { throw new Error('Unexpected response'); } };
  requireAuthentication({ session: { userId: 7, devicePending: false, deviceReplacementPending: false } }, response, () => { continued = true; });
  assert.equal(continued, true);
});
