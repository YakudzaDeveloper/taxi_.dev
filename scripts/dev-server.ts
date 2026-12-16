// Mahalliy sinov serveri: API (Hono) + tayyor ilova (dist/) ni bitta portda beradi.
// Ishga tushirish:  DATABASE_URL=... BOT_TOKEN=... ADMIN_IDS=... TELEGRAM_MOCK=1 npx tsx scripts/dev-server.ts
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { app as api } from '../server/app.js';

const root = new Hono();
root.route('/', api);
root.use('/*', serveStatic({ root: './dist' }));
root.get('/', serveStatic({ path: './dist/index.html' }));

const port = Number(process.env.PORT || 8787);
serve({ fetch: root.fetch, port }, () => console.log(`dev server on http://localhost:${port}`));
