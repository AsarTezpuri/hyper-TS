import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { encodeRasterRgbaPng, refineRasterCutout } from "./raster-png.mjs";
import { createSeeThroughAdapter } from "./raster-see-through-adapter.mjs";
import { buildRasterSegmentationAssets } from "./raster-segmentation-pipeline.mjs";

const signature = Buffer.from([137,80,78,71,13,10,26,10]);
function pngChunk(type, data) {
  const name = Buffer.from(type);
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  name.copy(out, 4);
  data.copy(out, 8);
  let crc = 0xffffffff;
  for (const value of out.subarray(4, 8 + data.length)) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}
function grayscalePng(width, height, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 0;
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    pixels.copy(raw, y * (width + 1) + 1, y * width, (y + 1) * width);
  }
  return Buffer.concat([signature, pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}
function rectangularMask(width, height, left, top, right, bottom) {
  const pixels = Buffer.alloc(width * height);
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) pixels[y * width + x] = 255;
  return grayscalePng(width, height, pixels);
}
function fixture() {
  const width = 8, height = 8;
  const image = encodeRasterRgbaPng(width, height, Buffer.alloc(width * height * 4, 255));
  const solidLayer = (red, green, blue) => {
    const pixels = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      pixels[i * 4] = red; pixels[i * 4 + 1] = green; pixels[i * 4 + 2] = blue; pixels[i * 4 + 3] = 255;
    }
    return encodeRasterRgbaPng(width, height, pixels);
  };
  const masks = [
    { id: "torso", semantic: "torso", joint: "torso", zIndex: 1, confidence: 0.96, maskPng: rectangularMask(width, height, 2, 3, 6, 7), cutoutPng: solidLayer(220, 40, 30) },
    { id: "head", semantic: "head", joint: "head", zIndex: 2, confidence: 0.95, maskPng: rectangularMask(width, height, 3, 1, 5, 3), cutoutPng: solidLayer(30, 70, 220) }
  ];
  return { image, width, height, masks };
}
function bridgeFor(image, width, height, parts) {
  const sourceSha = createHash("sha256").update(image).digest("hex");
  const response = JSON.stringify({
    protocol: "hyperautomation-raster/v1",
    provider: { id: "see-through", model: "fixture-segmenter", version: "test-1" },
    parts: parts.map(part => ({
      id: part.id, semantic: part.semantic, joint: part.joint, zIndex: part.zIndex,
      confidence: part.confidence, maskPngBase64: part.maskPng.toString("base64"), cutoutPngBase64: part.cutoutPng.toString("base64")
    }))
  });
  const script = [
    "let input = '';",
    "process.stdin.setEncoding('utf8');",
    "process.stdin.on('data', chunk => input += chunk);",
    "process.stdin.on('end', () => {",
    "  const request = JSON.parse(input);",
    "  if (request.protocol !== 'hyperautomation-raster/v1' || request.source.sha256 !== " + JSON.stringify(sourceSha) +
      " || request.source.width !== " + width + " || request.source.height !== " + height +
      " || !request.joints.includes('torso') || !request.imagePngBase64) {",
    "    console.error('invalid raster request'); process.exit(2); return;",
    "  }",
    "  process.stdout.write(" + JSON.stringify(response) + ");",
    "});"
  ].join("\n");
  return createSeeThroughAdapter({ command: process.execPath, args: ["-e", script], timeoutMs: 3000 });
}
async function runPipeline(root, image, width, height, masks) {
  const sourceSha256 = createHash("sha256").update(image).digest("hex");
  return buildRasterSegmentationAssets({
    image, sourceSha256, sourceWidth: width, sourceHeight: height,
    joints: ["root", "torso", "head"], rigId: "woodcutter",
    adapter: bridgeFor(image, width, height, masks), rootDir: root,
    maxBorderLeakRatio: 0, maxSoftEdgeRatio: 0.35
  });
}

test("See-through bridge output flows through matte QA into persisted raster rig layers", async () => {
  const root = await mkdtemp(join(tmpdir(), "raster-see-through-integration-"));
  try {
    const { image, width, height, masks } = fixture();
    const result = await runPipeline(root, image, width, height, masks);
    assert.equal(result.segmentation.provider.id, "see-through");
    assert.equal(result.segmentation.quality.accepted, true);
    assert.deepEqual(result.layers.map(layer => layer.id), ["torso", "head"]);
    for (const [index, asset] of result.assets.entries()) {
      const cutout = await readFile(join(root, asset.asset));
      const mask = await readFile(join(root, asset.maskAsset));
      assert.deepEqual(cutout.subarray(0, 8), signature);
      const expected = refineRasterCutout(masks[index].cutoutPng, masks[index].maskPng, { maxBorderLeakRatio: 0 }).png;
      assert.deepEqual(cutout, expected, "provider-generated inpainted RGB must be preserved under the accepted matte");
      assert.deepEqual(mask.subarray(0, 8), signature);
      assert.equal(asset.metrics.edgeLeakRatio, 0);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a mismatched provider mask canvas before persisting any rig assets", async () => {
  const root = await mkdtemp(join(tmpdir(), "raster-see-through-invalid-canvas-"));
  try {
    const { image, width, height, masks } = fixture();
    masks[1].maskPng = rectangularMask(width - 1, height, 3, 1, 5, 3);
    await assert.rejects(() => runPipeline(root, image, width, height, masks), /dimensions must match exactly/);
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects border-leaking provider masks before persisting any rig assets", async () => {
  const root = await mkdtemp(join(tmpdir(), "raster-see-through-border-leak-"));
  try {
    const { image, width, height, masks } = fixture();
    masks[1].maskPng = rectangularMask(width, height, 0, 1, 5, 3);
    await assert.rejects(() => runPipeline(root, image, width, height, masks), /canvas boundary/);
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
