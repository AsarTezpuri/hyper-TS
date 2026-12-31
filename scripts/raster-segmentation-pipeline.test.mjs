import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {deflateSync} from "node:zlib";
import {encodeRasterRgbaPng} from "./raster-png.mjs";
import {buildRasterSegmentationAssets} from "./raster-segmentation-pipeline.mjs";
function gray(w,h,values){const sig=Buffer.from([137,80,78,71,13,10,26,10]);const crc=b=>{let c=0xffffffff;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};const ch=(t,d)=>{const n=Buffer.from(t),o=Buffer.alloc(d.length+12);o.writeUInt32BE(d.length);n.copy(o,4);d.copy(o,8);o.writeUInt32BE(crc(o.subarray(4,8+d.length)),8+d.length);return o;};const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=0;const raw=Buffer.alloc((w+1)*h);for(let y=0;y<h;y++){raw[y*(w+1)]=0;for(let x=0;x<w;x++)raw[y*(w+1)+1+x]=values[y*w+x];}return Buffer.concat([sig,ch("IHDR",ih),ch("IDAT",deflateSync(raw)),ch("IEND",Buffer.alloc(0))]);}
const source=()=>encodeRasterRgbaPng(4,4,Buffer.alloc(4*4*4,255));
const adapter={segment:async()=>({provider:{id:"test",model:"mock-segmenter",version:"1"},parts:[
{id:"torso",semantic:"torso",joint:"torso",zIndex:1,confidence:.95,maskPng:gray(4,4,[0,0,0,0,0,255,255,0,0,255,255,0,0,0,0,0])},
{id:"head",semantic:"head",joint:"head",zIndex:2,confidence:.94,maskPng:gray(4,4,[0,0,0,0,0,0,255,0,0,255,0,0,0,0,0,0])}
]})};
test("runs adapter, refines soft-alpha cutouts, validates and persists rig assets",async()=>{const root=await mkdtemp(join(tmpdir(),"raster-pipeline-"));try{const image=source(),digest=createHash("sha256").update(image).digest("hex");const result=await buildRasterSegmentationAssets({image,sourceSha256:digest,sourceWidth:4,sourceHeight:4,joints:["root","torso","head"],rigId:"woodcutter",adapter,rootDir:root,maxBorderLeakRatio:0});assert.equal(result.segmentation.quality.accepted,true);assert.equal(result.layers.length,2);assert.ok((await readFile(join(root,result.assets[0].asset))).subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));assert.ok((await readFile(join(root,result.assets[0].maskAsset))).length>0);}finally{await rm(root,{recursive:true,force:true});}});
test("rejects wrong source digest and missing provider before writing files",async()=>{const root=await mkdtemp(join(tmpdir(),"raster-pipeline-"));try{const image=source(),digest=createHash("sha256").update(image).digest("hex");await assert.rejects(()=>buildRasterSegmentationAssets({image,sourceSha256:"0".repeat(64),sourceWidth:4,sourceHeight:4,joints:["root"],rigId:"woodcutter",adapter,rootDir:root}),/SHA-256/);const valid=await adapter.segment();const bad={segment:async()=>({parts:valid.parts})};await assert.rejects(()=>buildRasterSegmentationAssets({image,sourceSha256:digest,sourceWidth:4,sourceHeight:4,joints:["root","torso","head"],rigId:"woodcutter",adapter:bad,rootDir:root}),/provenance/);}finally{await rm(root,{recursive:true,force:true});}});
