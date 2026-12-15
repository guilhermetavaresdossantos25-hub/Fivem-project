const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const page=path.join(__dirname,'public','index.html');
const srv=http.createServer((q,r)=>{if(q.url=='/health'){r.end('ok');return}fs.readFile(page,(e,b)=>{if(e){r.writeHead(500);r.end('erro');return}r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(b)})});
const wss=new WebSocketServer({server:srv,maxPayload:4096});
const st=new Map();let n=0;
const send=(w,o)=>{if(w.readyState===1)w.send(JSON.stringify(o))};
wss.on('connection',w=>{const id='p'+(++n).toString(36)+Math.random().toString(36).slice(2,6);w.id=id;st.set(id,{});w.alive=true;w.on('pong',()=>w.alive=true);
 send(w,{t:'hello',id,all:Object.fromEntries([...st].filter(([k])=>k!==id))});
 let last=0;
 w.on('message',m=>{try{const o=JSON.parse(m);if(o.t!=='p'||typeof o.d!=='object'||!o.d)return;const now=Date.now();if(now-last<25)return;last=now;
  const d={};for(const k of Object.keys(o.d).slice(0,20)){const v=o.d[k];d[k]=typeof v==='string'?v.slice(0,16):typeof v==='number'?v:0}
  st.set(id,d);for(const c of wss.clients)if(c!==w)send(c,{t:'u',id,d})}catch(e){}});
 w.on('close',()=>{st.delete(id);for(const c of wss.clients)send(c,{t:'l',id})})});
setInterval(()=>{for(const w of wss.clients){if(!w.alive){w.terminate();continue}w.alive=false;w.ping()}},30000);
srv.listen(process.env.PORT||3000,()=>console.log('Favela 3D rodando na porta',process.env.PORT||3000));
