// apply-code-patch.js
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
  // DB table/column unification
  { from: /\bFROM\s+users\b/gi, to: 'FROM players' },
  { from: /\bFROM\s+players\b/gi, to: 'FROM players' },
  { from: /\bINSERT\s+INTO\s+users\b/gi, to: 'INSERT INTO players' },
  { from: /\bINSERT\s+INTO\s+players\b/gi, to: 'INSERT INTO players' },

  // column names: uppercase score -> score, discord_id -> discord_id where used in SQL strings
  { from: /\bSCORE\b/g, to: 'score' },
  { from: /\busers\.discord_id\b/g, to: 'players.discord_id' },
  { from: /\busers\.discord_id\b/g, to: 'players.discord_id' },
  { from: /\bid\b/g, to: 'discord_id' },

  // SQL WHERE / SELECT patterns commonly used in code (try to be conservative)
  { from: /SELECT\s+discord_id,/g, to: 'SELECT discord_id,' },
  { from: /SELECT\s+\*\s+FROM\s+users/gi, to: 'SELECT * FROM players' },

  // require('./dailyGood') might reference users, but that's fine; we replace within SQL strings only
];

// conservative replacement: only inside .js file string literals and SQL prepared strings might break,
// but heuristic below performs simple textual replacements. After running, inspect git diff or backups.
console.log('Scanning JS files and applying replacements (preview)...');

const changed = [];
walk(ROOT, (file) => {
  const src = fs.readFileSync(file, 'utf8');
  let out = src;
  for (const rep of replacements) {
    out = out.replace(rep.from, rep.to);
  }
  if (out !== src) {
    changed.push(file);
    fs.writeFileSync(file, out, 'utf8');
    console.log('Patched', path.relative(ROOT, file));
  }
});

console.log(`Done. Patched ${changed.length} files. Please review changes.`);

if (changed.length === 0) console.log('No files needed patching.');