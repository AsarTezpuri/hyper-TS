# Hyper-TS Experiment Lab

An isolated prototype for testing a story-to-MP4 pipeline with the open-source HyperFrames CLI.

## Goals

1. Read a structured story/scene manifest.
2. Generate deterministic visual assets for scenes.
3. Build editable HTML/CSS/GSAP compositions.
4. Validate and render MP4 through HyperFrames.
5. Inspect output metadata and write a machine-readable QC report.

## Runtime

- Node.js >= 22.19
- FFmpeg + FFprobe
- HyperFrames CLI pinned to 0.10.82 (Apache-2.0)

No HeyGen Studio account, AI credits, or external media-generation API is required for this deterministic smoke test. Generated SVG assets are procedural placeholders, not AI artwork.

## Run locally

```bash
npm ci
npm run build:project
npm run render
npm run qc
```

Or run the GitHub Actions workflow manually from **Actions → HyperFrames smoke test**. The workflow uploads the MP4 and QC report as artifacts.

## Pipeline

```
story.json
   ↓
build-project.mjs
   ├── generated SVG backgrounds
   ├── scene compositions
   └── root timeline
   ↓
HyperFrames lint + check
   ↓
HyperFrames render (FFmpeg-backed)
   ↓
FFprobe + QC report
```

## Status

Prototype scaffold. A successful CI run with a non-empty MP4 and passing QC is the first end-to-end proof; repository setup alone is not counted as a successful render.

## Upstream

- HyperFrames: https://github.com/heygen-com/hyperframes
- CLI docs: https://github.com/heygen-com/hyperframes/blob/main/packages/cli/README.md
