// Convert user-entered SAR text to exact integer halalas without floating point.
export function minorSar(value){
 if(typeof value!=='string')return null;
 const input=value.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace('٫','.');
 if(!/^\d{1,7}(\.\d{1,2})?$/.test(input))return null;
 const [whole,fraction='']=input.split('.');
 const minor=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 return minor<=100_000_000?minor:null;
}
const cols=`q.id,q.version,q.scope,q.labor_minor,q.materials_minor,q.total_minor,q.created_at,q.expires_at,
 q.expires_at<=now() AS expired,qa.approved_at,(q.created_by=$3::uuid) AS issued_by_me`;
export async function listQuotes(c,u,r){
 const {rows}=await c.query(`SELECT ${cols} FROM maras_service.quote q LEFT JOIN maras_service.quote_approval qa
   ON qa.org_id=q.org_id AND qa.request_id=q.request_id AND qa.quote_id=q.id
   WHERE q.org_id=$1 AND q.request_id=$2 ORDER BY q.version DESC LIMIT 100`,[u.org_id,r.id,u.id]);
 return rows;
}
export async function createQuote(c,u,r,{scope,labor,materials}){
 const {rows:[q]}=await c.query(`INSERT INTO maras_service.quote(org_id,request_id,version,created_by,scope,labor_minor,materials_minor)
  SELECT $1,$2,COALESCE(max(version),0)+1,$3,$4,$5,$6 FROM maras_service.quote
  WHERE org_id=$1 AND request_id=$2
  RETURNING id,version,scope,labor_minor,materials_minor,total_minor,created_at,expires_at`,[u.org_id,r.id,u.id,scope,labor,materials]);
 return q;
}
export async function approveQuote(c,u,r,id){
 const {rows:[a]}=await c.query(`INSERT INTO maras_service.quote_approval(org_id,request_id,quote_id,approved_by)
  VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING approved_at`,[u.org_id,r.id,id,u.id]);
 return a;
}
