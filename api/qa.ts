import { dictionaryStore, sentenceParagraphCandidates } from "../server/dictionary.ts";
import * as qwen from "../server/provider.ts";
import * as mistral from "../server/provider.qa-mistral.ts";
import { sentences } from "../src/help.ts";

const cases = [
"Er stieg in den Zug ein.", "Der Preis stieg um ein Prozent.",
"Sie rief ihre Schwester an.", "Am Morgen ist er früh aufgestanden.",
"Als sie ankam, hatte er schon gegessen.", "Obwohl es regnete, machte sie sich auf den Weg.",
"Er blieb zu Hause, weil er sich nicht wohlfühlte.", "Den Schlüssel gab sie ihrem Nachbarn.",
"Er hat ihr das Buch zurückgegeben.", "Ich habe mich an seinen Namen erinnert.",
"Auf der Bank saß ein alter Mann.", "Morgen geht sie zur Bank, um Geld abzuheben.",
"Sie nahm ihren Mut zusammen und klopfte an die Tür.", "Ich drücke dir für morgen die Daumen.",
"Das Fenster ließ sich nicht öffnen.", "Seit zwei Wochen wartet er auf eine Antwort.",
"Er musste nicht arbeiten, aber er durfte auch nicht bleiben.", "Der Kaffee war zu heiß, um ihn sofort zu trinken.",
"Das Kind, dem sie half, lächelte.", "Dann öffnete Lina die Tür."
];
function json(x:unknown,status=200){return Response.json(x,{status,headers:{"cache-control":"no-store"}})}
export default {async fetch(req:Request){
  if(process.env.VERCEL_ENV!=="preview" || process.env.VERCEL_GIT_COMMIT_REF!=="qa-final-20261230") return json({error:"disabled"},404);
  const key=process.env.LESY_FINAL_QA_KEY;
  if(!key)return json({error:"qa-key-not-configured"},503);
  if(req.method==="GET")return new Response('<!doctype html><meta charset="utf-8"><title>Lesy fixed QA</title><h1>Lesy fixed QA</h1><p>Only original test sentences; capped temporary key. <button id="run">Run fixed comparison</button></p><pre id="out"></pre><script>let running=false; document.getElementById("run").onclick=async()=>{if(running)return;running=true;const o=document.getElementById("out");const result=[];for(let i=0;i<10;i++){for(const m of ["A","B"]){try{const r=await fetch("/api/qa",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({i,m})});const v=await r.json();result.push(v);o.textContent=JSON.stringify(result,null,2);if(v.blocker){return;}}catch(e){o.textContent+="\\nTest interrupted; do not retry blindly";return;}}}document.getElementById("run").textContent="Completed";};</script>',{headers:{"content-type":"text/html;charset=utf-8","cache-control":"no-store"}});
  if(req.method!=="POST"||req.headers.get("content-type")!=="application/json")return json({error:"method"},405);
  let payload;try{payload=await req.json()}catch{return json({error:"invalid"},400)}
  const {i,m}=payload;
  if(!Number.isInteger(i)||i<0||i>=10||!["A","B"].includes(m))return json({error:"invalid"},400);
  const provider=m==="A"?qwen:mistral;
  try{
    const r=await fetch("https://openrouter.ai/api/v1/key",{headers:{authorization:"Bearer "+key},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(9000)});
    const d=(await r.json()).data;
    if(!r.ok||d.limit!==1||d.limit_reset!==null||d.is_management_key!==false||d.byok_usage!==0||typeof d.limit_remaining!=="number"||d.limit_remaining<0.04)return json({m,i,blocker:"qa-key-cap-or-balance"});
    const route=await provider.routeStatus(key,fetch);
    if(!route.sampleReady)return json({m,i,blocker:"route-not-qualified",route});
    const paragraph=cases[i*2]+" "+cases[i*2+1];const ranges=sentences(paragraph);
    if(ranges.length!==2)return json({m,i,blocker:"fixture"});
    const q={paragraph,selection:null,sentence:ranges[1]};const order=[ranges[1],ranges[0]];
    const candidates=await sentenceParagraphCandidates(dictionaryStore(),q,order);
    const started=Date.now(), answers:unknown[]=[];
    try{
      const live=await provider.openSentenceStream(q,candidates,key,fetch,req.signal);
      const receipt=await live.consume(item=>{answers.push({caseId:item.start===ranges[1].start?i*2+2:i*2+1,firstMs:Date.now()-started,hint:item.answer.hint,strongerHint:item.answer.strongerHint,translation:item.answer.translation,terms:item.answer.terms})});
      return json({m,i,answers,terminalMs:Date.now()-started,micros:receipt.micros});
    }catch(e){return json({m,i,answers,terminalMs:Date.now()-started,failure:e instanceof provider.GenerationFailure?e.stage:"request-failed"})}
  }catch{return json({m,i,blocker:"preflight-failed"})}
}}
