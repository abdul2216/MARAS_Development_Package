import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {makePool,migrate,asTenant,checkRuntime,tx} from '../db.mjs';
import {passwordHash} from '../auth.mjs';
import {createApp} from '../http.mjs';
const adminURL=process.env.TEST_PG_ADMIN_URL, runtimeURL=process.env.TEST_PG_RUNTIME_URL;
if(!adminURL||!runtimeURL)throw Error('TEST_PG_ADMIN_URL and TEST_PG_RUNTIME_URL must specify an ephemeral local Postgres database');
for(const uri of [adminURL,runtimeURL]){
 const u=new URL(uri);
 assert.match(u.pathname,/^\/maras_stage_test_[a-z0-9]+$/);
 assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'Tests are restricted to local PostgreSQL');
}
assert.equal(new URL(adminURL).pathname,new URL(runtimeURL).pathname);
test('PostgreSQL and HTTP staging integration',async t=>{
 const pool=makePool(adminURL),db=makePool(runtimeURL);
 t.after(()=>Promise.all([pool.end(),db.end()]));
 await migrate(pool);await migrate(pool);
 await pool.query(await readFile(new URL('../grants.sql',import.meta.url),'utf8'));
 const password=randomBytes(24).toString('base64url'),hash=await passwordHash(password);
 const f=await tx(pool,async c=>{
  const {rows:[a,b]}=await c.query("INSERT INTO maras_service.organization(name) VALUES('مؤسسة تجريبية أ'),('مؤسسة تجريبية ب') RETURNING id");
  await c.query("SELECT set_config('maras.org_id',$1,true)",[a.id]);
  const {rows:[pa,denied]}=await c.query("INSERT INTO maras_service.property(org_id,name) VALUES($1,'عقار ألف'),($1,'عقار بلا تفويض') RETURNING id",[a.id]);
  await c.query("SELECT set_config('maras.org_id',$1,true)",[b.id]);
  const {rows:[pb]}=await c.query("INSERT INTO maras_service.property(org_id,name) VALUES($1,'عقار باء') RETURNING id",[b.id]);
  const {rows:[ownA,otherA]}=await c.query("INSERT INTO maras_service.account(org_id,email,password_hash,role) VALUES($1,'worker-a@example.test',$2,'REQUESTER'),($1,'other-a@example.test',$2,'REQUESTER'),($1,'ops-a@example.test',$2,'OPERATIONS_AGENT'),($3,'ops-b@example.test',$2,'OPERATIONS_AGENT') RETURNING id",[a.id,hash,b.id]);
  await c.query("SELECT set_config('maras.org_id',$1,true)",[a.id]);
  await c.query('INSERT INTO maras_service.property_grant(org_id,account_id,property_id) VALUES($1,$2,$3),($1,$4,$3)',[a.id,ownA.id,pa.id,otherA.id]);
  return {a,b,pa,denied,pb,ownA};
 });
 const dbversion=(await db.query("SHOW server_version")).rows[0].server_version;
 t.diagnostic('PostgreSQL '+dbversion);
 await t.test('runtime role is non-owner, RLS requires context and denies cross-tenant SQL reads',async()=>{
  await checkRuntime(db);await assert.rejects(()=>checkRuntime(pool));
  assert.equal((await db.query('SELECT id FROM maras_service.property')).rowCount,0);
  assert.equal((await asTenant(db,{org_id:f.a.id},c=>c.query('SELECT id FROM maras_service.property WHERE id=$1',[f.pb.id]))).rowCount,0);
 });
 const origin='http://127.0.0.1:41999',server=createApp(db,{origin,secure:false}).listen(0,'127.0.0.1');
 await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 async function call(path,{cookie='',data,key,originOverride=origin}={}){
  const h={};if(cookie)h.Cookie=cookie;if(key)h['Idempotency-Key']=key;
  if(data){h.Origin=originOverride;h['Content-Type']='application/json'}
  const r=await fetch(base+path,{method:data?'POST':'GET',headers:h,...(data?{body:JSON.stringify(data)}:{})});return{status:r.status,body:await r.json(),headers:r.headers};
 }
 const logs={};
 async function login(email){const r=await call('/api/login',{data:{email,password}});assert.equal(r.status,200);const c=r.headers.get('set-cookie');assert.match(c,/HttpOnly; SameSite=Strict/);return c.split(';')[0]}
 let record,rb;
 await t.test('unauthenticated and cross-origin requests are rejected; wrong credentials are generic',async()=>{
  assert.equal((await call('/api/requests')).status,401);
  assert.equal((await call('/api/login',{originOverride:'https://example.test',data:{email:'worker-a@example.test',password}})).status,403);
  const wrong=await call('/api/login',{data:{email:'worker-a@example.test',password:'This-is-not-your-password!'}});
  const missing=await call('/api/login',{data:{email:'missing@example.test',password:'This-is-not-your-password!'}});
  assert.equal(wrong.status,401);assert.deepEqual(wrong.body,missing.body);
  logs.a=await login('worker-a@example.test');logs.other=await login('other-a@example.test');logs.oa=await login('ops-a@example.test');logs.ob=await login('ops-b@example.test');
 });
 const sample={propertyId:f.pa.id,subject:'ضعف التبريد',description:'هذا وصف طويل بما يكفي للتجربة فقط',category:'hvac',priority:'NORMAL',danger:false};
 await t.test('requester sees assigned property only; creation is durable and retry-safe',async()=>{
  const prop=await call('/api/properties',{cookie:logs.a});assert.deepEqual(prop.body.properties.map(x=>x.id),[f.pa.id]);
  for(const pid of [f.denied.id,f.pb.id])assert.equal((await call('/api/requests',{cookie:logs.a,data:{...sample,propertyId:pid},key:randomUUID()})).status,404);
  assert.equal((await call('/api/requests',{cookie:logs.a,data:{...sample,danger:true},key:randomUUID()})).status,400);
  const key=randomUUID(), attempts=await Promise.all([1,2].map(()=>call('/api/requests',{cookie:logs.a,data:sample,key})));
  assert.deepEqual(attempts.map(x=>x.status).sort(),[200,201]);record=attempts[0].body;assert.equal(record.id,attempts[1].body.id);
  assert.equal((await call('/api/requests',{cookie:logs.a,data:{...sample,subject:'تعديل العنوان'},key})).status,409);
  const saved=await call('/api/requests/'+record.id,{cookie:logs.oa});assert.equal(saved.body.state,'NEW');assert.equal(saved.body.events.length,1);
 });
 await t.test('cross-tenant and cross-user reads/writes are isolated',async()=>{
  rb=(await call('/api/requests',{cookie:logs.ob,data:{...sample,propertyId:f.pb.id,subject:'طلب مؤسسة باء'},key:randomUUID()})).body;
  for(const cookie of [logs.ob,logs.other]){
   assert.equal((await call('/api/requests/'+record.id,{cookie})).status,404);
   assert.equal((await call('/api/requests/'+record.id+'/state',{cookie,data:{from:'NEW',state:'TRIAGE'}})).status,404);
  }
  assert.equal((await call('/api/requests/'+rb.id,{cookie:logs.oa})).status,404);
  assert.deepEqual((await call('/api/requests',{cookie:logs.ob})).body.requests.map(x=>x.id),[rb.id]);
  assert.equal((await call('/api/requests/'+record.id+'/state',{cookie:logs.a,data:{from:'NEW',state:'TRIAGE'}})).status,403);
 });
 await t.test('flow requires approval, report, requester acceptance, and rejects stale writes',async()=>{
  const p='/api/requests/'+record.id+'/state';
  const change=(state,from,extra={},cookie=logs.oa)=>call(p,{cookie,data:{state,from,...extra}});
  assert.equal((await change('IN_PROGRESS','NEW')).status,409);
  assert.equal((await change('TRIAGE','NEW')).status,200);
  assert.equal((await change('TRIAGE','NEW')).status,409);
  assert.equal((await change('IN_PROGRESS','TRIAGE')).status,409);
  assert.equal((await change('IN_PROGRESS','TRIAGE',{approvalReference:'PILOT-APPROVAL-01'})).status,409);
  const quotePath='/api/requests/'+record.id+'/quotes';
  const quote=(previousVersion,extra={},cookie=logs.oa)=>call(quotePath,{cookie,data:{scope:'نطاق اختبار إصلاح التكييف',labor:'١٥٠٫٢٥',materials:'49.75',previousVersion,...extra}});
  assert.equal((await quote(0,{},logs.a)).status,403);
  assert.equal((await quote(0,{},logs.ob)).status,404);
  assert.equal((await quote(0,{labor:'-5'})).status,400);
  const first=await quote(0);
  assert.equal(first.status,200);assert.equal(first.body.version,1);assert.equal(first.body.total_minor,20000);
  const approve=(q,extra={},cookie=logs.a)=>call(quotePath+'/'+q.id+'/approve',{cookie,data:{accepted:true,totalMinor:q.total_minor,...extra}});
  assert.equal((await approve(first.body,{},logs.oa)).status,403);
  assert.equal((await approve(first.body,{},logs.other)).status,404);
  assert.equal((await approve(first.body,{totalMinor:123})).status,400);
  assert.equal((await approve(first.body)).status,200);
  assert.equal((await quote(0)).status,409);
  const v2=await quote(1,{materials:'59.75'});
  assert.equal(v2.body.total_minor,21000);assert.equal(v2.body.version,2);
  assert.equal((await approve(first.body)).status,409);
  assert.equal((await change('IN_PROGRESS','TRIAGE')).status,409);
  assert.equal((await approve(v2.body)).status,200);
  assert.equal((await approve(v2.body)).status,200);
  await pool.query("UPDATE maras_service.quote SET expires_at=now()-interval '1 minute' WHERE id=$1",[v2.body.id]);
  assert.equal((await approve(v2.body)).status,409);
  assert.equal((await change('IN_PROGRESS','TRIAGE')).status,409);
  const v3=await quote(2,{materials:'59.75'});assert.equal(v3.body.version,3);
  assert.equal((await approve(v3.body)).status,200);
  await assert.rejects(()=>asTenant(db,{org_id:f.a.id},c=>c.query('UPDATE maras_service.quote SET scope=$1 WHERE id=$2',['عبث بالعرض',v2.body.id])),/permission denied/);
  assert.equal((await change('IN_PROGRESS','TRIAGE')).status,200);
  const audited=(await call('/api/requests/'+record.id,{cookie:logs.a})).body;
  assert.equal(audited.events.at(-1).quote_id,v3.body.id);assert.equal(audited.quotes[2].total_minor,20000);
  assert.equal((await change('AWAITING_ACCEPTANCE','IN_PROGRESS')).status,400);
  assert.equal((await change('AWAITING_ACCEPTANCE','IN_PROGRESS',{report:'تم اختبار البلاغ في بيئة تجريبية'})).status,200);
  assert.equal((await change('COMPLETED','AWAITING_ACCEPTANCE',{accepted:true})).status,403);
  assert.equal((await change('COMPLETED','AWAITING_ACCEPTANCE',{accepted:false},logs.a)).status,400);
  assert.equal((await change('COMPLETED','AWAITING_ACCEPTANCE',{accepted:true},logs.a)).status,200);
  assert.equal((await call('/api/requests/'+record.id,{cookie:logs.a})).body.events.length,5);
 });
 await t.test('browser login, quote approval across sessions, start gate and logout',{skip:!process.env.TEST_CHROMIUM_BIN},async()=>{
  // Use a second test server and match Origin to its assigned loopback port.
  let pageURL;
  const web=createApp(db,{expectedOrigin:()=>pageURL,secure:false});
  web.listen(0,'127.0.0.1');await once(web,'listening');
  pageURL='http://127.0.0.1:'+web.address().port;
  try{
   const script=fileURLToPath(new URL('./browser_smoke.py',import.meta.url));
   const child=spawn('python',[script],{stdio:['pipe','inherit','inherit']});
   child.stdin.end(JSON.stringify({url:pageURL,email:'worker-a@example.test',password}));
   const [code]=await once(child,'exit');assert.equal(code,0);
  }finally{web.closeAllConnections();await new Promise(resolve=>web.close(resolve))}
 });
 await t.test('logout revokes token and disabling user invalidates an existing login',async()=>{
  assert.equal((await call('/api/logout',{cookie:logs.a,data:{}})).status,200);
  assert.equal((await call('/api/me',{cookie:logs.a})).status,401);
  await pool.query("UPDATE maras_service.account SET active=false WHERE email='ops-b@example.test'");
  assert.equal((await call('/api/me',{cookie:logs.ob})).status,401);
 });
});
