import { access, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const KINDS = new Set(["character", "location", "prop", "effect", "keyframe"]);

export function validateAssetContinuity(manifest) {
  const catalog = manifest?.assetCatalog;
  if (catalog == null) return { enabled: false, assetCount: 0, references: 0, assets: [] };
  if (!Array.isArray(catalog) || !Array.isArray(manifest?.scenes) || !manifest.scenes.length) {
    throw new Error("Asset continuity requires an assetCatalog array and at least one scene.");
  }
  const errors = [], byId = new Map(), used = new Map();
  for (const [index, asset] of catalog.entries()) {
    const label = "assetCatalog[" + index + "]";
    if (!asset || typeof asset !== "object") { errors.push(label + " must be an object."); continue; }
    if (!String(asset.id || "").trim() || byId.has(asset.id)) errors.push(label + " needs a unique, non-empty stable id.");
    if (!KINDS.has(asset.kind)) errors.push(label + " kind must be character, location, prop, effect or keyframe.");
    if (!String(asset.path || "").trim()) errors.push(label + " needs a source path.");
    if (!String(asset.version || "").trim()) errors.push(label + " needs a version label.");
    if (!String(asset.description || "").trim()) errors.push(label + " needs a concise identity/purpose description.");
    if (asset.id) byId.set(asset.id, asset);
  }
  for (const scene of manifest.scenes) {
    if (!Array.isArray(scene.assetRefs ?? [])) { errors.push(scene.id + ": assetRefs must be an array."); continue; }
    const seen = new Set();
    for (const ref of scene.assetRefs ?? []) {
      const label = scene.id + ": asset reference";
      if (!ref || !byId.has(ref.assetId)) { errors.push(label + " points to an unknown assetId."); continue; }
      if (seen.has(ref.assetId)) errors.push(label + " duplicates " + ref.assetId + ".");
      seen.add(ref.assetId);
      const asset = byId.get(ref.assetId);
      if (ref.kind && ref.kind !== asset.kind) errors.push(label + " kind conflicts with catalog entry " + ref.assetId + ".");
      if (!String(ref.use || "").trim()) errors.push(label + " needs a shot-specific use.");
      if (ref.state != null && !String(ref.state).trim()) errors.push(label + " state cannot be blank.");
      const entries = used.get(ref.assetId) ?? [];
      entries.push({ sceneId: scene.id, state: ref.state || null, use: ref.use });
      used.set(ref.assetId, entries);
    }
  }
  for (const [id, entries] of used) {
    const asset = byId.get(id);
    if (asset.kind === "character" && entries.some(x => x.state)) {
      const states = entries.map(x => x.state).filter(Boolean);
      if (new Set(states).size > 1 && !asset.stateChangesAllowed) {
        errors.push("Character asset " + id + " has multiple declared states but stateChangesAllowed is not true.");
      }
    }
  }
  if (errors.length) throw new Error("Asset continuity rejected:\\n- " + errors.join("\\n- "));
  return {
    enabled: true,
    assetCount: catalog.length,
    references: [...used.values()].reduce((sum, entries) => sum + entries.length, 0),
    assets: catalog.map(asset => ({ id: asset.id, kind: asset.kind, version: asset.version, scenes: (used.get(asset.id) ?? []).map(x => x.sceneId) }))
  };
}

if (process.argv[1] && import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href) {
  const file = path.resolve(process.env.STORY_FILE || "story.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const report = validateAssetContinuity(manifest);
  if (report.enabled) {
    for (const asset of manifest.assetCatalog) {
      const target = path.resolve(path.dirname(file), asset.path);
      try { await access(target); } catch { throw new Error("Missing registered asset " + asset.id + ": " + asset.path); }
    }
  }
  const output = path.resolve("artifacts/asset-continuity-report.json");
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\\n");
  console.log(report.enabled ? "Asset continuity validated: " + report.assetCount + " assets, " + report.references + " shot references." : "Asset catalog not enabled; legacy manifest unchanged.");
}
