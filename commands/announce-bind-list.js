const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('announce-bind-list')
    .setDescription('List bindings for this guild (which template → which channel)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, { db }) {
    await interaction.deferReply({ ephemeral: true });
    db.exec(`
      CREATE TABLE IF NOT EXISTS announcement_templates (key TEXT PRIMARY KEY, title TEXT, message TEXT);
      CREATE TABLE IF NOT EXISTS announcement_bindings (guild_id TEXT, key TEXT, channel_id TEXT, enabled INTEGER DEFAULT 1, PRIMARY KEY (guild_id, key));
    `);

    const rows = db.prepare('SELECT b.key, t.title, b.channel_id, b.enabled FROM announcement_bindings b LEFT JOIN announcement_templates t ON b.key = t.key WHERE b.guild_id = ?').all(interaction.guildId);
    if (!rows || rows.length === 0) return interaction.editReply({ content: 'このサーバーのバインドはありません。' });

    const lines = rows.map(r => `key:${r.key} title:${r.title || ''} ch:<#${r.channel_id}> ${r.enabled ? 'enabled' : 'disabled'}`);
    return interaction.editReply({ content: lines.join('\n') });
  }
};