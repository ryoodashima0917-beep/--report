// list-commands.js
const fs = require('fs');
const path = require('path');

const commandsPath = path.join(__dirname, 'commands');
if (!fs.existsSync(commandsPath)) {
  console.error('commands フォルダが見つかりません:', commandsPath);
  process.exit(1);
}

const files = fs.existsSync(commandsPath) ? fs.readdirSync(commandsPath).filter(f => f.endsWith('.js')) : [];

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
    console.error('Failed to load command file (skipped):', file, err.message);
  }
}

for (const [name, arr] of map.entries()) {
  console.log(`${name}  -> ${arr.join(', ')}`);
}