const ROLES = new Set(["character-reference","location-plate","prop-reference","keyframe","background","effect"]);
export function validateImageAssetPlan(plan, screenplayShotIds) {
  const errors=[];
  if (!plan || typeof plan!=="object" || Array.isArray(plan)) throw new Error("Image asset plan must be an object.");
  if (!String(plan.storyId||"").trim()) errors.push("storyId is required.");
  if (!Array.isArray(screenplayShotIds) || screenplayShotIds.length===0) errors.push("screenplayShotIds must identify the approved shots.");
  if (!Array.isArray(plan.assets)) errors.push("assets must be an array.");
  if (!Array.isArray(plan.shotAssets)) errors.push("shotAssets must be an array.");
  const knownShots=new Set(Array.isArray(screenplayShotIds)?screenplayShotIds:[]);
  const assets=new Map(), mappedShots=new Set();
  for(const [i,a] of (Array.isArray(plan.assets)?plan.assets:[]).entries()){
    const label="assets["+i+"]";
    if(!a||typeof a!=="object"||Array.isArray(a)){errors.push(label+" must be an object.");continue;}
    if(!String(a.id||"").trim()||assets.has(a.id))errors.push(label+".id must be unique and non-empty."); else assets.set(a.id,a);
    if(!ROLES.has(a.role))errors.push(label+".role is unsupported.");
    if(!String(a.description||"").trim()||!String(a.version||"").trim())errors.push(label+" needs description and version.");
    if(a.role==="character-reference" && a.identityLocked!==true)errors.push(label+" character references must set identityLocked=true.");
  }
  for(const [i,m] of (Array.isArray(plan.shotAssets)?plan.shotAssets:[]).entries()){
    const label="shotAssets["+i+"]";
    if(!m||typeof m!=="object"||!knownShots.has(m.shotId)){errors.push(label+" must reference a screenplay shot.");continue;}
    if(mappedShots.has(m.shotId))errors.push(label+" duplicates a shot mapping.");
    mappedShots.add(m.shotId);
    if(!Array.isArray(m.assetIds)||m.assetIds.length===0)errors.push(label+".assetIds must be non-empty.");
    else for(const id of m.assetIds)if(!assets.has(id))errors.push(label+" references unknown asset "+id+".");
  }
  for(const id of knownShots)if(!mappedShots.has(id))errors.push("No image assets are assigned to screenplay shot "+id+".");
  if(errors.length){const e=new Error("Image asset plan rejected:\n- "+errors.join("\n- "));e.validationErrors=errors;throw e;}
  return {storyId:plan.storyId,assetCount:assets.size,coveredShotCount:mappedShots.size,identityReferencesLocked:true};
}
