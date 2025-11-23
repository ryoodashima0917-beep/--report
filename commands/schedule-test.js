const { SlashCommandBuilder, PermissionsBitField } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('schedule-test')
    .setDescription('テスト用スケジュールを登録する（メモリ上）')
    .addChannelOption(opt => opt.setName('channel').setDescription('送信先チャンネル').setRequired(true))
    .addStringOption(opt => opt.setName('type').setDescription('shop / explore_end / expedition_stage1_end / guild_battle').setRequired(true))
    .addIntegerOption(opt => opt.setName('next_in_sec').setDescription('何秒後に最初の通知を出すか（テスト用）').setRequired(true))
    .addIntegerOption(opt => opt.setName('interval_days').setDescription('再スケジュール間隔（日単位、0=単発）').setRequired(false)),
  async execute(interaction) {
    // 権限チェック
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild) && !interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: '権限が必要です（Manage Guild / Administrator）', ephemeral: true });
    }

    const channel = interaction.options.getChannel('channel');
    const type = interaction.options.getString('type');
    const nextInSec = interaction.options.getInteger('next_in_sec');
    const intervalDays = interaction.options.getInteger('interval_days') || 0;

    if (!channel.isTextBased()) return interaction.reply({ content: 'テキスト送信可能なチャンネルを指定してください', ephemeral: true });

    const contentMap = {
      shop: '@everyone 皆様！ギルドショップ更新の時間となりました！ぜひご確認ください！',
      explore_end: '@everyone あと2日でギルド探索終了です！終わっていないかたは気を付けて！',
      expedition_stage1_end: '本日遠征第一段階終了日！',
      guild_battle: 'ギルド対戦が始まっています！'
    };
    const message = contentMap[type] || `TEST: ${type}`;

    const id = `${type}-${Date.now()}`;
    const nextRun = new Date(Date.now() + Math.max(1000, nextInSec * 1000));

    // client.scheduler にアクセスして登録
    interaction.client.scheduler.scheduleSend(id, {
      guildId: interaction.guildId,
      channelId: channel.id,
      type,
      nextRun,
      intervalDays,
      message
    });

    await interaction.reply({ content: `スケジュール登録しました: id=${id} nextInSec=${nextInSec} intervalDays=${intervalDays}`, ephemeral: true });
  }
};