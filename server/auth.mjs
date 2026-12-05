import {createHash, randomBytes, scrypt as baseScrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(baseScrypt);
const params={N:65536,r:8,p:2,maxmem:100*1024*1024};
const dummy='00000000000000000000000000000000:'+'00'.repeat(32);
export const digest=input=>createHash('sha256').update(input).digest('hex');
export const newToken=()=>randomBytes(32).toString('base64url');
export const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=128;
export const normalizeEmail=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim())?e.trim().toLowerCase():'';
export async function passwordHash(password){
 if(!validPassword(password))throw Error('Password length must be 12–128 characters');
 const salt=randomBytes(16);
 return salt.toString('hex')+':'+(await scrypt(password,salt,32,params)).toString('hex');
}
export async function verifyPassword(password,hash){
 const real=typeof hash==='string'&&/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(hash);
 const [salt,want]=(real?hash:dummy).split(':');
 const good=validPassword(password), got=await scrypt(good?password:'invalid-entry',Buffer.from(salt,'hex'),32,params);
 return timingSafeEqual(got,Buffer.from(want,'hex'))&&real&&good;
}
export const sessionMax=28800;
export function sessionCookie(token,secure,maxAge=sessionMax){
 return (secure?'__Host-maras_session':'maras_loopback_session')+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'');
}
export function readToken(cookies,secure){
 const name=secure?'__Host-maras_session':'maras_loopback_session';
 const t=cookies?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
 return /^[A-Za-z0-9_-]{43}$/.test(t??'')?t:null;
}
