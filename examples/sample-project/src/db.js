import { config } from './config.js';
import { log } from './utils.js';

export async function query(sql, params = []) {
  log(`query: ${sql}`);
  // Pretend this talks to Postgres using config.databaseUrl.
  return [];
}
