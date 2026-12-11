import { createHmac, randomBytes, scryptSync, pbkdf2Sync, timingSafeEqual } from 'node:crypto';

const COOKIE = '__Host-vitalife_admin';
const TTL = 8 * 60 * 60;
const statuses = ['consultar', 'disponible', 'agotado'];
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (data, status = 200, extra = {}) => Response.json(data, { status, headers: { ...headers, ...extra } });
const fail = (message, status) => Object.assign(new Error(message), { status });
const equal = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
}
export function validHash(value) { return /^(?:scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}|pbkdf2\$600000\$[a-f0-9]{32}\$[a-f0-9]{64})$/.test(value || ''); }
export function checkPassword(password, value) {
  if (!validHash(value) || typeof password !== 'string' || password.length > 256) return false;
  if (value.startsWith('pbkdf2$')) {
    const [, iterations, salt, expected] = value.split('$');
    return equal(pbkdf2Sync(password, Buffer.from(salt, 'hex'), Number(iterations), 32, 'sha256').toString('hex'), expected);
  }
  const [, salt, expected] = value.split('$');
  return equal(scryptSync(password, salt, 64).toString('hex'), expected);
}
function signature(value, secret) { return createHmac('sha256', secret).update(value).digest('base64url'); }
export function issueSession(secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ expires: now + TTL * 1000, nonce: randomBytes(24).toString('hex') })).toString('base64url');
  return `${payload}.${signature(payload, secret)}`;
}
export function authenticated(request, secret, now = Date.now()) {
  if (!validHash(secret)) return false;
  const cookie = (request.headers.get('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(COOKIE + '='));
  if (!cookie) return false;
  const token = cookie.slice(COOKIE.length + 1);
  if (token.length > 1024) return false;
  const [payload, mac, extra] = token.split('.');
  if (!payload || !mac || extra || !equal(signature(payload, secret), mac)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return Number.isFinite(data.expires) && data.expires > now && data.expires <= now + TTL * 1000;
  } catch { return false; }
}
export function validateFields(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('La ficha no es válida.', 400);
  const allowed = ['price', 'lensWidth', 'bridge', 'temple', 'availability'];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw fail('Hay campos no permitidos.', 400);
  const out = {};
  for (const [key, min, max] of [['price',0,100000], ['lensWidth',20,90], ['bridge',5,40], ['temple',80,200]]) {
    const value = input[key] ?? null;
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001)) throw fail(`Revisa el valor de ${key}.`, 400);
    out[key] = value;
  }
  out.availability = input.availability ?? 'consultar';
  if (!statuses.includes(out.availability)) throw fail('La disponibilidad no es válida.', 400);
  return out;
}
function requireOrigin(request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) throw fail('Abre el panel desde la misma página de Vitalife.', 403);
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw fail('Formato no permitido.', 415);
}
async function readBody(request) {
  if (Number(request.headers.get('content-length')) > 4096) throw fail('Solicitud demasiado grande.', 413);
  const body = await request.text();
  if (Buffer.byteLength(body) > 4096) throw fail('Solicitud demasiado grande.', 413);
  try { return JSON.parse(body); } catch { throw fail('Revisa los datos enviados.', 400); }
}

// Dependencias inyectadas para probar autorización, persistencia y conflictos sin servicios externos.
export function createHandler({ store, ids, secret = () => process.env.VITALIFE_ADMIN_PASSWORD_HASH, clock = () => Date.now() }) {
  async function load() {
    const entry = await store().getWithMetadata('catalog', { type: 'json' });
    return { items: entry?.data?.items || {}, revision: entry?.etag || null };
  }
  async function loginAttempt(ip) {
    const key = 'login/' + createHmac('sha256', secret()).update(ip || 'unknown').digest('hex');
    for (let i = 0; i < 5; i++) {
      const entry = await store().getWithMetadata(key, { type: 'json' });
      const current = entry?.data;
      const active = current && clock() - current.start < 15 * 60 * 1000;
      if (active && current.count >= 8) throw fail('Demasiados intentos. Espera 15 minutos antes de volver a entrar.', 429);
      const next = { start: active ? current.start : clock(), count: active ? current.count + 1 : 1 };
      const result = await store().setJSON(key, next, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
      if (result.modified) return;
    }
    throw fail('Espera un momento y vuelve a intentarlo.', 429);
  }
  return async (request, context = {}) => {
    try {
      const url = new URL(request.url), action = url.searchParams.get('action') || 'public';
      const method = request.method;
      if (action === 'public' && method === 'GET') return json(await load());
      const configured = validHash(secret());
      if (!configured) return json({ configured: false, error: 'El panel está preparado. Falta activar tu contraseña privada en Netlify.' }, 503);
      if (action === 'session' && method === 'GET') return json({ configured: true, authenticated: authenticated(request, secret(), clock()) });
      if (action === 'login' && method === 'POST') {
        requireOrigin(request);
        const body = await readBody(request);
        await loginAttempt(context.ip);
        if (!checkPassword(body.password, secret())) throw fail('La contraseña no es correcta.', 401);
        return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${issueSession(secret(), clock())}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL}` });
      }
      if (!authenticated(request, secret(), clock())) throw fail('Tu sesión terminó. Vuelve a entrar.', 401);
      if (action === 'logout' && method === 'POST') {
        requireOrigin(request);
        return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
      }
      if (action === 'list' && method === 'GET') return json(await load());
      if (action === 'save' && method === 'POST') {
        requireOrigin(request);
        const body = await readBody(request);
        if (!ids.includes(body.id)) throw fail('No se encontró ese armazón.', 400);
        if (body.revision !== null && typeof body.revision !== 'string') throw fail('Recarga la ficha antes de guardar.', 400);
        const fields = validateFields(body.fields), current = await load();
        if (body.revision !== current.revision) throw fail('Hay cambios guardados desde otro dispositivo. Recarga el panel y vuelve a editar.', 409);
        const items = { ...current.items, [body.id]: { ...fields, updatedAt: new Date(clock()).toISOString() } };
        const result = await store().setJSON('catalog', { items }, current.revision ? { onlyIfMatch: current.revision } : { onlyIfNew: true });
        if (!result.modified) throw fail('Otra edición se guardó al mismo tiempo. Recarga el panel.', 409);
        return json(await load());
      }
      return json({ error: 'Acción no disponible.' }, 405, { Allow: 'GET, POST' });
    } catch (error) {
      if (!error.status) console.error('Catalog administration storage operation failed');
      return json({ error: error.status ? error.message : 'No se pudo conectar con el catálogo. Intenta de nuevo; tus datos no se han borrado.' }, error.status || 503);
    }
  };
}
