// checkRolePos.js
require('dotenv').config();
const { Client, GatewayIntentBits } = require('discord.js');

const BOT_TOKEN = process.env.BOT_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const TARGET_MEMBER_ID = process.env.TARGET_MEMBER_ID || 1421789401410703420;

if (!BOT_TOKEN || !GUILD_ID || !TARGET_MEMBER_ID) {
  console.error('Please set BOT_TOKEN, GUILD_ID and TARGET_MEMBER_ID in .env or edit the file.');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

client.once('ready', async () => {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.members.fetch(); // キャッシュを埋める

    const me = await guild.members.fetch(client.user.id);
    const member = await guild.members.fetch(TARGET_MEMBER_ID);

    const myTop = me.roles.highest;
    const memberTop = member.roles.highest;

    console.log('Bot user:', client.user.tag);
    console.log('Bot top role:', myTop.name, 'position=', myTop.position);
    console.log('Target user:', `${member.user.tag} (${member.id})`);
    console.log('Target top role:', memberTop.name, 'position=', memberTop.position);

    console.log('Bot has ManageNicknames permission on guild roles:', me.roles.cache.some(r => r.permissions.has('ManageNicknames')));
    console.log('Target is guild owner:', guild.ownerId === member.id);
    console.log('Target manageable by bot (GuildMember.manageable):', member.manageable);

    // 詳細なロール一覧（上位順）を表示（役に立つ場合のみ）
    console.log('\nGuild roles (top -> bottom):');
    guild.roles.cache
      .sort((a, b) => b.position - a.position)
      .forEach(r => {
        console.log(`  [pos=${r.position}] ${r.name} (${r.id})`);
      });

    client.destroy();
    process.exit(0);
  } catch (e) {
    console.error('Error checking roles:', e);
    client.destroy();
    process.exit(1);
  }
});

client.login(BOT_TOKEN).catch(err => {
  console.error('Login failed:', err);
  process.exit(1);
});