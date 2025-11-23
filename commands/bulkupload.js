const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
// 旧: const csvParse = require('csv-parse/lib/sync');
// 代替: シンプルなCSVヘッダ付きパーサ
function parseCsvTextToRecords(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
  if (lines.length === 0) return [];
  const headers = lines.shift().split(',').map(h => h.trim());
  return lines.map(line => {
    const cols = line.split(',');
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = (cols[i] !== undefined) ? cols[i].trim() : '';
    }
    return obj;
  });
}
module.exports = {
  data: new SlashCommandBuilder()
    .setName('bulkupload')
    .setDescription('Upload CSV (discordId,discordTag,playerName) as attachment to bulk update')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames),

  async execute(interaction, { dbHelpers }) {
    await interaction.deferReply({ ephemeral: true });
    const channel = interaction.channel;
    const fetched = await channel.messages.fetch({ limit: 30 });
    const msgWithAttachment = fetched.find(m => m.attachments && m.attachments.size > 0 && m.author.discord_id === interaction.user.discord_id);
    if (!msgWithAttachment) {
      await interaction.editReply('このチャンネルであなたが添付したCSVが見つかりません。先にCSVをアップロードしてください。');
      return;
    }
    const attachment = msgWithAttachment.attachments.first();
    const url = attachment.url;
    const resp = await fetch(url);
    if (!resp.ok) {
      await interaction.editReply('添付ファイルのダウンロードに失敗しました。');
      return;
    }
    const text = await resp.text();
    const records = parseCsvTextToRecords(text);
    let success = 0, failed = 0;
    const errors = [];
    for (const row of records) {
      const discordId = String(row.discordId || row.discord_id || row.discord_id || '').trim();
      const playerName = String(row.playerName || row.player_name || row.player || '').trim();
      if (!discordId || !playerName) {
        failed++; errors.push(`欠損: ${JSON.stringify(row)}`); continue;
      }
      const member = await interaction.guild.members.fetch(discordId).catch(() => null);
      if (!member) { failed++; errors.push(`メンバー未検出: ${discordId}`); continue; }
      if (!member.manageable) { failed++; errors.push(`変更不可: ${discordId}`); continue; }
      try {
        const safe = dbHelpers.sanitizeNick(playerName);
        const newNick = dbHelpers.makeNickname(member.user.username, safe);
        await member.setNickname(newNick, 'bulk upload');
        dbHelpers.upsertPlayerSync(discordId, `${member.user.username}#${member.user.discriminator}`, safe, newNick);
        success++;
        await new Promise(r => setTimeout(r, 800));
      } catch (e) {
        failed++; errors.push(`エラー ${discordId}: ${e.message}`);
      }
    }
    let reply = `一括更新完了: 成功 ${success}, 失敗 ${failed}`;
    if (errors.length) reply += `\nエラー例:\n${errors.slice(0,10).join('\n')}`;
    await interaction.editReply(reply);
  }
};