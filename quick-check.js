// quick-check-dumps.js (一度だけ)
const Database = require('better-sqlite3');
const db = new Database(require('path').resolve(__dirname,'data.sqlite3'));
console.log('daily_checks recent:', db.prepare('SELECT * FROM daily_checks ORDER BY date DESC LIMIT 20').all());
console.log('players for user:', db.prepare('SELECT discord_id,score,nickname FROM players WHERE discord_id=?').get('1421789401410703420'));
db.close();