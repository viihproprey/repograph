import { hashToken } from './auth.js';

const sessions = new Map();

export async function getSession(token) {
  if (!token) return null;
  return sessions.get(hashToken(token)) || null;
}

export function createSession(userId, token) {
  sessions.set(hashToken(token), { userId });
}
