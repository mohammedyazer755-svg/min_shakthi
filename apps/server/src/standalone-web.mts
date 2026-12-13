import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDistDir = process.env['WEB_DIST_DIR'] ?? fileURLToPath(new URL('../../web/dist/', import.meta.url));
await access(resolve(webDistDir, 'index.html'));
process.env['WEB_DIST_DIR'] = webDistDir;

const port = Number(process.env['PORT'] ?? '3001');
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const { default: server } = await import('./cloud-api.mjs');
server.listen(port, '0.0.0.0', () => {
  console.log(`[MIN-SAKTHI] Web and API listening on port ${port}.`);
});
