// find-schema-mismatches.js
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

const suspects = [];
walk(ROOT, (file) => {
  const src = fs.readFileSync(file, 'utf8');
  if (/\bSCORE\b/.test(src) || /\bFROM\s+users\b/i.test(src) || /\busers\./.test(src) || /\bid\b/.test(src) && /players/.test(src) === false) {
    suspects.push(file);
  }
});

if (suspects.length === 0) {
  console.log('No obvious schema mismatches found (score/users references).');
} else {
  console.log('Files that likely need review:');
  for (const f of suspects) console.log('-', path.relative(ROOT, f));
}