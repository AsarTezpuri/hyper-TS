import { validateDikoWorkflow } from "./diko-workflow-contract.mjs";
const ORDER=["screenplay","imagePlan","directorPlan","filmDirector"];
export function evaluateDikoProductionReadiness(workflow) {
 const contract=validateDikoWorkflow(workflow);
 const blockers=[];
 for(const stage of ORDER.slice(0,3))if(workflow[stage].status!=="ready")blockers.push(stage+" is "+workflow[stage].status+".");
 if(workflow.filmDirector.blockers.length)blockers.push(...workflow.filmDirector.blockers);
 return {
  storyId:contract.storyId,
  productionReady:blockers.length===0 && workflow.filmDirector.status==="ready",
  blockers:[...new Set(blockers)],
  handoffOrder:["screenwriter","image","director","film-director"],
  shotCount:contract.shotCount,
  assetCount:contract.assetCount
 };
}
