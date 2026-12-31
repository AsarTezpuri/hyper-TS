import test from "node:test";
import assert from "node:assert/strict";
import { compileRasterRigMarkup, compileRasterRigTimeline } from "./raster-rig.mjs";
const rig={id:"woodcutter",width:1000,height:1600,joints:[
{id:"root",kind:"root",x:.5,y:.95},{id:"pelvis",parent:"root",kind:"pelvis",x:.5,y:.62},
{id:"chest",parent:"pelvis",kind:"chest",x:.5,y:.42},{id:"head",parent:"chest",kind:"head",x:.5,y:.2},
{id:"arm",parent:"chest",kind:"shoulder",x:.68,y:.44}],layers:[
{id:"body",joint:"root",zIndex:0,asset:"assets/woodcutter/body.png"},
{id:"torso",joint:"chest",zIndex:2,asset:"assets/woodcutter/torso.png"},
{id:"head",joint:"head",zIndex:3,asset:"assets/woodcutter/head.webp"},
{id:"arm",joint:"arm",zIndex:4,asset:"assets/woodcutter/arm.png"}]};
test("builds a hierarchical raster rig with aligned full-canvas layers",()=>{
 const html=compileRasterRigMarkup(rig);
 assert.match(html,/id="raster-woodcutter"/); assert.match(html,/id="woodcutter-joint-chest"/);
 assert.match(html,/left:-500px;top:-672px/); assert.match(html,/src="assets\/woodcutter\/head.webp"/);
 assert.ok(html.indexOf("woodcutter-layer-torso")<html.indexOf("woodcutter-layer-head"));
});
test("rejects missing segmented layers and unsafe artwork paths",()=>{
 assert.throws(()=>compileRasterRigMarkup({...rig,layers:[]}),/segmented artwork layer/);
 assert.throws(()=>compileRasterRigMarkup({...rig,layers:[{id:"body",joint:"root",asset:"../private.png"}]}),/safe repository-relative image asset/);
 assert.throws(()=>compileRasterRigMarkup({...rig,layers:[{id:"body",joint:"root",asset:"https:\/\/example.com\/body.png"}]}),/safe repository-relative image asset/);
});
test("compiles timed joint rotations with validated easing and scene bounds",()=>{
 const timeline=compileRasterRigTimeline(rig,[
 {joint:"arm",keyframes:[{at:1,duration:.5,angle:-35,easing:"ease-out"},{at:2,duration:.4,angle:10,easing:"linear"}]},
 {joint:"head",keyframes:[{at:1.2,duration:.3,angle:8}]}],4);
 assert.match(timeline,/woodcutter-joint-arm.*rotation:-35/); assert.match(timeline,/ease:"power2.out"/); assert.match(timeline,/ease:"none"/);
 assert.throws(()=>compileRasterRigTimeline(rig,[{joint:"unknown",keyframes:[]}],4),/unknown\/duplicate joint/);
 assert.throws(()=>compileRasterRigTimeline(rig,[{joint:"arm",keyframes:[null]}],4),/Invalid raster rig keyframe/);
 assert.throws(()=>compileRasterRigTimeline(rig,[{joint:"arm",keyframes:[{at:3.8,duration:.5,angle:20}]}],4),/Invalid raster rig keyframe/);
 assert.throws(()=>compileRasterRigTimeline(rig,[{joint:"arm",keyframes:[{at:1,duration:1,angle:10},{at:1.5,duration:.5,angle:20}]}],4),/Invalid raster rig keyframe/);
});
