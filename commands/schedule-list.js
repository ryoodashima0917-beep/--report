const { SlashCommandBuilder, PermissionsBitField } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('schedule-list')
    .setDescription('メモリ上のスケジュール一覧を表示する'),
  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) && !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: '権限が必要です（Manage Guild / Administrator）', ephemeral: true });
    }
    const map = interaction.client.scheduler.schedules;
    const lines = [];
    for (const [id, s] of map.entries()) {
      lines.push(`${id} ${s.type} ch:${s.channelId} next:${s.nextRun.toISOString()} intDays:${s.intervalDays || 0}`);
    }
    await interaction.reply({ content: lines.length ? lines.join('\n') : 'スケジュールはありません', ephemeral: true });
  }
};