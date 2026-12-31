const ACTIONS=new Set(["anticipate","move","hold","settle","react","reveal","transfer","follow-through"]);
export function validateDirectorShotPlan(plan, screenplayShots) {
 const errors=[];
 if(!plan||typeof plan!=="object"||Array.isArray(plan))throw new Error("Director shot plan must be an object.");
 if(!String(plan.storyId||"").trim())errors.push("storyId is required.");
 if(!Array.isArray(screenplayShots)||screenplayShots.length===0)errors.push("screenplayShots must be supplied.");
 if(!Array.isArray(plan.shots))errors.push("shots must be an array.");
 const source=new Map((Array.isArray(screenplayShots)?screenplayShots:[]).map(s=>[s.id,s]));
 const seen=new Set();
 for(const [i,s] of (Array.isArray(plan.shots)?plan.shots:[]).entries()){
  const label="shots["+i+"]", original=source.get(s?.shotId);
  if(!original){errors.push(label+" must reference an approved screenplay shot.");continue;}
  if(seen.has(s.shotId))errors.push(label+" duplicates shot direction.");seen.add(s.shotId);
  if(!String(s.attention||"").trim()||!String(s.cameraIntent||"").trim())errors.push(label+" needs attention and cameraIntent.");
  if(!Array.isArray(s.beats)||s.beats.length===0){errors.push(label+" needs at least one timed beat.");continue;}
  for(const [j,b] of s.beats.entries()){
   const bl=label+".beats["+j+"]";
   if(!Number.isFinite(b?.at)||b.at<0||!Number.isFinite(b?.duration)||b.duration<=0||b.at+b.duration>original.duration+0.001)errors.push(bl+" timing must fit inside the screenplay shot.");
   if(!ACTIONS.has(b?.action))errors.push(bl+".action is unsupported.");
   if(!String(b?.subject||"").trim()||!String(b?.keyPose||"").trim()||!String(b?.reason||"").trim())errors.push(bl+" needs subject, visible keyPose and reason.");
  }
 }
 for(const id of source.keys())if(!seen.has(id))errors.push("No director plan exists for screenplay shot "+id+".");
 if(errors.length){const e=new Error("Director shot plan rejected:\n- "+errors.join("\n- "));e.validationErrors=errors;throw e;}
 return {storyId:plan.storyId,directedShotCount:seen.size,allShotsDirected:true};
}
