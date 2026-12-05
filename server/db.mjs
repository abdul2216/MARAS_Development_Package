import pg from 'pg';
import {readFile} from 'node:fs/promises';
export const makePool=url=>new pg.Pool({connectionString:url,max:8,connectionTimeoutMillis:5000,idleTimeoutMillis:15000,statement_timeout:7000});
export async function tx(pool,fn){
 const c=await pool.connect();
 try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out}
 catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}
 finally{c.release()}
}
export const asTenant=(pool,user,fn)=>tx(pool,async c=>{
 await c.query("SELECT set_config('maras.org_id',$1,true)",[user.org_id]);
 return fn(c);
});
export async function migrate(pool){
 return tx(pool,async c=>{
  await c.query("SELECT pg_advisory_xact_lock(hashtext('maras-service-migrations-v1'))");
  await c.query('CREATE SCHEMA IF NOT EXISTS maras_service; CREATE TABLE IF NOT EXISTS maras_service.migration (version integer PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  for(const version of [1,2]){
   if((await c.query('SELECT 1 FROM maras_service.migration WHERE version=$1',[version])).rowCount)continue;
   await c.query(await readFile(new URL('./migrations/'+String(version).padStart(3,'0')+'.sql',import.meta.url),'utf8'));
   await c.query('INSERT INTO maras_service.migration(version) VALUES ($1)',[version]);
  }
 });
}
export async function checkRuntime(pool){
 const {rows:[r]}=await pool.query(`SELECT current_user AS username, r.rolsuper, r.rolbypassrls, r.rolcreaterole,
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='maras_service'
   AND c.relname IN ('property','property_grant','request','request_event','quote','quote_approval') AND c.relrowsecurity AND c.relforcerowsecurity
   AND NOT pg_has_role(current_user,c.relowner,'MEMBER')) AS locked_tables
  FROM pg_roles r WHERE r.rolname=current_user`);
 if(r?.username!=='maras_runtime'||r.rolsuper||r.rolbypassrls||r.rolcreaterole||r.locked_tables!==6)throw Error('Database runtime role or isolation is misconfigured');
}
