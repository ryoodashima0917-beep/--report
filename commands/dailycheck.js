// commands/dailycheck.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dailycheck')
    .setDescription('Create a daily check message in the specified channel. Users react once per day to gain +1 score')
    .addChannelOption(opt => opt
      .setName('channel')
      .setDescription('Target channel to post the daily check message')
      .setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  /**
   * execute(interaction, context)
   * context: { dbHelpers, db }
   */
  async execute(interaction, { dbHelpers = {}, db = null }) {
    await interaction.deferReply({ ephemeral: true });

    const channel = interaction.options.getChannel('channel', true);
    // only allow text-based channels
    if (!channel || !channel.isTextBased()) {
      await interaction.editReply('テキストチャンネルを指定してください。');
      return;
    }

    // Check bot can send messages and add reactions in that channel
    const botMember = await interaction.guild.members.fetch(interaction.client.user.id).catch(() => null);
    if (!botMember) {
      await interaction.editReply('Bot メンバーが取得できませんでした。');
      return;
    }
    const mePerms = channel.permissionsFor(botMember);
    if (!mePerms || !mePerms.has(['ViewChannel','SendMessages','AddReactions','ReadMessageHistory'])) {
      await interaction.editReply('ボットにそのチャンネルでの SendMessages, AddReactions, ReadMessageHistory 権限が必要です。');
      return;
    }

    // Create the "daily check" message content
    const content = '本日もDiscordに訪れていただきありがとうございます‼  — このメッセージにリアクションすると本日のスコアが +1 されます（1日1回まで）';
    try {
      const sent = await channel.send({ content });
      // add a default reaction (thumbs up)
      await sent.react('👍');

      // persist the daily-message record to DB for the guild
      // Table schema: daily_messages(guild_id TEXT, channel_id TEXT, message_id TEXT, created_at TEXT)
      if (db && typeof db.prepare === 'function') {
        try {
          db.exec(`
          CREATE TABLE IF NOT EXISTS daily_checks (
            guild_id   TEXT,
            message_id TEXT,
            user_id    TEXT,
            date       TEXT,
            PRIMARY KEY (message_id, user_id, date)
          );
          `);

          db.prepare(`
            INSERT INTO daily_messages(guild_id, channel_id, message_id, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(message_id) DO UPDATE SET
              channel_id=excluded.channel_id,
              guild_id=excluded.guild_id,
              created_at=excluded.created_at;
          `).run(interaction.guildId, channel.id, sent.id, new Date().toISOString());
        } catch (e) {
          console.warn('DB write failed for daily_messages', e.message);
        }
      }

      await interaction.editReply(`デイリーメッセージを ${channel} に作成しました（message id: ${sent.id}）。ユーザーはリアクションで1日1回スコアが増えます。`);
    } catch (err) {
      console.error('dailycheck send error', err);
      await interaction.editReply(`メッセージ送信に失敗しました: ${err.message || String(err)}`);
    }
  }
};