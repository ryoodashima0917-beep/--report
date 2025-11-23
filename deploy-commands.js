// index.js (safe)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Collection } = require('discord.js');

const db = require('./db');            // better-sqlite3 の Database インスタンス
const dailyGood = require('./dailyGood'); // あなたが safe 化済みの dailyGood.js

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('BOT_TOKEN not set in .env');
  process.exit(1);
}

// ---- schema probing (safe at startup) ----
function getTableCols(table) {
  try {
    return db.prepare(`PRAGMA table_info(${table});`).all().map(r => r.name);
  } catch (e) {
    return [];
  }
}

const playersCols = getTableCols('players');
const usersCols = getTableCols('users');

const playersIdCol = playersCols.includes('discord_id') ? 'discord_id' : (playersCols.includes('id') ? 'id' : null);
const playersScoreCol = playersCols.includes('score') ? 'score' : (playersCols.includes('SCORE') ? 'SCORE' : null);
const playersLastGiven = playersCols.includes('last_given_date') ? 'last_given_date' : null;

const usersIdCol = usersCols.includes('id') ? 'id' : null;
const usersScoreCol = usersCols.includes('SCORE') ? 'SCORE' : null;
const usersLastGiven = usersCols.includes('last_given_date') ? 'last_given_date' : null;

console.log('players cols:', playersCols);
console.log('users cols:', usersCols);
if (!playersIdCol && !usersIdCol) {
  console.warn('No players.id/discord_id or users.id found. Some features may be limited.');
}

// ---- lazy statement factory ----
function makeStmts() {
  // prefer players
  if (playersIdCol && playersScoreCol) {
    const select = db.prepare(`SELECT ${playersIdCol} AS id, ${playersScoreCol} AS score, ${playersLastGiven || 'NULL'} AS last_given_date FROM players WHERE ${playersIdCol} = ?`);
    const insert = playersLastGiven
      ? db.prepare(`INSERT INTO players(${playersIdCol}, ${playersScoreCol}, ${playersLastGiven}) VALUES (?, 0, NULL)`)
      : db.prepare(`INSERT INTO players(${playersIdCol}, ${playersScoreCol}) VALUES (?, 0)`);
    const update = db.prepare(`UPDATE players SET ${playersScoreCol} = ?, ${playersLastGiven || 'last_given_date'} = ?, updated_at = datetime('now') WHERE ${playersIdCol} = ?`);
    return { table: 'players', select, insert, update };
  }

  // fallback to users for compatibility
  if (usersIdCol && usersScoreCol) {
    const select = db.prepare(`SELECT ${usersIdCol} AS id, ${usersScoreCol} AS score, ${usersLastGiven || 'NULL'} AS last_given_date FROM users WHERE ${usersIdCol} = ?`);
    const insert = usersLastGiven
      ? db.prepare(`INSERT INTO users(${usersIdCol}, ${usersScoreCol}, ${usersLastGiven}) VALUES (?, 0, NULL)`)
      : db.prepare(`INSERT INTO users(${usersIdCol}, ${usersScoreCol}) VALUES (?, 0)`);
    const update = db.prepare(`UPDATE users SET ${usersScoreCol} = ?, ${usersLastGiven || 'last_given_date'} = ?, updated_at = datetime('now') WHERE ${usersIdCol} = ?`);
    return { table: 'users', select, insert, update };
  }

  return null;
}

let stmts = null;
function ensureStmts() {
  if (!stmts) {
    stmts = makeStmts();
    if (!stmts) throw new Error('No suitable table/columns found (players/users).');
  }
  return stmts;
}

// ---- safe helper for scoring (synchronous DB operations) ----
function giveGoodSafe(discordId, todayStr) {
  const s = ensureStmts();
  let row = null;
  try {
    row = s.select.get(discordId);
  } catch (e) {
    // if select fails unexpectedly, surface helpful message
    throw new Error('DB select failed: ' + (e && e.message ? e.message : String(e)));
  }

  if (!row) {
    s.insert.run(discordId);
    row = s.select.get(discordId);
  }

  const current = (row && typeof row.score !== 'undefined' && row.score !== null) ? Number(row.score) : 0;
  if (row && row.last_given_date === todayStr) return { ok: false, reason: 'already', score: current };

  const next = current + 1;
  s.update.run(next, todayStr, discordId);
  return { ok: true, newScore: next };
}

// ---- Discord client & commands loading ----
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages] });
client.commands = new Collection();

const commandsPath = path.join(__dirname, 'commands');
if (fs.existsSync(commandsPath)) {
  for (const file of fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'))) {
    try {
      const cmd = require(path.join(commandsPath, file));
      if (cmd && cmd.data && cmd.execute) client.commands.set(cmd.data.name, cmd);
    } catch (err) {
      console.warn('Skipping command load (error):', file, err && err.message ? err.message : err);
    }
  }
} else {
  console.warn('commands folder not found');
}

client.once('ready', () => {
  console.log(`Ready as ${client.user.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const cmd = client.commands.get(interaction.commandName);
  if (!cmd) return;

  try {
    // pass safe helpers so commands use delayed-prepared statements
    await cmd.execute(interaction, { db, ensureStmts, giveGoodSafe, dailyGood });
  } catch (err) {
    console.error('Command error:', err && err.stack ? err.stack : err);
    try { await interaction.reply({ content: '内部エラーが発生しました', ephemeral: true }); } catch (e) {}
  }
});

client.login(BOT_TOKEN).catch(err => {
  console.error('Failed to login:', err && err.message ? err.message : err);
  process.exit(1);
});