import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { ClaimStore } from './store';
import { createApiApp } from './api';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');
const dbPath = process.env.DB_PATH ?? path.join(projectRoot, 'data', 'vla_claims.sqlite');
const port = Number(process.env.PORT ?? 3000);

const store = new ClaimStore(dbPath);
const app = new Hono();

app.route('/', createApiApp(store));

const distDir = path.join(projectRoot, 'dist');
if (fs.existsSync(distDir)) {
  app.use('/*', serveStatic({ root: './dist' }));
  app.get('*', (c) => {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
    return c.html(html);
  });
}

serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
  console.log(`VLA 선착순 패키지 신청 서버 실행 중: http://localhost:${info.port}`);
});
