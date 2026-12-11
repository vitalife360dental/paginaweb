import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { createHandler, hashPassword, issueSession, validateFields, authenticated } from '../netlify/lib/catalog-admin.mjs';

const secret = hashPassword('prueba-privada-mas-de-14-caracteres');
const origin = 'https://vitalife.example';
const fields = { price:85.5,lensWidth:52,bridge:18,temple:140,availability:'disponible' };
function setup() {
  let version = 0; const values = new Map();
  const store = {
    async getWithMetadata(key) { const v = values.get(key); return v ? structuredClone(v) : null; },
    async setJSON(key,data,options={}) {
      const before = values.get(key);
      if ((options.onlyIfNew && before) || (options.onlyIfMatch && options.onlyIfMatch !== before?.etag)) return { modified:false };
      values.set(key,{data:structuredClone(data),etag:String(++version)}); return {modified:true};
    }
  };
  return { handler:createHandler({ store:()=>store, ids:['OP-001','OP-002'], secret:()=>secret }), values };
}
function request(action, {body, token, requestOrigin=origin}={}) {
  return new Request(`${origin}/.netlify/functions/catalog?action=${action}`, {method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','Origin':requestOrigin}:{}),...(token?{cookie:'__Host-vitalife_admin='+token}:{})},body:body?JSON.stringify(body):undefined});
}
test('la lectura pública no permite escribir ni expone claves privadas', async()=>{
  const {handler,values}=setup();
  const rejected=await handler(request('save',{body:{id:'OP-001',fields,revision:null}}));
  assert.equal(rejected.status,401);assert.equal(values.size,0);
  const response=await handler(request('public'));assert.deepEqual(await response.json(),{items:{},revision:null});
});
test('sin contraseña configurada falla cerrado',async()=>{
  const handler=createHandler({store:()=>{throw Error('No debería escribir');},ids:['OP-001'],secret:()=>undefined});
  assert.equal((await handler(request('login',{body:{password:'cualquier cosa'}}))).status,503);
  assert.equal((await handler(request('save',{body:{id:'OP-001',fields}}))).status,503);
});
test('acepta el formato de activación del navegador sin guardar la contraseña',async()=>{
  const salt='0123456789abcdef0123456789abcdef', password='clave-de-activacion-privada';
  const digest=pbkdf2Sync(password,Buffer.from(salt,'hex'),600000,32,'sha256').toString('hex');
  const configured=`pbkdf2$600000$${salt}$${digest}`;
  const { checkPassword, validHash }=await import('../netlify/lib/catalog-admin.mjs');
  assert.equal(validHash(configured),true);assert.equal(checkPassword(password,configured),true);assert.equal(checkPassword('otra',configured),false);
});
test('inicio de sesión y cookie segura; token alterado o vencido rechazado',async()=>{
  const {handler}=setup();
  assert.equal((await handler(request('login',{body:{password:'incorrecta'}}),{ip:'prueba'})).status,401);
  const response=await handler(request('login',{body:{password:'prueba-privada-mas-de-14-caracteres'}}),{ip:'prueba'});
  assert.equal(response.status,200);const cookie=response.headers.get('set-cookie');
  for(const flag of ['HttpOnly','Secure','SameSite=Strict'])assert.ok(cookie.includes(flag));
  const token=cookie.split(';')[0].split('=')[1];assert.equal(authenticated(request('list',{token}),secret),true);
  assert.equal(authenticated(request('list',{token:token+'x'}),secret),false);
  assert.equal(authenticated(request('list',{token:issueSession(secret,Date.now()-9*60*60*1000)}),secret),false);
});
test('impide solicitudes cruzadas y limita intentos de contraseña',async()=>{
  const {handler}=setup();
  assert.equal((await handler(request('save',{body:{id:'OP-001',fields,revision:null},token:issueSession(secret),requestOrigin:'https://otra.example'}))).status,403);
  for(let i=0;i<8;i++)assert.equal((await handler(request('login',{body:{password:'incorrecta'}}),{ip:'bloqueada'})).status,401);
  assert.equal((await handler(request('login',{body:{password:'incorrecta'}}),{ip:'bloqueada'})).status,429);
});
test('valida campos numéricos y no acepta HTML ni campos arbitrarios',()=>{
  assert.deepEqual(validateFields(fields),fields);
  for(const bad of [{...fields,price:-1},{...fields,price:'<script>'},{...fields,bridge:100},{...fields,availability:'<img>'},{...fields,role:'admin'}])assert.throws(()=>validateFields(bad));
  assert.equal(validateFields({...fields,price:0}).price,0);
  assert.deepEqual(validateFields({}),{price:null,lensWidth:null,bridge:null,temple:null,availability:'consultar'});
});
test('guarda, recupera desde otro dispositivo y detecta edición obsoleta',async()=>{
  const {handler}=setup();const token=issueSession(secret);
  const saved=await handler(request('save',{token,body:{id:'OP-001',fields,revision:null}}));assert.equal(saved.status,200);
  const state=await saved.json();assert.ok(state.revision);
  const secondDevice=await (await handler(request('public'))).json();assert.equal(secondDevice.items['OP-001'].price,85.5);
  const stale=await handler(request('save',{token,body:{id:'OP-001',fields:{...fields,price:95},revision:null}}));assert.equal(stale.status,409);
  const fresh=await handler(request('save',{token,body:{id:'OP-002',fields:{...fields,price:90},revision:state.revision}}));assert.equal(fresh.status,200);
  const after=await (await handler(request('public'))).json();assert.equal(after.items['OP-001'].price,85.5);assert.equal(after.items['OP-002'].price,90);
});
test('dos guardados concurrentes nunca se sobrescriben silenciosamente',async()=>{
  const {handler}=setup();const token=issueSession(secret);
  const responses=await Promise.all([85,90].map(price=>handler(request('save',{token,body:{id:'OP-001',fields:{...fields,price},revision:null}}))));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
});
