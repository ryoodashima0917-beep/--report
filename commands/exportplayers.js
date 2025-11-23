// commands/setplayer.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setplayer')
    .setDescription('Set or update a member\'s player name and sync nickname')
    .addUserOption(opt => opt
      .setName('member')
      .setDescription('Target member')
      .setRequired(true))
    .addStringOption(opt => opt
      .setName('playername')
      .setDescription('Player name to set')
      .setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames),

  /**
   * execute(interaction, context)
   * context: { dbHelpers, db, upsertPlayerSync, makeNicknameByScoreFixed }
   */
  async execute(interaction, { dbHelpers = {}, db = null, upsertPlayerSync = null, makeNicknameByScoreFixed = null }) {
    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser('member', true);
    const playerNameRaw = interaction.options.getString('playername', true);
    const playerName = String(playerNameRaw).replace(/\r?\n/g, ' ').trim();

    // fetch member
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
      await interaction.editReply('指定したメンバーが見つかりません。');
      return;
    }

    if (!member.manageable) {
      await interaction.editReply('このメンバーのニックネームを変更できません（Botの権限またはロール順の問題）。');
      return;
    }

    try {
      // ニックネーム生成優先順:
      // 1) dbHelpers.makeNickname (互換)
      // 2) makeNicknameByScoreFixed (score 未使用で playerName 優先)
      // 3) フォールバック実装（'・'セパレータ、playerName を必ず残す）
      let newNick;
      if (dbHelpers && typeof dbHelpers.makeNickname === 'function') {
        newNick = dbHelpers.makeNickname(member.user.username, playerName);
      } else if (typeof makeNicknameByScoreFixed === 'function') {
        newNick = makeNicknameByScoreFixed(member.user.username, playerName, 0);
      } else {
        // fallback: preserve playerName, trim username from the left if needed
        const MAX = 32;
        const sep = '・';
        const tail = `${sep}${playerName}`;
        if (tail.length >= MAX) {
          newNick = tail.slice(0, MAX);
        } else {
          const avail = MAX - tail.length;
          let usr = String(member.user.username || '').replace(/\r?\n/g, ' ').trim();
          if (usr.length > avail) usr = usr.slice(0, avail);
          newNick = `${usr}${tail}`;
        }
      }

      // apply nickname
      await member.setNickname(newNick, `setplayer by ${interaction.user.tag}`);

      // persist DB: prefer dbHelpers.upsertPlayerSync, then upsertPlayerSync param, then raw SQL
      if (dbHelpers && typeof dbHelpers.upsertPlayerSync === 'function') {
        try {
          dbHelpers.upsertPlayerSync(member.id, `${member.user.username}#${member.user.discriminator}`, playerName, newNick);
        } catch (e) {
          // ignore and fallback to direct DB below
        }
      } else if (typeof upsertPlayerSync === 'function') {
        try {
          upsertPlayerSync(member.id, `${member.user.username}#${member.user.discriminator}`, playerName, newNick);
        } catch (e) { /* ignore */ }
      }

      if (db && typeof db.prepare === 'function') {
        try {
          db.prepare(`
            INSERT INTO players(discord_id, discord_tag, player_name, nickname, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(discord_id) DO UPDATE SET
              discord_tag=excluded.discord_tag,
              player_name=excluded.player_name,
              nickname=excluded.nickname,
              updated_at=excluded.updated_at;
          `).run(member.id, `${member.user.username}#${member.user.discriminator}`, playerName, newNick, new Date().toISOString());
        } catch (e) {
          // older sqlite fallback
          const exists = db.prepare('SELECT 1 FROM players WHERE discord_id = ?').get(member.id);
          if (exists) {
            db.prepare('UPDATE players SET discord_tag=?, player_name=?, nickname=?, updated_at=? WHERE discord_id=?')
              .run(`${member.user.username}#${member.user.discriminator}`, playerName, newNick, new Date().toISOString(), member.id);
          } else {
            db.prepare('INSERT INTO players(discord_id, discord_tag, player_name, nickname, updated_at) VALUES (?,?,?,?,?)')
              .run(member.id, `${member.user.username}#${member.user.discriminator}`, playerName, newNick, new Date().toISOString());
          }
        }
      }

      await interaction.editReply(`プレイヤー名を設定しました: ${newNick}`);
    } catch (err) {
      console.error('setplayer error', err);
      await interaction.editReply(`エラーが発生しました: ${err.message || String(err)}`);
    }
  }
};