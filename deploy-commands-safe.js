// deploy-commands-safe.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');

const BOT_TOKEN = process.env.BOT_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!BOT_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Please set BOT_TOKEN, CLIENT_ID and GUILD_ID in .env');
  process.exit(1);
}

const commands = [];
const badFiles = [];
const commandsPath = path.join(__dirname, 'commands');

if (fs.existsSync(commandsPath)) {
  const files = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
  for (const file of files) {
    const filePath = path.join(commandsPath, file);
    try {
      const cmd = require(filePath);
      if (cmd && cmd.data && typeof cmd.data.toJSON === 'function') {
        commands.push(cmd.data.toJSON());
      } else {
        console.warn('Invalid command file (skipped):', file);
      }
    } catch (err) {
      console.error('Failed to load command file (skipped):', file, err && err.message ? err.message : err);
      badFiles.push({ file, error: String(err) });
    }
  }
} else {
  console.warn('commands folder not found.');
}

if (commands.length === 0) {
  console.log('No command modules loaded, registering minimal built-in commands');
  commands.push({ name: 'goodpanel', description: 'Good ボタンを表示する' }, { name: 'score', description: '自分のSCOREを確認する' });
}

const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);

(async () => {
  try {
    console.log(`Registering ${commands.length} commands to guild ${GUILD_ID}...`);
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('Commands registered successfully.');
    if (badFiles.length) {
      console.log('Some command files were skipped (fix them and re-run):');
      badFiles.forEach(b => console.log('-', b.file, '=>', b.error));
    }
    process.exit(0);
  } catch (err) {
    console.error('Failed to register commands', err);
    process.exit(1);
  }
})();