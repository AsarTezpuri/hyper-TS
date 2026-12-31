import { normalizeCharacterRig } from "./motion/contract.mjs";
const SAFE_ASSET = /^assets\/[A-Za-z0-9_./-]+\.(?:png|webp|jpe?g)$/i;
const EASING = Object.freeze({ linear:"none", "ease-in":"power2.in", "ease-out":"power2.out", "ease-in-out":"power2.inOut" });
const finite = value => Number.isFinite(Number(value));
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch]);
function validateRasterLayers(rig) {
  if (!rig.layers.length) throw new Error("Raster rig needs at least one segmented artwork layer.");
  for (const layer of rig.layers) {
    if (!layer.asset || !SAFE_ASSET.test(layer.asset) || layer.asset.split("/").includes("..")) {
      throw new Error("Raster rig layer " + layer.id + " needs a safe repository-relative image asset under assets/.");
    }
  }
}
function indexRig(rig) {
  const children = new Map(rig.joints.map(joint => [joint.id, []]));
  const layers = new Map(rig.joints.map(joint => [joint.id, []]));
  for (const joint of rig.joints) if (joint.parent !== null) children.get(joint.parent).push(joint);
  for (const list of children.values()) list.sort((a,b) => a.id.localeCompare(b.id));
  for (const layer of rig.layers) layers.get(layer.joint).push(layer);
  for (const list of layers.values()) list.sort((a,b) => a.zIndex-b.zIndex || a.id.localeCompare(b.id));
  return { children, layers, root: rig.joints.find(joint => joint.parent === null) };
}
/** Build a DOM rig from pre-segmented, full-canvas transparent artwork layers. */
export function compileRasterRigMarkup(input) {
  const rig = normalizeCharacterRig(input);
  validateRasterLayers(rig);
  const { children, layers, root } = indexRig(rig);
  const renderJoint = (joint, parent) => {
    const x = parent ? (joint.x-parent.x)*rig.width : joint.x*rig.width;
    const y = parent ? (joint.y-parent.y)*rig.height : joint.y*rig.height;
    const attached = layers.get(joint.id).map(layer =>
      '<img id="' + rig.id + '-layer-' + layer.id + '" data-rig-layer="' + layer.id +
      '" src="' + esc(layer.asset) + '" alt="" draggable="false" style="position:absolute;left:' +
      (-joint.x*rig.width) + 'px;top:' + (-joint.y*rig.height) + 'px;width:' +
      rig.width + 'px;height:' + rig.height + 'px;max-width:none;z-index:' + layer.zIndex + '"/>'
    ).join("");
    const nested = children.get(joint.id).map(child => renderJoint(child,joint)).join("");
    return '<div id="' + rig.id + '-joint-' + joint.id + '" data-rig-joint="' + joint.id +
      '" style="position:absolute;left:' + x + 'px;top:' + y +
      'px;width:0;height:0;transform-origin:0 0">' + attached + nested + '</div>';
  };
  return '<div id="raster-' + rig.id + '" class="hyper-ts-raster-rig" data-rig="' + rig.id +
    '" style="position:relative;width:' + rig.width + 'px;height:' + rig.height +
    'px;overflow:visible">' + renderJoint(root,null) + '</div>';
}
/** Compile validated joint-angle keyframes into GSAP timeline statements. */
export function compileRasterRigTimeline(input, tracks, sceneDuration) {
  const rig = normalizeCharacterRig(input);
  validateRasterLayers(rig);
  if (!Array.isArray(tracks)) throw new Error("Raster rig tracks must be an array.");
  if (!finite(sceneDuration) || Number(sceneDuration)<=0) throw new Error("Raster rig timeline needs a positive scene duration.");
  const jointIds = new Set(rig.joints.map(joint=>joint.id)), seen = new Set(), statements = [];
  for (const track of tracks) {
    if (!track || !jointIds.has(track.joint) || seen.has(track.joint) || !Array.isArray(track.keyframes)) {
      throw new Error("Raster rig track has an unknown/duplicate joint or missing keyframes.");
    }
    seen.add(track.joint);
    let previousEnd = -Infinity;
    for (const [index,frame] of track.keyframes.entries()) {
      if (!frame || typeof frame !== "object") throw new Error("Invalid raster rig keyframe " + index + " for joint " + track.joint + ".");
      const at=Number(frame.at), duration=Number(frame.duration), angle=Number(frame.angle), easing=frame.easing??"ease-in-out";
      if (!finite(at)||!finite(duration)||!finite(angle)||at<0||duration<=0||at+duration>Number(sceneDuration)+0.001||
          angle < -180||angle>180||at<previousEnd||!Object.hasOwn(EASING,easing)) {
        throw new Error("Invalid raster rig keyframe " + index + " for joint " + track.joint + ".");
      }
      previousEnd=at+duration;
      statements.push('tl.to("#'+input.id+'-joint-'+track.joint+'",{rotation:'+angle+
        ',transformOrigin:"0 0",duration:'+duration.toFixed(4)+',ease:"'+EASING[easing]+'"},'+at.toFixed(4)+');');
    }
  }
  return statements.join("");
}
