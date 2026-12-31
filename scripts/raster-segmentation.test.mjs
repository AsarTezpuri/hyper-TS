import test from "node:test";
import assert from "node:assert/strict";
import { validateRasterSegmentation, segmentationToRigLayers } from "./raster-segmentation.mjs";

const source={sha256:"a".repeat(64),width:1024,height:1536};
const input={
  source, provider:{id:"segmentation-adapter",model:"character-matte",version:"1.0.0"},
  joints:["root","torso","head","left-arm"],
  parts:[
    {id:"torso",semantic:"torso",joint:"torso",zIndex:1,asset:"assets/rig/torso.png",maskAsset:"assets/rig/masks/torso.png",width:1024,height:1536,confidence:.96,metrics:{coverageRatio:.22,edgeLeakRatio:.004,softEdgeRatio:.12,connectedComponents:1}},
    {id:"head",semantic:"head",joint:"head",zIndex:2,asset:"assets/rig/head.png",maskAsset:"assets/rig/masks/head.png",width:1024,height:1536,confidence:.93,metrics:{coverageRatio:.08,edgeLeakRatio:.006,softEdgeRatio:.14,connectedComponents:1}},
    {id:"left-arm",semantic:"upper-arm",joint:"left-arm",zIndex:3,asset:"assets/rig/left-arm.png",maskAsset:"assets/rig/masks/left-arm.png",width:1024,height:1536,confidence:.91,metrics:{coverageRatio:.06,edgeLeakRatio:.009,softEdgeRatio:.18,connectedComponents:2}}
  ]
};

test("accepts provenance-bound full-canvas masks with clean anti-aliased edges",()=>{
  const result=validateRasterSegmentation(input,source);
  assert.equal(result.quality.accepted,true);
  assert.equal(result.quality.partCount,3);
  assert.equal(result.quality.maxEdgeLeakRatio,.009);
  assert.deepEqual(segmentationToRigLayers(result),[
    {id:"torso",joint:"torso",zIndex:1,asset:"assets/rig/torso.png"},
    {id:"head",joint:"head",zIndex:2,asset:"assets/rig/head.png"},
    {id:"left-arm",joint:"left-arm",zIndex:3,asset:"assets/rig/left-arm.png"}
  ]);
});

test("rejects stale source digest or changed canvas dimensions",()=>{
  assert.throws(()=>validateRasterSegmentation(input,{...source,sha256:"b".repeat(64)}),/exact source image digest/);
  assert.throws(()=>validateRasterSegmentation(input,{...source,width:800}),/exact source image digest/);
});

test("rejects masks that would create misaligned pivots",()=>{
  const changed=structuredClone(input); changed.parts[0].width=900;
  assert.throws(()=>validateRasterSegmentation(changed,source),/source canvas dimensions/);
});

test("rejects weak confidence, edge leakage and noisy hard edges",()=>{
  const weak=structuredClone(input); weak.parts[0].confidence=.5;
  assert.throws(()=>validateRasterSegmentation(weak,source),/below the acceptance threshold/);
  const leak=structuredClone(input); leak.parts[0].metrics.edgeLeakRatio=.08;
  assert.throws(()=>validateRasterSegmentation(leak,source),/edge leakage/);
  const hard=structuredClone(input); hard.parts[0].metrics.softEdgeRatio=.8;
  assert.throws(()=>validateRasterSegmentation(hard,source),/hard or noisy matte edge/);
});

test("rejects unsafe assets, duplicate parts, invalid coverage and unknown joints",()=>{
  const unsafe=structuredClone(input); unsafe.parts[0].asset="../torso.png";
  assert.throws(()=>validateRasterSegmentation(unsafe,source),/safe repository-relative/);
  const duplicate=structuredClone(input); duplicate.parts[1].id="torso";
  assert.throws(()=>validateRasterSegmentation(duplicate,source),/duplicate part id/);
  const coverage=structuredClone(input); coverage.parts[0].metrics.coverageRatio=.999;
  assert.throws(()=>validateRasterSegmentation(coverage,source),/implausible mask coverage/);
  const joint=structuredClone(input); joint.parts[0].joint="unknown";
  assert.throws(()=>validateRasterSegmentation(joint,source),/missing rig joint/);
});

test("does not let unaccepted provider output enter the rig renderer",()=>{
  assert.throws(()=>segmentationToRigLayers({schemaVersion:1,quality:{accepted:false},parts:[]}),/Only an accepted/);
  const result=validateRasterSegmentation(input,source);
  assert.equal(Object.isFrozen(result),true);
  assert.equal(Object.isFrozen(result.parts),true);
});
