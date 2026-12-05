import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const files=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/style.css',['style.css','text/css']],['/app.mjs',['app.mjs','text/javascript']],['/model.mjs',['model.mjs','text/javascript']],['/icon.svg',['icon.svg','image/svg+xml']]]);
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"};
createServer(async (req,res)=>{
 const path=(req.url??'/').split('?')[0],f=files.get(path);
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{...headers,Allow:'GET, HEAD'}).end();return}
 if(!f){res.writeHead(404,headers).end('Not found');return}
 try{const data=await readFile(new URL('./public/'+f[0],import.meta.url));res.writeHead(200,{...headers,'Content-Type':f[1]}).end(req.method==='HEAD'?undefined:data)}catch{res.writeHead(503,headers).end('Temporarily unavailable')}
}).listen(Number(process.env.PORT||4173),process.env.HOST||'127.0.0.1',()=>console.log('MARAS pilot listening'));
