/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, run outside the app as an isolated user */
const fs=require('fs'); const B='/tmp/mcpbench';
const {analyze}=require(B+'/email-guard-mcp-1.4.0/package/core/engines/url.js');
const rows=JSON.parse(fs.readFileSync(B+'/benchmark.json','utf8')); const out=[];
for (const r of rows){ const t=performance.now(); try{ const a=analyze(r.url); const s=a.score; out.push(JSON.stringify({...r,score:s,verdict:s>=50?'malicious':s>=25?'suspicious':'safe',level:s>=50?2:s>=25?1:0,ms:+(performance.now()-t).toFixed(2),top:a.flags.slice(0,4).map(f=>f.id)})); }catch(e){ out.push(JSON.stringify({...r,score:null,error:String(e)})); } }
fs.writeFileSync(B+'/res_email_guard.jsonl', out.join('\n')+'\n'); console.log('email_guard done');
