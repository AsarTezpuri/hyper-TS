import test from "node:test";
import assert from "node:assert/strict";
import {createSeeThroughAdapter} from "./raster-see-through-adapter.mjs";

const png=Buffer.from([137,80,78,71,13,10,26,10,0]);
const source={sha256:"a".repeat(64),width:10,height:12};
const input={image:png,source,joints:["root","torso"]};
function bridge(body,exit=0){
  const script="let s=\"\";process.stdin.setEncoding('utf8');process.stdin.on('data',c=>s+=c);process.stdin.on('end',()=>{const q=JSON.parse(s);"+body+"});process.exitCode="+exit+";";
  return createSeeThroughAdapter({command:process.execPath,args:["-e",script],timeoutMs:2000});
}
test("adapts bridge JSON into provider-neutral PNG mask buffers",async()=>{
 const adapter=bridge("const r={protocol:'hyperautomation-raster/v1',provider:{id:'see-through',model:'l2d-sam',version:'iter2'},parts:[{id:'torso',semantic:'torso',joint:'torso',zIndex:1,confidence:.96,maskPngBase64:'"+png.toString("base64")+"',cutoutPngBase64:'"+png.toString("base64")+"'} ,{id:'head',semantic:'head',joint:'root',zIndex:2,confidence:.95,maskPngBase64:'"+png.toString("base64")+"',cutoutPngBase64:'"+png.toString("base64")+"'}]};process.stdout.write(JSON.stringify(r));");
 const result=await adapter.segment(input);
 assert.equal(result.provider.id,"see-through");
 assert.equal(result.parts.length,2);
 assert.deepEqual(result.parts[0].maskPng,png);
 assert.deepEqual(result.parts[0].cutoutPng,png);
});
test("rejects protocol mismatches and malformed mask payloads",async()=>{
 const wrong=bridge("process.stdout.write(JSON.stringify({protocol:'v0',parts:[]}));");
 await assert.rejects(()=>wrong.segment(input),/protocol version/);
 const bad=bridge("process.stdout.write(JSON.stringify({protocol:'hyperautomation-raster/v1',provider:{id:'see-through',model:'x',version:'1'},parts:[{id:'a',semantic:'arm',joint:'root',zIndex:0,confidence:.9,maskPngBase64:'bm90cG5n'},{id:'b',semantic:'leg',joint:'root',zIndex:1,confidence:.9,maskPngBase64:'bm90cG5n'}]}));");
 await assert.rejects(()=>bad.segment(input),/valid base64|not a PNG/);
});
test("reports a non-zero bridge exit with stderr context",async()=>{
 const adapter=createSeeThroughAdapter({command:process.execPath,args:["-e","console.error('model unavailable');process.exit(3);"],timeoutMs:2000});
 await assert.rejects(()=>adapter.segment(input),/exited with code 3.*model unavailable/);
});
test("rejects missing bridge configuration",()=>assert.throws(()=>createSeeThroughAdapter({command:""}),/SEE_THROUGH_BRIDGE/));
