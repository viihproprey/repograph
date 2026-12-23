import express from 'express';
import { requireAuth } from './auth.js';
import { query } from './db.js';
import { log } from './utils.js';

export function createApi(config) {
  const app = express();
  app.get('/users', requireAuth, async (req, res) => {
    log('listing users');
    res.json(await query('select * from users'));
  });
  return { listen: (port) => app.listen(port) };
}
