// Where things are, for every test. The runner (tests/run.js) serves the app and sets TEST_BASE.
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '../..');
const FIXTURES = path.join(ROOT, 'tests/fixtures');
const OUT = path.join(ROOT, 'tests/out');
const BASE = process.env.TEST_BASE || 'http://localhost:8080/';
const TMDB_KEY = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8').match(/TMDB_KEY:\s*"([^"]+)"/)[1];

/* a folder for screenshots, made if missing: shots('edge') -> tests/out/edge/ */
const shots = name => { const dir = path.join(OUT, name) + '/'; fs.mkdirSync(dir, { recursive: true }); return dir; };

module.exports = { ROOT, FIXTURES, OUT, BASE, TMDB_KEY, shots };
