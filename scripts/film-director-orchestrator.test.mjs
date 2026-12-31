import test from "node:test";
import assert from "node:assert/strict";
import { evaluateDikoProductionReadiness } from "./film-director-orchestrator.mjs";
const base={
 schemaVersion:1,story:{id:"story-01",sourceSha256:"c".repeat(64)},
 screenplay:{status:"ready",shots:[{id:"shot-01",sceneId:"scene-01",order:1,duration:4,purpose:"Reveal",visualBeat:"Hand reaches",dialogueRefs:[]}]},
 imagePlan:{status:"ready",assets:[{id:"hero",role:"character-reference",description:"Hero identity",version:"v1"}],shotAssets:[{shotId:"shot-01",assetIds:["hero"]}]},
 directorPlan:{status:"ready",shots:[{shotId:"shot-01",attention:"Hand",cameraIntent:"Hold",beats:[{at:0,duration:1,subject:"hero",action:"hold",keyPose:"Hand held",reason:"Emphasize pause"}]}]},
 filmDirector:{status:"ready",blockers:[],handoffs:[{from:"screenwriter",to:"image",artifactRef:"screenplay:story-01"}]}
};
test("declares readiness only when all four stages are ready",()=>{
 const r=evaluateDikoProductionReadiness(base);assert.equal(r.productionReady,true);assert.deepEqual(r.handoffOrder,["screenwriter","image","director","film-director"]);
});
test("keeps production blocked while any upstream stage is pending",()=>{
 const w=structuredClone(base);w.imagePlan.status="pending";w.filmDirector.status="pending";
 const r=evaluateDikoProductionReadiness(w);assert.equal(r.productionReady,false);assert.ok(r.blockers.some(x=>x.startsWith("imagePlan is pending")));
});
