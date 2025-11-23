// commands/setscore.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setscore')
    .setDescription('Set SCORE for a member and update nickname according to score rules')
    .addUserOption(opt => opt.setName('member').setDescription('Target member').setRequired(true))
    .addIntegerOption(opt => opt.setName('score').setDescription('Score (integer)').setRequired(true))
    .addStringOption(opt => opt.setName('playername').setDescription('Optional player name to use (overrides DB)'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames),

  async execute(interaction, { dbHelpers, db }) {
    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser('member', true);
    const score = interaction.options.getInteger('score', true);
    const playerNameOpt = interaction.options.getString('playername', false);

    // basic validation
    const safeScore = Number.isFinite(score) ? Math.floor(score) : null;
    if (safeScore === null || safeScore < 0) {
      await interaction.editReply('スコアは 0 以上の整数で指定してください。');
      return;
    }

    // fetch member from guild
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
      await interaction.editReply('指定したメンバーが見つかりません。');
      return;
    }
    if (!member.manageable) {
      await interaction.editReply('このメンバーのニックネームを変更できません（Botのロールが不足しています）。');
      return;
    }

    // determine playerName: option > DB > empty
    let playerName = '';
    if (playerNameOpt) {
      playerName = playerNameOpt;
    } else {
      try {
        const row = db.prepare('SELECT player_name FROM players WHERE discord_id = ?').get(member.id);
        playerName = (row && row.player_name) ? row.player_name : '';
      } catch (e) {
        // ignore, use empty
        playerName = '';
      }
    }

    try {
      const newNick = await dbHelpers.setScoreAndUpdateNickFixed(member, safeScore, playerName);
      await interaction.editReply(`スコアを ${safeScore} に設定し、ニックネームを更新しました: ${newNick}`);
    } catch (e) {
      console.error('setscore error', e);
      await interaction.editReply(`エラーが発生しました: ${e.message}`);
    }
  }
};