// dailyGood.js
const db = require('./db');

function getTodayJST() {
  const d = new Date();
  const utcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0);
  const jst = new Date(utcMidnight + 9 * 3600 * 1000);
  const yyyy = jst.getUTCFullYear();
  const mm = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(jst.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// players テーブル向けのステートメント（既存スキーマに合わせる）
const selectPlayer = db.prepare('SELECT discord_id, score, last_given_date FROM players WHERE discord_id = ?');
const insertPlayer = db.prepare('INSERT INTO players(discord_id, score, last_given_date) VALUES (?, 0, NULL)');
const updatePlayer = db.prepare("UPDATE players SET score = ?, last_given_date = ?, updated_at = datetime('now') WHERE discord_id = ?");

const giveGoodTransaction = db.transaction((discordId, todayStr) => {
  let row = selectPlayer.get(discordId);
  if (!row) {
    insertPlayer.run(discordId);
    row = selectPlayer.get(discordId);
  }
  const currentScore = Number.isFinite(row.score) ? Number(row.score) : 0;
  if (row.last_given_date === todayStr) {
    return { ok: false, reason: 'already', score: currentScore };
  }
  const newScore = currentScore + 1;
  updatePlayer.run(newScore, todayStr, discordId);
  return { ok: true, newScore };
});

module.exports = { getTodayJST, giveGoodTransaction };