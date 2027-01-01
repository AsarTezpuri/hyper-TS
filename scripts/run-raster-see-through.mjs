import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createSeeThroughAdapter} from "./raster-see-through-adapter.mjs";
import {buildRasterSegmentationAssets} from "./raster-segmentation-pipeline.mjs";

function usage(){
  return [
    "Usage: npm run raster:infer -- --image <source.png> --rig-id <id> --joints <comma-separated-joint-ids> [--root-dir <repo-root>]",
    "Environment: SEE_THROUGH_BRIDGE=<executable>",
    "Optional: SEE_THROUGH_BRIDGE_ARGS='[\\"arg1\\",\\"arg2\\"]'",
    "The bridge must return full-canvas 8-bit grayscale PNG masks using hyperautomation-raster/v1."
  ].join("\\n");
}
function parseArgs(argv){
  const values=new Map();
  for(let i=0;i<argv.length;i++){
    const key=argv[i];
    if(!key.startsWith("--")||i+1>=argv.length||argv[i+1].startsWith("--"))throw new Error("Invalid argument near "+key+".\\n"+usage());
    if(values.has(key))throw new Error("Duplicate argument: "+key);
    values.set(key,argv[++i]);
  }
  const image=values.get("--image"),rigId=values.get("--rig-id"),jointText=values.get("--joints");
  if(!image||!rigId||!jointText)throw new Error(usage());
  const joints=jointText.split(",").map(value=>value.trim()).filter(Boolean);
  if(!joints.length||new Set(joints).size!==joints.length)throw new Error("--joints must contain unique, comma-separated joint ids.");
  const allowed=new Set(["--image","--rig-id","--joints","--root-dir"]);
  for(const key of values.keys())if(!allowed.has(key))throw new Error("Unknown argument: "+key);
  return {image,rigId,joints,rootDir:resolve(values.get("--root-dir")??process.cwd())};
}
function pngDimensions(buffer){
  const signature=Buffer.from([137,80,78,71,13,10,26,10]);
  if(buffer.length<24||!buffer.subarray(0,8).equals(signature)||buffer.toString("ascii",12,16)!=="IHDR"){
    throw new Error("Source image must be a valid PNG with an IHDR header.");
  }
  const width=buffer.readUInt32BE(16),height=buffer.readUInt32BE(20);
  if(!width||!height||width*height>1e8)throw new Error("Source PNG dimensions are invalid or exceed the raster pixel safety limit.");
  return {width,height};
}

try{
  const args=parseArgs(process.argv.slice(2));
  const imagePath=resolve(args.image);
  const image=await readFile(imagePath);
  const {width,height}=pngDimensions(image);
  let bridgeArgs=[];
  if(process.env.SEE_THROUGH_BRIDGE_ARGS){
    bridgeArgs=JSON.parse(process.env.SEE_THROUGH_BRIDGE_ARGS);
    if(!Array.isArray(bridgeArgs)||bridgeArgs.some(value=>typeof value!=="string")){
      throw new Error("SEE_THROUGH_BRIDGE_ARGS must be a JSON array of strings.");
    }
  }
  const adapter=createSeeThroughAdapter({command:process.env.SEE_THROUGH_BRIDGE,args:bridgeArgs});
  const result=await buildRasterSegmentationAssets({
    image,sourceSha256:createHash("sha256").update(image).digest("hex"),
    sourceWidth:width,sourceHeight:height,joints:args.joints,rigId:args.rigId,
    adapter,rootDir:args.rootDir
  });
  process.stdout.write(JSON.stringify({
    status:"segmentation-accepted",source:{path:imagePath,sha256:createHash("sha256").update(image).digest("hex"),width,height},
    provider:result.segmentation.provider,quality:result.segmentation.quality,
    layers:result.layers,assets:result.assets
  },null,2)+"\\n");
}catch(error){
  process.stderr.write("Raster inference failed: "+error.message+"\\n");
  process.exitCode=1;
}
