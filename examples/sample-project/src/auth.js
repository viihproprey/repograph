import { getSession } from './session.js';
import { query } from './db.js';

// NOTE: auth <-> session is a deliberate cycle for the demo.
export async function requireAuth(req, res, next) {
  const session = await getSession(req.headers.authorization);
  if (!session) return res.status(401).json({ error: 'unauthorized' });
  req.user = await query('select * from users where id = $1', [session.userId]);
  next();
}

export function hashToken(token) {
  return Buffer.from(token).toString('base64');
}
