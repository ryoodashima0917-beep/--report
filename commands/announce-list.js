const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('announce-list')
    .setDescription('List announcements for a guild or a channel')
    .addChannelOption(opt => opt.setName('channel').setDescription('Filter by channel').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, { db }) {
    await interaction.deferReply({ ephemeral: true });
    // ensure table exists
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

    const channel = interaction.options.getChannel('channel', false);
    let rows;
    if (channel) {
      rows = db.prepare('SELECT * FROM announcements WHERE guild_id = ? AND channel_id = ? ORDER BY id').all(interaction.guildId, channel.id);
    } else {
      rows = db.prepare('SELECT * FROM announcements WHERE guild_id = ? ORDER BY id').all(interaction.guildId);
    }

    if (!rows || rows.length === 0) {
      return interaction.editReply({ content: '該当する登録はありません。' });
    }

    const lines = rows.map(r => {
      const enabled = r.enabled ? 'enabled' : 'disabled';
      const type = r.announce_type || 'unknown';
      const cfg = type === 'periodic' ? `start:${r.start_date} every:${r.period_days}d` : `weekdays:${r.weekdays}`;
      return `ID:${r.id} [${enabled}] ch:<#${r.channel_id}> type:${type} next:${r.next_run} cfg:${cfg}\nmsg: ${r.message}`;
    });

    // split into chunks if too long
    const out = lines.join('\n\n');
    return interaction.editReply({ content: out.length > 1900 ? out.slice(0, 1900) + '\n... (truncated)' : out });
  }
};