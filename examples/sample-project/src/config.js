export const config = {
  port: 3000,
  databaseUrl: process.env.DATABASE_URL || 'postgres://localhost/app',
};
