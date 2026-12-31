# Shared rembg adapter

This directory exposes one reusable background-removal capability for **HyperAutomation-TS**, **PhotoMason-TS**, and **VideoMason-TS**.

## Upstream implementation

- Project: https://github.com/danielgatis/rembg
- Python package: `rembg[cpu]==2.0.99`
- Upstream license: MIT (retain attribution and license notices when redistributing upstream source).
- Upstream release at integration: v2.0.99.
- This repository does **not** fork, copy, or reimplement rembg inference. The pinned upstream package performs model loading and inference; our adapter provides a stable CLI contract, input/output validation, model allowlisting, and machine-readable results.

## Runtime

The upstream release requires Python `>=3.12,<3.15`. CPU execution is the portable default. Install in an isolated environment:

```bash
python -m venv .venv
. .venv/bin/activate
python -m pip install -r shared/image-processing/rembg/requirements.txt
```

## Usage

```bash
python shared/image-processing/rembg/remove_background.py input.jpg output.png
python shared/image-processing/rembg/remove_background.py character.jpg cutout.png --model u2net_human_seg
```

The output should use PNG when transparency is required. Supported models are constrained to the adapter's explicit allowlist. The default is `u2net`; model choice should be made per task and validated against actual image quality and resource constraints.

## Consumer contract

Both downstream engines should call this same adapter rather than maintaining separate copies:

- **PhotoMason-TS:** background removal during image editing and transparent asset preparation.
- **VideoMason-TS:** foreground/character cutout preparation before compositing or later rigging stages.

Callers should pass input/output paths and an optional model, check the process exit code, and parse the JSON result. Do not assume a successful cutout is a semantic body-part segmentation or an animation-ready rig.

## Boundaries

- rembg removes image backgrounds; it does not reliably split a character into head, torso, upper/lower arms, hands, legs, or feet.
- It does not reconstruct occluded body parts or generate a skeleton/rig.
- Model weights are downloaded/cached by upstream rembg on first use. Keep model cache outside story asset directories and do not commit model weights.
- The Python runtime and ONNX Runtime backend are separate from HyperAutomation-TS's Node.js runtime.
- Before enabling a model for commercial production, verify that model's own weight/license terms. The package's MIT license does not automatically relicense model weights.
- No remote inference endpoint, external paid API, or credentials are required by this adapter.

## Verification

Run:

```bash
python -m py_compile shared/image-processing/rembg/remove_background.py
python shared/image-processing/rembg/remove_background.py --help
```

An end-to-end image test requires an image fixture and a downloaded model; it should be added to the relevant engine's integration suite rather than making every HyperAutomation-TS CI run download model weights.
