// Plays a scenario in the iOS Simulator's Safari and saves its screenshots in tests/out/sim/:
//   node tests/tools/sim-shot.js <scenario> [git-ref] [label]      (boot a simulator first: xcrun simctl boot "iPhone 17 Pro")
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { OUT, ROOT } = require('../lib/paths');

const [run = 'search', ref = '', label = ref ? ref.replace(/\W+/g, '') : 'now'] = process.argv.slice(2);
const port = 8700 + Math.floor(Math.random() * 200);
const out = path.join(OUT, 'sim'); fs.mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, [path.join(__dirname, 'sim.js'), String(port), ref], { cwd: ROOT });
const stop = code => { server.kill(); process.exit(code); };
setTimeout(() => { console.log('timed out'); stop(1); }, 180000);
let buf = '';
server.stderr.on('data', d => process.stderr.write(d));
server.stdout.on('data', d => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    console.log(line);
    if (line.startsWith('serving')) execFileSync('xcrun', ['simctl', 'openurl', 'booted', `http://127.0.0.1:${port}/?run=${run}&t=${Date.now()}`]);
    const m = line.match(/^\[page\] shot (\S+)/);
    if (m) { const f = path.join(out, `${label}-${run}-${m[1]}.png`); execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', f], { stdio: 'ignore' }); console.log('  saved', path.relative(ROOT, f)); }
    if (line === '[page] done') setTimeout(() => stop(0), 300);
  }
});
