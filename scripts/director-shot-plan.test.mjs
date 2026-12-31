import test from "node:test";
import assert from "node:assert/strict";
import { validateDirectorShotPlan } from "./director-shot-plan.mjs";
const screenplay=[{id:"shot-01",duration:5}];
const valid={storyId:"story-01",shots:[{shotId:"shot-01",attention:"The slipping axe",cameraIntent:"Push toward the pond",beats:[
 {at:0,duration:1,subject:"woodcutter",action:"anticipate",keyPose:"Hand pauses",reason:"Register the danger"}
]}]};
test("accepts a timed direction for every approved shot",()=>assert.equal(validateDirectorShotPlan(valid,screenplay).allShotsDirected,true));
test("rejects beat timing beyond the shot boundary",()=>{
 const p=structuredClone(valid);p.shots[0].beats[0].duration=6;
 assert.throws(()=>validateDirectorShotPlan(p,screenplay),/timing must fit/);
});
test("rejects missing direction for a screenplay shot",()=>{
 assert.throws(()=>validateDirectorShotPlan({storyId:"story-01",shots:[]},screenplay),/No director plan exists/);
});
