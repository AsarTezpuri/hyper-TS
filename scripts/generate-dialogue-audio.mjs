import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const manifest=JSON.parse(await readFile(path.join(repo,"story.json"),"utf8"));
const lines=manifest.audio?.dialogues||[];
if(!lines.length){console.log("No dialogue entries; skipping Gemini TTS.");process.exit(0);}
const key=process.env.GEMINI_API_KEY;
if(!key)throw new Error("GEMINI_API_KEY is missing. Add it to GitHub Actions Secrets or local environment.");
const speakers=manifest.audio?.speakers||{};
const model=process.env.GEMINI_TTS_MODEL||"gemini-3.8-flash-tts";
const out=path.join(repo,"assets","audio");await mkdir(out,{recursive:true});
function audioData(p){if(p.output_audio?.data)return p.output_audio.data;for(let i=(p.steps||[]).length-1;i>=0;i--){const s=p.steps[i];if(s.type==="model_output")for(const c of s.content||[])if(c.type==="audio"&&c.data)return c.data;}return null;}
for(const [i,line] of lines.entries()){
 if(!/^[a-z0-9-]+$/.test(line.id||"")||!line.speaker||!line.text||!Number.isFinite(Number(line.start)))throw new Error("Dialogue "+i+" needs id, speaker, exact text and numeric start.");
 const voice=line.voice||speakers[line.speaker];if(!voice)throw new Error("No Gemini voice configured for "+line.speaker+".");
 const body={model,input:[{type:"user_input",content:[{type:"text",text:line.text,annotations:[{type:"speech_metadata",style:line.style||"natural, expressive character dialogue; speak the supplied words exactly"}]}]}],response_format:{type:"audio"},generation_config:{speech_config:[{voice}]}};
 let data=null,last="";
 for(let attempt=1;attempt<=3;attempt++){
  const r=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"x-goog-api-key":key,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const p=await r.json().catch(()=>({}));
  if(r.ok){data=audioData(p);if(!data)throw new Error("Gemini returned no audio for "+line.id+": "+JSON.stringify(p).slice(0,1000));break;}
  last="Gemini TTS HTTP "+r.status+": "+JSON.stringify(p);
  if(![429,500,502,503,504].includes(r.status)||attempt===3)throw new Error(last);
  await new Promise(resolve=>setTimeout(resolve,attempt*2000));
 }
 const wav=Buffer.from(data,"base64");if(wav.length<1000||wav.toString("ascii",0,4)!=="RIFF")throw new Error("Gemini did not return a complete WAV for "+line.id+".");
 const file=path.join(out,line.id+".wav");await writeFile(file,wav);console.log("Generated "+line.id+" ("+line.speaker+" / "+voice+") "+wav.length+" bytes");
}
console.log("Gemini dialogue generation complete using "+model+".");
