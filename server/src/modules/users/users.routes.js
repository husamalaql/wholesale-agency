import { Router } from 'express';
import { pool } from '../../database/pool.js';
import { requireAuthentication } from '../../middleware/auth.js';
import { hashPassword } from '../../shared/passwords.js';

export const usersRouter = Router();

usersRouter.use(requireAuthentication);

async function requireAdmin(request, response, next) {
  try {
    const result = await pool.query(
      'SELECT role, is_active FROM app_users WHERE user_id = $1',
      [request.session.userId]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) {
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }
    request.session.role = user.role;
    if (user.role !== 'admin') {
      return response.status(403).json({ error: 'ADMIN_REQUIRED' });
    }
    next();
  } catch (error) {
    next(error);
  }
}

usersRouter.use(requireAdmin);

function validText(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function validRole(role) {
  return ['admin', 'manager', 'employee'].includes(role);
}

usersRouter.get('/', async (request, response, next) => {
  try {
    const result = await pool.query(
      `SELECT user_id, username, display_name, role, is_active, created_at, updated_at
       FROM app_users ORDER BY user_id`
    );
    response.json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

usersRouter.post('/', async (request, response, next) => {
  const { username, password, displayName, role = 'employee' } = request.body ?? {};
  if (!validText(username, 80) || !validText(displayName, 160)
      || typeof password !== 'string' || password.length < 12 || password.length > 256
      || !validRole(role)) {
    return response.status(400).json({ error: 'INVALID_INPUT' });
  }

  try {
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      `INSERT INTO app_users (username, password_hash, display_name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING user_id, username, display_name, role, is_active, created_at`,
      [username.trim(), passwordHash, displayName.trim(), role]
    );
    response.status(201).json({ user: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') return response.status(409).json({ error: 'USERNAME_EXISTS' });
    next(error);
  }
});

usersRouter.patch('/:userId', async (request, response, next) => {
  const userId = Number(request.params.userId);
  const { displayName, role, isActive, password } = request.body ?? {};
  if (!Number.isSafeInteger(userId) || userId < 1
      || (displayName !== undefined && !validText(displayName, 160))
      || (role !== undefined && !validRole(role))
      || (isActive !== undefined && typeof isActive !== 'boolean')
      || (password !== undefined && (typeof password !== 'string' || password.length < 12 || password.length > 256))) {
    return response.status(400).json({ error: 'INVALID_INPUT' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE app_users IN SHARE ROW EXCLUSIVE MODE');
    const current = await client.query(
      'SELECT user_id, role, is_active FROM app_users WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    if (!current.rows[0]) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'USER_NOT_FOUND' });
    }

    const nextRole = role ?? current.rows[0].role;
    const nextActive = isActive ?? current.rows[0].is_active;
    if (current.rows[0].role === 'admin' && current.rows[0].is_active
        && (nextRole !== 'admin' || !nextActive)) {
      const admins = await client.query(
        `SELECT COUNT(*)::int AS count FROM app_users
         WHERE role = 'admin' AND is_active = TRUE AND user_id <> $1`,
        [userId]
      );
      if (admins.rows[0].count === 0) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'LAST_ACTIVE_ADMIN' });
      }
    }

    const values = [
      displayName?.trim() ?? null,
      nextRole,
      nextActive,
      password ? await hashPassword(password) : null,
      userId
    ];
    const result = await client.query(
      `UPDATE app_users
       SET display_name = COALESCE($1, display_name),
           role = $2,
           is_active = $3,
           password_hash = COALESCE($4, password_hash),
           updated_at = NOW()
       WHERE user_id = $5
       RETURNING user_id, username, display_name, role, is_active, updated_at`,
      values
    );
    if (!nextActive) {
      await client.query(
        'DELETE FROM session WHERE sess->>\\'userId\\' = $1',
        [String(userId)]
      );
      await client.query(
        'UPDATE user_devices SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
        [userId]
      );
    } else if (password) {
      await client.query(
        'DELETE FROM session WHERE sess->>\\'userId\\' = $1 AND sid <> $2',
        [String(userId), request.sessionID]
      );
    }
    await client.query('COMMIT');
    if (String(request.session.userId) === String(userId)) {
      request.session.role = result.rows[0].role;
    }
    response.json({ user: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});
