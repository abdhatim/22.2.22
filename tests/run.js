#!/usr/bin/env node
// Runs the test suites against the app served from this folder.
//
//   npm test                 every suite except the slow layout ones
//   npm run test:layout      layout and busy-state checks at every width (slow)
//   npm run test:all         everything
//   npm test -- qa social    only the suites whose names start with these words
//   npm test -- -v           print each suite's whole output, not only its failures
//
// Each suite's full output is kept in tests/out/logs/, screenshots in tests/out/<suite>/.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ROOT, OUT } = require('./lib/paths');
const { serve } = require('./lib/server');

const SUITES = [
  { name: 'notify', file: 'notify/message.test.mjs' },
  { name: 'db-migrations', file: 'db/migrations.test.mjs' },
  { name: 'db-tidy-up', file: 'db/tidy-up.test.mjs' },
  { name: 'qa-chromium', file: 'app/qa.js', args: ['chromium'] },
  { name: 'qa-webkit', file: 'app/qa.js', args: ['webkit'] },
  { name: 'social', file: 'app/social.js' },
  { name: 'us', file: 'app/us.js' },
  { name: 'stubs', file: 'app/stubs.js' },
  { name: 'wrap', file: 'app/wrap.js' },
  { name: 'push', file: 'app/push.js' },
  { name: 'pick', file: 'app/pick.js' },
  { name: 'faces', file: 'app/faces.js' },
  { name: 'fixes', file: 'app/fixes.js' },
  { name: 'map', file: 'app/map.js' },
  { name: 'edge', file: 'app/edge.js' },
  { name: 'layout', file: 'app/layout.js', slow: true },
  { name: 'states', file: 'app/states.js', slow: true },
];

function run(suite, base) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, suite.file), ...(suite.args || [])],
      { cwd: ROOT, env: { ...process.env, TEST_BASE: base }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('close', code => {
      /* a suite fails on a non-zero exit, or on any line it marks FAIL */
      const ok = code === 0 && !/^\s*FAIL\b/m.test(out);
      resolve({ ok, out, secs: Math.round((Date.now() - t0) / 1000) });
    });
  });
}

(async () => {
  const args = process.argv.slice(2);
  const verbose = args.includes('-v');
  const words = args.filter(a => !a.startsWith('-'));
  const all = args.includes('--all'), slowOnly = args.includes('--layout');
  const picked = SUITES.filter(s => words.length ? words.some(w => s.name.startsWith(w))
    : all ? true : slowOnly ? s.slow : !s.slow);
  if (!picked.length) { console.error('No suite matches: ' + words.join(' ') + '\nSuites: ' + SUITES.map(s => s.name).join(', ')); process.exit(2); }

  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const logs = path.join(OUT, 'logs');
  fs.mkdirSync(logs, { recursive: true });

  const failed = [];
  for (const suite of picked) {
    process.stdout.write(`${suite.name.padEnd(14)} `);
    const r = await run(suite, base);
    fs.writeFileSync(path.join(logs, suite.name + '.txt'), r.out);
    console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.secs}s`);
    if (verbose) console.log(r.out.replace(/^/gm, '    '));
    else if (!r.ok) {
      const lines = r.out.split('\n').filter(l => /FAIL|Error|error/.test(l));
      console.log((lines.length ? lines : r.out.split('\n').slice(-15)).slice(0, 30).map(l => '    ' + l.slice(0, 200)).join('\n'));
    }
    if (!r.ok) failed.push(suite.name);
  }
  server.close();
  console.log(failed.length ? `\n${failed.length} of ${picked.length} failed: ${failed.join(', ')}  (logs in tests/out/logs)` : `\nall ${picked.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
