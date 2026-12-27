// QuotaSlate local report skill, powered by the shipping 1.1 HTML parser.
// Node 22+, standard library only. No logging of paths or session text.
import { createReadStream } from 'node:fs';
import { readdir, lstat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
const utc=t=>new Date(t).toISOString();
'use strict';
// Worker: retain only bounded numeric observations. Never post log text back.
const good=n=>Number.isSafeInteger(n)&&n>=0;
function vec(v){
 if(!v||!good(v.input_tokens)||!good(v.output_tokens))return null;
 let a=[v.input_tokens,v.cached_input_tokens??0,v.output_tokens,v.total_tokens??v.input_tokens+v.output_tokens];
 return a.every(good)&&a[1]<=a[0]&&a[3]===a[0]+a[2]?a:null
}
function diff(a,b){return a.map((x,i)=>x-b[i])}
function eq(a,b){return a&&b&&a.every((x,i)=>x===b[i])}
async function read(file,handle){
 let tail='',skip=false,stream=file.stream().pipeThrough(new TextDecoderStream()).getReader(),limit=2*1024*1024;
 for(;;){let {value,done}=await stream.read();if(done)break;
  let part=value.split('\n');part[0]=tail+part[0];tail=part.pop();
  for(let s of part){if(skip){skip=false;continue}if(s.length>limit){handle(null);continue}handle(s)}
  if(tail.length>limit){if(!skip)handle(null);skip=true;tail=''}
 }
 if(tail&&!skip)handle(tail)
}
async function analyze(files,progress){
 const sessions=new Map(),quotas=new Map(),balances=new Map(),ids=new Map(),calls=new Set(),flags={invalid:0,oversize:0,anonymous:0,duplicate:0,flat:0,backward:0,first:0,unattributed:0,noTotal:0,inherited:0,jumps:0,missingCache:0,excluded:0,modern:0,mirror:0,conflict:0,legacy:0};
 let lines=0,raw=0;
 for(let f=0;f<files.length;f++){
  let id='',born=0,partial=false,prevTool='',prevTime=0,chain=0,meta=false,inherited=false;
  function group(){if(!id){id='anon#'+f;flags.anonymous++}if(!sessions.has(id))sessions.set(id,{snap:[],records:[],repeat:new Set(),seen:new Set()});return sessions.get(id)}
  await read(files[f],line=>{
   if(line===null){flags.oversize++;return}
   if(!line.trim())return;lines++;
   let o;try{o=JSON.parse(line)}catch{flags.invalid++;return}
   if(!o||typeof o!=='object'){flags.invalid++;return}
   const p=o.payload||{},t=Date.parse(o.timestamp);
   if(o.type==='session_meta'){
    if(meta){inherited=true;return}
    meta=true;
    let s=p.id||p.session_id;id=typeof s==='string'&&s.length<=200&&s?'sid:'+s:'';
    born=Date.parse(p.timestamp||o.timestamp)||0;
    partial=!!(p.forked_from_id||p.forked_from||p.source?.subagent||p.parent_thread_id);
    prevTool='';chain=0;return
   }
   if(!Number.isFinite(t)){if(p.type==='token_count'||o.type==='token_usage_record')flags.invalid++;return}
   if(born&&t<born-1000){if(p.type==='token_count'||o.type==='token_usage_record')flags.inherited++;return}
   if(o.type==='event_msg'&&p.type==='task_started')inherited=false;
   if(o.type==='token_usage_record'){
    let d=vec(p.usage),rid=p.response_id;
    if(!d||typeof rid!=='string'||!rid||rid.length>512){flags.invalid++;return}
    if(id.startsWith('sid:')&&p.thread_id&&id!=='sid:'+p.thread_id){flags.inherited++;return}
    if(!id&&typeof p.thread_id==='string'&&p.thread_id.length<256)id='sid:'+p.thread_id;
    group().hasRecords=true;
    if(ids.has(rid)){flags.duplicate++;if(!eq(d,ids.get(rid)))flags.conflict++;return}
    ids.set(rid,d);flags.modern++;if(p.usage.cached_input_tokens==null)flags.missingCache++;
    group().records.push({t,d});return
   }
   if(o.type==='response_item'&&p.type==='function_call'){
    if(inherited)return;
    if(typeof p.call_id==='string'&&p.call_id.length<256){if(calls.has(p.call_id))return;calls.add(p.call_id)}
    let key=typeof p.name==='string'&&p.name.length<180&&typeof p.arguments==='string'&&p.arguments.length<=32768?p.name+'\0'+p.arguments:'';
    chain=key&&prevTool===key&&t>=prevTime&&t-prevTime<=300000?chain+1:1;
    if(chain>=3)group().repeat.add(t);prevTool=key;prevTime=t;return
   }
   if(o.type!=='event_msg'||p.type!=='token_count')return;
   raw++;
   let rl=p.rate_limits;
   let bal=rl?.credits?.balance;
   if((!rl?.limit_id||rl.limit_id==='codex')&&rl?.credits?.has_credits===true&&['string','number'].includes(typeof bal)&&String(bal).trim()&&Number.isFinite(+bal)&&+bal>=0)balances.set(t,+bal);
   if(rl&&(!rl.limit_id||rl.limit_id==='codex'))for(let k of ['primary','secondary']){
    let r=rl[k];if(!r||!Number.isFinite(r.used_percent)||r.used_percent<0||r.used_percent>100||!good(r.window_minutes)||!good(r.resets_at))continue;
    let q=[t,k==='primary'?1:2,r.window_minutes,r.resets_at,r.used_percent];quotas.set(q.join(':'),q)
   }
   if(!p.info)return;
   let a=vec(p.info.total_token_usage),b=vec(p.info.last_token_usage);
   if(!a&&!b){flags.invalid++;return}
   let g=group(),sig=[t,a?.join(','),b?.join(',')].join('/');
   if(g.seen.has(sig)){flags.duplicate++;return}
   g.seen.add(sig);if((p.info.total_token_usage??p.info.last_token_usage)?.cached_input_tokens==null)flags.missingCache++;
   g.snap.push({t,a,b,partial});
  });progress(f+1,files.length)
 }
 let ev=[],rep=[];
 for(let g of sessions.values()){
  let prev=null,cache=null,prevAt=0,unanchored=false;
  for(const v of g.repeat)rep.push(v);
  if(g.hasRecords){
   flags.mirror+=g.snap.length;
   for(let {t,d} of g.records.sort((a,b)=>a.t-b.t)){
    let pct=d[0]?d[1]/d[0]:0,drop=!!(d[0]>=10000&&cache!==null&&t-prevAt<=600000&&cache-pct>=.4);
    if(d[0]>=10000){cache=pct;prevAt=t}
    ev.push([t,...d,drop?1:0,'record'])
   }
   continue
  }
  for(let {t,a,b,partial} of g.snap.sort((x,y)=>x.t-y.t)){
   let d,tag='';
   if(!a){flags.noTotal++;d=b;unanchored=true;tag='last'}
   else if(!prev||unanchored){
    if(!partial&&!unanchored&&b&&eq(a,b))d=a;
    else if(!b&&!partial&&!unanchored){d=a;flags.first++;tag='unanchored'}
    else{d=b;flags.first++;flags.unattributed+=unanchored?0:Math.max(0,a[3]-(b?.[3]||0));tag='first'}
    prev=a;unanchored=false;
   }else{
    let delta=diff(a,prev);
    if(eq(a,prev)){flags.flat++;continue}
    if(!delta.every(good)||delta[1]>delta[0]){flags.backward++;d=b;tag='reset'}
    else{d=delta;if(b&&!eq(d,b)){flags.jumps++;tag='jump'}}
    prev=a
   }
   if(!d||!d[3]){flags.excluded++;continue}
   let pct=d[0]?d[1]/d[0]:0,drop=!!(d[0]>=10000&&cache!==null&&t-prevAt<=600000&&cache-pct>=.4);
   if(d[0]>=10000){cache=pct;prevAt=t}
   flags.legacy++;ev.push([t,...d,drop?1:0,tag])
  }
 }
 return {files:files.length,lines,raw,sessions:[...sessions.values()].filter(s=>s.snap.length||s.records.length).length,flags,ev:ev.sort((a,b)=>a[0]-b[0]),rep:rep.sort((a,b)=>a-b),q:[...quotas.values()].sort((x,y)=>x[0]-y[0]),bal:[...balances].sort((a,b)=>a[0]-b[0])}
}

function sample(){let a=[],t=Date.parse('2026-12-05T08:10:00Z'),add=(type,payload)=>a.push(JSON.stringify({timestamp:utc(t),type,payload}));
 add('session_meta',{id:'example'});let it=0,ot=0,ct=0;
 for(let i=0;i<26;i++){
  t+=60000;let v=i>=17&&i<=20?48000:12000+1000*(i%5),o=300+11*i,c=Math.floor(v*(i===17?.17:.83));
  it+=v;ot+=o;ct+=c;let u={input_tokens:v,cached_input_tokens:c,output_tokens:o,total_tokens:v+o};
  if(i>=15&&i<=18)add('response_item',{type:'function_call',name:'read',arguments:'sample',call_id:'c'+i});
  add('token_usage_record',{response_id:'sim'+i,thread_id:'example',usage:u});if(i===12)a.push(a.at(-1));
  add('event_msg',{type:'token_count',info:{last_token_usage:u,total_token_usage:{input_tokens:it,cached_input_tokens:ct,output_tokens:ot,total_tokens:it+ot}},rate_limits:{primary:{window_minutes:300,resets_at:1796472000,used_percent:25+Math.round(i/3)},credits:{has_credits:true,balance:String(20-.2*i)}}});
 }return [new File([a.join('\n')],'sample.jsonl')]
}

function peak(rows){let sum=0,best=-1,j=0,end=0;
 rows.forEach((e,i)=>{sum+=e[4];while(e[0]-rows[j][0]>=300000)sum-=rows[j++][4];if(sum>best){best=sum;end=e[0]}});
 return {end,value:best}
}


// Explicit sources only. No network, no session text in output or error messages.
const usage='Usage: node report.mjs (--sample | --hours 1..168 | --file rollout-*.jsonl [--file ...]) [--include-times] [--out report.json]';
const limitFiles=200,limitSize=512*1024*1024;
const abort=msg=>{throw new PublicError(msg)};
class PublicError extends Error{}
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function parseArgs(args){
 const o={paths:[],hours:0,sample:false,times:false,out:null};
 while(args.length){
  const key=args.shift();
  if(key==='--sample'&&!o.sample)o.sample=true;
  else if(key==='--include-times'&&!o.times)o.times=true;
  else if(key==='--file'&&args.length)o.paths.push(args.shift());
  else if(key==='--hours'&&!o.hours&&args.length){
   const h=args.shift();if(!/^[1-9]\d{0,2}$/.test(h)||Number(h)>168)abort(usage);o.hours=Number(h)
  }else if(key==='--out'&&!o.out&&args.length){
   o.out=args.shift();
   if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,96}\.json$/i.test(o.out)||/^(auth|config|package|package-lock|settings|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(o.out))abort('Use a new, simple report name ending in .json in the current folder.');
  }else abort(usage);
 }
 if(Number(o.sample)+Number(!!o.hours)+Number(!!o.paths.length)!==1)abort(usage);
 return o;
}
async function dirOK(path){
 try{let st=await lstat(path);if(st.isSymbolicLink()||!st.isDirectory())abort('Session directories must be ordinary local directories.');return true}
 catch(e){if(e?.code==='ENOENT')return false;throw e}
}
const isRollout=f=>/^rollout-[^\\/\x00-\x1f]{1,231}\.jsonl$/i.test(f);
async function recent(lo,hi){
 // Include adjacent UTC date folders. Do not enumerate older project history.
 const root=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'sessions'),paths=[];
 if(!await dirOK(root))abort('No sessions folder found. Check CODEX_HOME or use --file.');
 const date=86400000;
 for(let day=Math.floor(lo/date)-1;day<=Math.floor(hi/date)+1;day++){
  const [y,m,d]=new Date(day*date).toISOString().slice(0,10).split('-');
  let dir=root,exists=true;
  for(const part of [y,m,d]){dir=join(dir,part);if(!await dirOK(dir)){exists=false;break}}
  if(!exists)continue;
  for(const entry of await readdir(dir,{withFileTypes:true})){
   if(!entry.isFile()||entry.isSymbolicLink()||!isRollout(entry.name))continue;
   const name=join(dir,entry.name);let st;
   try{st=await lstat(name)}catch(e){if(e?.code==='ENOENT')continue;throw e}
   if(st.mtimeMs>=lo)paths.push(name);
   if(paths.length>limitFiles)abort('More than 200 recent files. Use --file for a smaller set.');
  }
 }
 return paths.sort();
}
async function sources(paths){
 if(!paths.length)abort('No matching rollout files. This does not prove zero usage.');
 if(paths.length>limitFiles)abort('Select at most 200 files.');
 let bytes=0;const files=[];
 for(const full of paths){
  if(!isRollout(basename(full))||full.startsWith('\\\\')||full.startsWith('//'))abort('Expected local rollout-*.jsonl files only.');
  const st=await lstat(full);
  if(!st.isFile()||st.isSymbolicLink())abort('Expected ordinary files, not directories or links.');
  const size=st.size;if(!size)continue;
  bytes+=size;if(bytes>limitSize)abort('Selection exceeds 512 MiB. Choose fewer files.');
  files.push({stream:()=>Readable.toWeb(createReadStream(full,{start:0,end:size-1,highWaterMark:65536}))});
 }
 if(!files.length)abort('No non-empty logs selected.');
 return files;
}
async function main(){
 const args=process.argv.slice(2);
 if(!args.length||args.length===1&&args[0]==='--help'){console.log(usage);return}
 const opt=parseArgs(args),hi=Date.now(),lo=opt.hours?hi-opt.hours*3600000+1:null;
 const files=opt.sample?sample():await sources(opt.hours?await recent(lo,hi):opt.paths);
 const parsed=await analyze(files,()=>{});
 const included=n=>!opt.hours||(n>=lo&&n<=hi);
 const rows=parsed.ev.filter(r=>included(r[0]));
 if(!rows.length)abort('No usable events in range. A gap is not zero usage.');
 let input=0,output=0,cached=0,responses=0,cacheDrops=0;
 for(const r of rows){input+=r[1];cached+=r[2];output+=r[3];cacheDrops+=r[5];if(r[6]==='record')responses++}
 const total=input+output;if(!integer(total)||cached>input)abort('The selection exceeds the supported numeric range.');
 const max=peak(rows),stamp=s=>opt.times?new Date(s).toISOString():null;
 const from=opt.hours?lo:rows[0][0],to=opt.hours?hi:rows.at(-1)[0];
 const report={format:'quotaslate/1',version:'1.1-cli',demo:opt.sample,datesHidden:!opt.times,from:stamp(from),to:stamp(to),responses,legacy:rows.length-responses,input,cached,output,total,peak5min:max.value,peakEnd:stamp(max.end),cacheDrops,repeatedTools:parsed.rep.filter(n=>n>=from&&n<=to).length,fileCounters:parsed.flags,files:parsed.files,coverage:opt.hours?'recent-local-date-folders-only':opt.sample?'synthetic':'explicit-local-files-only'};
 if(opt.hours)report.hours=opt.hours;
 if(opt.out){
  try{await writeFile(opt.out,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600})}
  catch(e){abort(e?.code==='EEXIST'?'Output exists; nothing overwritten.':'Output could not be written.')}
 }
 console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(e instanceof PublicError?e.message:'Cannot read the selected files. Check permissions and use Node.js 22 or newer.');process.exitCode=2});
