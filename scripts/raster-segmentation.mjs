const SAFE_ASSET = /^assets\/[A-Za-z0-9_./-]+\.(?:png|webp)$/i;
const SHA256 = /^[a-f0-9]{64}$/i;
const SEMANTIC = /^[a-z][a-z0-9-]{0,47}$/;
const finite = value => Number.isFinite(Number(value));

function assertAssetPath(value, label) {
  if (typeof value !== "string" || !SAFE_ASSET.test(value) ||
      value.split("/").includes("..") || value.includes("\\\\")) {
    throw new Error(label + " must be a safe repository-relative PNG/WebP path under assets/.");
  }
}

function ratio(value, label) {
  const number = Number(value);
  if (!finite(number) || number < 0 || number > 1) {
    throw new Error(label + " must be a finite ratio between 0 and 1.");
  }
  return number;
}

/**
 * Validate a segmentation provider's output before it can become a raster rig.
 * The provider must return full-canvas transparent part images plus their
 * grayscale/soft masks and pixel-derived QA metrics. This module deliberately
 * does not pretend to perform model inference or infer masks from a flat image.
 */
export function validateRasterSegmentation(input, expectedSource, options = {}) {
  if (!input || typeof input !== "object") throw new Error("Raster segmentation result is required.");
  if (!expectedSource || !SHA256.test(expectedSource.sha256 || "") ||
      !Number.isInteger(expectedSource.width) || expectedSource.width < 1 ||
      !Number.isInteger(expectedSource.height) || expectedSource.height < 1) {
    throw new Error("Expected source identity needs a SHA-256 digest and positive dimensions.");
  }
  const source = input.source;
  if (!source || String(source.sha256).toLowerCase() !== expectedSource.sha256.toLowerCase() ||
      source.width !== expectedSource.width || source.height !== expectedSource.height) {
    throw new Error("Segmentation output does not match the exact source image digest and dimensions.");
  }
  const provider = input.provider;
  if (!provider || typeof provider.id !== "string" || !provider.id.trim() ||
      typeof provider.model !== "string" || !provider.model.trim() ||
      typeof provider.version !== "string" || !provider.version.trim()) {
    throw new Error("Segmentation provenance needs provider id, model and version.");
  }
  if (!Array.isArray(input.parts) || input.parts.length < 2) {
    throw new Error("Raster segmentation needs at least two independently identified body-part masks.");
  }

  const minConfidence = options.minConfidence ?? 0.72;
  const maxEdgeLeakRatio = options.maxEdgeLeakRatio ?? 0.02;
  const maxSoftEdgeRatio = options.maxSoftEdgeRatio ?? 0.35;
  if (!finite(minConfidence) || minConfidence < 0 || minConfidence > 1 ||
      !finite(maxEdgeLeakRatio) || maxEdgeLeakRatio < 0 || maxEdgeLeakRatio > 1 ||
      !finite(maxSoftEdgeRatio) || maxSoftEdgeRatio < 0 || maxSoftEdgeRatio > 1) {
    throw new Error("Raster segmentation QA thresholds must be ratios between 0 and 1.");
  }

  const ids = new Set();
  const semantics = new Set();
  const parts = input.parts.map((part, index) => {
    if (!part || typeof part.id !== "string" || !/^[a-z0-9-]+$/.test(part.id) || ids.has(part.id)) {
      throw new Error("Raster segmentation has an invalid or duplicate part id at index " + index + ".");
    }
    if (typeof part.semantic !== "string" || !SEMANTIC.test(part.semantic)) {
      throw new Error("Raster segmentation part " + part.id + " needs a normalized semantic label.");
    }
    if (typeof part.joint !== "string" || !/^[a-z0-9-]+$/.test(part.joint)) {
      throw new Error("Raster segmentation part " + part.id + " needs a valid rig joint binding.");
    }
    if (!Number.isInteger(part.zIndex)) throw new Error("Raster segmentation part " + part.id + " needs an integer zIndex.");
    if (part.width !== expectedSource.width || part.height !== expectedSource.height) {
      throw new Error("Raster part " + part.id + " must retain the source canvas dimensions to keep pivots aligned.");
    }
    assertAssetPath(part.asset, "Raster part " + part.id + " cutout");
    assertAssetPath(part.maskAsset, "Raster part " + part.id + " mask");
    const confidence = ratio(part.confidence, "Raster part " + part.id + " confidence");
    const metrics = part.metrics;
    if (!metrics || !Number.isInteger(metrics.connectedComponents) || metrics.connectedComponents < 1) {
      throw new Error("Raster part " + part.id + " needs pixel-derived connected-component metrics.");
    }
    const coverageRatio = ratio(metrics.coverageRatio, "Raster part " + part.id + " coverage");
    const edgeLeakRatio = ratio(metrics.edgeLeakRatio, "Raster part " + part.id + " edge leak");
    const softEdgeRatio = ratio(metrics.softEdgeRatio, "Raster part " + part.id + " soft edge");
    if (coverageRatio <= 0 || coverageRatio >= 0.98) {
      throw new Error("Raster part " + part.id + " has implausible mask coverage; review segmentation.");
    }
    if (confidence < minConfidence) {
      throw new Error("Raster part " + part.id + " confidence is below the acceptance threshold.");
    }
    if (edgeLeakRatio > maxEdgeLeakRatio) {
      throw new Error("Raster part " + part.id + " edge leakage exceeds the anti-halo threshold.");
    }
    if (softEdgeRatio > maxSoftEdgeRatio) {
      throw new Error("Raster part " + part.id + " has an excessively hard or noisy matte edge.");
    }
    if (part.asset === part.maskAsset) throw new Error("Raster part " + part.id + " cutout and mask assets must be distinct.");
    ids.add(part.id);
    semantics.add(part.semantic);
    return Object.freeze({
      id: part.id, semantic: part.semantic, joint: part.joint, zIndex: part.zIndex,
      asset: part.asset, maskAsset: part.maskAsset, width: part.width, height: part.height,
      confidence, metrics: Object.freeze({ coverageRatio, edgeLeakRatio, softEdgeRatio,
        connectedComponents: metrics.connectedComponents })
    });
  });

  const jointIds = new Set(Array.isArray(input.joints) ? input.joints : []);
  if (!jointIds.size) throw new Error("Raster segmentation needs the target rig joint id list.");
  for (const part of parts) {
    if (!jointIds.has(part.joint)) throw new Error("Raster part " + part.id + " references missing rig joint " + part.joint + ".");
  }
  if (parts.length !== ids.size || semantics.size < 2) {
    throw new Error("Raster segmentation must contain distinct parts with at least two semantic labels.");
  }

  return Object.freeze({
    schemaVersion: 1,
    source: Object.freeze({ sha256: expectedSource.sha256.toLowerCase(), width: expectedSource.width, height: expectedSource.height }),
    provider: Object.freeze({ id: provider.id, model: provider.model, version: provider.version }),
    parts: Object.freeze(parts),
    quality: Object.freeze({
      accepted: true,
      partCount: parts.length,
      minConfidence: Math.min(...parts.map(part => part.confidence)),
      maxEdgeLeakRatio: Math.max(...parts.map(part => part.metrics.edgeLeakRatio)),
      maxSoftEdgeRatio: Math.max(...parts.map(part => part.metrics.softEdgeRatio))
    })
  });
}

/** Convert accepted segmentation output into the layer list consumed by the raster rig renderer. */
export function segmentationToRigLayers(segmentation) {
  if (!segmentation || segmentation.schemaVersion !== 1 || segmentation.quality?.accepted !== true ||
      !Array.isArray(segmentation.parts)) {
    throw new Error("Only an accepted raster segmentation result can be converted into rig layers.");
  }
  return segmentation.parts.map(part => ({
    id: part.id, joint: part.joint, zIndex: part.zIndex, asset: part.asset
  }));
}
