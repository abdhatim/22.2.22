// The app in the iOS Simulator's Safari, against the stand-in Supabase, signed in as the test user (never the real data).
//   node tests/tools/sim.js [port] [git-ref]     then open http://127.0.0.1:<port>/?run=<scenario> in the simulator
// A git ref (say HEAD~1) serves the app as it was there, to see an old bug before trusting a fix.
// ?run=<name> plays a scenario from tests/tools/sim-runs.js inside the page; it reports each step to /sim-log,
// which this prints, so a screenshot (xcrun simctl io booted screenshot) can be taken at the right moment.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { world, A } = require('../lib/world');
const { ROOT, TMDB_KEY } = require('../lib/paths');

const port = Number(process.argv[2] || 8765), ref = process.argv[3] || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const read = rel => ref ? execFileSync('git', ['show', `${ref}:${rel}`], { cwd: ROOT, maxBuffer: 64 << 20 }) : fs.readFileSync(path.join(ROOT, rel));

const m = world(); m.seedPlaces();
const SB = `http://127.0.0.1:${port}/sb`;
const session = JSON.stringify(m.session(A));

/* the stand-in answers Playwright routes; this gives it a request from node's http instead */
function asRoute(req, body, res) {
  const url = 'https://fake.supabase.co' + req.url.replace(/^\/sb/, '');
  return {
    request: () => ({ url: () => url, method: () => req.method, headers: () => req.headers, postData: () => body.length ? body.toString('utf8') : null, postDataBuffer: () => body }),
    fulfill: ({ status = 200, headers = {}, contentType, body: out = '' }) => {
      const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', ...headers };
      if (contentType) h['content-type'] = contentType;
      res.writeHead(status, h).end(out);
    },
    abort: () => { res.destroy(); },
  };
}

http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', async () => {
    const body = Buffer.concat(chunks), u = new URL(req.url, 'http://x');
    try {
      if (u.pathname.startsWith('/sb/')) return await m.handle(asRoute(req, body, res));
      if (u.pathname === '/sim-log') { console.log('[page]', u.searchParams.get('m')); res.writeHead(204).end(); return; }
      if (u.pathname === '/config.js') {
        res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' })
          .end(`window.CONFIG={TMDB_KEY:"${TMDB_KEY}",SUPABASE_URL:"${SB}",SUPABASE_ANON_KEY:"anon"};`);
        return;
      }
      if (u.pathname === '/sw.js') { res.writeHead(404).end(); return; }
      const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname.slice(1));
      if (rel.includes('..')) { res.writeHead(403).end(); return; }
      let out = rel === 'tests/tools/sim-runs.js' ? fs.readFileSync(path.join(ROOT, rel)) : read(rel);
      if (rel === 'index.html') {
        const run = u.searchParams.get('run');
        const seed = `<script>localStorage.setItem('sb-127-auth-token', ${JSON.stringify(session)});</script>`;
        const play = run ? `<script>window.SIM_RUN=${JSON.stringify(run)};</script><script src="/tests/tools/sim-runs.js" defer></script>` : '';
        out = Buffer.from(out.toString('utf8').replace('<head>', '<head>' + seed).replace('</body>', play + '</body>'));
      }
      res.writeHead(200, { 'content-type': TYPES[path.extname(rel)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(out);
    } catch (e) { res.writeHead(404).end(); }
  });
}).listen(port, '127.0.0.1', () => console.log(`serving ${ref || 'the working copy'} at http://127.0.0.1:${port}/`));
