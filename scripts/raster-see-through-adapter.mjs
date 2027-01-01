import {spawn} from "node:child_process";

const PNG_SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const DEFAULT_TIMEOUT_MS=10*60*1000;
const DEFAULT_MAX_OUTPUT_BYTES=64*1024*1024;

function positiveInt(value,fallback,label){
  const n=Number(value??fallback);
  if(!Number.isSafeInteger(n)||n<1)throw new Error(label+" must be a positive safe integer.");
  return n;
}
function decodePng(value,label){
  if(typeof value!=="string"||!value.length||value.length%4!==0||
     !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)){
    throw new Error(label+" must be valid base64-encoded PNG data.");
  }
  const bytes=Buffer.from(value,"base64");
  if(bytes.length<PNG_SIGNATURE.length||!bytes.subarray(0,8).equals(PNG_SIGNATURE)){
    throw new Error(label+" is not a PNG image.");
  }
  return bytes;
}

/**
 * Create a provider adapter for a separately installed See-through inference
 * bridge. The bridge is launched without a shell and communicates over
 * stdin/stdout; model weights and upstream source are never vendored here.
 *
 * Request: {protocol:"hyperautomation-raster/v1", source:{sha256,width,height},
 *           joints:string[], imagePngBase64:string}
 * Response: {protocol:"hyperautomation-raster/v1",
 *   provider:{id,model,version},
 *   parts:[{id,semantic,joint,zIndex,confidence,maskPngBase64,cutoutPngBase64?}]}
 */
export function createSeeThroughAdapter({
  command=process.env.SEE_THROUGH_BRIDGE,
  args=[],
  timeoutMs=DEFAULT_TIMEOUT_MS,
  maxOutputBytes=DEFAULT_MAX_OUTPUT_BYTES,
  env=process.env
}={}){
  if(typeof command!=="string"||!command.trim())throw new Error("Configure SEE_THROUGH_BRIDGE with the installed inference bridge executable.");
  if(!Array.isArray(args)||args.some(value=>typeof value!=="string"))throw new Error("See-through bridge args must be an array of strings.");
  const timeout=positiveInt(timeoutMs,DEFAULT_TIMEOUT_MS,"timeoutMs");
  const outputLimit=positiveInt(maxOutputBytes,DEFAULT_MAX_OUTPUT_BYTES,"maxOutputBytes");

  return Object.freeze({
    async segment({image,source,joints}){
      if(!Buffer.isBuffer(image)||!image.length)throw new Error("See-through adapter needs the source PNG buffer.");
      if(!source||typeof source.sha256!=="string"||!Number.isInteger(source.width)||!Number.isInteger(source.height)){
        throw new Error("See-through adapter needs source digest and dimensions.");
      }
      if(!Array.isArray(joints)||!joints.length||joints.some(j=>typeof j!=="string"||!j.trim())){
        throw new Error("See-through adapter needs the target rig joint ids.");
      }
      const request=JSON.stringify({protocol:"hyperautomation-raster/v1",source,joints,imagePngBase64:image.toString("base64")});
      const result=await new Promise((resolve,reject)=>{
        const child=spawn(command,args,{shell:false,stdio:["pipe","pipe","pipe"],env});
        const stdout=[],stderr=[];let outputBytes=0,settled=false;
        const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value);};
        const timer=setTimeout(()=>{child.kill("SIGKILL");finish(new Error("See-through inference bridge timed out after "+timeout+" ms."));},timeout);
        child.stdout.on("data",chunk=>{outputBytes+=chunk.length;if(outputBytes>outputLimit){child.kill("SIGKILL");finish(new Error("See-through bridge output exceeded the configured size limit."));return;}stdout.push(chunk);});
        child.stderr.on("data",chunk=>{if(Buffer.concat(stderr).length<64*1024)stderr.push(chunk);});
        child.on("error",error=>finish(new Error("Could not start See-through inference bridge: "+error.message)));
        child.on("close",code=>{
          if(settled)return;
          if(code!==0){finish(new Error("See-through inference bridge exited with code "+code+": "+Buffer.concat(stderr).toString("utf8").slice(0,4000)));return;}
          try{finish(null,JSON.parse(Buffer.concat(stdout).toString("utf8")));}catch{finish(new Error("See-through inference bridge returned invalid JSON."));}
        });
        child.stdin.on("error",error=>finish(new Error("Could not send request to See-through bridge: "+error.message)));
        child.stdin.end(request);
      });
      if(result?.protocol!=="hyperautomation-raster/v1")throw new Error("See-through bridge protocol version mismatch.");
      if(!result.provider||result.provider.id!=="see-through"||
         typeof result.provider.model!=="string"||!result.provider.model.trim()||
         typeof result.provider.version!=="string"||!result.provider.version.trim()){
        throw new Error("See-through bridge must identify provider, model and version.");
      }
      if(!Array.isArray(result.parts)||result.parts.length<2)throw new Error("See-through bridge must return at least two semantic part masks.");
      const parts=result.parts.map((part,index)=>{
        if(!part||typeof part.id!=="string"||typeof part.semantic!=="string"||
           typeof part.joint!=="string"||!Number.isInteger(part.zIndex)||
           !Number.isFinite(part.confidence)||part.confidence<0||part.confidence>1){
          throw new Error("See-through bridge returned invalid metadata for part "+index+".");
        }
        return {...part,maskPng:decodePng(part.maskPngBase64,"Mask for "+part.id),
          ...(part.cutoutPngBase64?{cutoutPng:decodePng(part.cutoutPngBase64,"Cutout for "+part.id)}:{})};
      });
      return {provider:result.provider,parts};
    }
  });
}
