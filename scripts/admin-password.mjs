import { emitKeypressEvents } from 'node:readline';
import { writeFile } from 'node:fs/promises';
import { hashPassword } from '../netlify/lib/catalog-admin.mjs';

if (!process.stdin.isTTY) throw new Error('Abre este comando en una terminal interactiva.');
emitKeypressEvents(process.stdin);
async function hidden(prompt) {
  process.stdout.write(prompt);
  process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise(resolve => {
    let value = '';
    function keypress(text, key) {
      if (key.ctrl && key.name === 'c') process.exit(1);
      if (key.name === 'return') { process.stdin.off('keypress', keypress); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); resolve(value); }
      else if (key.name === 'backspace') value = value.slice(0,-1);
      else if (text && !key.ctrl && value.length < 256) value += text;
    }
    process.stdin.on('keypress', keypress);
  });
}
const first = await hidden('Nueva contraseña privada (mínimo 12 caracteres; no se mostrará): ');
const second = await hidden('Repite la contraseña: ');
if (first.length < 12 || first !== second) throw new Error('La contraseña debe coincidir y tener al menos 12 caracteres.');
await writeFile('.env.admin-activation', `VITALIFE_ADMIN_PASSWORD_HASH='${hashPassword(first)}'\n`, { mode: 0o600 });
console.log('Preparado .env.admin-activation para importar en Netlify. La contraseña no se ha guardado en texto. No compartas este archivo ni lo subas a GitHub.');
