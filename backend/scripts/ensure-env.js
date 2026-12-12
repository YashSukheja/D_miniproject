// Creates backend/.env from .env.example on first setup (works on Windows, macOS and Linux).
const fs = require('fs');
const path = require('path');
const env = path.join(__dirname, '..', '.env');
if (!fs.existsSync(env)) {
  fs.copyFileSync(path.join(__dirname, '..', '.env.example'), env);
  console.log('Created backend/.env from .env.example');
}
