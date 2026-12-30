# Hyper-TS — Image-to-Motion Video Engine

An isolated, open-source experiment for turning manually supplied scene images into animated MP4 videos. Hyper-TS is a standalone lab; it is not yet integrated with TaleSmith.

## Product direction

Hyper-TS is intended to be more than a slideshow maker. The target is a story-driven 2.5D video engine with a path toward character animation.

### Level 1 — 2.5D scene animation
- Import user-supplied PNG, JPG, JPEG, WebP or SVG scene images.
- Set a per-scene image path in `story.json` (relative to the repository root).
- Animate camera movement with per-scene zoom and horizontal/vertical pan values.
- Support layered foreground/background assets and parallax as a follow-on.
- Add scene transitions and optional environmental effects such as rain, fog, snow, particles and light.
- Animate titles and on-screen text.

### Level 2 — Character animation
- Walking cycles and other reusable body-motion sequences.
- Speaking animation with lip-sync/viseme timing.
- Facial-expression changes.
- Hand gestures and pose changes.
- Prefer reusable image layers, frame sequences and open-source/local tools.
- A single flat still image does not contain enough motion information for natural walking or speech; character rigs, separated layers, pose frames or a compatible animation model/assets will be required.

HyperFrames is the composition/rendering layer, not an image or character-generation model. No paid AI media API is a required dependency. Optional external models, if ever added, must be clearly separated from the free/local core.

## Intended workflow

1. User supplies scene images in the repository and references them from `story.json`.
2. Scene planner validates assets, timing, dimensions and motion instructions.
3. Motion builder creates scene compositions and animation timelines.
4. HyperFrames composes HTML/CSS/JS/GSAP scenes.
5. FFmpeg-backed rendering produces MP4.
6. FFprobe/QC validates the actual output.
7. GitHub Actions uploads the MP4 and QC report as downloadable artifacts.

No separate dashboard, website or APK is required for the initial version. GitHub Actions is the initial render runner.

## Image manifest example

```json
{
  "id": "scene-01",
  "duration": 8,
  "image": "assets/input/scene-01.jpg",
  "motion": {
    "zoomFrom": 1.02,
    "zoomTo": 1.14,
    "xFrom": 0,
    "xTo": -3,
    "yFrom": 0,
    "yTo": 1
  }
}
```

If `image` is omitted, the current smoke test generates a procedural SVG placeholder. Supported user image formats: PNG, JPG, JPEG, WebP and SVG.

## Current smoke-test scaffold

The current prototype contains a deterministic multi-scene test, procedural fallback SVGs, an original layered-tone ambient soundtrack and basic camera/text animation. The soundtrack is exported separately as `hyper-ts-ambient-bed.mp3` alongside the MP4 and QC report. User-image ingestion and per-scene camera parameters have now been added to the builder, but they still need CI/runtime verification. Optional HayaiTTS narration import has also passed a clean CI build/render with narration disabled; a real narration-file mix is still pending. These are scaffolding assets, not production art or narration.

A successful CI run with a non-empty MP4 and passing QC is still required before the render pipeline can be considered operational.

## HayaiTTS narration input

Voice generation happens separately on the user's Android device with HayaiTTS. Hyper-TS does not run HayaiTTS, download its models, or call a cloud TTS API. When a generated speech file is available, place it inside this repository (for example `assets/audio/narration.wav`), then set the optional audio fields in `story.json`. Note: HayaiTTS's current README documents its Playground sample history with replay/delete, but does not document a direct audio-file export action; the exact phone-side export/handoff still needs practical verification:

```json
{
  "audio": {
    "narration": "assets/audio/narration.wav",
    "narrationStart": 0,
    "narrationDuration": 30,
    "narrationVolume": 1.0
  }
}
```

Supported input formats: WAV, MP3, M4A, AAC, OGG and FLAC. Paths must remain inside the repository. The narration is copied into the HyperFrames project as a separate audio clip; the procedural ambient bed remains a quieter, independent background track. Set `narrationDuration` to the intended clip duration and keep it within the project timeline. If no narration is configured, the existing ambient-only demo behavior remains unchanged.

A ready-to-copy manifest example is available at `examples/story-with-narration.json`. Copy its `audio` object into the root `story.json` and replace the sample path/timing with your exported HayaiTTS file. Do not commit private voice recordings to a public repository; use a private repository or a local render when the recording is personal.

HayaiTTS currently lists Hindi voices (including Pratham, Priyamvada and Rohan) and an Urdu voice (Fasih, ur-PK). Voice availability is not a quality guarantee; audition the voices on-device before using them. HayaiTTS is an Android on-device TTS engine, so this workflow intentionally uses exported audio rather than trying to call the phone-local engine from GitHub Actions.

## Runtime

- Node.js >= 22.19
- FFmpeg + FFprobe
- HyperFrames CLI pinned to 0.10.82 (Apache-2.0)

## Run locally

```bash
npm ci
npm run build:project
npm run render
npm run qc
```

Or run **Actions → HyperFrames smoke test**. A successful workflow uploads the MP4 and QC report as artifacts.

## Pipeline

```
scene images + story.json
          ↓
scene planner / asset validation
          ↓
motion timeline + HTML/CSS/GSAP compositions
          ↓
HyperFrames lint + check
          ↓
HyperFrames render (FFmpeg)
          ↓
FFprobe + QC report
          ↓
downloadable MP4 artifact
```

## Non-goals for the initial build

- No separate dashboard, website or APK.
- No mandatory paid AI provider, credits or external media-generation API.
- The built-in soundtrack is procedural instrumental ambience, not speech or narration. HayaiTTS narration is supplied separately as an exported audio file and mixed as an independent track.
- No claim that static images can produce natural human motion without additional animation data or tooling.
- No TaleSmith integration until this standalone engine is verified.

## Upstream

- HyperFrames: https://github.com/heygen-com/hyperframes
- CLI docs: https://github.com/heygen-com/hyperframes/blob/main/packages/cli/README.md
