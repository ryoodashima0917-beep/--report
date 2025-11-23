const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('announce-bind')
    .setDescription('Bind a built-in announcement template to a channel (create/replace binding)')
    .addStringOption(o => o.setName('template').setDescription('Template key (e.g. shop_update)').setRequired(true))
    .addChannelOption(o => o.setName('channel').setDescription('Target channel').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  async execute(interaction, { db }) {
    await interaction.deferReply({ ephemeral: true });
    const key = interaction.options.getString('template', true);
    const channel = interaction.options.getChannel('channel', true);

    // ensure tables exist
    db.exec(`
      CREATE TABLE IF NOT EXISTS announcement_templates (key TEXT PRIMARY KEY, title TEXT, message TEXT);
      CREATE TABLE IF NOT EXISTS announcement_bindings (guild_id TEXT, key TEXT, channel_id TEXT, enabled INTEGER DEFAULT 1, PRIMARY KEY (guild_id, key));
    `);

    const tpl = db.prepare('SELECT key, title FROM announcement_templates WHERE key = ?').get(key);
    if (!tpl) return interaction.editReply({ content: `テンプレート '${key}' が見つかりません。テンプレート一覧を /announce-bind-list-templates で確認してください。` });

    db.prepare(`
      INSERT INTO announcement_bindings (guild_id, key, channel_id, enabled)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(guild_id, key) DO UPDATE SET channel_id = excluded.channel_id, enabled = 1
    `).run(interaction.guildId, key, channel.id);

    return interaction.editReply({ content: `テンプレート **${key}** を <#${channel.id}> に紐付けました（上書き可）。` });
  }
};