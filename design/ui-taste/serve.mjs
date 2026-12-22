// Independent desktop preview. The real client and the real game server own all game state.
import { createServer, get } from 'node:http';
import { readFile, realpath, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, sep } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const art = join(here, '../../art/v4/ui-taste');
const port = Number(process.env.PREVIEW_PORT || 18106);
const clientPort = Number(process.env.CLIENT_PORT || 18104);
const host = '127.0.0.1';
if (![port, clientPort].every(n => Number.isInteger(n) && n > 0 && n < 65536) || port === clientPort) {
  throw new Error('Use distinct, valid PREVIEW_PORT and CLIENT_PORT values');
}
const types = {
  mjs: 'text/javascript; charset=utf-8', html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2',
};
const exists = file => access(file).then(() => true, () => false);
const marks = ['marks.css', 'roles.png', 'demo-hud-icons.png', 'wave-survival-icons.png',
  'support-class-icons.png', 'skill-icons.png', 'crate-states.png', 'action-icons.png'];

async function local(root, relative) {
  const file = await realpath(join(root, relative));
  if (!file.startsWith(await realpath(root) + sep)) return null;
  return readFile(file);
}

async function preview(source, classic) {
  const styles = [];
  if (await exists(join(art, 'direction/ui.css'))) styles.push('/art/v4/ui-taste/direction/ui.css');
  if ((await Promise.all(marks.map(name => exists(join(art, 'marks', name))))).every(Boolean)) {
    styles.push('/art/v4/ui-taste/marks/marks.css');
  }
  styles.push('/__taste/preview.css');
  const sheet = href => '<link rel="stylesheet" data-preview href="' + href + '"' + (classic ? ' media="not all"' : '') + '>';
  return source.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-type="software"' +
    (classic ? '' : ' data-ui="taste"') + '>')
    .replace('</head>', [
      '  <meta name="page-type" content="software">',
      '  <meta name="site-kind" content="gaming">',
      ...styles.map(sheet), '<script type="module" src="/__taste/preview.mjs"></script>', '</head>',
    ].join('\n  '));
}

createServer(async (req, res) => {
  const head = req.method === 'HEAD';
  const finish = (status, type, body = '') => {
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) });
    res.end(head ? undefined : body);
  };
  const fail = (status, message = '') => finish(status, 'text/plain; charset=utf-8', message);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!head && req.method !== 'GET') return fail(405);
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) return fail(400);
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    const asset = /^\/art\/v4\/ui-taste\/((?:marks|direction)\/[a-z0-9_-]+\.(?:png|webp|svg|woff2|css))$/i.exec(path);
    const extra = /^\/__taste\/(preview\.css|preview\.mjs)$/.exec(path);
    const pair = /^\/(?:baseline|final)\/(?:1624|844)\/(?:lobby|squad|battle|growth|warning|settlement)\.png$/.test(path);
    const compare = path === '/compare' || path === '/compare.html';
    const relative = asset?.[1] ?? extra?.[1] ?? (compare ? 'compare.html' : pair ? path.slice(1) : null);
    if (relative) {
      const file = await local(asset ? art : here, relative);
      return file ? finish(200, types[relative.split('.').pop()], file) : fail(404);
    }
    // Only the loopback client can serve other assets. No request credentials cross origins.
    const html = path === '/' || path === '/index.html';
    const upstream = get({
      hostname: host, port: clientPort, path, timeout: 10000,
      headers: { 'accept-encoding': html ? 'identity' : req.headers['accept-encoding'] || 'identity' },
    }, async response => {
      response.on('error', () => res.destroy());
      if (html && response.statusCode === 200) {
        try {
          let source = '';
          response.setEncoding('utf8');
          for await (const part of response) source += part;
          finish(200, types.html, await preview(source, url.searchParams.get('ui') === 'classic'));
        } catch { fail(502, 'Cannot prepare preview'); }
        return;
      }
      for (const h of ['content-type', 'content-length', 'content-encoding', 'vary']) {
        if (response.headers[h]) res.setHeader(h, response.headers[h]);
      }
      res.writeHead(response.statusCode);
      if (head) { response.resume(); res.end(); } else response.pipe(res);
    });
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => res.headersSent ? res.destroy() : fail(502, 'Start the LongNight client on ' + clientPort));
  } catch (e) { fail(e.code === 'ENOENT' ? 404 : 400); }
}).listen(port, host, () => console.log('UI preview http://' + host + ':' + port + '/  |  original :' + clientPort));
