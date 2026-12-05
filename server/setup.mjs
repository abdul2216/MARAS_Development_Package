import {makePool,migrate,tx} from './db.mjs';
import {normalizeEmail,passwordHash,validPassword} from './auth.mjs';
import {readFile} from 'node:fs/promises';
const action=process.argv[2];
if(!process.env.DATABASE_ADMIN_URL||!['migrate','grant','bootstrap'].includes(action))throw Error('Set DATABASE_ADMIN_URL and choose migrate, grant, or bootstrap');
const pool=makePool(process.env.DATABASE_ADMIN_URL);
try{
 if(action==='migrate')await migrate(pool);
 if(action==='grant')await pool.query(await readFile(new URL('./grants.sql',import.meta.url),'utf8'));
 if(action==='bootstrap'){
  const chunks=[];let size=0;for await(const c of process.stdin){size+=c.length;if(size>8192)throw Error('Invalid input');chunks.push(c)}
  const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const org=typeof d.org==='string'?d.org.trim():'',property=typeof d.property==='string'?d.property.trim():'',email=normalizeEmail(d.email);
  if(!email||!validPassword(d.password)||!org||org.length>100||!property||property.length>100)throw Error('Provide valid org, property, email and a 12–128 character password via secure stdin');
  const hash=await passwordHash(d.password);
  await tx(pool,async c=>{
   const {rows:[o]}=await c.query('INSERT INTO maras_service.organization(name) VALUES($1) RETURNING id',[org]);
   await c.query("SELECT set_config('maras.org_id',$1,true)",[o.id]);
   await c.query('INSERT INTO maras_service.property(org_id,name) VALUES($1,$2)',[o.id,property]);
   await c.query("INSERT INTO maras_service.account(org_id,email,password_hash,role) VALUES($1,$2,$3,'ORG_ADMIN')",[o.id,email,hash]);
  });
 }
 console.log('MARAS staging setup completed');
}finally{await pool.end()}
