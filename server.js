const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{WebSocketServer}=require('ws');
const page=path.join(__dirname,'public','index.html'),DB=path.join(process.env.DATA_DIR||__dirname,'data.json');
const srv=http.createServer((q,r)=>{if(q.url=='/health'){r.end('ok');return}fs.readFile(page,(e,b)=>{if(e){r.writeHead(500);r.end('erro');return}r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(b)})});
const wss=new WebSocketServer({server:srv,maxPayload:4096});
// ===== dados persistentes: facções e baú =====
let D={facs:{},stash:null};try{D=Object.assign(D,JSON.parse(fs.readFileSync(DB,'utf8')))}catch(e){}
let sv=0;const save=()=>{clearTimeout(sv);sv=setTimeout(()=>fs.writeFile(DB,JSON.stringify(D),()=>{}),500)};
const RK=['Líder','Sub-líder','Gerente','Membro','Recruta'],KEYS=['energy','burger','water','coke','pistola'];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const st=new Map(),drops=new Map();let n=0,dn=0;
const send=(w,o)=>{if(w.readyState===1)w.send(JSON.stringify(o))};
const all=o=>{for(const c of wss.clients)send(c,o)};
const sys=(w,m)=>send(w,{t:'sys',m});
const myFac=w=>{for(const k in D.facs)if(D.facs[k].mem[w.tok])return D.facs[k]};
const byTok=t=>[...wss.clients].find(c=>c.tok===t);
const tellFac=(f,m,min)=>{for(const t in f.mem)if(f.mem[t].r<=(min==null?9:min)){const c=byTok(t);if(c)sys(c,m)}};
const findName=(o,nm)=>Object.keys(o).find(t=>norm(o[t].n||o[t])===norm(nm));
function fac(w,a,x){const me=myFac(w),nm=w.nm;
 if(a=='criar'){if(me)return sys(w,'Você já está em uma fac. Use /fac sair.');x=String(x||'').trim().slice(0,14);if(x.length<3)return sys(w,'Nome da fac: 3 a 14 letras.');
  if(Object.values(D.facs).some(f=>norm(f.n)==norm(x)))return sys(w,'Já existe uma fac com esse nome.');
  D.facs[norm(x)]={n:x,mem:{[w.tok]:{n:nm,r:0}},req:{}};save();return sys(w,'Fac "'+x+'" criada! Você é Líder.')}
 if(a=='entrar'){if(me)return sys(w,'Você já está em uma fac.');const f=D.facs[norm(x)];if(!f)return sys(w,'Fac não encontrada. Veja /fac lista');
  f.req[w.tok]=nm;save();sys(w,'Pedido enviado para '+f.n+'.');return tellFac(f,'📩 '+nm+' quer entrar na fac. Use /fac aceitar '+nm,1)}
 if(a=='lista')return sys(w,'Facs: '+(Object.values(D.facs).map(f=>f.n+' ('+Object.keys(f.mem).length+')').join(', ')||'nenhuma ainda'));
 if(!me)return sys(w,'Comandos: /fac criar NOME · /fac entrar NOME · /fac lista');
 const mine=me.mem[w.tok];mine.n=nm;
 if(a=='membros')return sys(w,'👥 '+me.n+': '+Object.values(me.mem).sort((p,q)=>p.r-q.r).map(m=>m.n+' ['+RK[m.r]+']').join(', '));
 if(a=='sair'){delete me.mem[w.tok];const l=Object.keys(me.mem);
  if(!l.length)delete D.facs[norm(me.n)];else if(mine.r==0){l.sort((p,q)=>me.mem[p].r-me.mem[q].r);me.mem[l[0]].r=0}
  save();return sys(w,'Você saiu da fac.')}
 if(mine.r>1)return sys(w,'Só Líder e Sub-líder podem usar esse comando.');
 if(a=='aceitar'||a=='recusar'){const t=findName(me.req,x);if(!t)return sys(w,'Nenhum pedido desse jogador.');const pn=me.req[t];delete me.req[t];
  if(a=='aceitar'){if(Object.values(D.facs).some(f=>f.mem[t]))return sys(w,'Esse jogador já entrou em outra fac.');me.mem[t]={n:pn,r:4};tellFac(me,'✅ '+pn+' entrou na fac como Recruta.')}
  else sys(w,'Pedido recusado.');save();const c=byTok(t);if(c)sys(c,a=='aceitar'?'Você foi aceito na fac '+me.n+'!':'Seu pedido para '+me.n+' foi recusado.');return}
 if(a=='pedidos')return sys(w,'Pedidos: '+(Object.values(me.req).join(', ')||'nenhum'));
 if(a=='cargo'||a=='expulsar'){const p=String(x||'').split(' '),cg=a=='cargo'?p.pop():'',t=findName(me.mem,p.join(' '));if(!t)return sys(w,'Membro não encontrado.');
  const tg=me.mem[t];if(t==w.tok||tg.r<=mine.r)return sys(w,'Você só mexe em quem tem cargo abaixo do seu.');
  if(a=='expulsar'){delete me.mem[t];save();const c=byTok(t);if(c)sys(c,'Você foi expulso da fac.');return tellFac(me,'🚪 '+tg.n+' foi expulso.')}
  const r=RK.findIndex(k=>norm(k)==norm(cg));if(r<1)return sys(w,'Cargos: Sub-líder, Gerente, Membro, Recruta');if(r<=mine.r)return sys(w,'Você não pode dar um cargo igual ou acima do seu.');
  tg.r=r;save();return tellFac(me,'⭐ '+tg.n+' agora é '+RK[r])}
 sys(w,'Comandos: criar, entrar, lista, membros, sair, aceitar, recusar, pedidos, cargo NOME CARGO, expulsar NOME')}
// ===== baú do morro (senha) =====
const hash=(p,s)=>crypto.scryptSync(String(p),s,32);
function stash(w,o){const S=D.stash,reply=m=>send(w,Object.assign({t:'sk'},m));
 if(o.a=='close'){w.sOk=false;return}
 if(o.a=='open'){const p=String(o.p||'').slice(0,32);if(w.lock>Date.now())return reply({ok:0,m:'Muitas tentativas. Espere um pouco.'});
  if(p.length<4)return reply({ok:0,m:'A senha precisa ter pelo menos 4 caracteres.'});
  if(!S){const s=crypto.randomBytes(8).toString('hex');D.stash={s,h:hash(p,s).toString('hex'),o:w.tok,it:{}};save();w.sOk=true;return reply({ok:1,first:1,it:{}})}
  const ok=crypto.timingSafeEqual(hash(p,S.s),Buffer.from(S.h,'hex'));
  if(!ok){w.bad=(w.bad||0)+1;if(w.bad>=5){w.bad=0;w.lock=Date.now()+30000}return reply({ok:0,m:'Senha errada.'})}
  w.bad=0;w.sOk=true;return reply({ok:1,it:S.it})}
 if(!w.sOk||!S)return reply({ok:0,m:'Baú trancado.'});
 const k=o.k,q=Math.max(0,Math.min(99,o.n|0));if(!KEYS.includes(k)||!q)return;
 if(o.a=='dep'){S.it[k]=Math.min(999,(S.it[k]||0)+q);save();return reply({ok:1,it:S.it,dep:{k,n:q}})}
 if(o.a=='wd'){const g=Math.min(q,S.it[k]||0);if(!g)return;S.it[k]-=g;save();reply({ok:1,it:S.it,got:{k,n:g}})}}
// ===== conexões =====
wss.on('connection',w=>{const id='p'+(++n).toString(36)+Math.random().toString(36).slice(2,6);w.id=id;w.tok=id;w.nm='Jogador';st.set(id,{});w.alive=true;w.on('pong',()=>w.alive=true);
 send(w,{t:'hello',id,all:Object.fromEntries([...st].filter(([k])=>k!==id))});send(w,{t:'dl',d:[...drops].map(([i,v])=>({i,...v}))});
 let last=0,lc=0;
 w.on('message',m=>{try{const o=JSON.parse(m);const now=Date.now();
  if(o.t==='p'){if(typeof o.d!=='object'||!o.d||now-last<25)return;last=now;
   const d={};for(const k of Object.keys(o.d).slice(0,40)){const v=o.d[k];d[k]=typeof v==='string'?v.slice(0,16):typeof v==='number'?v:0}
   st.set(id,d);for(const c of wss.clients)if(c!==w)send(c,{t:'u',id,d});return}
  if(o.t==='n'){const tk=String(o.k||'').slice(0,40);if(tk.length>=16)w.tok=tk;let b=String(o.n||'Jogador').replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,14)||'Jogador',nn=b,i=1;
   while([...wss.clients].some(c=>c!==w&&c.nm==nn))nn=b.slice(0,12)+(++i);w.nm=nn;w.ag=Math.max(14,Math.min(90,o.a|0||18));
   const f=myFac(w);if(f&&f.mem[w.tok]){f.mem[w.tok].n=nn;save()}send(w,{t:'nm',n:nn,f:f?f.n:'',r:f?RK[f.mem[w.tok].r]:''});return}
  if(now-lc<250)return;lc=now;
  if(o.t==='c'){const m=String(o.m||'').slice(0,160).trim();if(!m)return;const f=myFac(w);
   if(o.f&&f){for(const t in f.mem){const c=byTok(t);if(c)send(c,{t:'c',n:w.nm,f:f.n,m,fc:1})}}
   else all({t:'c',n:w.nm,f:f?f.n:'',r:f?RK[f.mem[w.tok].r]:'',m})}
  else if(o.t==='f')fac(w,String(o.a||''),o.x);
  else if(o.t==='sa')stash(w,o);
  else if(o.t==='dp'){if(!KEYS.includes(o.k)||typeof o.x!=='number'||typeof o.z!=='number'||drops.size>200)return;const i=++dn;drops.set(i,{k:o.k,x:o.x,z:o.z});all({t:'da',i,k:o.k,x:o.x,z:o.z})}
  else if(o.t==='pk'){const d=drops.get(o.i|0);if(!d)return;drops.delete(o.i|0);all({t:'dx',i:o.i|0});send(w,{t:'got',k:d.k})}
 }catch(e){}});
 w.on('close',()=>{st.delete(id);for(const c of wss.clients)send(c,{t:'l',id})})});
setInterval(()=>{for(const w of wss.clients){if(!w.alive){w.terminate();continue}w.alive=false;w.ping()}},30000);
srv.listen(process.env.PORT||3000,()=>console.log('Favela 3D rodando na porta',process.env.PORT||3000));
