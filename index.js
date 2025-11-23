// index.js (CommonJS) - 完成版（score 固定割当を含む）
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Partials, REST, Routes, PermissionsBitField } = require('discord.js');
const Database = require('better-sqlite3');

const BOT_TOKEN = process.env.BOT_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const CLIENT_ID = process.env.CLIENT_ID;
const DB_FILE = process.env.DB_FILE || path.resolve(__dirname, 'data.sqlite3');
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID || null;
// --- simple health endpoint for platform (Railway) ---
const express = require('express');
const app = express();

app.get('/health', (_req, res) => {
  // optional: include some basic status like DB file existence or bot ready state
  const ok = {
    status: 'ok',
    time: new Date().toISOString(),
    dbFileExists: fs.existsSync(DB_FILE),
    botLoggedIn: !!(client && client.user && client.user.tag)
  };
  res.json(ok);
});

// use PORT from environment (Railway provides PORT), fallback to 3000 for local dev
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Health endpoint listening on port ${PORT}`));
if (!BOT_TOKEN || !GUILD_ID || !CLIENT_ID) {
  console.error('Please set BOT_TOKEN, GUILD_ID and CLIENT_ID in .env');
  process.exit(1);
}

/* ------------------ DB 初期化 ------------------ */
const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');

// 基本テーブル（discord_id のみ確実に存在させる）
db.exec(`
CREATE TABLE IF NOT EXISTS announcement_templates (
  key TEXT PRIMARY KEY,         -- テンプレ名（例: shop_update）
  title TEXT,                   -- 短い説明
  message TEXT                  -- 実際に送る本文 (@everyone を含めても良い)
);

CREATE TABLE IF NOT EXISTS announcement_bindings (
  guild_id TEXT,
  key TEXT,                     -- announcement_templates.key
  channel_id TEXT,
  enabled INTEGER DEFAULT 1,
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS players (
  discord_id TEXT PRIMARY KEY,
  discord_tag TEXT,
  player_name TEXT,
  nickname TEXT,
  updated_at TEXT,
  score INTEGER
);
`);
// JST の YYYY-MM-DD を返す (日本時間で日付を切りたい場合に使う)
function jstDateYMD() {
  const d = new Date();
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}
// next-run 計算ヘルパー（periodic / weekly）
// startDateStr は YYYY-MM-DD（JST 深夜基準）を想定
function toJstDateStart(startDateStr) {
  // construct Date at JST 00:00 for given YYYY-MM-DD
  return new Date(startDateStr + 'T00:00:00+09:00');
}
function nextRunForPeriodic(startDateStr, periodDays) {
  const start = toJstDateStart(startDateStr);
  const now = new Date();
  let candidate = new Date(start);
  const step = Number(periodDays) || 1;
  // advance until in future
  while (candidate <= now) candidate = new Date(candidate.getTime() + step * 24 * 3600 * 1000);
  return candidate.toISOString();
}
function nextRunForWeekly(weekdaysCsv) {
  const days = (weekdaysCsv || '').split(',').map(s => Number(s)).filter(n => Number.isFinite(n));
  if (!days.length) return null;
  const now = new Date();
  // search next 14 days for next matching weekday using JST weekday
  for (let i = 0; i < 14; i++) {
    const cand = new Date(now.getTime() + i * 24 * 3600 * 1000);
    const jst = new Date(cand.getTime() + 9 * 3600 * 1000);
    if (days.includes(jst.getDay())) {
      // return that day's JST 00:00 expressed as ISO (UTC)
      const utcMillis = Date.UTC(jst.getFullYear(), jst.getMonth(), jst.getDate(), 0, 0, 0) - 9 * 3600 * 1000;
      return new Date(utcMillis).toISOString();
    }
  }
  return null;
}
// 欠けているカラムを安全に追加するヘルパー
function ensureColumnExists(table, column, type = 'TEXT') {
  const info = db.prepare(`PRAGMA table_info(${table});`).all();
  if (!info.some(c => c.name === column)) {
    console.log(`Adding missing column ${column} to ${table}`);
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type};`);
  } else {
    // console.log(`Column ${column} exists on ${table}`);
  }
}

// 期待するカラムを揃える
ensureColumnExists('players', 'discord_tag', 'TEXT');
ensureColumnExists('players', 'player_name', 'TEXT');
ensureColumnExists('players', 'nickname', 'TEXT');
ensureColumnExists('players', 'updated_at', 'TEXT');
ensureColumnExists('players', 'score', 'INTEGER');

/* ---------- DB helper (upsert) ---------- */
function upsertPlayerSync(discordId, discordTag, playerName, nickname) {
  const now = new Date().toISOString();
  try {
    const stmt = db.prepare(`
      INSERT INTO players(discord_id, discord_tag, player_name, nickname, updated_at)
      VALUES (@id,@tag,@pname,@nick,@now)
      ON CONFLICT(discord_id) DO UPDATE SET
        discord_tag=excluded.discord_tag,
        player_name=excluded.player_name,
        nickname=excluded.nickname,
        updated_at=excluded.updated_at;
    `);
    stmt.run({ id: discordId, tag: discordTag, pname: playerName, nick: nickname, now });
  } catch (e) {
    // fallback for older sqlite behaviour
    const exists = db.prepare('SELECT 1 FROM players WHERE discord_id = ?').get(discordId);
    if (exists) {
      db.prepare('UPDATE players SET discord_tag=?, player_name=?, nickname=?, updated_at=? WHERE discord_id=?')
        .run(discordTag, playerName, nickname, now, discordId);
    } else {
      db.prepare('INSERT INTO players(discord_id, discord_tag, player_name, nickname, updated_at) VALUES (?,?,?,?,?)')
        .run(discordId, discordTag, playerName, nickname, now);
    }
  }
}

function selectAllPlayers() {
  return db.prepare('SELECT discord_id, discord_tag, player_name, nickname, score, updated_at FROM players ORDER BY discord_tag').all();
}

/* ---------- ニックネーム生成ユーティリティ（score固定割当） ---------- */
// score→セパレータ（ループしない：最後の絵文字を超えたら最後を使う）
function getSeparatorForScoreFixed(score) {
  const s = Number(score) || 0;
  if (s <= 5) return '・';
  if (s <= 20) return '∺';
  if (s <= 40) return '🥉';
  if (s <= 60) return '🥈';
  if (s <= 80) return '🥇';

  const extras = ['🏅','🎖️','🏆','🛡️','👑','🦍']; // 81-100,101-120,...
  const index = Math.floor((s - 81) / 20);
  if (index < 0) return extras[0];
  if (index >= extras.length) return extras[extras.length - 1];
  return extras[index];
}

function makeNicknameByScoreFixed(username, playerName, score) {
  const sep = getSeparatorForScoreFixed(score);
  const base = `${username}${sep}${playerName}`;
  return base.slice(0, 32);
}

/* ---------- スコア保存＋ニック更新ロジック ---------- */
async function setScoreAndUpdateNickFixed(member, score, playerName) {
  if (!member) throw new Error('member_required');
  if (!member.manageable) throw new Error('unmanageable_member');
  const safePlayer = String(playerName || '').replace(/\r?\n/g, ' ').trim();
  const newNick = makeNicknameByScoreFixed(member.user.username, safePlayer, score);
  await member.setNickname(newNick, `setscore ${score}`);
  upsertPlayerSync(member.id, `${member.user.username}#${member.user.discriminator}`, safePlayer, newNick);
  // store score & updated_at
  try {
    db.prepare('UPDATE players SET score = ?, updated_at = ? WHERE discord_id = ?').run(score, new Date().toISOString(), member.id);
  } catch (e) {
    db.prepare('INSERT OR REPLACE INTO players(discord_id, discord_tag, player_name, nickname, updated_at, score) VALUES (?,?,?,?,?,?)')
      .run(member.id, `${member.user.username}#${member.user.discriminator}`, safePlayer, newNick, new Date().toISOString(), score);
  }
  return newNick;
}

async function bulkUpdateNicknamesByScoreFixed(guild) {
  await guild.members.fetch();
  const rows = db.prepare('SELECT discord_id, player_name, score FROM players').all();
  let success = 0, failed = 0;
  for (const r of rows) {
    const member = await guild.members.fetch(r.discord_id).catch(() => null);
    if (!member) { failed++; continue; }
    if (!member.manageable) { failed++; continue; }
    const playerName = r.player_name || '';
    const score = Number(r.score || 0);
    const newNick = makeNicknameByScoreFixed(member.user.username, playerName, score);
    try {
      await member.setNickname(newNick, 'bulk update by score');
      db.prepare('UPDATE players SET nickname = ?, updated_at = ? WHERE discord_id = ?')
        .run(newNick, new Date().toISOString(), r.discord_id);
      success++;
      await new Promise(rp => setTimeout(rp, 800)); // rate-limit 緩和
    } catch (e) {
      failed++;
    }
  }
  return { success, failed };
}

/* ---------- コマンド読み込み（commands/ フォルダ） ---------- */
const commandsPath = path.join(__dirname, 'commands');
const clientCommands = new Map();
if (fs.existsSync(commandsPath)) {
  const files = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
  for (const file of files) {
    try {
      const cmd = require(path.join(commandsPath, file));
      if (cmd && cmd.data && typeof cmd.execute === 'function') {
        clientCommands.set(cmd.data.name, cmd);
      } else {
        console.warn('Invalid command file (skip):', file);
      }
    } catch (e) {
      console.error(`Failed to load command file ${file}`, e);
    }
  }
}

/* ---------- ギルドコマンド登録 ---------- */
async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);
  const toRegister = [];
  for (const cmd of clientCommands.values()) toRegister.push(cmd.data.toJSON());
  try {
    console.log(`Registering ${toRegister.length} commands to guild ${GUILD_ID}...`);
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: toRegister });
    console.log('Commands registered.');
  } catch (e) {
    console.error('Failed to register commands', e);
  }
}

/* ---------- Discord クライアント ---------- */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: ['MESSAGE','REACTION','USER']
});

client.once('ready', async () => {
  console.log('Ready as', client.user.tag);
  await registerCommands();

  // 初期 DB 同期（メンバーが DB にいなければ登録。ニックは変更しない）
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.members.fetch();
    for (const [id, member] of guild.members.cache) {
      const tag = `${member.user.username}#${member.user.discriminator}`;
      try {
        upsertPlayerSync(id, tag, null, member.nickname || null);
      } catch (e) {
        console.warn('initial insert failed for', id, e.message);
      }
    }
    console.log('Initial DB sync done.');
  } catch (e) {
    console.error('Initial DB sync error', e);
  }
});
// === announcement scheduler loop ===
// テーブル announcements を使って定期アナウンスを送る軽量スケジューラ。
// ready が終わったあたりで実行される想定（ここではファイル中の ready ブロック直後に設置）。
// 1分毎に next_run をチェックして該当があれば送信し、next_run を再計算して更新します。

// ensure announcements table exists (safe to call multiple times)
db.exec(`
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT,
    channel_id TEXT,
    message TEXT,
    announce_type TEXT,
    start_date TEXT,
    period_days INTEGER,
    weekdays TEXT,
    next_run TEXT,
    enabled INTEGER DEFAULT 1,
    created_at TEXT,
    updated_at TEXT
  );
`);
// === 初期テンプレートの自動シード (announcement_templates) ===
// ready 内の初期 DB 同期が完了した直後に配置してください
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS announcement_templates (
      key TEXT PRIMARY KEY,
      title TEXT,
      message TEXT,
      extra_start TEXT,
      extra_period INTEGER,
      extra_weekdays TEXT
    );

    CREATE TABLE IF NOT EXISTS announcement_bindings (
      guild_id TEXT,
      key TEXT,
      channel_id TEXT,
      enabled INTEGER DEFAULT 1,
      PRIMARY KEY (guild_id, key)
    );
  `);

  // デフォルトテンプレート（配布したい文面をここに追加）
  const seedStmts = [
    {
      key: 'shop_update',
      title: 'ギルドショップ更新',
      message: '@everyone 皆様！ギルドショップ更新の時間となりました！ぜひご確認ください！'
    },
    {
      key: 'explore_warning',
      title: 'ギルド探索終了警告',
      message: '@everyone あと2日でギルド探索終了です！終わっていないかたは気を付けて！'
    },
    {
      key: 'expedition_end',
      title: '遠征第一段階終了日',
      message: '@everyone 本日遠征第一段階終了日！'
    },
    {
      key: 'wars_start',
      title: 'ギルド対戦開始',
      message: '@everyone ギルド対戦が始まっています！'
    }
  ];

  const insert = db.prepare(`
    INSERT OR IGNORE INTO announcement_templates (key, title, message, extra_start, extra_period, extra_weekdays)
    VALUES (@key, @title, @message, @extra_start, @extra_period, @extra_weekdays)
  `);

  const now = new Date().toISOString();
  for (const s of seedStmts) {
    insert.run({
      key: s.key,
      title: s.title,
      message: s.message,
      extra_start: null,
      extra_period: null,
      extra_weekdays: null
    });
  }

  console.log('announcement_templates seeded (if missing)');
} catch (e) {
  console.error('Failed to seed announcement_templates', e);
}

// helper to send a single announcement row (returns true on success)
async function sendAnnouncementRow(r) {
  try {
    const ch = await client.channels.fetch(r.channel_id).catch(() => null);
    if (!ch || typeof ch.send !== 'function') {
      console.warn('[announce] channel not found or not sendable', r.channel_id);
      return false;
    }
    // send with everyone mention allowed (DB could include a flag to change this)
    await ch.send({ content: r.message, allowedMentions: { parse: ['everyone'] } }).catch((e) => {
      console.error('[announce] send failed', r.id, e);
    });
    return true;
  } catch (e) {
    console.error('[announce] unexpected send error', r.id, e);
    return false;
  }
}

// scheduler loop: check every minute
setInterval(async () => {
  try {
    const now = new Date().toISOString();
    const rows = db.prepare('SELECT * FROM announcements WHERE enabled=1 AND next_run <= ?').all(now);
    for (const r of rows) {
      try {
        const ok = await sendAnnouncementRow(r);
        // compute next_run based on type; if cannot compute, disable the row
        let next = null;
        if (r.announce_type === 'periodic') {
          if (r.start_date && r.period_days) next = nextRunForPeriodic(r.start_date, Number(r.period_days));
        } else if (r.announce_type === 'weekly') {
          if (r.weekdays) next = nextRunForWeekly(r.weekdays);
        }
        if (!next) {
          // 無効化してログを残す
          db.prepare('UPDATE announcements SET enabled=0, updated_at=? WHERE id=?').run(new Date().toISOString(), r.id);
          console.log('[announce] disabled id (no next):', r.id);
        } else {
          db.prepare('UPDATE announcements SET next_run=?, updated_at=? WHERE id=?').run(next, new Date().toISOString(), r.id);
          console.log('[announce] scheduled next for id', r.id, next);
        }
        // slight pause to avoid bursts
        await new Promise(res => setTimeout(res, 300));
      } catch (e) {
        console.error('[announce] per-row error', r.id, e);
      }
    }
  } catch (e) {
    console.error('[announce] loop error', e);
  }
}, 60 * 1000);
// 互換性のためのエイリアス（既存コマンドからの呼び出しに対応）
function makeNickname(username, playerName) {
  // スコアが指定なしで呼ばれるケースのため、score を 0 として扱う
  return makeNicknameByScoreFixed(username, playerName, 0);
}
/* ---------- dbHelpers を interaction に渡す ---------- */
const dbHelpers = {
  upsertPlayerSync,
  selectAllPlayers,
  sanitizeNick: s => (s ? String(s).replace(/\r?\n/g, ' ').trim() : ''),
  makeNicknameByScoreFixed,
  setScoreAndUpdateNickFixed,
  bulkUpdateNicknamesByScoreFixed,
  makeNickname,
};

/* ---------- interaction handler ---------- */
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const command = clientCommands.get(interaction.commandName);
  if (!command) return;

  // optional admin role gate
  if (ADMIN_ROLE_ID && !interaction.member.roles.cache.has(ADMIN_ROLE_ID)) {
    await interaction.reply({ content: '管理ロールが必要です。', ephemeral: true });
    return;
  }

  try {
    await command.execute(interaction, { dbHelpers, db, makeNicknameByScoreFixed, upsertPlayerSync });
  } catch (e) {
    console.error('Command execution error', e);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `内部エラー: ${e.message}` });
      } else {
        await interaction.reply({ content: `内部エラー: ${e.message}`, ephemeral: true });
      }
    } catch (er) {
      console.error('Failed to notify interaction error', er);
    }
  }
});
// Reaction handler: messageReactionAdd
// より堅牢でデバッグしやすい messageReactionAdd ハンドラ
// Reaction handler: messageReactionAdd
client.on('messageReactionAdd', async (reaction, user) => {
  try {
    if (user.bot) return;

    // partial 対応
    if (reaction.partial) {
      try { await reaction.fetch(); } catch (e) { console.error('[DBG] fetch reaction failed', e); return; }
    }
    if (reaction.message && reaction.message.partial) {
      try { await reaction.message.fetch(); } catch (e) { console.error('[DBG] fetch message failed', e); return; }
    }

    const msg = reaction.message;
    if (!msg || !msg.guild) {
      console.log('[DBG] reaction on non-guild message, ignoring');
      return;
    }

    console.log('[DBG] reaction add:', {
      messageId: msg.id,
      channelId: msg.channelId,
      guildId: msg.guild.id,
      emoji: reaction.emoji.id ? `${reaction.emoji.name}:${reaction.emoji.id}` : reaction.emoji.name,
      userId: user.id,
      isPartial: !!(reaction.partial || msg.partial)
    });

    // daily_messages チェック
    const daily = db.prepare('SELECT message_id FROM daily_messages WHERE message_id = ?').get(msg.id);
    if (!daily) {
      console.log('[DBG] message not registered as daily:', msg.id);
      return;
    }

    const today = jstDateYMD(); // JST YYYY-MM-DD

    // ensure daily_checks table exists
    db.exec(`
      CREATE TABLE IF NOT EXISTS daily_checks (
        guild_id TEXT,
        message_id TEXT,
        user_id TEXT,
        date TEXT,
        PRIMARY KEY (message_id, user_id, date)
      );
    `);

    // debug before state
    console.log('[DBG] before daily_checks exists:',
      db.prepare('SELECT 1 FROM daily_checks WHERE message_id=? AND user_id=? AND date=?').get(msg.id, user.id, today));
    console.log('[DBG] before players row:',
      db.prepare('SELECT discord_id, score, player_name, nickname FROM players WHERE discord_id=?').get(user.id));

    // transaction: insert check + increment score

    // ensure daily_checks table exists (keeps your existing CREATE)
    db.exec(`
      CREATE TABLE IF NOT EXISTS daily_checks (
        guild_id TEXT,
        message_id TEXT,
        user_id TEXT,
        date TEXT,
        PRIMARY KEY (message_id, user_id, date)
      );
    `);

    // atomic transaction: try to insert a daily_checks row; only when inserted, increment score
    const doCheckAndInc = db.transaction((messageId, userId, discordTag, guildId) => {
      const ins = db.prepare('INSERT OR IGNORE INTO daily_checks(message_id, user_id, date, guild_id) VALUES (?, ?, ?, ?)').run(messageId, userId, today, guildId);
      if (ins.changes === 0) {
        return { checked: false };
      }

      const row = db.prepare('SELECT score, player_name, nickname FROM players WHERE discord_id = ?').get(userId) || {};
      const cur = (row && Number.isFinite(Number(row.score))) ? Math.floor(Number(row.score)) : 0;
      const next = cur + 1;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO players(discord_id, discord_tag, player_name, nickname, updated_at, score)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(discord_id) DO UPDATE SET
          score = excluded.score,
          updated_at = excluded.updated_at;
      `).run(userId, discordTag, row.player_name || '', row.nickname || '', now, next);

      return { checked: true, prev: cur, next };
    });

    let txnResult;
    try {
      txnResult = doCheckAndInc(msg.id, user.id, `${user.username}#${user.discriminator}`, msg.guild.id);
      if (!txnResult.checked) {
        console.log('[DBG] already checked today, skip increment');
        try { await reaction.users.remove(user.id); } catch (err) { /* ignore */ }
      } else {
        console.log('[DBG] score updated:', { prev: txnResult.prev, next: txnResult.next });
      }
    } catch (e) {
      console.error('[DBG] unexpected transaction error:', e);
    }
    // feedback marker
    try {
      const marker = await msg.react('✅').catch(()=>null);
      setTimeout(() => {
        const r = msg.reactions.cache.get('✅');
        if (r) r.remove().catch(()=>{});
      }, 2500);
    } catch (e) { /* ignore */ }
  } catch (err) {
    console.error('[DBG] messageReactionAdd handler fatal:', err);
  }
});

console.log('BOT_TOKEN present:', !!process.env.BOT_TOKEN, 'len=', (process.env.BOT_TOKEN||'').length, 'prefix=', (process.env.BOT_TOKEN||'').slice(0,4));
client.login(BOT_TOKEN);