# Hyper-TS — Image-to-Motion Video Engine

Hyper-TS turns scene images and a timed story manifest into an animated MP4 using HyperFrames and FFmpeg.

## Single-slot voice-over — replacement provider pending

The existing Gemini-based voice-over workflow is legacy and is no longer the selected TTS path. A replacement provider and workflow will be selected and integrated before voice-over generation is considered production-ready. Do not use Google TTS for new story renders.

The one-slot studio is separate from the story renderer: it does not create multiple dialogue cards and does not change the existing story pipeline.

## Character dialogue and narration — TTS provider to be selected

Google Gemini TTS has been removed from the approved Hyper-TS plan. The project will use a different TTS provider; provider selection, API integration, voice mapping and validation are pending. Narration remains an optional named speaker when requested in a story manifest, alongside character dialogue.

1. Select and configure the replacement TTS provider. Provider-specific credentials and setup instructions will be documented after selection.
2. In GitHub, open this repo's **Settings → Secrets and variables → Actions → New repository secret**.
3. Store the replacement provider's API key in GitHub Actions Secrets. Never put credentials in source code or story.json.
4. Add dialogue entries to `story.json`; see `examples/story-with-dialogue.json`.
5. Run **Actions → HyperFrames story renderer**. The workflow uses `examples/hare-tortoise-full.json` to generate dialogue, build the project, apply camera direction, render an MP4, run QC and upload artifacts.

Local usage (Node 22.19+, FFmpeg and FFprobe required):

```bash
export TTS_API_KEY="your-key"
npm run audio:generate
npm run build:project
npm run camera:apply
npm run render
npm run qc
```

The replacement TTS adapter must preserve supplied dialogue verbatim and send voice/delivery instructions separately from spoken text. Provider model, endpoint, authentication and request batching will be documented after selection. Set `STORY_FILE` to select a different story manifest for audio generation and project building.

## Render choices and automatic duration

The **HyperFrames story renderer** workflow asks for an aspect ratio (9:16 or 16:9) and a story manifest. It does not impose a fixed 30/60/90-second duration or a default runtime. The finished duration is derived from the selected story manifest: scene durations define the visual timeline, and generated dialogue clips are measured and placed with the configured speaker gaps. Each story can therefore be as short or long as its scenes and spoken content require. When changing a story, adjust its scene durations and dialogue start times in that story manifest rather than selecting a global runtime. The builder rejects dialogue that extends beyond the scene timeline instead of silently truncating it.

## Story image ordering

Put shuffled story illustrations in `assets/inbox/`. Before TTS and rendering, `images:arrange` uses Gemini vision to match each image to the scene title/subtitle/description and writes the selected image path into the story manifest. Explicit scene image paths remain supported when no inbox images are supplied.

## Story-aware automatic voice direction

Before TTS, Hyper-TS analyses the story premise, ordered scenes, timestamp-matched scene context, character profiles and full dialogue sequence to assign each line an emotion, intensity, acting direction, pace, pitch tendency and provider-neutral voice direction, plus (only when justified) a supported inline expression cue. The generated direction is stored in each dialogue's `autoDirection` object and an `artifacts/voice-direction-report.json` audit report. The replacement TTS stage must consume these directions without changing exact spoken dialogue text. Set `styleMode: "manual"` or `expressionMode: "manual"` on a dialogue entry to force its authored `style` or `expression` value instead. A validation layer rejects missing/duplicate IDs, unsupported expression tags and invalid delivery controls; unit tests cover these cases and scene-to-dialogue mapping.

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
- `audio.speakers`: speaker-name to replacement-provider voice mapping (pending provider selection).
- `audio.dialogues[]`: `id`, `speaker`, exact `text`, absolute `start` in seconds, optional `style`, `voice`, `volume`, and `audio` path.

Example voice mapping: Hare=`Puck`; Tortoise=`Charon`. Change these in the manifest. Dialogue clip duration is measured from the generated audio using FFprobe, and the builder rejects clips that exceed the video timeline.

The replacement TTS adapter must normalize generated speech to the pipeline's required WAV format. Ambient music remains a separate low-volume track.

## Pipeline

```
scene images + story.json
        ↓
Provider-neutral story-aware voice direction + selected TTS provider → character WAV clips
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

Keep credentials for each retained service in GitHub Actions Secrets or a local environment variable. Never commit keys or private voice recordings. Replacement TTS provider availability, quotas and pricing remain to be evaluated.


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

## Selected tools and current workflow

### Tools currently used by Hyper-TS

| Tool | Role | Status |
|---|---|---|
| Node.js 22.19+ | Workflow scripts and project build | In use |
| HyperFrames 0.10.82 | Scene composition and MP4 rendering | In use |
| FFmpeg / FFprobe | Audio decoding, media rendering, duration probing and QC | In use |
| GSAP 3.14.2 | Scene and character timeline animation | In use |
| Google Gemini Developer API | Image matching and story-aware voice analysis only; Gemini TTS is not selected | In use for non-TTS tasks when required |
| GitHub Actions | Automated render and voice-over workflows | In use |
| Line Art Animation (JDhruv14/line-art-animation) | Reusable 2D motion foundation and first style adapter | Approved; integration pending |

The Line Art repository is selected as the motion foundation, not yet an installed runtime dependency. Its Claude-specific skill instructions are not required. Hyper-TS will adapt reusable, MIT-licensed source modules and retain the required license notices. The upstream commit and dependency audit remain pending.

### Tools not currently selected

Lemo Opuscar, Blender MCP, Shotcraft, Manim, PixelFX, Librosa and R3F Rapier are not part of the current runtime stack. They must not be described as active dependencies unless a later decision and integration are recorded here.

### Target workflow

```
Story + character references + scene assets + selected art style
                         |
                         v
             Story and scene analysis
                         |
             +-----------+-----------+
             |                       |
             v                       v
     Character preparation     Voice direction / TTS
     segmentation and rigging  (only in story-audio mode)
             |                       |
             v                       |
     Shared 2D motion core             |
     + style-specific adapter          |
             |                       |
             +-----------+-----------+
                         |
                         v
        HyperFrames scene composition and camera
                         |
                         v
             FFmpeg render + captions
                         |
                         v
                 FFprobe / QC
                         |
                         v
                Final MP4 artifact
```

The target motion system separates movement from appearance. A compatible motion specification should drive line-art, Ghibli-inspired, anime, wool/felt and watercolor character adapters. This is a target architecture, not a claim that those adapters already exist. Flattened illustrations still require reliable automatic segmentation, rigging, missing-region reconstruction and style-preserving preparation before articulated movement can be applied.

## Project objective
Standalone image-to-motion MP4 engine with timed character dialogue and optional narration, provider-neutral story-aware voice direction, scene-aware camera movement and progressively richer character animation. Google TTS is not part of the approved plan; a replacement TTS provider is pending selection. Narration is enabled only when requested for a story.

## Render configuration
- [x] Video length selector: 30 sec / 60 sec / 90 sec.
- [x] Aspect ratio selector: 9:16 / 16:9.
- [x] Build scales scene durations proportionally to the selected total length and applies the selected output dimensions.

## Story, dialogue and audio status
- [x] Story-aware image arrangement step: Gemini vision matches shuffled images from assets/inbox/ to scene descriptions and writes scene image assignments before rendering.
- [x] Dialogue audio is placed on the absolute story timeline; generated clip durations are probed before building.
- [x] Dialogue clips are automatically queued sequentially using measured WAV durations.
- [x] Configurable same-speaker and speaker-change pauses.
- [x] QC checks dialogue caption coverage and valid in-project timing.
- [x] Dialogue captions are burned at generated clip start/end times.
- [ ] Verify image arrangement against a real shuffled user image set and confirm all images are assigned correctly.
- [ ] Verify every caption/voice pair visually and audibly in a complete rendered story.
- [ ] Run updated workflow end-to-end for all duration/aspect options and inspect MP4 outputs.

## Camera direction status
- [x] Add a dedicated scene-aware camera pass after project build and before HyperFrames render.
- [x] Apply camera transforms to a shared scene world containing the background and character layers, keeping title/caption overlays stable.
- [x] Support slow/fast zoom-in and zoom-out, push-in/pull-out, horizontal and vertical pans, and static holds.
- [x] Fast camera moves complete in a short configurable move duration, then hold the resulting frame for the remainder of the scene.
- [x] Emit an auditable per-scene camera-direction report as a render artifact.
- [x] Add unit tests for camera inference, explicit overrides, fast timing and invalid settings.
- [x] Add an integration-level unit test proving the camera pass replaces the shared world transform while leaving title overlays untouched.
- [x] Infer a camera move from scene title, subtitle and visual description when no explicit camera move is authored.
- [x] Allow explicit per-scene camera overrides, with bounded intensity and pan offsets.
- [ ] Validate camera direction on a full story render; inspect framing, crop safety and transition continuity. (Still pending; tests have not yet been executed.)
- [ ] Tune scene-specific camera speed/intensity against real image compositions and story beats.
- [ ] Add camera tilt/rotation after crop-safe behavior is tested.

## Voice and character animation status
- [ ] Replace the legacy Gemini-based single-slot Voice-over Studio with a provider-neutral workflow after selecting the new TTS provider.
- [x] Previous Gemini TTS integration documented as legacy; removed from the approved provider plan.
- [ ] Select and integrate a replacement TTS provider; document licensing, commercial-use terms, supported languages, voice controls, costs and rate limits.
- [ ] Configure replacement TTS credentials through GitHub Actions Secrets; never store credentials in source.
- [x] Per-line character voice assignment and speech-style metadata.
- [x] Story-Aware Voice Director assigns per-line emotion, intensity, delivery, pace, pitch tendency, provider-neutral voice direction and optional expression cue.
- [x] Strict voice-direction validation and unit tests.
- [x] Auto-generated direction is used by default; manual overrides remain available. Exact spoken text stays immutable.
- [x] Persist an auditable voice-direction report for each run.
- [x] Optional per-dialogue expression cues passed separately from spoken words.
- [x] Verbatim dialogue text; narrator is supported as an explicitly configured story speaker when narration is requested.
- [ ] Run refined provider-neutral voice director with the replacement TTS provider in Actions; inspect the report and listen to generated clips.
- [ ] Listen to emotion/style/expression results and tune prompts.
- [ ] Approve final voice quality and character casting.
- [ ] Run the replacement Voice-over Studio with real dialogue and verify the WAV by listening.
- [x] Add character overlay layers with transparent image or ordered frame-sequence assets.
- [x] Add frame-sequence playback with configurable FPS and scene-timed placement.
- [x] Add unit tests for character layer markup and frame timeline generation.
- [x] Add character movement presets: idle, walk, run, enter/exit left/right, gesture, turn, sit and fall.
- [ ] Supply/prepare actual multi-pose character frame assets and verify natural walk/run cycles in a rendered story.
- [ ] Character motion phase 1: walking, running, turning/looking, sitting/standing/falling and hand gestures.
- [x] Add optional per-character closed/open mouth overlay assets with configurable placement and flap cadence.
- [x] Schedule mouth movement only over the matching speaker’s measured dialogue audio intervals, after dialogue-gap scheduling.
- [x] Add tests for mouth-layer markup, active-speaker filtering and scene-local timing.
- [x] Extract dialogue-to-mouth interval clipping into a separately testable helper; cover dialogue crossing a scene boundary, character start/end bounds, and unrelated speakers.
- [x] Replace fixed-rate mouth flapping with short-window PCM speech-energy analysis from each measured dialogue WAV; schedule open/closed pose changes from audio activity on the same scene timeline.
- [x] Add PCM activity-analysis tests and include them in the render workflow's test gate.
- [x] Run the focused character-motion and PCM mouth-analysis test suites in an isolated Node 22 check: 10/10 passed; GitHub Actions CI still pending.
- [x] Exercise the FFmpeg WAV-to-PCM decode path with a synthetic voice interval; the detector returned matching 0.20s open / 0.60s close events.
- [x] Add an optional emotion-matched expression overlay pass keyed to the Story-Aware Voice Director's per-line emotion labels; schedule overlays against measured dialogue WAV start/end times and the matching speaker only.
- [x] Add transparent PNG/WebP expression asset validation, character-aligned overlay markup, neutral reset and character-visibility clipping.
- [x] Add focused expression timeline tests and include them in the render workflow test gate. (Execution still pending.)
- [x] Fix the character-motion module's malformed newline that prevented JavaScript parsing.
- [x] Insert expression overlays beneath the mouth overlay so facial art cannot cover the active lip-sync layer.
- [ ] Execute the complete render workflow test gate after these fixes; no successful CI run has been observed yet.
- [ ] Speaking phase 2: phoneme/viseme-level lip-sync and visual verification of emotion-matched facial expression overlays.
- [ ] Current mouth motion follows coarse audio-energy activity; it is not phoneme/viseme recognition and does not select distinct speech mouth shapes.
- [x] Add dialogue-emotion-driven body-language beats for the active speaker, scaled by voice-direction intensity and reset at dialogue end.
- [x] Carry autoDirection emotion/intensity metadata from the analyzed story manifest into the built character dialogue timeline.
- [x] Add tests for panic/regret acting beats and unrelated-speaker isolation. (Execution still pending.)
- [x] Add dialogue-aware listener reactions for non-speaking characters, clipped to scene and character visibility.
- [x] Orient listener body subtly toward the active speaker using their relative on-screen positions; urgent dialogue gets a slightly stronger attentive reaction.
- [x] Add tests for listener/speaker isolation and reaction timing. (Execution still pending.)
- [x] Add an optional independent head-overlay pass with listener head turns toward the active speaker, direction inferred from relative screen positions and urgency-scaled.
- [x] Clip head-gaze timing to both listener and speaker visibility; return the head to neutral after the dialogue line.
- [x] Add focused head-gaze direction, timing, self-dialogue isolation and missing-asset tests; include the suite in the render workflow test gate.
- [ ] Supply headless body art and aligned transparent head overlays for each character; inspect head pivots and overlap in a real MP4.
- [ ] Independent eye tracking/blinking remains pending; current head-gaze rotates the supplied head layer only.
- [x] Add timed scene-level two-character interaction cues with validated actor/target IDs and scene-local timing.
- [x] Implement coordinated approach, face-target, reach, recoil and retreat choreography using character position and restrained body transforms.
- [x] Add focused tests for paired approach movement, individual action cues and invalid interaction definitions; these run in the existing character-motion test gate.
- [x] Add optional independently pivoted transparent left/right arm overlay layers with validated placement and PNG/WebP assets.
- [x] Clip arm overlay visibility to the character's start/end lifetime so limbs cannot appear before character entry or after exit.
- [x] Extend interaction cues with arm-driven reach, wave and point gestures; wave/point require the matching arm overlay.
- [x] Add focused tests for arm overlay markup, visibility, pivots and wave/point/reach cue generation. (Execution still pending.)
- [ ] Supply shoulder-aligned arm artwork for each character and visually tune pivots/gesture direction in a real MP4.
- [x] Add optional nested upper-arm and forearm overlays with independent shoulder/elbow pivots; preserve legacy single-layer arm definitions.
- [x] Add an optional hand overlay nested under the forearm with an independent wrist pivot; require a forearm when a hand is configured.
- [x] Extend reach, wave and point cues to animate the forearm independently when a two-segment arm is supplied.
- [x] Add tests for nested forearm markup, elbow timeline generation and wrist/hand cue generation. (Execution still pending.)
- [x] Add a paired handshake interaction cue with independently selected actor/target arms, elbow and wrist articulation, and return-to-neutral easing; requires transparent arm rigs on both characters.
- [x] Reject paired interaction cues that begin before either character appears or end after either character exits; validate both actor and target visibility windows and cover early/late/valid timing with tests.
- [x] Reserve the handshake recovery window inside the authored cue duration so arm/body neutral-reset tweens cannot outlive the interaction or character visibility window; reject cues shorter than the minimum safe duration.
- [ ] Calibrate handshake arm pivots and verify actual hand-to-hand contact using authored character artwork; procedural choreography alone cannot guarantee contact.
- [x] Add scene-object assets nested inside the selected character hand layer, so props inherit hand-joint translation and rotation; placement/size are configurable relative to the hand artwork (x/y offsets and scale are relative to hand bounds).
- [x] Validate pickup/release state order per object and require cue arm to match the authored hand anchor; reject release-before-pickup and duplicate pickup.
- [x] Add timed pickup/release cues requiring an authored hand overlay and character-visible timing.
- [x] Add object markup and pickup/release choreography tests. (Execution still pending.)
- [x] Add validated cross-character object handoff: source prop fades, a scene-root flight prop follows a two-stage curved arc, and the receiver-hand copy appears at arrival; receiver hand rig and both character visibility windows are required.
- [x] Preserve object ownership and active hand anchor after handoff so the receiver can release or transfer the same prop again; route later pickup/release cues to the active receiver-hand marker.
- [x] Add a throw-and-catch cue using a higher arc and full flight rotation, transferring ownership to the receiving hand rig.
- [x] Add place/drop choreography that detaches a held prop into the scene, validates landing coordinates and settles it with an optional bounce.
- [x] Coordinate shoulder, elbow and wrist articulation for pickup, placement, release, handoff and throw cues; restore articulated arm segments after each action.
- [ ] Tune action-specific joint angles and prop grip alignment against real transparent arm/hand artwork in a rendered MP4.
- [ ] Add true throw physics, calibrated 3D/hand-contact trajectories and verify object grip alignment with real character artwork; current throw is authored 2D ballistic-style choreography without gravity/collision simulation.

## End-to-end verification checklist
- [x] GEMINI_API_KEY configured in GitHub Actions repository secrets (user confirmed).
- [x] Generate real dialogue WAVs with the user's key using the dedicated two-character voice-test manifest.
- [x] Render dedicated two-character voice-test project and verify its QC artifact.
- [ ] Verify scene image ingestion and audio/video sync on a complete story render.
- [ ] Verify camera pass in rendered MP4; code presence alone is not render verification.
- [ ] Verify character layer frame switching, placement and motion in rendered MP4.
- [ ] Verify dialogue-timed mouth overlays against actual generated voice clips in a rendered MP4.
- [ ] Supply aligned neutral/panic/regret (and other needed) transparent expression overlays for each character and inspect transitions in a full MP4.

## Current API configuration
- TTS provider: Not selected yet.
- Model and endpoint: Pending provider selection.
- Output: Normalize to the pipeline's required WAV format.
- Credential secret: Pending provider selection.

## Project rules
- Never commit API keys.
- Narration is optional per story; include it when the creator requests it.
- Preserve user dialogue text verbatim.
- Do not claim audio/render verification until real API generation, render and QC pass.
- A flat still image does not create natural walking or lip-sync by itself.


## Current practical story test — The Honest Woodcutter
- [x] Create a dedicated English story manifest using all 16 ordered images in assets/images/img_01.png–img_16.png.
- [x] Add three distinct speaking roles: Narrator, Woodcutter and Fairy.
- [ ] Map separate voices and stable baseline delivery profiles for narrator and each character in the replacement TTS provider.
- [x] Write complete narration and character dialogue covering the axe falling, the fairy's arrival, the golden and second axe tests, the honest refusals, the reward and the return home.
- [x] Add scene descriptions and scene-specific camera direction for the full sequence.
- [x] Add a workflow story selector so this story can be rendered without replacing the existing hare-and-tortoise example.
- [ ] Generate all story WAV clips with the replacement TTS provider and listen for voice identity, pronunciation, emotional delivery and timing.
- [ ] Render the complete 90-second story and inspect the MP4, camera framing, scene order, captions, audio sync and final duration.
- [ ] Natural character walking, lip-sync and independent gestures remain unverified for these 16 full-frame illustrations; separate transparent character poses/rig assets may be required.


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
- [x] User approved Line Art Animation as the final motion-engine foundation for Hyper-TS.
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

**Current status:** approved for integration and selected as the reusable 2D motion-engine foundation. Upstream source has been inspected, but no Line Art source code has been integrated yet; cross-style animation and MP4 proof remain pending.

