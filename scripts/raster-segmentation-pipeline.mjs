import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,relative,dirname} from "node:path";
import {refineRasterCutout} from "./raster-png.mjs";
import {validateRasterSegmentation,segmentationToRigLayers} from "./raster-segmentation.mjs";

const SAFE_ID=/^[a-z0-9][a-z0-9-]{0,47}$/;
const sha256=buffer=>createHash("sha256").update(buffer).digest("hex");
function safeAssetPath(value){return typeof value==="string"&&/^assets\/[a-z0-9_./-]+\.png$/.test(value)&&!value.split("/").includes("..");}

/**
 * Run a pluggable segmentation adapter, refine each grayscale matte into a
 * full-canvas transparent PNG, validate all parts, then persist the complete
 * set atomically at the workflow level (no writes occur before validation).
 *
 * adapter.segment receives {image, source:{sha256,width,height}, joints}.
 * It returns {provider:{id,model,version}, parts:[{id,semantic,joint,zIndex,confidence,maskPng}]}.
 */
export async function buildRasterSegmentationAssets({
  image,sourceSha256,sourceWidth,sourceHeight,joints,rigId,adapter,
  rootDir=process.cwd(),minConfidence=0.72,maxBorderLeakRatio=0.005,maxSoftEdgeRatio=0.35
}){
  if(!Buffer.isBuffer(image)||!image.length)throw new Error("Raster pipeline needs the original source PNG buffer.");
  if(sha256(image)!==String(sourceSha256||"").toLowerCase())throw new Error("Raster source SHA-256 does not match the supplied image bytes.");
  if(!Number.isInteger(sourceWidth)||sourceWidth<1||!Number.isInteger(sourceHeight)||sourceHeight<1)throw new Error("Raster source dimensions must be positive integers.");
  if(!SAFE_ID.test(rigId||""))throw new Error("Raster rig id must be a safe lowercase identifier.");
  if(!adapter||typeof adapter.segment!=="function")throw new Error("A segmentation adapter with a segment() method is required.");
  if(!Array.isArray(joints)||!joints.length)throw new Error("Raster pipeline needs the target rig joints.");
  const output=await adapter.segment({image,source:{sha256:sourceSha256,width:sourceWidth,height:sourceHeight},joints});
  if(!output||!Array.isArray(output.parts)||output.parts.length<2)throw new Error("Segmentation adapter must return at least two body-part masks.");
  const prepared=[];
  for(const part of output.parts){
    if(!part||!SAFE_ID.test(part.id||""))throw new Error("Segmentation adapter returned an unsafe part id.");
    if(!Buffer.isBuffer(part.maskPng))throw new Error("Segmentation part "+part.id+" is missing its grayscale PNG mask.");
    const layerImage=part.cutoutPng??image;
    if(!Buffer.isBuffer(layerImage))throw new Error("Segmentation part "+part.id+" cutoutPng must be a PNG buffer when supplied.");
    const refined=refineRasterCutout(layerImage,part.maskPng,{maxBorderLeakRatio});
    if(refined.width!==sourceWidth||refined.height!==sourceHeight)throw new Error("Segmentation mask dimensions do not match the declared source canvas.");
    const base="assets/raster/"+rigId;
    const asset=base+"/parts/"+part.id+".png",maskAsset=base+"/masks/"+part.id+".png";
    if(!safeAssetPath(asset)||!safeAssetPath(maskAsset))throw new Error("Generated raster asset path is unsafe.");
    prepared.push({id:part.id,semantic:part.semantic,joint:part.joint,zIndex:part.zIndex,
      asset,maskAsset,width:refined.width,height:refined.height,confidence:part.confidence,
      metrics:refined.metrics,cutout:refined.png,mask:part.maskPng});
  }
  const segmentation=validateRasterSegmentation({
    source:{sha256:sourceSha256,width:sourceWidth,height:sourceHeight},
    provider:output.provider,joints,
    parts:prepared.map(({cutout,mask,...part})=>part)
  },{sha256:sourceSha256,width:sourceWidth,height:sourceHeight},{
    minConfidence,maxEdgeLeakRatio:maxBorderLeakRatio,maxSoftEdgeRatio
  });
  const root=resolve(rootDir);
  for(const part of prepared){
    for(const [asset,bytes] of [[part.asset,part.cutout],[part.maskAsset,part.mask]]){
      const target=resolve(root,asset);
      const rel=relative(root,target);
      if(rel.startsWith("..")||rel.includes("\\"))throw new Error("Raster asset path escaped the repository root.");
      await mkdir(dirname(target),{recursive:true});
      await writeFile(target,bytes,{flag:"w"});
    }
  }
  return Object.freeze({segmentation,layers:segmentationToRigLayers(segmentation),assets:Object.freeze(prepared.map(p=>Object.freeze({id:p.id,asset:p.asset,maskAsset:p.maskAsset,metrics:p.metrics})))});
}
