'use strict';
const form = document.getElementById('activation-form');
const status = document.getElementById('activation-message');
let configText = '';
const hex = data => [...new Uint8Array(data)].map(x => x.toString(16).padStart(2,'0')).join('');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const password = document.getElementById('new-password').value;
  if (password.length < 12 || password !== document.getElementById('repeat-password').value) { status.textContent = 'Las contraseñas deben coincidir y tener al menos 12 caracteres.'; return; }
  const button = document.getElementById('prepare');button.disabled = true;status.textContent = 'Preparando tu acceso privado…';
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const result = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},key,256);
    configText = `VITALIFE_ADMIN_PASSWORD_HASH='pbkdf2$600000$${hex(salt)}$${hex(result)}'`;
    form.reset();form.hidden = true;document.getElementById('activation-result').hidden = false;
    status.textContent = 'Preparado. Falta activar esta configuración en Netlify.';
  } catch { status.textContent = 'Abre esta pantalla desde la dirección segura de la web para preparar tu acceso.'; }
  finally { button.disabled = false; }
});
document.getElementById('copy-config').addEventListener('click',async()=>{
  try { await navigator.clipboard.writeText(configText);status.textContent='Configuración copiada. Pégala únicamente en tu cuenta de Netlify.'; }
  catch { status.textContent='El navegador bloqueó la copia. Permite copiar al portapapeles e inténtalo de nuevo.'; }
});
