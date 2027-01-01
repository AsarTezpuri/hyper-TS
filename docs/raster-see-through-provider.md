# Raster segmentation: See-through provider bridge

The raster pipeline remains provider-neutral. This adapter connects it to a separately installed **See-through** inference environment without copying upstream source or model weights into this repository.

## Scope and honest execution boundary

- The selected first acceptance image is `assets/images/img_01.png` from The Honest Woodcutter.
- See-through is an anime-character layer/body-part segmentation candidate. It is not assumed to work equally well on every illustration style.
- This repository contains the Node bridge adapter and protocol tests; it does **not** contain the upstream model, checkpoint, Python environment, or a GPU runtime.
- A real model inference is only complete after an installed bridge has run against the selected source image and its masks pass the existing raster matte and segmentation quality gates.
- Segmentation is not a complete deformable rig. Joint placement, overlap/occlusion repair, mesh deformation and motion validation remain separate acceptance work.

## Bridge configuration

Set `SEE_THROUGH_BRIDGE` to an executable wrapper installed alongside the upstream See-through checkout. The wrapper receives one JSON request on stdin and must write one JSON response to stdout. Do not enable shell execution; the adapter invokes the executable directly.

Request:

```json
{
  "protocol": "hyperautomation-raster/v1",
  "source": {"sha256": "<source sha256>", "width": 1920, "height": 1080},
  "joints": ["root", "torso", "head"],
  "imagePngBase64": "<original PNG bytes>"
}
```

Response:

```json
{
  "protocol": "hyperautomation-raster/v1",
  "provider": {"id": "see-through", "model": "<checkpoint>", "version": "<model version>"},
  "parts": [
    {
      "id": "torso",
      "semantic": "torso",
      "joint": "torso",
      "zIndex": 2,
      "confidence": 0.96,
      "maskPngBase64": "<full-canvas grayscale PNG>",
      "cutoutPngBase64": "<full-canvas RGBA PNG with provider-inpainted pixels>"
    },
    {
      "id": "head",
      "semantic": "head",
      "joint": "head",
      "zIndex": 3,
      "confidence": 0.95,
      "maskPngBase64": "<full-canvas grayscale PNG>"
    }
  ]
}
```

The wrapper must return full-canvas grayscale PNG masks aligned to the exact source dimensions. It should also return each provider-generated, full-canvas RGBA layer in `cutoutPngBase64`. The mask is used for measurable matte QA; the RGBA layer supplies the RGB pixels, including inpainted regions hidden behind neighboring parts. The pipeline applies the accepted soft mask as alpha to that generated layer rather than rebuilding every cutout from the flattened original image. The wrapper is responsible for translating the installed upstream inference outputs into stable semantic IDs, confidence values, z-order and target-joint bindings. The downstream pipeline verifies source digest, dimensions, mask edge quality, coverage, connected components and confidence before saving transparent cutouts.

Use `createSeeThroughAdapter({command, args})` from `scripts/raster-see-through-adapter.mjs` and pass its result as the `adapter` to `buildRasterSegmentationAssets`. The adapter enforces a timeout, output-size ceiling, protocol version, provider identity and PNG signatures.

## First acceptance run

1. Run inference on `assets/images/img_01.png` at its native resolution.
2. Inspect all semantic masks and the generated transparent cutouts at 100% zoom.
3. Reject masks that clip hair, fingers, feet, axe handle, clothing edges or body contours.
4. Check overlapping shoulder/arm, elbow/wrist, hip/knee and ankle regions for gaps.
5. Build the woodcutter rig and render a slow walk/idle transition; inspect for edge chatter, holes, detached pixels and blocky joints.
6. Repeat the motion check on `assets/images/img_02.png` as the harder chopping-pose case.

A green unit test validates the bridge protocol only. It is not evidence that the See-through checkpoint has executed successfully.


## Run the real segmentation adapter

The repository includes an executable entry point that connects a configured bridge to the existing matte-refinement and segmentation acceptance pipeline:

```bash
SEE_THROUGH_BRIDGE=/absolute/path/to/see-through-wrapper \
SEE_THROUGH_BRIDGE_ARGS='["--device","cuda"]' \
npm run raster:infer -- \
  --image assets/images/img_01.png \
  --rig-id woodcutter \
  --joints root,pelvis,chest,head,shoulder,elbow,wrist,hip,knee,ankle
```

The command reads the PNG dimensions and SHA-256 itself, runs the bridge, refines each mask into a transparent cutout, applies the existing coverage/edge/confidence checks, and writes accepted masks and cutouts under `assets/raster/<rig-id>/`. It prints a machine-readable acceptance report and exits non-zero on inference or quality failure.

Run the same command against `assets/images/img_02.png` with a separate rig id after the first image passes. This exercises the harder chopping pose without overwriting the first result.

**Boundary:** this command makes the adapter executable; it does not install the upstream See-through model, weights, Python environment or GPU runtime. Those must be available through the configured wrapper. The segmentation report is not yet proof of an automatically inferred skeleton or a visually accepted articulated animation.
