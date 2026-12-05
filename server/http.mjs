import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {asTenant,tx} from './db.mjs';
import {minorSar,listQuotes,createQuote,approveQuote} from './quotes.mjs';
import {digest, newToken, normalizeEmail,readToken,sessionCookie,sessionMax,verifyPassword} from './auth.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const categories=new Set(['general','plumbing','electrical','hvac']);
const priority=new Set(['NORMAL','HIGH']);
const publicFiles={'/':['server.html','text/html; charset=utf-8'],'/stage.mjs':['stage.mjs','text/javascript; charset=utf-8']};
const commonFiles={'/style.css':['style.css','text/css'],'/icon.svg':['icon.svg','image/svg+xml']};
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const msg={
 400:'المدخلات غير صالحة.',401:'سجّل الدخول أولًا.',403:'هذا الإجراء غير مسموح.',404:'العنصر غير موجود.',
 409:'الحالة تغيّرت أو أن الإجراء غير متاح الآن.',413:'حجم الطلب أكبر من المسموح.',415:'صيغة الطلب غير مدعومة.',429:'محاولات كثيرة. جرّب لاحقًا.',503:'الخدمة غير متاحة مؤقتًا.'
};
class HttpError extends Error{constructor(code,message=msg[code]){super(message);this.code=code}}
const fail=(code,message)=>{throw new HttpError(code,message)};
const text=v=>typeof v==='string'?v.trim():'';
const canManage=u=>['ORG_ADMIN','OPERATIONS_AGENT'].includes(u.role);
const loginError='البريد أو كلمة المرور غير صحيحة.';
const projectCols='id,seq,property_id,author_id,subject,description,category,priority,state,report,created_at';
const STATES={NEW:['TRIAGE'],TRIAGE:['IN_PROGRESS'],IN_PROGRESS:['AWAITING_ACCEPTANCE'],AWAITING_ACCEPTANCE:['IN_PROGRESS','COMPLETED']};
const json=(res,code,data,extra={})=>{res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(data))};
async function body(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415);
 if(Number(req.headers['content-length'])>8192)fail(413);
 const parts=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>8192)fail(413);parts.push(chunk)}
 try{const d=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!d||Object.getPrototypeOf(d)!==Object.prototype)fail(400);return d}catch{fail(400)}
}
export function createApp(pool,{origin,expectedOrigin=()=>origin,secure,time=()=>Date.now()}){
 let doingLogin=0;
 const attempts=new Map();
 function throttle(k,max,ms){
  const now=time();if(attempts.size>1000){for(const [k,a] of attempts)if(a.until<=now)attempts.delete(k);if(attempts.size>4000&&!attempts.has(k))fail(429)}
  const old=attempts.get(k);const a=old?.until>now?old:{n:0,until:now+ms};
  a.n++;attempts.set(k,a);if(a.n>max)fail(429);
 }
 async function identity(req){
  const token=readToken(req.headers.cookie,secure);if(!token)return null;
  const {rows:[u]}=await pool.query(`SELECT a.id,a.org_id,a.role,a.email,o.name AS org FROM maras_service.login_session s
    JOIN maras_service.account a ON a.id=s.account_id JOIN maras_service.organization o ON o.id=a.org_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active`,[digest(token)]);
  return u??null;
 }
 return createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192},async(req,res)=>{
 try{
  const path=(req.url??'').split('?')[0];
  if(secure)res.setHeader('Strict-Transport-Security','max-age=15552000');
  if((req.method==='GET'||req.method==='HEAD')&&(Object.hasOwn(publicFiles,path)||Object.hasOwn(commonFiles,path))){
   const [file,mime]=publicFiles[path]??commonFiles[path];
   const bytes=await readFile(new URL((publicFiles[path]?'./public/':'../pilot/public/')+file,import.meta.url));
   res.writeHead(200,{...headers,'Content-Type':mime});res.end(req.method==='HEAD'?undefined:bytes);return;
  }
  if(req.method==='GET'&&path==='/healthz'){await pool.query('SELECT 1');return json(res,200,{ok:true})}
  if(req.method==='POST'&&(!expectedOrigin()||req.headers.origin!==expectedOrigin()))fail(403);
  if(req.method==='POST'&&path==='/api/login'){
   const d=await body(req),email=normalizeEmail(d.email),ip=req.socket.remoteAddress??'local';
   throttle('addr:'+ip,60,600000);throttle('email:'+digest(email),8,600000);
   if(doingLogin>=3)fail(429);doingLogin++;
   try{
    const {rows:[u]}=await pool.query('SELECT id,password_hash,active FROM maras_service.account WHERE email=$1',[email]);
    const passwordOk=await verifyPassword(d.password,u?.active?u.password_hash:null);
    if(!passwordOk||!u?.active)fail(401,loginError);
    const token=newToken(), previous=readToken(req.headers.cookie,secure);
    await tx(pool,async c=>{
     if(previous)await c.query('DELETE FROM maras_service.login_session WHERE token_hash=$1',[digest(previous)]);
     await c.query("DELETE FROM maras_service.login_session WHERE account_id=$1 AND expires_at<=now()",[u.id]);
     await c.query("INSERT INTO maras_service.login_session(token_hash,account_id,expires_at) VALUES($1,$2,now()+ interval '8 hours')",[digest(token),u.id]);
    });
    attempts.delete('email:'+digest(email));
    return json(res,200,{ok:true},{'Set-Cookie':sessionCookie(token,secure,sessionMax)});
   }finally{doingLogin--}
  }
  if(!path.startsWith('/api/'))fail(404);
  const u=await identity(req);if(!u)fail(401);
  const manage=canManage(u);
  if(req.method==='POST'&&path==='/api/logout'){
   await pool.query('DELETE FROM maras_service.login_session WHERE token_hash=$1',[digest(readToken(req.headers.cookie,secure))]);
   return json(res,200,{ok:true},{'Set-Cookie':sessionCookie('',secure,0)});
  }
  if(req.method==='GET'&&path==='/api/me')return json(res,200,{role:u.role,org:u.org,email:u.email,userId:u.id});
  if(req.method==='GET'&&path==='/api/properties'){
   const {rows}=await asTenant(pool,u,c=>c.query(`SELECT p.id,p.name FROM maras_service.property p
    WHERE p.org_id=$1 AND ($2::boolean OR EXISTS (SELECT 1 FROM maras_service.property_grant g WHERE g.org_id=p.org_id AND g.property_id=p.id AND g.account_id=$3)) ORDER BY p.name,p.id`,[u.org_id,manage,u.id]));
   return json(res,200,{properties:rows});
  }
  if(req.method==='GET'&&path==='/api/requests'){
   const {rows}=await asTenant(pool,u,c=>c.query(`SELECT ${projectCols} FROM maras_service.request q WHERE q.org_id=$1
    AND ($2::boolean OR (q.author_id=$3 AND EXISTS(SELECT 1 FROM maras_service.property_grant g WHERE g.org_id=q.org_id AND g.property_id=q.property_id AND g.account_id=$3))) ORDER BY q.seq DESC LIMIT 100`,[u.org_id,manage,u.id]));
   return json(res,200,{requests:rows});
  }
  if(req.method==='POST'&&path==='/api/requests'){
   const d=await body(req), key=text(req.headers['idempotency-key']);
   const data={propertyId:text(d.propertyId),subject:text(d.subject),description:text(d.description),category:text(d.category),priority:text(d.priority)};
   if(d.danger===true)fail(400,'إذا فيه خطر مباشر، ابتعد واتصل بالجهة المختصة. المنصة ليست للطوارئ.');
   if(d.danger!==false||!uuid.test(data.propertyId)||!categories.has(data.category)||!priority.has(data.priority)||!/^[A-Za-z0-9_-]{16,100}$/.test(key)||data.subject.length<4||data.subject.length>75||data.description.length<8||data.description.length>400)fail(400);
   const bodyHash=digest(JSON.stringify(data));
   const result=await asTenant(pool,u,async c=>{
    const {rowCount}=await c.query(`SELECT 1 FROM maras_service.property p WHERE p.id=$1 AND p.org_id=$2
     AND ($3::boolean OR EXISTS(SELECT 1 FROM maras_service.property_grant g WHERE g.org_id=p.org_id AND g.property_id=p.id AND g.account_id=$4))`,[data.propertyId,u.org_id,manage,u.id]);
    if(!rowCount)fail(404);
    const {rows:[fresh]}=await c.query(`INSERT INTO maras_service.request(org_id,property_id,author_id,subject,description,category,priority,idempotency_key,body_hash)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (org_id,author_id,idempotency_key) DO NOTHING RETURNING ${projectCols}`,
    [u.org_id,data.propertyId,u.id,data.subject,data.description,data.category,data.priority,key,bodyHash]);
    if(fresh){await c.query("INSERT INTO maras_service.request_event(org_id,request_id,actor_id,new_state) VALUES($1,$2,$3,'NEW')",[u.org_id,fresh.id,u.id]);return {code:201,data:fresh}}
    const {rows:[prev]}=await c.query(`SELECT ${projectCols},body_hash FROM maras_service.request WHERE org_id=$1 AND author_id=$2 AND idempotency_key=$3`,[u.org_id,u.id,key]);
    if(!prev||prev.body_hash!==bodyHash)fail(409);
    delete prev.body_hash;return {code:200,data:prev};
   });
   return json(res,result.code,result.data);
  }
  const match=/^\/api\/requests\/([a-z0-9-]+)(?:\/(state|quotes)(?:\/([a-z0-9-]+)\/approve)?)?$/i.exec(path);
  if(!match||!uuid.test(match[1]))fail(404);
  const [,id,section,quoteId]=match;
  if(quoteId&&(section!=='quotes'||!uuid.test(quoteId)))fail(404);
  const isWrite=req.method==='POST'&&Boolean(section);
  if(!isWrite&&(req.method!=='GET'||section))fail(404);
  const d=isWrite?await body(req):null;
  const result=await asTenant(pool,u,async c=>{
   const {rows:[r]}=await c.query(`SELECT ${projectCols} FROM maras_service.request q WHERE q.id=$1 AND q.org_id=$2
    AND ($3::boolean OR (q.author_id=$4 AND EXISTS(SELECT 1 FROM maras_service.property_grant g WHERE g.org_id=q.org_id AND g.property_id=q.property_id AND g.account_id=$4))) ${isWrite?'FOR UPDATE':''}`,[id,u.org_id,manage,u.id]);
   if(!r)fail(404);
   if(!isWrite){
    const {rows:events}=await c.query('SELECT old_state,new_state,report,created_at,quote_id FROM maras_service.request_event WHERE org_id=$1 AND request_id=$2 ORDER BY seq LIMIT 200',[u.org_id,r.id]);
    const quotes=await listQuotes(c,u,r);
    return {...r,events,quotes};
   }
   if(section==='quotes'){
    if(quoteId?u.id!==r.author_id:!manage)fail(403);
    if(r.state!=='TRIAGE')fail(409,'يمكن إصدار العروض واعتمادها وقت الفرز فقط.');
    const [latest]=await listQuotes(c,u,r);
    if(!quoteId){
     const scope=text(d.scope),labor=minorSar(d.labor),materials=minorSar(d.materials);
     if(scope.length<8||scope.length>400||labor===null||materials===null||labor+materials<=0)fail(400,'اكتب نطاقًا واضحًا وسعرًا صحيحًا بالريال.');
     if(d.previousVersion!==(latest?.version??0))fail(409,'ظهر إصدار أحدث. حدّث البلاغ أولًا.');
     if((latest?.version??0)>=100)fail(409,'وصل البلاغ إلى الحد الأقصى لإصدارات العروض.');
     return createQuote(c,u,r,{scope,labor,materials});
    }
    if(quoteId!==latest?.id)fail(409,'اعتمد أحدث عرض فقط.');
    if(latest.issued_by_me)fail(403,'مُصدر عرض السعر لا يعتمد عرضه.');
    if(latest.expired)fail(409,'انتهت صلاحية العرض.');
    if(d.accepted!==true||d.totalMinor!==latest.total_minor)fail(400,'راجع المبلغ وأكّد الموافقة.');
    if(latest.approved_at)return {id:latest.id,approved_at:latest.approved_at};
    const a=await approveQuote(c,u,r,quoteId);
    return {id:quoteId,approved_at:a.approved_at};
   }
   const to=text(d.state), report=text(d.report);
   if(to==='COMPLETED'?u.id!==r.author_id:!manage)fail(403);
   if(!STATES[r.state]?.includes(to)||d.from!==r.state)fail(409);
   if(to==='COMPLETED'&&(d.accepted!==true||!r.report))fail(400,'أكّد الاستلام أولًا.');
   if(to==='AWAITING_ACCEPTANCE'&&(report.length<8||report.length>400))fail(400,'اكتب تقرير إنجاز من ٨ إلى ٤٠٠ حرف.');
   const newlyApproved=r.state==='TRIAGE'&&to==='IN_PROGRESS';
   let approved=null;
   if(newlyApproved){[approved]=await listQuotes(c,u,r);if(!approved?.approved_at||approved.expired)fail(409,'يحتاج بدء العمل إلى موافقة صاحب البلاغ على أحدث عرض سارٍ.');}
   const rework=r.state==='AWAITING_ACCEPTANCE'&&to==='IN_PROGRESS';
   const nextReport=to==='AWAITING_ACCEPTANCE'?report:rework?null:r.report;
   await c.query('UPDATE maras_service.request SET state=$1,report=$2 WHERE org_id=$3 AND id=$4',[to,nextReport,u.org_id,r.id]);
   await c.query('INSERT INTO maras_service.request_event(org_id,request_id,actor_id,old_state,new_state,report,quote_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [u.org_id,r.id,u.id,r.state,to,to==='AWAITING_ACCEPTANCE'?report:rework?r.report:null,approved?.id??null]);
   return {...r,state:to,report:nextReport};
  });
  return json(res,200,result);
 }catch(err){
  if(res.writableEnded||res.destroyed)return;
  if(!(err instanceof HttpError))console.error('maras request failed',typeof err.code==='string'?err.code:'internal');
  return json(res,err instanceof HttpError?err.code:503,{error:err instanceof HttpError?err.message:msg[503]});
 }
 });
}
