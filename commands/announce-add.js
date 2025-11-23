const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

// Helpers: next-run 計算（JST 基準の 00:00 を想定）
function toJstDate(dateStr) {
  // expects YYYY-MM-DD
  return new Date(dateStr + 'T00:00:00+09:00');
}
function nextRunForPeriodic(startDateStr, periodDays) {
  const start = toJstDate(startDateStr);
  const now = new Date();
  let candidate = new Date(start);
  while (candidate <= now) candidate = new Date(candidate.getTime() + periodDays * 24 * 3600 * 1000);
  return candidate.toISOString();
}
function nextRunForWeekly(weekdaysCsv) {
  const days = (weekdaysCsv || '').split(',').map(s=>Number(s)).filter(n=>Number.isFinite(n));
  if (!days.length) return null;
  const now = new Date();
  // search next 14 days for next matching weekday using JST day
  for (let i=0;i<14;i++) {
    const cand = new Date(now.getTime() + i * 24*3600*1000);
    const jst = new Date(cand.getTime() + 9*3600*1000);
    if (days.includes(jst.getDay())) {
      // return candidate at 00:00 JST converted to ISO UTC
      const utcMillis = Date.UTC(jst.getFullYear(), jst.getMonth(), jst.getDate(), 0,0,0) - 9*3600*1000;
      return new Date(utcMillis).toISOString();
    }
  }
  return null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('announce-add')
    .setDescription('Register a periodic or weekly announcement to a channel')
    .addChannelOption(opt => opt.setName('channel').setDescription('Target channel').setRequired(true))
    .addStringOption(opt => opt.setName('message').setDescription('Message to send (can include @everyone)').setRequired(true))
    .addStringOption(opt => opt.setName('type').setDescription('periodic or weekly').setRequired(true)
      .addChoices({ name: 'periodic', value: 'periodic' }, { name: 'weekly', value: 'weekly' }))
    .addStringOption(opt => opt.setName('start_date').setDescription('YYYY-MM-DD start date (for periodic)').setRequired(false))
    .addIntegerOption(opt => opt.setName('period_days').setDescription('Period in days (for periodic)').setRequired(false))
    .addStringOption(opt => opt.setName('weekdays').setDescription('Comma list of weekdays 0-6 (0=Sun,1=Mon... for weekly)').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, { db }) {
    await interaction.deferReply({ ephemeral: true });

    const channel = interaction.options.getChannel('channel', true);
    const message = interaction.options.getString('message', true).trim();
    const type = interaction.options.getString('type', true);
    const startDate = interaction.options.getString('start_date', false);
    const periodDays = interaction.options.getInteger('period_days', false);
    const weekdays = interaction.options.getString('weekdays', false);

    // basic validation
    if (type === 'periodic') {
      if (!startDate || !periodDays) {
        return interaction.editReply({ content: 'periodic を選んだ場合、start_date と period_days を指定してください。' });
      }
      // validate date simple
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        return interaction.editReply({ content: 'start_date は YYYY-MM-DD 形式で指定してください。' });
      }
    } else if (type === 'weekly') {
      if (!weekdays) {
        return interaction.editReply({ content: 'weekly を選んだ場合、weekdays を指定してください（例: 3 または 5,6,0）。' });
      }
      if (!/^[0-6](?:,[0-6])*$/.test(weekdays)) {
        return interaction.editReply({ content: 'weekdays は 0-6 のカンマ区切りで指定してください（例: 5,6,0）。' });
      }
    } else {
      return interaction.editReply({ content: 'type は periodic か weekly のいずれかです。' });
    }

    // ensure announcements table exists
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

    // compute next_run
    let nextRun = null;
    if (type === 'periodic') {
      nextRun = nextRunForPeriodic(startDate, periodDays);
    } else {
      nextRun = nextRunForWeekly(weekdays);
    }
    if (!nextRun) {
      return interaction.editReply({ content: 'next_run を計算できませんでした。入力を確認してください。' });
    }

    const nowIso = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO announcements
        (guild_id, channel_id, message, announce_type, start_date, period_days, weekdays, next_run, enabled, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    const info = stmt.run(interaction.guildId, channel.id, message, type, startDate || null, periodDays || null, weekdays || null, nextRun, nowIso, nowIso);
    const id = info.lastInsertRowid;

    return interaction.editReply({ content: `登録しました（ID: ${id}）。最初の通知は ${nextRun} に実行されます。` });
  }
};