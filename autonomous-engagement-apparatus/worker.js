export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, service: "autonomous-engagement-apparatus", mode: "staging", liveDistribution: false, timestamp: new Date().toISOString() }, { headers: corsHeaders() });
    }
    if (url.pathname === "/api/run" && request.method === "POST") {
      if (!env.CAMPAIGNS_DB || !env.APP_QUEUE) return Response.json({error:"Persistence/queue bindings missing"}, {status:503,headers:corsHeaders()});
      const body = await request.json().catch(()=>({}));
      const count = Math.max(1,Math.min(250,Number(body.count)||25));
      const source = String(body.source||"Union Hall staging test").slice(0,4000);
      const strategy = ["mixed","headline","cta","short"].includes(body.strategy)?body.strategy:"mixed";
      const id = crypto.randomUUID(), now = new Date().toISOString();
      await env.CAMPAIGNS_DB.prepare("INSERT INTO campaigns(id,source,strategy,requested_jobs,status,created_at) VALUES(?,?,?,?,?,?)").bind(id,source,strategy,count,"queued",now).run();
      const jobs = [];
      for(let i=1;i<=count;i++){
        const jobId=id+"-"+String(i).padStart(4,"0");
        const payload={campaignId:id,jobId,sequence:i,source,strategy};
        jobs.push({payload,stmt:env.CAMPAIGNS_DB.prepare("INSERT INTO post_jobs(id,campaign_id,sequence,payload,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").bind(jobId,id,i,JSON.stringify(payload),"queued",now,now)});
      }
      for(let i=0;i<jobs.length;i+=100) await env.CAMPAIGNS_DB.batch(jobs.slice(i,i+100).map(x=>x.stmt));
      for(let i=0;i<jobs.length;i+=50) await env.APP_QUEUE.sendBatch(jobs.slice(i,i+50).map(x=>({body:x.payload})));
      return Response.json({accepted:true,campaignId:id,queued:count,mode:"persistent-queue-staging",mediaMutation:false,externalPosting:false},{headers:corsHeaders()});
    }
    if (url.pathname.startsWith("/api/campaign/") && request.method === "GET") {
      if (!env.CAMPAIGNS_DB) return Response.json({error:"D1 binding missing"},{status:503,headers:corsHeaders()});
      const id=url.pathname.split("/").pop();
      const campaign=await env.CAMPAIGNS_DB.prepare("SELECT * FROM campaigns WHERE id=?").bind(id).first();
      if(!campaign) return Response.json({error:"Campaign not found"},{status:404,headers:corsHeaders()});
      const jobs=await env.CAMPAIGNS_DB.prepare("SELECT id,sequence,status,attempts,output_key,sha256,error,updated_at FROM post_jobs WHERE campaign_id=? ORDER BY sequence").bind(id).all();
      return Response.json({campaign,jobs:jobs.results},{headers:corsHeaders()});
    }
    if (url.pathname === "/api/measure" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const count = Math.max(1, Math.min(5000, Number(body.count) || 1));
      const throttleMs = Math.max(0, Math.min(10000, Number(body.throttleMs) || 0));
      return Response.json({ accepted: true, count, throttleMs, mode: "benchmark-only", note: "No external social posting or account actions are connected." }, { headers: corsHeaders() });
    }
    if (url.pathname !== "/" && url.pathname !== "/index.html") return new Response("Not found", { status: 404 });
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  },
  async queue(batch, env) {
    for (const message of batch.messages) {
      const p=message.body, now=new Date().toISOString();
      try {
        await env.CAMPAIGNS_DB.prepare("UPDATE post_jobs SET status='processing',attempts=attempts+1,updated_at=? WHERE id=?").bind(now,p.jobId).run();
        // This consumer proves durable asynchronous job execution; media mutation is a separate adapter.
        await env.CAMPAIGNS_DB.prepare("UPDATE post_jobs SET status='processed_staging',error='FFmpeg/R2 mutation adapter not attached',updated_at=? WHERE id=?").bind(new Date().toISOString(),p.jobId).run();
        await env.CAMPAIGNS_DB.prepare("UPDATE campaigns SET completed_jobs=completed_jobs+1 WHERE id=?").bind(p.campaignId).run();
        message.ack();
      } catch(err) {
        await env.CAMPAIGNS_DB.prepare("UPDATE post_jobs SET status='failed',error=?,updated_at=? WHERE id=?").bind(String(err).slice(0,500),new Date().toISOString(),p.jobId).run().catch(()=>{});
        message.retry({delaySeconds:30});
      }
    }
  }
};
function corsHeaders() { return { "access-control-allow-origin": "*", "content-type": "application/json", "cache-control": "no-store" }; }
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autonomous Engagement Apparatus — Staging</title>
<style>
:root{color-scheme:dark;--bg:#0a0d12;--panel:#131a24;--line:#283447;--text:#edf3fc;--muted:#93a4bc;--blue:#63b3ff;--green:#68e0b2;--amber:#f4c16b}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 85% 0,#182b43 0,transparent 34%),var(--bg);color:var(--text);font:15px/1.5 system-ui,Segoe UI,sans-serif}main{max-width:1150px;margin:auto;padding:28px 18px 60px}.top{display:flex;justify-content:space-between;gap:18px;align-items:center;flex-wrap:wrap}.eyebrow{color:var(--blue);font-size:12px;letter-spacing:.16em;text-transform:uppercase;font-weight:700}h1{font-size:clamp(27px,4vw,42px);line-height:1.1;margin:8px 0}p{color:var(--muted)}.badge{border:1px solid #4a6c85;color:var(--green);border-radius:99px;padding:6px 11px;font-size:12px}.grid{display:grid;grid-template-columns:1.1fr .9fr;gap:16px;margin-top:22px}@media(max-width:800px){.grid{grid-template-columns:1fr}}.panel{background:linear-gradient(145deg,#161e2a,#10151d);border:1px solid var(--line);border-radius:16px;padding:20px;box-shadow:0 12px 40px #0003}.panel h2{font-size:18px;margin:0 0 14px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.control{margin:14px 0}.control label{display:block;font-size:12px;color:var(--muted);margin-bottom:7px}input,textarea,select{width:100%;background:#0b1119;border:1px solid #334358;border-radius:9px;padding:11px;color:var(--text);font:inherit}textarea{min-height:120px;resize:vertical}.row input{width:auto}.switch{display:flex;align-items:center;gap:9px;background:#0b1119;border:1px solid #334358;padding:10px 12px;border-radius:10px}.switch input{width:auto;accent-color:var(--blue)}button{border:0;border-radius:10px;padding:11px 15px;font:700 14px system-ui;cursor:pointer;background:var(--blue);color:#07111c}button.secondary{background:#27364a;color:var(--text)}button:disabled{opacity:.5;cursor:wait}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.metric{background:#0b1119;border:1px solid var(--line);padding:14px;border-radius:11px}.metric small{color:var(--muted);display:block;font-size:11px}.metric strong{font-size:22px;display:block;margin-top:4px}.feed{max-height:260px;overflow:auto;font:12px ui-monospace,monospace;color:#a9c5e4;background:#080c11;padding:12px;border-radius:10px;white-space:pre-wrap}.variant{padding:10px;border:1px solid var(--line);border-radius:9px;margin:8px 0;color:#d5e4f5}.fine{font-size:12px;color:var(--muted)}.notice{background:#2b2113;border:1px solid #624a25;color:#f4d49a;padding:12px;border-radius:10px;font-size:12px;margin-top:15px}
</style></head><body><main>
<div class="top"><div><div class="eyebrow">Void Technology • 12 Rounds Media systems lab</div><h1>Autonomous Engagement<br>Apparatus</h1><p>Content variation, dispatch pacing, output measurement, and benchmark controls.</p></div><span class="badge">STAGING • BENCHMARK MODE</span></div>
<div class="notice">Live dashboard is deployed. This staging build tests local variation and dispatch throughput only. It is not connected to social accounts, does not publish externally, and does not trigger payments.</div>
<div class="grid"><section class="panel"><h2>1 / Input & Dispatch Controls</h2>
<div class="control"><label for="source">Base content / campaign message</label><textarea id="source">12 Rounds Media: one story, many channels. Test the distribution pipeline, measure output, and tune dispatch pacing.</textarea></div>
<div class="row"><div class="control" style="flex:1;min-width:140px"><label for="count">Variant / job count</label><input id="count" type="number" min="1" max="5000" value="24"></div><div class="control" style="flex:1;min-width:140px"><label for="throttle">Throttle delay (ms / job)</label><input id="throttle" type="number" min="0" max="10000" value="40"></div></div>
<div class="row"><label class="switch"><input id="throttleOn" type="checkbox" checked> Throttle dispatch</label><label class="switch"><input id="benchmarkOn" type="checkbox" checked> Benchmark mode</label></div>
<div class="control"><label for="strategy">Variation strategy</label><select id="strategy"><option value="mixed">Mixed headline / CTA / short-form</option><option value="headline">Headline variants</option><option value="cta">Call-to-action variants</option><option value="short">Short-form trims</option></select></div>
<div class="row"><button id="run">Run local batch</button><button id="persisted" class="secondary">Queue persistent 25-job batch</button><button id="reset" class="secondary">Reset metrics</button></div><p class="fine">Throttle caps the simulated dispatch cadence. Benchmark mode runs repeat passes and records measured wall time, throughput, and completion counts.</p></section>
<section class="panel"><h2>2 / Output Measurement</h2><div class="metrics"><div class="metric"><small>Completed</small><strong id="done">0</strong></div><div class="metric"><small>Elapsed</small><strong id="elapsed">0 ms</strong></div><div class="metric"><small>Throughput</small><strong id="rate">0/s</strong></div><div class="metric"><small>Avg / job</small><strong id="avg">0 ms</strong></div><div class="metric"><small>Dispatch throttle</small><strong id="pace">ON</strong></div><div class="metric"><small>Benchmark</small><strong id="bench">ON</strong></div></div><h2 style="margin-top:18px">Run log</h2><div id="log" class="feed">Ready. Configure controls and run a batch.</div></section></div>
<section class="panel" style="margin-top:16px"><div class="top"><h2>3 / Generated Output</h2><span class="fine" id="outCount">0 variants</span></div><div id="outputs"><p>Variants appear here after a run.</p></div></section>
</main><script>
const $=id=>document.getElementById(id);let totals={runs:0,done:0,ms:0};
const log=(s)=>$('log').textContent=s+'\\n'+$('log').textContent;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function makeVariants(base,n,strategy){const out=[];const forms=[s=>'NEW: '+s,s=>s+' — See what happens next.',s=>s.replace(/\s+/g,' ').slice(0,Math.max(30,Math.floor(s.length*.65)))+'…',s=>'WHY IT MATTERS: '+s,s=>s+' | 12 Rounds Media'];for(let i=0;i<n;i++){let s=base.trim();if(strategy==='headline')s=['The Next Chapter: '+s,'A New Angle on '+s,'The Story Behind '+s][i%3];else if(strategy==='cta')s=[s+' Watch now.','Join the conversation: '+s,'Share this: '+s][i%3];else if(strategy==='short')s=s.replace(/\s+/g,' ').slice(0,Math.max(24,Math.floor(s.length*(.5+(i%4)*.1))))+'…';else s=forms[i%forms.length](s);out.push({id:i+1,text:s});}return out}
$('persisted').onclick=async()=>{const n=Math.max(1,Math.min(250,+$('count').value||25));$('persisted').disabled=true;try{const r=await fetch('/api/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({count:n,source:$('source').value,strategy:$('strategy').value})});const j=await r.json();if(!r.ok)throw new Error(j.error||r.status);log('QUEUED '+j.queued+' durable jobs | campaign '+j.campaignId+' | async queue');log('Track: /api/campaign/'+j.campaignId);$('outputs').innerHTML='<div class="variant">Campaign '+escapeHtml(j.campaignId)+'<br>Jobs queued: '+j.queued+'<br>Media mutation: not connected<br>External posting: disabled<br><a href="/api/campaign/'+j.campaignId+'" target="_blank">View persisted campaign and job states</a></div>';}catch(e){log('QUEUE ERROR '+e.message);}finally{$('persisted').disabled=false;}};
$('run').onclick=async()=>{const n=Math.max(1,Math.min(5000,+$('count').value||1)),delay=$('throttleOn').checked?Math.max(0,Math.min(10000,+$('throttle').value||0)):0,bench=$('benchmarkOn').checked;const base=$('source').value;if(!base.trim())return alert('Enter campaign content first.');$('run').disabled=true;log('START '+n+' jobs | throttle '+delay+'ms | benchmark '+bench);const start=performance.now();let completed=0;const variants=makeVariants(base,n,$('strategy').value);const repeat=bench?2:1;for(let pass=0;pass<repeat;pass++){for(let i=0;i<variants.length;i++){completed++;if(delay)await wait(delay);if(i%Math.max(1,Math.floor(n/8))===0){$('done').textContent=completed;$('elapsed').textContent=Math.round(performance.now()-start)+' ms';}}}const ms=performance.now()-start,rate=completed/(ms/1000);totals.runs++;totals.done+=completed;totals.ms+=ms;$('done').textContent=completed;$('elapsed').textContent=ms.toFixed(1)+' ms';$('rate').textContent=rate.toFixed(1)+'/s';$('avg').textContent=(ms/completed).toFixed(2)+' ms';$('pace').textContent=delay?'ON':'OFF';$('bench').textContent=bench?'2-pass':'OFF';$('outCount').textContent=variants.length+' unique variants • '+completed+' benchmark jobs';$('outputs').innerHTML=variants.slice(0,80).map(v=>'<div class="variant"><small>#'+v.id+'</small><br>'+escapeHtml(v.text)+'</div>').join('')+(n>80?'<p class="fine">Showing first 80 of '+n+' variants.</p>':'');log('DONE '+completed+' jobs | '+ms.toFixed(1)+'ms | '+rate.toFixed(1)+' jobs/sec');$('run').disabled=false};
$('reset').onclick=()=>{totals={runs:0,done:0,ms:0};['done','elapsed','rate','avg'].forEach(id=>$(id).textContent=id==='done'?'0':id==='elapsed'?'0 ms':id==='avg'?'0 ms':'0/s');$('log').textContent='Metrics reset.';$('outputs').innerHTML='<p>Variants appear here after a run.</p>';$('outCount').textContent='0 variants'};
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
</script></body></html>`;
