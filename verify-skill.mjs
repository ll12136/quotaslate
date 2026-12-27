// Node 22+. Confines all run data to a fresh synthetic session directory.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const script=fileURLToPath(new URL('./skills/quotaslate/scripts/report.mjs',import.meta.url));
const html=readFileSync(new URL('./QuotaSlate.html',import.meta.url),'utf8');
const code=readFileSync(script,'utf8').replace(/\r\n/g,'\n');
const parser=html.split('<script type="text/plain" id="core">')[1].split('self.onmessage=')[0].trim().replace(/\r\n/g,'\n');
assert.ok(code.includes(parser),'Check parser parity with the HTML analyzer');
assert.doesNotMatch(code,/\bfetch\s*\(|child_process|node:https?|node:net|new Function|process\.env\.(?!CODEX_HOME)/);
const root=mkdtempSync(join(tmpdir(),'quotaslate-test-'));
const run=(args,expected=0)=>{
 const r=spawnSync(process.execPath,[script,...args],{cwd:root,env:{...process.env,CODEX_HOME:root},encoding:'utf8',timeout:20000});
 assert.equal(r.status,expected,r.stderr);
 assert.doesNotMatch(r.stdout+r.stderr,/private-|do-not-include|rollout-hidden|secret-invented/);
 if(!expected)return JSON.parse(r.stdout);
 assert.equal(r.stdout,'');
};
try{
 const sample=run(['--sample']);
 assert.deepEqual([sample.demo,sample.total,sample.peak5min,sample.responses,sample.datesHidden,sample.from],[true,508375,207545,26,true,null]);
 const now=Date.now(),day=new Date(now).toISOString().slice(0,10).split('-');
 const folder=join(root,'sessions',...day);mkdirSync(folder,{recursive:true});
 const line=(ago,type,payload)=>JSON.stringify({type,timestamp:new Date(now-ago*60000).toISOString(),payload});
 const event=(ago,id,total)=>line(ago,'token_usage_record',{thread_id:'private-test',response_id:id,usage:{input_tokens:total-5,cached_input_tokens:50,output_tokens:5,total_tokens:total}});
 const file=join(folder,'rollout-hidden.jsonl');
 const fixture=[line(600,'session_meta',{id:'private-test',cwd:'do-not-include'}),event(401,'secret-invented-1',5000),event(19,'r2',601),event(15,'r3',799),event(14,'r4',1200),event(14,'r4',1200),line(13,'response_item',{type:'message',content:'private-text'})];
 writeFileSync(file,fixture.join('\n'));writeFileSync(join(root,'auth.json'),'secret-invented');
 const recent=run(['--hours','5','--out','review.json']);
 assert.deepEqual([recent.total,recent.peak5min,recent.responses,recent.fileCounters.duplicate],[2600,1999,3,1]);
 run(['--sample','--out','review.json'],2);assert.deepEqual(JSON.parse(readFileSync(join(root,'review.json'),'utf8')),recent);
 const all=run(['--file',file,'--file',file,'--include-times']);
 assert.equal(all.total,7600);assert.equal(all.responses,4);assert.equal(all.datesHidden,false);
 for(const args of [['--file','auth.json'],['--hours','0'],['--hours','169'],['--sample','--hours','1'],['--sample','--out','../unsafe.json'],['--sample','--out','auth.json']])run(args,2);
 console.log('PASS: packaged parser, offline sample, rolling boundary, recent scope, duplicate logs, timestamp controls, input rejection, no overwrite.');
}finally{
 const target=resolve(root);
 assert.equal(dirname(target),resolve(tmpdir()));
 assert.match(basename(target),/^quotaslate-test-[a-zA-Z0-9]{6}$/);
 rmSync(target,{recursive:true,force:true});
}
