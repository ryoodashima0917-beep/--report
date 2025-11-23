// apply-conservative-patch.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname);
const EXCLUDE = ['node_modules', '.git'];

function walk(dir, cb) {
  for (const name of fs.readdirSync(dir)) {
    if (EXCLUDE.includes(name)) continue;
    const fp = path.join(dir, name);
    const st = fs.statSync(fp);
    if (st.isDirectory()) walk(fp, cb);
    else if (st.isFile() && fp.endsWith('.js')) cb(fp);
  }
}

const replacements = [
  { from: /\bFROM\s+users\b/gi, to: 'FROM players' },
  { from: /\busers\.id\b/g, to: 'players.discord_id' },
  { from: /\busers\.discord_id\b/g, to: 'players.discord_id' },
  { from: /\bSCORE\b/g, to: 'score' },
];

const patched = [];
walk(ROOT, (file) => {
  let src = fs.readFileSync(file, 'utf8');
  let out = src;
  for (const r of replacements) out = out.replace(r.from, r.to);
  if (out !== src) {
    fs.writeFileSync(file, out, 'utf8');
    patched.push(file);
  }
});

console.log('Patched files (review them):');
patched.forEach(f => console.log('-', path.relative(ROOT, f)));