#!/usr/bin/env node
// Runs the test suites against the app served from this folder.
//
//   npm test                 every suite except the slow layout ones
//   npm run test:layout      layout and busy-state checks at every width (slow)
//   npm run test:all         everything
//   npm test -- qa social    only the suites whose names start with these words
//   npm test -- -v           print each suite's whole output, not only its failures
//   npm test -- -j 1         one suite at a time (default: 4 side by side, the slowest started first)
//
// Each suite's full output is kept in tests/out/logs/, screenshots in tests/out/<suite>/.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const os = require('os');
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
  { name: 'network', file: 'app/network.js' },
  { name: 'explore', file: 'app/explore.js' },
  { name: 'monkey-chromium', file: 'app/monkey.js', args: ['chromium', '3', '150'] },
  { name: 'monkey-webkit', file: 'app/monkey.js', args: ['webkit', '3', '150'] },
  { name: 'together', file: 'app/together.js', args: ['all', '2', '16'] },
  { name: 'hostile', file: 'app/hostile.js' },
  { name: 'layout-chromium', file: 'app/layout.js', args: ['chromium'], slow: true },
  { name: 'layout-webkit', file: 'app/layout.js', args: ['webkit'], slow: true },
  { name: 'states-chromium', file: 'app/states.js', args: ['chromium'], slow: true },
  { name: 'states-webkit', file: 'app/states.js', args: ['webkit'], slow: true },
];
/* about how long each takes alone, in seconds: the longest start first, so the run ends when the last short one does */
const TOOK = { explore: 200, 'monkey-chromium': 150, 'monkey-webkit': 170, together: 160, hostile: 90, 'states-webkit': 420, 'states-chromium': 380, 'layout-webkit': 120, 'layout-chromium': 110, edge: 123, fixes: 107, 'qa-webkit': 101, 'qa-chromium': 100, map: 100, stubs: 77, social: 73, us: 57, wrap: 48, network: 30, pick: 34, push: 31, faces: 17 };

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
  const j = args.indexOf('-j'), jobs = Math.max(1, Number(j >= 0 ? args[j + 1] : 0) || Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2))));
  const words = args.filter((a, i) => !a.startsWith('-') && !(j >= 0 && i === j + 1));
  const all = args.includes('--all'), slowOnly = args.includes('--layout');
  const picked = SUITES.filter(s => words.length ? words.some(w => s.name.startsWith(w))
    : all ? true : slowOnly ? s.slow : !s.slow);
  if (!picked.length) { console.error('No suite matches: ' + words.join(' ') + '\nSuites: ' + SUITES.map(s => s.name).join(', ')); process.exit(2); }

  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const logs = path.join(OUT, 'logs');
  fs.mkdirSync(logs, { recursive: true });

  const t0 = Date.now(), failed = [];
  const queue = [...picked].sort((a, b) => (TOOK[b.name] || 0) - (TOOK[a.name] || 0));
  const report = (suite, r) => {   /* each suite reports as it finishes, all its lines together */
    fs.writeFileSync(path.join(logs, suite.name + '.txt'), r.out);
    let text = `${suite.name.padEnd(16)} ${r.ok ? 'pass' : 'FAIL'}  ${r.secs}s`;
    if (verbose) text += '\n' + r.out.replace(/^/gm, '    ');
    else if (!r.ok) {
      const lines = r.out.split('\n').filter(l => /FAIL|Error|error/.test(l));
      text += '\n' + (lines.length ? lines : r.out.split('\n').slice(-15)).slice(0, 30).map(l => '    ' + l.slice(0, 200)).join('\n');
    }
    console.log(text);
    if (!r.ok) failed.push(suite.name);
  };
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let suite; (suite = queue.shift());) report(suite, await run(suite, base));
  }));
  server.close();
  console.log(`\n${picked.length} suites, ${jobs} at a time, ${Math.round((Date.now() - t0) / 1000)}s`);
  console.log(failed.length ? `\n${failed.length} of ${picked.length} failed: ${failed.join(', ')}  (logs in tests/out/logs)` : `\nall ${picked.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
