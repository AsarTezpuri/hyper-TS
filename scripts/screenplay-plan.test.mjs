import test from "node:test";
import assert from "node:assert/strict";
import { validateScreenplayPlan } from "./screenplay-plan.mjs";
const valid = { storyId:"story-01", sourceSha256:"b".repeat(64), scenes:[
  { id:"scene-01", order:1, purpose:"Establish the forest", shots:[
    { id:"shot-01", order:1, duration:4, purpose:"Introduce the woodcutter", visualBeat:"He walks into the forest", dialogueRefs:["line-01"] },
    { id:"shot-02", order:2, duration:3, purpose:"Show the pond", visualBeat:"The pond is still", dialogueRefs:[] }
  ]}
]};
test("accepts ordered scenes and shots with exact source dialogue references",()=>{
 const r=validateScreenplayPlan(valid,["line-01"]); assert.equal(r.shotCount,2); assert.equal(r.sourceDialoguePreserved,true);
});
test("rejects dialogue rewrites",()=>{
 const p=structuredClone(valid); p.scenes[0].shots[0].dialogueText="rewritten";
 assert.throws(()=>validateScreenplayPlan(p,["line-01"]),/cannot contain rewritten dialogue/);
});
test("rejects unknown dialogue references and out-of-order shots",()=>{
 const p=structuredClone(valid); p.scenes[0].shots[0].dialogueRefs=["invented"]; p.scenes[0].shots[1].order=1;
 assert.throws(()=>validateScreenplayPlan(p,["line-01"]),/unknown source dialogue/);
});
