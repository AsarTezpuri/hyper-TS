# Hyper-TS — Image-to-Motion Video Engine

Hyper-TS turns scene images and a timed story manifest into an animated MP4 using HyperFrames and FFmpeg.

## Google AI Studio single-slot voice-over

Open **Actions → Gemini Voice-over Studio → Run workflow**. Choose one voice from the feminine/masculine voice list, select a voice style, optionally select an expression cue, paste the complete dialogue into the single dialogue field, and run. The workflow generates one WAV file and uploads it with a small settings report as the `hyper-ts-voice-over` artifact. The API key remains in the `GEMINI_API_KEY` repository secret.

The one-slot studio is separate from the story renderer: it does not create multiple dialogue cards and does not change the existing story pipeline.

## Google AI Studio character dialogue

Hyper-TS uses **Gemini 3.8 Flash TTS** through the Google AI Studio Gemini API. Narration is supported as an optional named speaker when requested in a story manifest, alongside character dialogue.

1. Create an API key at [Google AI Studio API keys](https://aistudio.google.com/apikey).
2. In GitHub, open this repo's **Settings → Secrets and variables → Actions → New repository secret**.
3. Set the secret name to `GEMINI_API_KEY` and paste the key as its value. Never put the key in source code or story.json.
4. Add dialogue entries to `story.json`; see `examples/story-with-dialogue.json`.
5. Run **Actions → HyperFrames story renderer**. The workflow uses `examples/hare-tortoise-full.json` to generate dialogue, build the project, apply camera direction, render an MP4, run QC and upload artifacts.

Local usage (Node 22.19+, FFmpeg and FFprobe required):

```bash
export GEMINI_API_KEY="your-key"
npm run audio:generate
npm run build:project
npm run camera:apply
npm run render
npm run qc
```

The generator uses the Gemini Developer API REST endpoint `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, authenticates with the `x-goog-api-key` header, and makes one API request per dialogue line. It passes the dialogue text verbatim and sends delivery instructions separately as speech metadata. The default model is `gemini-3.8-flash-tts`; override with `GEMINI_TTS_MODEL` if needed. Set `STORY_FILE` to select a different story manifest for both audio generation and project building.

## Render choices and automatic duration

The **HyperFrames story renderer** workflow asks for an aspect ratio (9:16 or 16:9) and a story manifest. It does not impose a fixed 30/60/90-second duration or a default runtime. The finished duration is derived from the selected story manifest: scene durations define the visual timeline, and generated dialogue clips are measured and placed with the configured speaker gaps. Each story can therefore be as short or long as its scenes and spoken content require. When changing a story, adjust its scene durations and dialogue start times in that story manifest rather than selecting a global runtime. The builder rejects dialogue that extends beyond the scene timeline instead of silently truncating it.

## Story image ordering

Put shuffled story illustrations in `assets/inbox/`. Before TTS and rendering, `images:arrange` uses Gemini vision to match each image to the scene title/subtitle/description and writes the selected image path into the story manifest. Explicit scene image paths remain supported when no inbox images are supplied.

## Story-aware automatic voice direction

Before TTS, Hyper-TS sends the story premise, ordered scenes, timestamp-matched scene context, character profiles and the full dialogue sequence to Gemini Flash. It assigns each line an emotion, intensity, acting direction, pace, pitch tendency, Gemini TTS style instruction and (only when justified) one supported inline expression cue. The generated direction is stored in each dialogue's `autoDirection` object and an `artifacts/voice-direction-report.json` audit report. The TTS stage consumes this automatic direction by default. Set `styleMode: "manual"` or `expressionMode: "manual"` on a dialogue entry to force its authored `style` or `expression` value instead. Exact spoken dialogue text is never altered. A validation layer rejects missing/duplicate IDs, unsupported expression tags and invalid delivery controls; unit tests cover these cases and scene-to-dialogue mapping.

## Scene-aware camera direction

After project build and before HyperFrames rendering, `camera:apply` assigns a camera move to every scene. The camera transform applies to the shared scene world (background plus character layers), while title overlays stay stable. It can infer the move from the scene title, subtitle and visual description, or use an explicit per-scene override. Supported moves:

- Slow or fast zoom-in / zoom-out
- Push-in / pull-out
- Pan left / right / up / down
- Static hold

Example explicit scene override:

```json
{
  "id": "scene-closeup",
  "duration": 6,
  "camera": {
    "move": "fast-zoom-in",
    "speed": "fast",
    "intensity": 1.16
  }
}
```

Fast moves use a short configurable move duration and then hold their final framing; slow moves span the scene. Each render writes an auditable camera-direction report. The camera pass replaces the generated shared-world transform (not the background-only transform), so background and character layers move together while text overlays remain fixed. An integration-level unit test covers this replacement. Camera intensity is bounded to keep the frame crop-safe; pan offsets are also validated. Camera tilt/rotation is not enabled yet and will be added after crop-safe behavior is tested. Automated camera choices are a first pass and must be visually inspected against real scene images before being treated as final cinematography.

## Dialogue spacing and emotional delivery

Set optional audio timing values in the story manifest: `audio.timing.sameSpeakerGap` and `audio.timing.speakerChangeGap` (seconds). The scheduler measures each WAV and ensures the next turn begins only after the previous clip plus the configured pause; actual audio and caption timings share this adjusted timeline.

Set a baseline `style` per speaker under `audio.speakers`. Automatic story direction supplies each dialogue's style by default. To force a creator-authored per-line style, set `styleMode: "manual"` alongside `style`; use `expressionMode: "manual"` to force a specific expression cue. These are natural-language delivery instructions for sustained emotion, tone, pace and prosody. Optional per-dialogue `expression` accepts one supported inline vocal cue (`<gasp>`, `<sigh>`, `<laugh>`, `<chuckle>`, `<giggle>`, `<breath>`, `<cough>`, `<yawn>`, `<short pause>`, `<long pause>`). Expression cues are sent separately from the exact spoken transcript.

## Dialogue-driven body language

Generated per-line `autoDirection.emotion` and `intensity` metadata is carried into the character timeline. For the active speaker only, supported emotion families trigger restrained full-body acting beats: surprise/fear/panic produce a brief recoil and lift; confidence/amusement/joy produce a light upright bounce; regret/sadness produce a softened, lowered pose; anger/determination produce a firmer lean; curiosity/scepticism produce a small questioning tilt. Intensity scales the movement, and each beat returns to a neutral transform at the dialogue boundary. Neutral or unrecognised emotions do not invent a gesture. This is a procedural acting layer, not skeletal animation; natural hand gestures, contact, object handling and coordinated two-character choreography still need authored multi-pose assets and interaction timing.

## Dialogue-aware listener reactions

During another character's measured dialogue interval, a visible non-speaking character now performs a restrained attention beat and turns its body slightly toward the active speaker. The turn direction is inferred from the characters' relative on-screen positions; urgent emotional lines receive a slightly stronger alert reaction. Reactions are clipped to both characters' scene/visibility windows and do not trigger for the listener's own lines or for characters without a speaker identity. This is currently a whole-character orientation cue, not independent head or eye tracking.

## Two-character interaction choreography

Scenes may declare timed interaction cues in `interactions[]`. Each cue names an `actor`, a `target`, a `type`, a scene-local `start` and a `duration`. Supported actions are:

- `approach`: both characters move toward a shared meeting point while turning slightly toward one another.
- `face`: the actor turns its body toward the target.
- `reach`: the actor leans/reaches toward the target with a restrained upper-body cue.
- `recoil`: the actor moves away from the target with a startled body reaction.
- `retreat`: the actor steps away from the target; optional `distance` is 1–30 percentage points.

Example:

```json
{
  "interactions": [
    { "type": "approach", "actor": "hare", "target": "tortoise", "start": 2.0, "duration": 0.9 },
    { "type": "face", "actor": "hare", "target": "tortoise", "start": 3.0, "duration": 0.5 },
    { "type": "reach", "actor": "hare", "target": "tortoise", "start": 3.6, "duration": 0.7 },
    { "type": "recoil", "actor": "hare", "target": "tortoise", "start": 5.0, "duration": 0.6, "distance": 6 }
  ]
}
```

Cues are validated against character IDs and scene duration, and use the generated character position as their starting point. These are procedural position/rotation/lean cues, not skeletal hand animation or physical-contact simulation. Handshake, holding, grabbing, object exchange and other contact actions still require authored pose artwork/rigs and must be visually reviewed.

### Articulated arm overlays

For visible arm gestures, a character can optionally provide transparent, independently pivoted arm artwork in `arms.left` and/or `arms.right`. Each arm needs its own PNG/WebP image aligned to the character canvas. Placement and pivot values are percentages within the character layer:

```json
{
  "arms": {
    "right": {
      "image": "assets/characters/hare-right-arm.png",
      "x": 58, "y": 38, "width": 42, "height": 38,
      "pivotX": 12, "pivotY": 18,
      "rotation": 0
    }
  }
}
```

The `reach` cue animates the selected arm (right by default) when that overlay exists. New `wave` and `point` cues animate the selected arm; these two cues require the matching arm overlay. Example: `{ "type": "wave", "actor": "hare", "target": "tortoise", "arm": "right", "start": 4.2, "duration": 0.8 }`. The transparent overlay must be cropped/aligned so its pivot sits exactly on the shoulder and its base pose matches the body art. Arm layers remain hidden until the character enters and are hidden again when the character exits. For elbow articulation, the arm can instead use separate `upper` and `forearm` segment objects, each with its own PNG/WebP image, placement and pivot. The forearm is nested under the upper-arm layer, so its rotation follows the shoulder while adding an independent elbow bend. Example:
```json
{
  "arms": {
    "right": {
      "upper": {
        "image": "assets/characters/hare-upper-arm.png",
        "x": 58, "y": 38, "width": 42, "height": 38,
        "pivotX": 12, "pivotY": 18
      },
      "forearm": {
        "image": "assets/characters/hare-forearm.png",
        "x": 55, "y": 48, "width": 88, "height": 88,
        "pivotX": 10, "pivotY": 18
      }
    }
  }
}
```
Both segment images must be transparent and aligned: the forearm's local origin and pivot must meet the elbow in the upper-arm layer. An optional `hand` segment can be nested beside `forearm` in the arm definition; it is rendered inside the forearm and receives a small independent wrist rotation during wave/point cues:
```json
"hand": {
  "image": "assets/characters/hare-hand.png",
  "x": 78, "y": 64, "width": 42, "height": 42,
  "pivotX": 12, "pivotY": 50
}
```
The hand segment requires a forearm. Legacy `arms.right.image` single-layer definitions remain supported. These procedural rotations still do not guarantee exact hand-to-object contact or grip; those actions need authored pose/contact artwork and visual review.

A paired handshake can be authored as a scene interaction. Both characters must have a transparent arm rig on the selected sides; the actor uses `arm` and the target uses `targetArm` (each defaults to `right`). The cue animates both shoulders, elbows and wrists when those segments exist, then eases the layers back to neutral:
```json
{
  "interactions": [
    {
      "type": "handshake",
      "actor": "hare",
      "target": "tortoise",
      "arm": "right",
      "targetArm": "left",
      "start": 4.2,
      "duration": 0.8
    }
  ]
}
```
This is paired procedural choreography, not automatic collision/contact solving. Exact palm alignment still requires artwork-specific pivot calibration and MP4 review.

## Independent head-gaze movement

A character may optionally provide a separately rendered transparent head overlay using `head.image`, with percentage-based placement (`x`, `y`, `width`, `height`) and a rotation pivot (`originX`, `originY`). During another character's dialogue, the listener head turns toward the active speaker based on their relative screen positions; urgent emotion cues increase the turn slightly. The gaze interval is clipped to both characters' visibility windows and returns the head to neutral when the line ends. To avoid a doubled head, the character's base/body artwork must be prepared without the head in the overlay region. This pass rotates the supplied head artwork as a single layer; it does not synthesize eye direction, blinking, or facial muscle movement. No head assets are bundled by default.

Example character fragment:

```json
{
  "id": "hare",
  "speaker": "Hare",
  "image": "assets/characters/hare-body-no-head.png",
  "head": {
    "image": "assets/characters/hare-head.png",
    "x": 50, "y": 20, "width": 28, "height": 24,
    "originX": 50, "originY": 75
  }
}
```

## Emotion-matched character expressions

A character may optionally provide transparent, full-character expression overlays keyed by the emotion labels returned by the Story-Aware Voice Director. Example scene character fragment:

```json
{
  "id": "hare",
  "speaker": "Hare",
  "image": "assets/characters/hare.png",
  "expressions": {
    "neutral": "assets/characters/hare-neutral.png",
    "panic": "assets/characters/hare-panic.png",
    "regret": "assets/characters/hare-regret.png"
  }
}
```

The expression pass reads each dialogue's generated, measured audio start/end and its `autoDirection.emotion`, then switches only the matching speaker's overlay during that line. It restores the neutral overlay between directed lines and hides the overlays when the character leaves. Keys are exact, lowercase emotion labels; add an asset for each emotion that should have a visual pose. Assets must be transparent PNG or WebP images aligned to the character's full-frame dimensions. If no matching emotion asset is configured, the pass leaves the existing character art unchanged. This is a deterministic overlay switch, not generated facial animation; no expression artwork is bundled by default.

## Dialogue synchronization and captions

Each generated WAV is placed at its absolute manifest start time and measured with FFprobe. The post-render caption pass burns each character's exact dialogue onto the MP4 using the corresponding generated clip start and end. Captions use white lettering with a dark translucent backing and outline so they remain legible over both light and dark imagery.

## Manifest contract

- `project`: width, height and fps.
- `scenes[]`: scene id, duration, optional image, visual description and camera settings.
- `audio.speakers`: speaker-name to Gemini voice mapping.
- `audio.dialogues[]`: `id`, `speaker`, exact `text`, absolute `start` in seconds, optional `style`, `voice`, `volume`, and `audio` path.

Example voice mapping: Hare=`Puck`; Tortoise=`Charon`. Change these in the manifest. Dialogue clip duration is measured from the generated audio using FFprobe, and the builder rejects clips that exceed the video timeline.

Gemini unary TTS returns WAV audio (24 kHz, mono, 16-bit PCM). Ambient music remains a separate low-volume track.

## Pipeline

```
scene images + story.json
        ↓
Gemini story-aware voice direction + TTS → character WAV clips
        ↓
HyperFrames scene composition + timed dialogue + music
        ↓
scene-aware camera direction pass
        ↓
FFmpeg render + synchronized captions
        ↓
FFprobe/QC → downloadable artifact
```

## Character motion layers

A scene can include transparent character cut-outs or an ordered set of pose/frame images. The builder copies these into the render project, places each character independently and generates a GSAP timeline for the selected motion. Supported presets are `idle`, `walk`, `run`, `enter-left`, `enter-right`, `exit-left`, `exit-right`, `gesture`, `turn`, `sit` and `fall`. Frame playback rate is configurable (1–30 fps).

Example scene fragment:

```json
{
  "id": "scene-race",
  "duration": 8,
  "characters": [
    {
      "id": "hare",
      "frames": [
        "assets/characters/hare-run-01.png",
        "assets/characters/hare-run-02.png",
        "assets/characters/hare-run-03.png"
      ],
      "speaker": "Hare",
      "mouth": {
        "closed": "assets/characters/hare-mouth-closed.png",
        "open": "assets/characters/hare-mouth-open.png",
        "x": 48, "y": 32, "width": 16, "height": 9
      },
      "motion": "run",
      "fps": 12,
      "fromX": 8,
      "toX": 82,
      "y": 62,
      "width": 24,
      "height": 48,
      "startAt": 0.4,
      "duration": 4.5
    }
  ]
}
```

For a natural walk/run cycle, supply multiple transparent pose frames in the correct order. A single cut-out can be positioned and moved, but cannot invent leg articulation or realistic body mechanics. A character can optionally declare a `speaker` and two transparent mouth overlays (`mouth.closed` and `mouth.open`). These overlays are switched only during that speaker’s measured dialogue clip intervals. The builder decodes each clip to mono PCM and detects speech-energy changes in short windows; the resulting open/closed events are placed on the same absolute timeline as the audio, then clipped to the scene and character visibility windows. This follows audible speech activity rather than a fixed flap cadence, but it does not identify phonemes or visemes and cannot reproduce exact mouth shapes for individual sounds. Mouth placement (`x`, `y`, `width`, `height`) is percentage-based within the character layer. The two mouth images must be aligned to the supplied character art.

## Limits

Camera movement is generated as a scene-level timeline pass, but its visual quality still needs full-story render verification. Frame-based character overlays and motion presets are implemented; natural walk/run quality depends on supplied multi-pose frame sequences and still needs render verification. A single cut-out moves as one layer and does not create articulated limbs. Audio-energy-driven open/closed mouth animation is implemented when pose overlays are supplied. Phoneme/viseme-level lip-sync is not implemented yet. Emotion-matched expression overlay timing is implemented as an optional asset-driven pass; its visual quality depends on aligned expression artwork and still requires a full render review.

## Security

Keep `GEMINI_API_KEY` in GitHub Actions Secrets or a local environment variable. Never commit the key or private voice recordings. API usage is subject to Google model availability, quotas and pricing.


### Cross-character object handoff

A scene object can now be transferred between two authored hand rigs with a timed `handoff` interaction. The object must first be picked up. The source prop fades out, a scene-level flight copy travels through a two-stage raised arc, and the receiver-hand copy appears at arrival. The receiver must have the selected hand rig, and the whole cue must fit inside both characters' visible windows.

Example (inside a scene's `interactions` array):

```json
[
  { "type": "pickup", "actor": "hare", "object": "parcel", "arm": "right", "start": 1.0, "duration": 0.6 },
  { "type": "handoff", "actor": "hare", "target": "tortoise", "object": "parcel", "arm": "right", "targetArm": "left", "start": 2.0, "duration": 1.0, "arc": 8 }
]
```

The flight endpoints default to the two characters' interpolated scene positions (`fromX`/`toX`, `fromY`/`toY` can override them as 0–100 scene percentages). `arc` controls the raised midpoint offset. This is a procedural 2D transfer, not rigid-body throw physics; exact palm contact, grip and perspective still require artwork-specific calibration and MP4 review.


### Throw and catch

A `throw` cue uses the same validated ownership transfer as `handoff`, but applies a higher default arc and a full 360-degree flight rotation. It requires a receiver character with the selected hand rig, and both characters must remain visible for the full cue. The receiver becomes the new owner and can subsequently release or transfer the caught object.

Example:

```json
{ "type": "throw", "actor": "hare", "target": "tortoise", "object": "parcel", "arm": "right", "targetArm": "left", "start": 4.0, "duration": 0.8, "arc": 18 }
```

This is authored 2D ballistic-style choreography, not a physics simulation: gravity, collision, mass and bounce are not simulated. Tune endpoint percentages and arc for each composition.


### Place and drop

Use `place` to detach a held object from its hand, move it to a scene coordinate and settle it with a small bounce. Coordinates are scene percentages; `landX` and `landY` set the final position. The default bounce can be disabled with `"bounce": false`, or tuned with `bounceHeight`. The prop remains visible at its landing position after the cue.

```json
{ "type": "place", "actor": "hare", "object": "parcel", "arm": "right", "start": 5.0, "duration": 1.0, "landX": 42, "landY": 72, "bounceHeight": 3 }
```

A `release` cue also performs a scene-level drop and settle; use `place` when an explicit landing position is intended.

## Line Art Animation Engine — approved integration plan

**Decision: Line Art Animation is approved as a reusable motion-engine foundation for Hyper-TS.** The upstream project is [JDhruv14/line-art-animation](https://github.com/JDhruv14/line-art-animation), an MIT-licensed TypeScript/SVG animation library. Hyper-TS will adapt and integrate its reusable motion logic rather than require Claude or depend on the upstream Claude skill at runtime.

The goal is to separate **how a character moves** from **how that character looks**. Walking, running, gestures, turns, secondary motion and environment motion should be reusable across supported visual styles. Ghibli, anime, wool/felt, watercolor, comic and line-art appearances will use style-specific character artwork/rendering with a compatible rig or motion adapter.

> **Important technical boundary:** a line-art SVG rig cannot be applied directly to every arbitrary flattened illustration. Each character must have a compatible articulated representation, or an automated segmentation/rigging and style-preserving asset-generation stage must prepare one. The integration must not silently claim that a still image has become fully articulated animation. Reuse the motion model where compatible; build and validate the style adapter where it is not.

### Integration principles

- Keep HyperFrames and FFmpeg as the final composition and MP4 output pipeline.
- Treat the Line Art engine as a motion/scene renderer module, not as a replacement for the existing renderer.
- Keep motion definitions independent from art-style definitions wherever technically possible.
- Use a shared motion contract for character identity, rig joints, pose targets, timing, easing, facing direction and scene coordinates.
- Provide style adapters for line art, Ghibli-inspired, anime, wool/felt, watercolor and other selected styles. Do not hard-code one global art style.
- Preserve story-specific character appearance, proportions, costumes and identifying details across poses.
- Generate missing poses/assets automatically where feasible; manual per-scene pose preparation must not become the normal user workflow.
- Keep generated assets and intermediate frames auditable and reusable.
- Respect the upstream MIT license and retain required copyright/license notices in redistributed copies or adaptations.

### Implementation plan and checklist

#### Phase 1 — Upstream extraction and compatibility
- [ ] Pin and record the upstream repository commit used for the integration.
- [ ] Review the upstream source, examples, dependencies and MIT license in full.
- [ ] Identify reusable motion primitives: gait, two-bone leg solving, arm swing, spring/pendulum motion, easing and scene/environment motion.
- [ ] Separate reusable engine code from Claude-specific skill instructions and prompts.
- [ ] Define a Hyper-TS-owned TypeScript motion API and adapter boundary.
- [ ] Verify compatibility with the existing Node.js, HyperFrames and FFmpeg pipeline.

#### Phase 2 — Universal 2D motion core
- [ ] Port/adapt the reusable gait and pose-solving logic.
- [ ] Implement reusable walk, run, idle, start/stop, turn, sit, rise, jump, fall and gesture motion.
- [ ] Support head, torso, shoulder, elbow, wrist, hip, knee and ankle articulation where a rig exposes those joints.
- [ ] Add secondary motion for hair, clothing, scarves, bags and loose props.
- [ ] Support facing direction, speed, stride length, timing, easing and motion blending.
- [ ] Ensure characters can enter, exit, stop, change direction and transition between actions without visible snapping.
- [ ] Add deterministic tests for motion calculations and timeline boundaries.

#### Phase 3 — Automatic character preparation and rigging
- [ ] Define a character asset contract that records body parts, pivots, proportions, layers and neutral pose.
- [ ] Build an automated preparation path for supplied character images: character detection, segmentation, layer separation and rig/anchor estimation.
- [ ] Handle occluded or missing body regions by generating or reconstructing the required artwork where possible.
- [ ] Preserve the original character's design, clothing, colors and proportions across generated poses.
- [ ] Add a validation/fallback path when an image cannot be rigged reliably; do not output broken limbs or pretend the rig is valid.
- [ ] Make manual corrections an exception/recovery path, not a mandatory step for every story.

#### Phase 4 — Art-style adapters
- [ ] Build a line-art adapter first, using the upstream SVG character approach.
- [ ] Build a Ghibli-inspired painted-character adapter.
- [ ] Build an anime/cel-shaded adapter.
- [ ] Build a wool/felt/soft-material adapter with appropriate material deformation and secondary motion.
- [ ] Build a watercolor adapter that preserves brushwork and painted texture during movement.
- [ ] Ensure the same motion specification can drive each compatible style rig.
- [ ] Test style consistency across neutral, walking, running, speaking and emotional poses.
- [ ] Keep style selection per story/project; do not impose a global style.

#### Phase 5 — Story-aware animation direction
- [ ] Map story actions and dialogue context to motion intents automatically.
- [ ] Infer appropriate movement, gestures, gaze, posture and reactions from scene descriptions and character emotions.
- [ ] Coordinate two or more characters for approach, facing, contact, handoff and other interactions.
- [ ] Synchronize body motion and mouth movement with measured dialogue timing.
- [ ] Coordinate character movement with scene-aware camera direction.
- [ ] Avoid inventing actions that contradict the story or supplied dialogue.

#### Phase 6 — Hyper-TS rendering integration
- [ ] Add the Line Art motion renderer as a selectable internal rendering path.
- [ ] Convert motion output to deterministic frames or a compatible scene layer for HyperFrames composition.
- [ ] Preserve existing camera, dialogue, captions, audio and FFmpeg stages.
- [ ] Support mixed scenes containing generated animated characters, existing illustrations, backgrounds and props.
- [ ] Add frame caching and reuse so unchanged assets/motions are not needlessly regenerated.
- [ ] Add render logs and an animation report identifying the motion engine, style adapter and assets used.

#### Phase 7 — Proof of concept and quality gates
- [ ] Create a short line-art scene with a character walking, stopping, gesturing and turning.
- [ ] Reuse the same motion specification with at least one non-line-art style adapter.
- [ ] Verify character identity and proportions remain stable across poses.
- [ ] Verify feet do not visibly slide, limbs do not detach, pivots do not drift and transitions do not snap.
- [ ] Verify camera movement and character movement compose correctly.
- [ ] Render and inspect an actual MP4, not only source code, SVG previews or test frames.
- [ ] Run automated tests and FFprobe/QC on the rendered output.
- [ ] Record visual defects and fix them before marking the engine production-ready.

### Completion criteria

The integration is **not complete** merely because upstream files are copied or a sample SVG animates. It is complete only when:

1. Hyper-TS can select the engine through its normal story workflow.
2. A character can be prepared from story assets without requiring the creator to manually supply every animation pose.
3. The same reusable motion definitions work with at least two distinct visual-style adapters.
4. Character motion, dialogue timing and camera direction remain synchronized.
5. A real MP4 passes automated checks and visual review.
6. Existing Hyper-TS rendering paths continue to work without regression.

### Progress checklist

- [x] Upstream repository identified: `JDhruv14/line-art-animation`.
- [x] Initial source inspection completed; gait, motion and animated-scene examples identified.
- [x] Integration direction approved: reusable motion core with style-specific adapters.
- [x] Plan and acceptance criteria recorded in this README.
- [ ] Upstream commit pinned and full dependency/license audit completed.
- [ ] Motion API and adapter contract implemented.
- [ ] Universal motion core integrated.
- [ ] Automatic character preparation/rigging implemented.
- [ ] First line-art adapter integrated.
- [ ] Non-line-art style adapter validated.
- [ ] Story-aware motion direction integrated.
- [ ] Hyper-TS render pipeline integration completed.
- [ ] Real MP4 proof-of-concept visually approved.
- [ ] Regression tests and production acceptance completed.

**Current status:** planning and initial inspection only. No Line Art source code has been integrated yet, and no cross-style animation or MP4 proof has been completed.

