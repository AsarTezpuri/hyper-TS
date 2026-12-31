import test from "node:test";
import assert from "node:assert/strict";
import { validateImageAssetPlan } from "./image-asset-plan.mjs";
const valid={storyId:"story-01",assets:[
 {id:"hero",role:"character-reference",description:"Approved hero design",version:"v1",identityLocked:true},
 {id:"forest",role:"location-plate",description:"Forest layout",version:"v1"}
],shotAssets:[{shotId:"shot-01",assetIds:["hero","forest"]}]};
test("accepts versioned role-specific assets and complete shot coverage",()=>{
 const r=validateImageAssetPlan(valid,["shot-01"]);assert.equal(r.coveredShotCount,1);assert.equal(r.identityReferencesLocked,true);
});
test("rejects unlocked character identity references",()=>{
 const p=structuredClone(valid);p.assets[0].identityLocked=false;
 assert.throws(()=>validateImageAssetPlan(p,["shot-01"]),/identityLocked=true/);
});
test("rejects missing shot coverage and unknown asset IDs",()=>{
 const p=structuredClone(valid);p.shotAssets[0].assetIds=["missing"];
 assert.throws(()=>validateImageAssetPlan(p,["shot-01","shot-02"]),/unknown asset/);
});
