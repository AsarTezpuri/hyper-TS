export function validateScreenplayPlan(plan, sourceDialogueIds = []) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) throw new Error("Screenplay plan must be an object.");
  if (!String(plan.storyId || "").trim()) errors.push("storyId is required.");
  if (!/^[a-f0-9]{64}$/i.test(String(plan.sourceSha256 || ""))) errors.push("sourceSha256 must be a 64-character SHA-256 digest.");
  if (!Array.isArray(sourceDialogueIds)) errors.push("sourceDialogueIds must be an array.");
  if (!Array.isArray(plan.scenes) || plan.scenes.length === 0) errors.push("At least one scene is required.");
  const knownDialogue = new Set(Array.isArray(sourceDialogueIds) ? sourceDialogueIds : []);
  const sceneIds = new Set(), shotIds = new Set();
  let previousSceneOrder = 0;
  for (const [si, scene] of (Array.isArray(plan.scenes) ? plan.scenes : []).entries()) {
    const label = "scenes[" + si + "]";
    if (!scene || typeof scene !== "object" || Array.isArray(scene)) { errors.push(label + " must be an object."); continue; }
    if (!String(scene.id || "").trim() || sceneIds.has(scene.id)) errors.push(label + ".id must be unique and non-empty.");
    sceneIds.add(scene.id);
    if (!Number.isInteger(scene.order) || scene.order <= previousSceneOrder) errors.push(label + ".order must increase in narrative order.");
    previousSceneOrder = Number(scene.order) || previousSceneOrder;
    if (!String(scene.purpose || "").trim()) errors.push(label + ".purpose is required.");
    if (!Array.isArray(scene.shots) || scene.shots.length === 0) { errors.push(label + " needs at least one shot."); continue; }
    let previousShotOrder = 0;
    for (const [hi, shot] of scene.shots.entries()) {
      const shotLabel = label + ".shots[" + hi + "]";
      if (!shot || typeof shot !== "object" || Array.isArray(shot)) { errors.push(shotLabel + " must be an object."); continue; }
      if (!String(shot.id || "").trim() || shotIds.has(shot.id)) errors.push(shotLabel + ".id must be globally unique.");
      shotIds.add(shot.id);
      if (!Number.isInteger(shot.order) || shot.order <= previousShotOrder) errors.push(shotLabel + ".order must increase within the scene.");
      previousShotOrder = Number(shot.order) || previousShotOrder;
      if (!Number.isFinite(shot.duration) || shot.duration <= 0) errors.push(shotLabel + ".duration must be positive.");
      if (!String(shot.purpose || "").trim() || !String(shot.visualBeat || "").trim()) errors.push(shotLabel + " needs purpose and visualBeat.");
      if (!Array.isArray(shot.dialogueRefs)) errors.push(shotLabel + ".dialogueRefs must be an array of source IDs.");
      else for (const ref of shot.dialogueRefs) if (typeof ref !== "string" || !knownDialogue.has(ref)) errors.push(shotLabel + " references unknown source dialogue: " + ref);
      if (Object.keys(shot).some(key => /^dialogue(text|content)?$/i.test(key))) errors.push(shotLabel + " cannot contain rewritten dialogue; use dialogueRefs.");
    }
  }
  if (errors.length) { const error = new Error("Screenplay plan rejected:\n- " + errors.join("\n- ")); error.validationErrors = errors; throw error; }
  return { storyId: plan.storyId, sceneCount: plan.scenes.length, shotCount: shotIds.size, sourceDialoguePreserved: true };
}
