import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { pool } from '../../database/pool.js';
import { hashPassword, verifyPassword } from '../../shared/passwords.js';
import { createDeviceToken, hashDeviceToken } from '../../shared/device-tokens.js';
import { requireAuthentication, requireUserSession } from '../../middleware/auth.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false
});

function regenerateSession(request) {
  return new Promise((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

function setDeviceCookie(response, token, secure) {
  response.cookie('wa_device', token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: 365 * 24 * 60 * 60 * 1000
  });
}

authRouter.get('/status', async (request, response, next) => {
  try {
    const result = await pool.query('SELECT EXISTS (SELECT 1 FROM app_users) AS initialized');
    response.json({ initialized: result.rows[0].initialized });
  } catch (error) {
    next(error);
  }
});

authRouter.get('/me', requireUserSession, async (request, response, next) => {
  try {
    const result = await pool.query(
      'SELECT user_id, username, display_name, role, is_active FROM app_users WHERE user_id = $1',
      [request.session.userId]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) {
      request.session.destroy(() => {});
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }
    response.json({
      user: {
        userId: user.user_id,
        username: user.username,
        displayName: user.display_name,
        role: user.role
      },
      deviceEnrollmentRequired: Boolean(request.session.devicePending),
      deviceChangeRequired: Boolean(request.session.deviceReplacementPending)
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/bootstrap', loginLimiter, async (request, response, next) => {
  const { username, password, displayName } = request.body ?? {};
  if (![username, password, displayName].every((value) => typeof value === 'string' && value.trim())) {
    return response.status(400).json({ error: 'INVALID_INPUT' });
  }
  if (username.length > 80 || displayName.length > 160 || password.length < 12 || password.length > 256) {
    return response.status(400).json({ error: 'INVALID_INPUT' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE app_users IN EXCLUSIVE MODE');
    const count = await client.query('SELECT COUNT(*)::int AS count FROM app_users');
    if (count.rows[0].count !== 0) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'INITIAL_SETUP_COMPLETED' });
    }

    const passwordHash = await hashPassword(password);
    const created = await client.query(
      `INSERT INTO app_users (username, password_hash, display_name, role)
       VALUES ($1, $2, $3, 'admin')
       RETURNING user_id, username, display_name, role`,
      [username.trim(), passwordHash, displayName.trim()]
    );
    await client.query('COMMIT');

    await regenerateSession(request);
    request.session.userId = created.rows[0].user_id;
    request.session.role = created.rows[0].role;
    request.session.devicePending = true;
    response.status(201).json({ user: created.rows[0], deviceEnrollmentRequired: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

authRouter.post('/login', loginLimiter, async (request, response, next) => {
  try {
    const { username, password } = request.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 256) {
      return response.status(400).json({ error: 'INVALID_CREDENTIALS' });
    }

    const result = await pool.query(
      'SELECT user_id, username, display_name, role, password_hash, is_active FROM app_users WHERE username = $1',
      [username.trim()]
    );
    const user = result.rows[0];
    const valid = user && user.is_active && await verifyPassword(password, user.password_hash);
    if (!valid) return response.status(401).json({ error: 'INVALID_CREDENTIALS' });

    const token = request.cookies?.wa_device;
    const activeDevice = await pool.query(
      'SELECT device_id, device_token_hash FROM user_devices WHERE user_id = $1 AND revoked_at IS NULL',
      [user.user_id]
    );
    const deviceMatches = activeDevice.rowCount > 0
      && token
      && hashDeviceToken(token) === activeDevice.rows[0].device_token_hash;

    if (deviceMatches) {
      await pool.query('UPDATE user_devices SET last_seen_at = NOW() WHERE device_id = $1', [activeDevice.rows[0].device_id]);
    }

    await regenerateSession(request);
    request.session.userId = user.user_id;
    request.session.role = user.role;
    request.session.devicePending = activeDevice.rowCount === 0;
    request.session.deviceReplacementPending = activeDevice.rowCount > 0 && !deviceMatches;

    response.json({
      user: { userId: user.user_id, username: user.username, displayName: user.display_name, role: user.role },
      deviceEnrollmentRequired: activeDevice.rowCount === 0,
      deviceChangeRequired: activeDevice.rowCount > 0 && !deviceMatches
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/enroll-device', requireUserSession, async (request, response, next) => {
  if (!request.session.devicePending) {
    return response.status(409).json({ error: 'DEVICE_ALREADY_APPROVED' });
  }

  const deviceLabel = typeof request.body?.deviceLabel === 'string'
    ? request.body.deviceLabel.trim().slice(0, 120) || 'جهاز معتمد'
    : 'جهاز معتمد';
  const token = createDeviceToken();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    // قفل سجل المستخدم يمنع طلبين متزامنين من اعتماد جهازين عند غياب سجل جهاز سابق.
    const owner = await client.query(
      'SELECT user_id FROM app_users WHERE user_id = $1 AND is_active = TRUE FOR UPDATE',
      [request.session.userId]
    );
    if (owner.rowCount !== 1) {
      await client.query('ROLLBACK');
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }
    const existing = await client.query(
      'SELECT device_id FROM user_devices WHERE user_id = $1 AND revoked_at IS NULL',
      [request.session.userId]
    );
    if (existing.rowCount > 0) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'DEVICE_ALREADY_APPROVED' });
    }
    await client.query(
      'INSERT INTO user_devices (user_id, device_token_hash, device_label) VALUES ($1, $2, $3)',
      [request.session.userId, hashDeviceToken(token), deviceLabel]
    );
    await client.query('COMMIT');
    request.session.devicePending = false;
    setDeviceCookie(response, token, request.secure);
    response.status(201).json({ approved: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

authRouter.post('/change-device', loginLimiter, requireUserSession, async (request, response, next) => {
  if (request.session.devicePending) {
    return response.status(403).json({ error: 'DEVICE_ENROLLMENT_REQUIRED' });
  }

  const { password } = request.body ?? {};
  if (typeof password !== 'string' || password.length > 256) return response.status(400).json({ error: 'INVALID_CREDENTIALS' });

  try {
    const client = await pool.connect();
    let token;
    try {
      await client.query('BEGIN');
      const userResult = await client.query(
        'SELECT password_hash FROM app_users WHERE user_id = $1 AND is_active = TRUE FOR UPDATE',
        [request.session.userId]
      );
      if (!userResult.rows[0] || !(await verifyPassword(password, userResult.rows[0].password_hash))) {
        await client.query('ROLLBACK');
        return response.status(401).json({ error: 'INVALID_CREDENTIALS' });
      }

      token = createDeviceToken();
      const deviceLabel = typeof request.body.deviceLabel === 'string'
        ? request.body.deviceLabel.trim().slice(0, 120) || 'جهاز معتمد'
        : 'جهاز معتمد';
      const result = await client.query(
        `UPDATE user_devices
         SET device_token_hash = $1, device_label = $2, approved_at = NOW(), last_seen_at = NOW()
         WHERE user_id = $3 AND revoked_at IS NULL
         RETURNING device_id`,
        [hashDeviceToken(token), deviceLabel, request.session.userId]
      );
      if (result.rowCount !== 1) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'NO_ACTIVE_DEVICE' });
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    await pool.query('DELETE FROM session WHERE sess->>\'userId\' = $1 AND sid <> $2', [
      String(request.session.userId),
      request.sessionID
    ]);
    request.session.deviceReplacementPending = false;
    setDeviceCookie(response, token, request.secure);
    response.json({ changed: true });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/logout', (request, response, next) => {
  request.session.destroy((error) => {
    if (error) return next(error);
    response.clearCookie('connect.sid', { path: '/' });
    response.clearCookie('wa_device', { path: '/' });
    response.json({ loggedOut: true });
  });
});
