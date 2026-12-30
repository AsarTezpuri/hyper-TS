import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const CUT_TYPES = new Set(["direct", "match-action", "eyeline", "screen-direction", "graphic-match", "sound-bridge"]);
const DIRECTIONS = new Set(["left-to-right", "right-to-left", "static", "not-applicable"]);

export function validateShotContinuity(manifest) {
  if (!Array.isArray(manifest?.scenes) || !manifest.scenes.length) {
    throw new Error("Shot continuity needs at least one scene.");
  }

  const errors = [];
  const transitions = [];
  const sceneIds = new Set();
  for (const scene of manifest.scenes) {
    if (!scene?.id || sceneIds.has(scene.id)) errors.push("Scene ids must be present and unique: " + (scene?.id || "<missing>"));
    sceneIds.add(scene?.id);
  }

  for (let index = 0; index < manifest.scenes.length; index++) {
    const scene = manifest.scenes[index];
    const plan = scene.continuity;
    if (plan == null) continue;
    const label = scene.id + ": continuity";
    const previous = index > 0 ? manifest.scenes[index - 1] : null;

    if (!previous) errors.push(label + " cannot link from a previous scene because this is the first scene.");
    if (!previous || plan.fromScene !== previous.id) {
      errors.push(label + " fromScene must identify the immediately preceding scene.");
    }
    if (!CUT_TYPES.has(plan.cutType)) errors.push(label + " cutType must be direct, match-action, eyeline, screen-direction, graphic-match or sound-bridge.");
    if (!String(plan.reason || "").trim()) errors.push(label + " needs a reason explaining the intended audience-facing connection.");

    if (plan.subject != null && !String(plan.subject).trim()) errors.push(label + " subject cannot be blank.");
    if (plan.screenDirection != null && !DIRECTIONS.has(plan.screenDirection)) {
      errors.push(label + " screenDirection must be left-to-right, right-to-left, static or not-applicable.");
    }
    if (plan.cutType === "match-action") {
      if (!String(plan.subject || "").trim()) errors.push(label + " match-action needs a subject.");
      if (!String(plan.actionBefore || "").trim() || !String(plan.actionAfter || "").trim()) {
        errors.push(label + " match-action needs actionBefore and actionAfter to describe the action at both sides of the cut.");
      }
      if (!plan.screenDirection || !DIRECTIONS.has(plan.screenDirection) || plan.screenDirection === "not-applicable") {
        errors.push(label + " match-action needs an explicit screenDirection.");
      }
    }
    if (plan.cutType === "eyeline" && !String(plan.eyelineTarget || "").trim()) {
      errors.push(label + " eyeline cut needs an eyelineTarget.");
    }
    if (plan.cutType === "graphic-match" && (!String(plan.graphicBefore || "").trim() || !String(plan.graphicAfter || "").trim())) {
      errors.push(label + " graphic-match needs graphicBefore and graphicAfter.");
    }
    if (plan.cutType === "sound-bridge" && (!String(plan.soundSource || "").trim() || !String(plan.soundBehavior || "").trim())) {
      errors.push(label + " sound-bridge needs soundSource and soundBehavior.");
    }

    const props = plan.props ?? [];
    if (!Array.isArray(props)) {
      errors.push(label + " props must be an array.");
    } else {
      const propIds = new Set();
      for (const [propIndex, prop] of props.entries()) {
        const propLabel = label + " prop " + (propIndex + 1);
        if (!String(prop.id || "").trim() || propIds.has(prop.id)) errors.push(propLabel + " needs a unique non-empty id.");
        propIds.add(prop.id);
        if (!String(prop.before || "").trim() || !String(prop.after || "").trim()) {
          errors.push(propLabel + " needs before and after states.");
        }
        if (!String(prop.reason || "").trim()) errors.push(propLabel + " needs a reason for the state change or continued state.");
      }
    }

    transitions.push({
      sceneId: scene.id,
      fromScene: plan.fromScene,
      cutType: plan.cutType,
      subject: plan.subject || null,
      screenDirection: plan.screenDirection || null,
      propCount: Array.isArray(props) ? props.length : 0,
      reason: plan.reason
    });
  }

  if (errors.length) throw new Error("Shot continuity plan rejected:\n- " + errors.join("\n- "));
  return { checkedTransitions: transitions.length, transitions };
}

if (process.argv[1] && import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href) {
  const file = path.resolve(process.env.STORY_FILE || "story.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const report = validateShotContinuity(manifest);
  const output = path.resolve("artifacts/shot-continuity-report.json");
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log("Shot continuity validated: " + report.checkedTransitions + " declared transitions.");
}
