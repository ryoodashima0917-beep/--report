const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('announce-unbind')
    .setDescription('Remove a binding for this guild (by template key)')
    .addStringOption(o => o.setName('template').setDescription('Template key').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, { db }) {
    await interaction.deferReply({ ephemeral: true });
    const key = interaction.options.getString('template', true);

    db.exec(`
      CREATE TABLE IF NOT EXISTS announcement_bindings (guild_id TEXT, key TEXT, channel_id TEXT, enabled INTEGER DEFAULT 1, PRIMARY KEY (guild_id, key));
    `);
    const row = db.prepare('SELECT * FROM announcement_bindings WHERE guild_id = ? AND key = ?').get(interaction.guildId, key);
    if (!row) return interaction.editReply({ content: `テンプレート '${key}' のバインドは見つかりません。` });

    db.prepare('DELETE FROM announcement_bindings WHERE guild_id = ? AND key = ?').run(interaction.guildId, key);
    return interaction.editReply({ content: `テンプレート '${key}' のバインドを解除しました（チャンネル <#${row.channel_id}> との紐付けを削除）。` });
  }
};