const { SlashCommandBuilder, PermissionsBitField } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('schedule-clear')
    .setDescription('メモリ上の全スケジュールをクリアする'),
  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: '管理者のみ実行可', ephemeral: true });
    }
    interaction.client.scheduler.schedules.clear();
    await interaction.reply({ content: '全スケジュールをクリアしました（メモリ上）', ephemeral: true });
  }
};