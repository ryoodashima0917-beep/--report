const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('announce-remove')
    .setDescription('Remove an announcement by ID')
    .addIntegerOption(opt => opt.setName('id').setDescription('Announcement ID').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, { db }) {
    await interaction.deferReply({ ephemeral: true });
    const id = interaction.options.getInteger('id', true);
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

    const row = db.prepare('SELECT * FROM announcements WHERE id = ? AND guild_id = ?').get(id, interaction.guildId);
    if (!row) {
      return interaction.editReply({ content: `ID ${id} が見つかりません。` });
    }

    db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    return interaction.editReply({ content: `ID ${id} を削除しました（チャンネル <#${row.channel_id}> の登録）。` });
  }
};