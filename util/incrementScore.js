// utils/incrementScore.js
// 前提: 同一ファイル内か context で `db`, `makeNicknameByScoreFixed` が使える
async function incrementScoreByOne(member) {
  if (!member) throw new Error('member_required');

  // 現在値を安全に取得
  const row = db.prepare('SELECT score, player_name FROM players WHERE discord_id = ?').get(member.id);
  const current = (row && row.score != null && Number.isFinite(Number(row.score))) ? Math.floor(Number(row.score)) : 0;
  const next = current + 1;

  const playerName = (row && row.player_name) ? row.player_name : '';

  // 事前にステートメントを作成しておく（パフォーマンス向上）
  const upsertStmt = db.prepare(`
    INSERT INTO players(discord_id, discord_tag, player_name, nickname, updated_at, score)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(discord_id) DO UPDATE SET
      discord_tag=excluded.discord_tag,
      player_name=excluded.player_name,
      nickname=excluded.nickname,
      updated_at=excluded.updated_at,
      score=excluded.score;
  `);

  const tx = db.transaction((discordId, discordTag, pname, nick, scoreVal, now) => {
    upsertStmt.run(discordId, discordTag, pname, nick, now, scoreVal);
  });

  const newNick = makeNicknameByScoreFixed(member.user.username, playerName, next);
  const now = new Date().toISOString();

  // 実行（トランザクションは同期的にコミットされる）
  tx(member.id, `${member.user.username}#${member.user.discriminator}`, playerName, newNick, next, now);

  // Discord のニックネーム変更は失敗することがあるので保護
  if (member.manageable) {
    try {
      await member.setNickname(newNick, 'increment score +1');
    } catch (err) {
      // ログだけ残して処理は続ける（権限や階層で失敗する可能性）
      console.warn('Failed to set nickname for', member.id, err && err.message ? err.message : err);
    }
  }

  return { previous: current, next, nickname: newNick };
}

module.exports = { incrementScoreByOne };