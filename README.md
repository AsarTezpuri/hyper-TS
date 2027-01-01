# HyperAutomation-TS — Media Production Orchestrator

HyperAutomation-TS coordinates the TasavvurSmith media-engine pipeline. It owns story intake, the Director, scene/timeline orchestration, shared contracts, validation and routing. Specialist repositories own image creation, character animation, audio production and final video assembly.

## Authoritative engine ownership (2027-01-01)

| Engine | Sole responsibility | Handoff/output |
|---|---|---|
| PhotoMason-TS | Create static visual assets: character designs, identity references, character sheets, backgrounds, props and other images. | Reusable still images and asset metadata. |
| RasterMason-TS | Animate supplied character artwork using the approved digital-flipbook/frame-by-frame approach; key poses, in-betweens and frame-level quality review. | Ordered transparent character frames plus timing/animation metadata; no final story-video editing. |
| VideoMason-TS | Assemble and edit complete scenes/videos: layer compositing, camera/render timeline execution, transitions, audio-video muxing, encoding and technical media QC. | Final mastered MP4 and QC report. **FFmpeg/FFprobe ownership belongs here.** |
| HyperAutomation-TS | Own story intake, Director decisions, scene order, shared timeline contracts, approvals, validation and orchestration between engines. | Versioned jobs, manifests, asset references and handoff instructions. It must not run a separate FFmpeg editing/encoding pipeline. |

**Media-processing ownership rule:** FFmpeg and FFprobe are VideoMason-TS implementation tools. HyperAutomation-TS may specify output requirements and consume VideoMason reports/artifacts, but it must not install or directly invoke FFmpeg/FFprobe for final composition, caption burning, encoding or media QC.

**Migration status:** the current HyperAutomation-TS workflow still contains a legacy HyperFrames render, FFmpeg caption-burn/final-edit scripts and FFprobe QC. These are transitional code, not the target architecture. They must be migrated to VideoMason-TS and replaced with a versioned handoff/integration contract before FFmpeg can be removed safely from the main workflow. Do not delete the legacy path until the VideoMason replacement renders and passes the same end-to-end tests.

## Character-image and animation handoff

PhotoMason-TS creates the character's approved visual identity and source artwork. RasterMason-TS receives that artwork and creates the ordered animation frames. VideoMason-TS places those frames into the complete scene with PhotoMason backgrounds/props, camera direction, audio and transitions. HyperAutomation-TS coordinates the timing and asset references; it does not recreate character images or animate characters itself.

## Render choices and automatic duration

The **HyperFrames story renderer** workflow uses a selected story manifest and output aspect ratio (9:16 or 16:9). There is no fixed default runtime: the finished duration is derived from the scene durations in the manifest.

## Story image ordering

Story manifests must use explicit image paths in their authored narrative order. Hyper-TS preserves those assignments exactly; it does not shuffle, infer or automatically rearrange story images. The Honest Woodcutter sequence is the active visual regression story and its 16 images remain in the approved order.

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

## Director-led animation direction

**Integration status:** The director contract, Line Art beat adapter, build integration, adapter report and CI tests are implemented on `feat/diko-director-integration`. Compatible Line Art characters receive generated pose actions; authored actions are preserved when their time windows overlap. Existing manifests remain backward-compatible.

Hyper-TS uses an original, Diko-inspired adaptation of animation-directing principles: identify the audience's attention target, separate camera movement from subject movement, plan key poses and visible changes, and time anticipation, action, hold and settle beats. This is a directing/validation layer; it does not copy or install Diko's agent skills, and it does not replace Hyper-TS renderers.

A scene can optionally declare an `animationDirection` plan. Each beat is scene-local and must name a real character, the camera or the environment, describe a visible key pose, and give a timing, spacing and reason. Example:

```json
{
  "animationDirection": {
    "attention": "The woodcutter's hand reaching after the slipping axe",
    "cameraRelationship": "subject-led",
    "motionLayer": "character-layer",
    "beats": [
      {
        "at": 0.0, "duration": 0.7, "subject": "woodcutter",
        "action": "anticipate",
        "keyPose": "The hand hesitates as the axe begins to slip",
        "spacing": "held",
        "reason": "Give the audience time to register the loss."
      },
      {
        "at": 0.7, "duration": 1.1, "subject": "woodcutter",
        "action": "move",
        "keyPose": "Fingers extend after the falling axe",
        "spacing": "ease-out",
        "reason": "The reach follows the object's actual direction."
      }
    ]
  }
}
```

Supported actions are `anticipate`, `move`, `hold`, `settle`, `react`, `reveal`, `transfer` and `follow-through`. Spacing choices are `even`, `ease-in`, `ease-out`, `ease-in-out`, `snappy` and `held`. The validator checks scene timing, subject identity, key-pose descriptions and consistency between the declared motion layer and its beats. It writes `artifacts/animation-direction-report.json`, which is included in the render artifact.

**Execution boundary:** the Line Art adapter compiles `anticipate` to stop, `hold` to idle, `settle` to bow, `reveal` to rise, `transfer` to point and `follow-through` to bow. `react` selects a wave/point/explain pose from the key-pose description. `move` compiles into a scene-local, blend-controlled gait window, so walking starts and stops at the director's authored beat times; camera and environment beats remain with their dedicated layers. Existing authored actions take precedence over overlapping generated actions. Character beats on unsupported raster/sprite engines fail clearly rather than pretending a pose was animated. The plan still does not invent missing artwork or rig a flattened image. The adapter emits `render-project/animation-direction-adapter-report.json`, retained with render artifacts. Existing scenes without an `animationDirection` block continue to build.


## Diko art and asset methodology

Hyper-TS adopts the useful Diko Image planning discipline without copying its skill files or requiring a Diko runtime: keep character identity references, scene/location plates, prop designs and shot-specific keyframes as distinct asset roles. A character reference locks identity and stable design; a scene plate locks spatial layout and lighting; a prop reference locks shape, ownership and state; a keyframe describes only the visible instant required by its shot. Use the approved reference for each role, preserve source asset names/versions, and describe only the changes required by the current shot. Do not treat a reference sheet, camera angle or temporary pose as a new character identity. Asset planning and prompt writing do not generate images by themselves; Hyper-TS still consumes supplied assets and the configured render adapters.

## Shot continuity and editorial handoffs

Hyper-TS can validate explicit relationships across adjacent scenes using an optional `continuity` object on the later scene. This is a director-led editorial contract inspired by continuity and cutting principles: it records why a cut works and checks that the handoff is complete. It does not invent cuts or change scene order.

Supported `cutType` values are `direct`, `match-action`, `eyeline`, `screen-direction`, `graphic-match` and `sound-bridge`. Every declared transition names the immediately preceding `fromScene` and gives a short `reason`. Specialized cuts also declare their required evidence: action and direction for a match-action cut, a target for an eyeline cut, before/after visual anchors for a graphic match, or source and behavior for a sound bridge. Optional `props` entries record object state before and after the cut so a handoff or state change is explicit.

Example:

```json
{
  "id": "scene-02",
  "continuity": {
    "fromScene": "scene-01",
    "cutType": "match-action",
    "subject": "woodcutter",
    "screenDirection": "left-to-right",
    "actionBefore": "right hand reaches toward the pond",
    "actionAfter": "right hand continues reaching toward the water",
    "props": [
      {
        "id": "iron-axe",
        "before": "slipping from hand",
        "after": "falling toward water",
        "reason": "The cut preserves the same uninterrupted action."
      }
    ],
    "reason": "Continue the same movement across the cut."
  }
}
```

The contract is optional and backward-compatible with existing manifests. Validation writes `artifacts/shot-continuity-report.json`; a scene without a continuity declaration is left unchanged. Run `npm run continuity:validate` and `npm run test:continuity` locally or in CI.

## Visual asset identity and continuity

The optional `assetCatalog` and per-scene `assetRefs` contract keeps character, location, prop, effect and keyframe assets traceable across a story. Catalog entries carry a stable ID, source path, version and concise identity/purpose description. Each shot reference names the asset ID and explains its shot-specific use; optional state labels make changes explicit. Character state variants require `stateChangesAllowed: true` so a different pose or costume is not silently treated as the same approved design. When enabled, CI checks catalog integrity, unknown references, role mismatches and missing source files, then writes `artifacts/asset-continuity-report.json`. Legacy manifests without an asset catalog remain unchanged. This is metadata/file validation, not visual recognition: it does not claim to detect a face mismatch or judge image quality.

Example:

```json
{
  "assetCatalog": [
    { "id": "woodcutter-main", "kind": "character", "path": "assets/characters/woodcutter.png", "version": "v1", "description": "Woodcutter identity reference in brown work clothes" }
  ],
  "scenes": [
    { "id": "scene-01", "assetRefs": [{ "assetId": "woodcutter-main", "use": "walking wide shot", "state": "walking" }] }
  ]
}
```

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
    { "type": "approach", "actor": "character-a", "target": "character-b", "start": 2.0, "duration": 0.9 },
    { "type": "face", "actor": "character-a", "target": "character-b", "start": 3.0, "duration": 0.5 },
    { "type": "reach", "actor": "character-a", "target": "character-b", "start": 3.6, "duration": 0.7 },
    { "type": "recoil", "actor": "character-a", "target": "character-b", "start": 5.0, "duration": 0.6, "distance": 6 }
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
      "image": "assets/characters/character-a-right-arm.png",
      "x": 58, "y": 38, "width": 42, "height": 38,
      "pivotX": 12, "pivotY": 18,
      "rotation": 0
    }
  }
}
```

```json
{
  "arms": {
    "right": {
      "upper": {
        "image": "assets/characters/character-a-upper-arm.png",
        "x": 58, "y": 38, "width": 42, "height": 38,
        "pivotX": 12, "pivotY": 18
      },
      "forearm": {
        "image": "assets/characters/character-a-forearm.png",
        "x": 55, "y": 48, "width": 88, "height": 88,
        "pivotX": 10, "pivotY": 18
      }
    }
  }
}
```
```json
"hand": {
  "image": "assets/characters/character-a-hand.png",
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
      "actor": "character-a",
      "target": "character-b",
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

Example character fragment:

```json
{
  "id": "character-a",
  "image": "assets/characters/character-a-body-no-head.png",
  "head": {
    "image": "assets/characters/character-a-head.png",
    "x": 50, "y": 20, "width": 28, "height": 24,
    "originX": 50, "originY": 75
  }
}
```

## Emotion-matched character expressions

```json
{
  "id": "character-a",
  "image": "assets/characters/character-a.png",
  "expressions": {
    "neutral": "assets/characters/character-a-neutral.png",
    "panic": "assets/characters/character-a-panic.png",
    "regret": "assets/characters/character-a-regret.png"
  }
}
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
      "id": "character-a",
      "frames": [
        "assets/characters/character-a-run-01.png",
        "assets/characters/character-a-run-02.png",
        "assets/characters/character-a-run-03.png"
      ],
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

For a natural walk/run cycle, supply multiple transparent pose frames in the correct order. A single cut-out can be positioned and moved, but cannot invent leg articulation or realistic body mechanics. Automatic articulated movement will be handled by the approved Line Art motion-engine integration plan below.

## Limits

Camera movement is generated as a scene-level timeline pass, but its visual quality still needs full-story render verification. Frame-based character overlays and motion presets are implemented; natural walk/run quality depends on supplied multi-pose frame sequences and still needs render verification. A single cut-out moves as one layer and does not create articulated limbs.

## Security

### Cross-character object handoff

A scene object can now be transferred between two authored hand rigs with a timed `handoff` interaction. The object must first be picked up. The source prop fades out, a scene-level flight copy travels through a two-stage raised arc, and the receiver-hand copy appears at arrival. The receiver must have the selected hand rig, and the whole cue must fit inside both characters' visible windows.

Example (inside a scene's `interactions` array):

```json
[
  { "type": "pickup", "actor": "character-a", "object": "parcel", "arm": "right", "start": 1.0, "duration": 0.6 },
  { "type": "handoff", "actor": "character-a", "target": "character-b", "object": "parcel", "arm": "right", "targetArm": "left", "start": 2.0, "duration": 1.0, "arc": 8 }
]
```

The flight endpoints default to the two characters' interpolated scene positions (`fromX`/`toX`, `fromY`/`toY` can override them as 0–100 scene percentages). `arc` controls the raised midpoint offset. This is a procedural 2D transfer, not rigid-body throw physics; exact palm contact, grip and perspective still require artwork-specific calibration and MP4 review.

### Throw and catch

A `throw` cue uses the same validated ownership transfer as `handoff`, but applies a higher default arc and a full 360-degree flight rotation. It requires a receiver character with the selected hand rig, and both characters must remain visible for the full cue. The receiver becomes the new owner and can subsequently release or transfer the caught object.

Example:

```json
{ "type": "throw", "actor": "character-a", "target": "character-b", "object": "parcel", "arm": "right", "targetArm": "left", "start": 4.0, "duration": 0.8, "arc": 18 }
```

This is authored 2D ballistic-style choreography, not a physics simulation: gravity, collision, mass and bounce are not simulated. Tune endpoint percentages and arc for each composition.

### Place and drop

Use `place` to detach a held object from its hand, move it to a scene coordinate and settle it with a small bounce. Coordinates are scene percentages; `landX` and `landY` set the final position. The default bounce can be disabled with `"bounce": false`, or tuned with `bounceHeight`. The prop remains visible at its landing position after the cue.

```json
{ "type": "place", "actor": "character-a", "object": "parcel", "arm": "right", "start": 5.0, "duration": 1.0, "landX": 42, "landY": 72, "bounceHeight": 3 }
```

A `release` cue also performs a scene-level drop and settle; use `place` when an explicit landing position is intended.

## Selected tools and current workflow

### Tools currently used by Hyper-TS

| Tool | Role | Status |
|---|---|---|
| Node.js 22.19+ | Workflow scripts and project build | In use |
| HyperFrames 0.10.82 | Scene composition and MP4 rendering | In use |
| FFmpeg / FFprobe | Video composition, encoding, probing and QC | Migration target: VideoMason-TS (legacy use remains temporarily) |
| GSAP 3.14.2 | Scene and character timeline animation | In use |
| GitHub Actions | Automated visual render workflows | In use |
| Line Art Animation (JDhruv14/line-art-animation) | Reusable 2D motion foundation and first style adapter | Core + SVG adapter + 8-second MP4 proof/QC verified; automatic rigging and other style adapters pending |
| Hyper-TS Native Final Edit Engine | Final MP4 finishing: color treatment, fades, audio gain/limiting, H.264/AAC mastering and technical QC | Implemented on `feat/native-final-edit-engine`; CI verification pending |

The Line Art repository is selected as the motion foundation, not as a runtime package dependency. Hyper-TS vendors only the reusable `lib/gait.ts`, `lib/motion.ts` and `lib/ink.ts` modules. These three files and the MIT license were byte-for-byte compared with upstream commit `f9be468823ce9efa763be038dca1a90077d2404e` (2026-11-28); the Claude-specific skill instructions are not used at runtime. The full upstream examples/style-guide audit remains open.

### Candidate tools (not integrated)

| Candidate | Potential Hyper-TS use | Status |
|---|---|---|
| OpenAI Whisper | Speech-to-text transcription, subtitle draft generation and word/segment timestamps for aligning captions to supplied audio. It is not a TTS engine and will not generate narration. | Candidate only; no dependency or workflow integration |
| Librosa | Music beat/onset detection and audio segmentation to help time edits and effects. | Candidate only; no dependency or workflow integration |

Lemo Opuscar, Blender MCP, Shotcraft, Manim, PixelFX and R3F Rapier are not selected for the current runtime stack. Do not describe any candidate as an active dependency unless a later decision and integration are recorded here.

### Target workflow — ChatGPT-first orchestration

```
Creator posts the story in a ChatGPT conversation
                         |
                         v
Creator asks: "Generate the video through Hyper-TS"
                         |
                         v
ChatGPT checks story + existing project/asset information
                         |
                         v
Ask mandatory polls only for information still missing
                         |
                         v
Validate every required answer; block while anything is missing
                         |
                         v
Trigger the Hyper-TS repository pipeline
                         |
                         v
Story breakdown + visual planning + asset preparation
                         |
                         v
Image generation (planned module) + motion / camera
                         |
                         v
HyperFrames composition + native final-edit engine
                         |
                         v
FFprobe / strict QC + final MP4
                         |
                         v
Return the finished MP4 to the ChatGPT conversation
```

The conversation is the creator-facing interface and orchestration layer. The creator supplies the story and answers any required polls; the repository pipeline performs production and returns the final MP4. No separate dashboard is part of this target architecture. The image-generation module is planned for a later stage and is not yet an integrated Hyper-TS capability.

## Shared image-processing module — approved checkpoint

HyperAutomation-TS will host the shared image-processing integration used by both PhotoMason-TS and VideoMason-TS. The purpose is to maintain reusable image-processing capabilities once, rather than implementing or maintaining duplicate copies in each engine.

### Approved architecture

- Integrate the upstream [rembg](https://github.com/danielgatis/rembg) project as an external dependency; do not rewrite or duplicate its background-removal algorithm.
- Build and maintain a thin, engine-independent adapter in HyperAutomation-TS. The adapter owns the stable interface, input/output handling, configuration, error reporting and validation—not the underlying segmentation model implementation.
- Keep model selection behind the adapter so additional compatible backends, including BiRefNet where appropriate, can be evaluated and added without changing consumer-facing contracts.
- PhotoMason-TS and VideoMason-TS consume the shared module through a versioned, documented integration boundary. They must not maintain separate copies of the rembg integration.
- Keep engine-specific workflows in their respective repositories: PhotoMason uses the capability for image editing and asset preparation; VideoMason uses it for foreground/character cutout and compositing preparation.

### Implementation checkpoints

- [ ] Inspect and pin a compatible rembg release; review upstream maintenance, Python/runtime requirements and dependency compatibility.
- [ ] Verify the rembg source-code license and separately verify the licenses and usage terms for every selected model weight and dependent asset.
- [ ] Implement the shared background-removal adapter and a stable input/output contract.
- [ ] Add configuration for model selection, alpha-mask/output handling, batch processing and resource limits where supported.
- [ ] Add deterministic tests for input validation, successful transparent-output generation, error handling and regression behavior.
- [ ] Document installation, supported environments, version pinning, model acquisition and upgrade procedure.
- [ ] Define and implement the cross-repository distribution mechanism so PhotoMason-TS and VideoMason-TS can consume immutable, versioned releases.
- [ ] Integrate the shared release into PhotoMason-TS and verify its image-generation/editing use cases.
- [ ] Integrate the same shared release into VideoMason-TS and verify its character-cutout/compositing preparation use cases.
- [ ] Confirm both consumers use the same shared implementation/version and contain no duplicated rembg integration code.

### Scope and limitations

rembg provides background removal/foreground extraction; it does not automatically separate a character into semantic body parts such as upper arms, forearms, hands, legs and torso, nor does it generate an animation rig. VideoMason's semantic body-part segmentation, occlusion reconstruction and rig-generation requirements remain separate capabilities and must not be marked complete by integrating rembg.

**Status:** Architecture decision approved; implementation and both consumer integrations are pending. This checkpoint records the plan only and is not a claim that rembg has already been integrated, packaged or made available to either engine.

## Mandatory ChatGPT creator polls

Before a video-generation request can trigger the repository pipeline, ChatGPT must inspect the story and available project information, then ask for any required values that are still missing. These are the five required fields and their allowed choices:

1. **Art style** — Ghibli, Anime, Noir, Comic or Vintage.
2. **Aspect ratio** — 9:16 or 16:9.
3. **Platform / niche** — Reels, Shorts or YouTube. This determines platform-specific text-safe zones.
4. **Download quality** — 240p, 480p, 720p or 1080p. This controls output dimensions and is independent of aspect ratio.
5. **Video type** — image-based or motion-based.

**Hard trigger gate:**
- Ask only for information that is genuinely missing; do not ask the creator to repeat details already present in the story or established project context.
- Every required field must have a valid answer before the pipeline can be triggered.
- An unanswered field, invalid choice or implicit/default value blocks the trigger. Never silently select an option.
- Once all required values are resolved, ChatGPT can submit the completed production request to the repository pipeline.
- The selected platform applies its corresponding text-safe layout insets.

Aspect ratio and download quality are separate settings. Each quality tier is scaled for either aspect ratio and rounded to encoder-safe even dimensions. Current conservative text-layout insets are: Reels (top 14%, bottom 24%, left 8%, right 18%), Shorts (12%, 22%, 8%, 16%) and YouTube (8%, 10%, 7%, 7%). These are protective composition margins, not a guarantee against every device/UI variation.

**Implementation status:** the repository already has the five-field intake schema/validator and render-workflow inputs. ChatGPT conversation polling, missing-field detection, the hard trigger gate and returning the resulting MP4 into the conversation are the target orchestration integration and are not yet implemented by this README update. The current safe-zone pass keeps title/copy overlays inside the configured insets; automatic reframing of every story subject and camera focal point remains pending.

## Render configuration
- [x] Video length selector: 30 sec / 60 sec / 90 sec.
- [x] Aspect ratio selector: 9:16 / 16:9.
- [x] Repository intake schema and validator support 240p / 480p / 720p / 1080p; development/smoke workflow inputs remain available.
- [x] Build applies dimensions derived from the selected aspect ratio and quality, with even dimensions for H.264 encoding.
- [x] Validate the five creator intake fields and write an auditable intake report.
- [ ] Connect ChatGPT conversation polls to the intake validator and repository workflow trigger; block trigger until all required fields are answered.
- [x] Apply conservative platform-specific safe insets to the title/copy overlay.
- [ ] Reframe important story subjects and camera focal points inside each platform safe zone.
- [ ] Connect the selected art style to a validated style adapter.
- [ ] Connect image-based / motion-based selection to distinct production paths.

## Camera direction status
- [x] Add a dedicated scene-aware camera pass after project build and before HyperFrames render.
- [x] Apply camera transforms to a shared scene world containing the background and character layers, keeping title/caption overlays stable.
- [x] Support slow/fast zoom-in and zoom-out, push-in/pull-out, horizontal and vertical pans, and static holds.
- [x] Support normalized subject focal points (`focusX`/`focusY`) so zoom anchors to the important subject instead of always zooming around frame center.
- [x] Make zoom intensity and movement duration independently configurable, with focal point and strength included in the camera audit report.
- [x] Fast camera moves complete in a short configurable move duration, then hold the resulting frame for the remainder of the scene.
- [x] Emit an auditable per-scene camera-direction report as a render artifact.
- [x] Add unit tests for camera inference, explicit overrides, fast timing and invalid settings.
- [x] Add an integration-level unit test proving the camera pass replaces the shared world transform while leaving title overlays untouched.
- [x] Infer a camera move from scene title, subtitle and visual description when no explicit camera move is authored.
- [x] Allow explicit per-scene camera overrides, with bounded intensity and pan offsets.
- [x] Validate camera direction in the 90-second Honest Woodcutter story render; sampled frames confirm scene framing and camera motion. Detailed crop/transition review remains pending.
- [x] Tune the Honest Woodcutter opening shots: arrival zooms toward the centered woodcutter; chopping zoom anchors left toward the woodcutter, with stronger 1.16×/1.20× zooms over 3.2s/3.0s.
- [x] Review and author subject focal points for all 16 Honest Woodcutter scenes against rendered midpoint frames and story beats; multi-subject scenes use a balanced shared focal point.
- [ ] Add camera tilt/rotation after crop-safe behavior is tested.

## End-to-end verification checklist
- [x] Verify camera pass in the rendered MP4 using its per-scene camera report and sampled frames; full transition/crop review remains pending.
- [ ] Verify character layer frame switching, placement and motion in rendered MP4.
- [ ] Supply aligned neutral/panic/regret (and other needed) transparent expression overlays for each character and inspect transitions in a full MP4.

## Project rules
- Keep provider credentials and other secrets out of source code.
- Preserve supplied story text and visual references as authored.
- Do not claim render verification until a real MP4 has been rendered, checked with FFprobe and visually reviewed.
- A flat still image does not create natural articulated character movement by itself.

## Line-art action authoring

The first Line Art adapter accepts a character-level `actions` array in the scene manifest. Actions are scene-local and timed in seconds. Each action can optionally set `blendIn` and `blendOut` (seconds); defaults are capped at 0.18s and 0.22s respectively, and the remaining interval holds the target pose. Stop, sit, rise, jump and fall also fade the gait solver's movement drive to zero during the pose and restore it on exit; wave/point/explain/bow keep the selected gait active. The current presets are `idle`, `wave`, `point`, `explain`, `bow`, `turn`, `stop`, `sit`, `rise`, `jump` and `fall`; the renderer applies head, torso, arm and leg articulation on top of the gait layer. The `gait` field separately selects the reusable walk, shuffle or run cycle.

```json
{
  "id": "woodcutter",
  "engine": "line-art",
  "gait": "walk",
  "fps": 12,
  "startAt": 0,
  "duration": 2,
  "actions": [
    { "type": "wave", "start": 2.2, "duration": 1.2, "repeat": 3 },
    { "type": "explain", "start": 3.7, "duration": 1.0 },
    { "type": "bow", "start": 5.0, "duration": 0.9 },
    { "type": "turn", "start": 6.1, "duration": 0.7 }
  ]
}
```

A minimal eight-second proof scene is available at `examples/line-art-motion-proof.json` and can be selected in the render workflow. It is a renderer smoke-test scene, not a visual-quality approval: its output still needs to be rendered and inspected.

## Line Art Animation Engine — approved integration plan

**Decision: Line Art Animation is approved as a reusable motion-engine foundation for Hyper-TS.** The upstream project is [JDhruv14/line-art-animation](https://github.com/JDhruv14/line-art-animation), an MIT-licensed TypeScript/SVG animation library. Hyper-TS will adapt and integrate its reusable motion logic rather than require Claude or depend on the upstream Claude skill at runtime.

The goal is to separate **how a character moves** from **how that character looks**. Walking, running, gestures, turns, secondary motion and environment motion should be reusable across supported visual styles. Ghibli, anime, wool/felt, watercolor, comic and line-art appearances will use style-specific character artwork/rendering with a compatible rig or motion adapter.

> **Important technical boundary:** a line-art SVG rig cannot be applied directly to every arbitrary flattened illustration. Each character must have a compatible articulated representation, or an automated segmentation/rigging and style-preserving asset-generation stage must prepare one. The integration must not silently claim that a still image has become fully articulated animation. Reuse the motion model where compatible; build and validate the style adapter where it is not.

### Integration principles

- Delegate final composition, FFmpeg processing and MP4 output to VideoMason-TS; HyperAutomation-TS only orchestrates the handoff.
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
- [x] Pin and record upstream source commit `f9be468823ce9efa763be038dca1a90077d2404e`; vendored gait, motion and ink modules plus MIT license match exactly.
- [x] Review the upstream library modules, examples, package requirements and MIT license; full example/style guide audit remains pending.
- [x] Identify reusable motion primitives: gait, two-bone leg solving, arm swing, spring/pendulum motion and easing.
- [x] Separate reusable engine code from Claude-specific skill instructions; no Claude-specific skill or prompt is required at runtime.
- [x] Define a Hyper-TS-owned, style-neutral motion contract for action timing, gait selection, character lifetime, pose blend semantics and normalized parented rig/joint anchors; cross-style adapters remain pending.
- [x] Confirm the dependency-free upstream motion modules can be loaded by Node 22.19+ using native TypeScript stripping; full render compatibility remains pending.

#### Phase 2 — Universal 2D motion core
- [x] Vendor the upstream gait solver and integrate a Hyper-TS SVG character adapter that samples deterministic walk/run poses.
- [x] Add a validated action contract for idle, wave, point, explain, bow, turn, stop, sit, rise, jump and fall poses, with timed GSAP articulation for head, torso, arms and legs.
- [x] Add shared smooth blend-in/hold/blend-out semantics and feed the pose envelope into the gait solver for stop/sit/rise/jump/fall; current poses remain timed articulations, not a complete physical rig.
- [x] Add pivoted SVG groups so head, torso, arms and legs can rotate independently while gait updates the inner path geometry. Full shoulder/elbow/wrist and hip/knee/ankle joint chains remain pending.
- [ ] Add secondary motion for hair, clothing, scarves, bags and loose props.
- [x] Apply shared facing direction, speed and stride-length controls in the Line Art adapter.
- [x] Apply shared easing choices to Line Art gesture blend-in/blend-out and turn transitions; cross-adapter easing consistency remains pending.
- [ ] Ensure characters can enter, exit, stop, change direction and transition between actions without visible snapping.
- [x] Add deterministic unit tests for gait output, character markup, timeline boundaries, timed gesture validation and the shared style-neutral motion contract; full workflow CI passed.

#### Phase 3 — Automatic character preparation and rigging
- [x] Define a style-neutral articulated rig contract for normalized joint anchors, parent hierarchy, joint limits and artwork-layer attachments; automatic asset extraction and neutral-pose estimation remain pending.
- [x] Extend the shared motion contract with facing direction, gait speed, stride length and easing fields; applying those controls inside each style adapter remains pending.
- [ ] Build an automated preparation path for supplied character images: character detection, segmentation, layer separation and rig/anchor estimation.
- [ ] Handle occluded or missing body regions by generating or reconstructing the required artwork where possible.
- [ ] Preserve the original character's design, clothing, colors and proportions across generated poses.
- [ ] Add a validation/fallback path when an image cannot be rigged reliably; do not output broken limbs or pretend the rig is valid.
- [ ] Make manual corrections an exception/recovery path, not a mandatory step for every story.

#### Phase 4 — Art-style adapters
- [x] Add the first minimal SVG line-art character adapter using the upstream gait solver; visual refinement and richer character drawing remain pending.
- [ ] Build a Ghibli-inspired painted-character adapter.
- [ ] Build an anime/cel-shaded adapter.
- [ ] Build a wool/felt/soft-material adapter with appropriate material deformation and secondary motion.
- [ ] Build a watercolor adapter that preserves brushwork and painted texture during movement.
- [ ] Ensure the same motion specification can drive each compatible style rig.
- [ ] Test style consistency across neutral, walking, running, speaking and emotional poses.
- [ ] Keep style selection per story/project; do not impose a global style.

#### Phase 5 — Story-aware animation direction
- [ ] Infer appropriate movement, gestures, gaze, posture and reactions from scene descriptions and character emotions.
- [ ] Coordinate two or more characters for approach, facing, contact, handoff and other interactions.

- [ ] Coordinate character movement with scene-aware camera direction.

#### Phase 6 — Hyper-TS rendering integration
- [x] Add an opt-in engine=line-art character path to scene composition.
- [x] Convert sampled gait poses into deterministic SVG path timeline updates inside HyperFrames scene compositions, interpolating between samples with linear GSAP attribute tweens rather than frame-stepped path swaps.
- [ ] Support mixed scenes containing generated animated characters, existing illustrations, backgrounds and props.
- [ ] Add frame caching and reuse so unchanged assets/motions are not needlessly regenerated.
- [x] Emit `render-project/line-art-motion-report.json` with scene, character, adapter, gait, facing, speed, stride, timing and action metadata; include it in proof/render artifacts.

#### Phase 7 — Proof of concept and quality gates
- [x] Add a short eight-second line-art motion proof manifest with walk, wave, explain, bow and turn cues.
- [x] Render the dedicated eight-second Line Art proof MP4; FFprobe confirms 1920×1080 H.264, 30 FPS and 8.0 seconds, and strict QC passed. Sampled frames visibly show walk, wave/explain, bow and turn. The proof character remains a minimal SVG test figure, not a finished story character.
- [x] Add a scene-manifest action format for wave, point, explain, bow and turn gestures.
- [ ] Reuse the same motion specification with at least one non-line-art style adapter.
- [ ] Verify character identity and proportions remain stable across poses.
- [ ] Verify feet do not visibly slide, limbs do not detach, pivots do not drift and transitions do not snap.
- [ ] Verify camera movement and character movement compose correctly.
- [x] Render and inspect an actual 90-second Honest Woodcutter MP4 for the existing illustration/camera pipeline. The dedicated Line Art proof MP4 remains pending.
- [x] Run the full automated test workflow and FFprobe/QC on the 90-second story output; the dedicated Line Art proof still needs its own render/QC.
- [ ] Record visual defects and fix them before marking the engine production-ready.

### Completion criteria

The integration is **not complete** merely because upstream files are copied or a sample SVG animates. It is complete only when:

1. Hyper-TS can select the engine through its normal story workflow.
2. A character can be prepared from story assets without requiring the creator to manually supply every animation pose.
3. The same reusable motion definitions work with at least two distinct visual-style adapters.
4. Character motion and camera direction remain synchronized.
5. A real MP4 passes automated checks and visual review.
6. Existing Hyper-TS rendering paths continue to work without regression.

### Honest Woodcutter — verified image sequence

The 16 existing files remain untouched and in their original order:

1. `img_01.png` — woodcutter arrives carrying his axe.
2. `img_02.png` — chops wood.
3. `img_03.png` — axe slips from his hands.
4. `img_04.png` — axe splashes into the pond.
5. `img_05.png` — woodcutter panics.
6. `img_06.png` — sits sadly beside the pond.
7. `img_07.png` — golden glow appears in the water.
8. `img_08.png` — fairy emerges from the pond.
9. `img_09.png` — woodcutter points toward the pond to explain.
10. `img_10.png` — fairy offers the golden axe.
11. `img_11.png` — woodcutter refuses it.
12. `img_12.png` — fairy presents another axe.
13. `img_13.png` — woodcutter gives his honest response.
14. `img_14.png` — fairy displays the axes together.
15. `img_15.png` — fairy hands the axes to the woodcutter.
16. `img_16.png` — woodcutter leaves carrying the axes.

The scene titles, subtitles and descriptions in `examples/honest-woodcutter.json` were aligned to this visual audit. The filenames and scene order were not changed.

### Progress checklist

- [x] Upstream repository identified: `JDhruv14/line-art-animation`.
- [x] Initial source inspection completed; gait, motion and animated-scene examples identified.
- [x] Vendor upstream gait.ts, motion.ts and ink.ts with the MIT license notice.
- [x] Add the first opt-in Line Art SVG renderer and connect it to Hyper-TS scene composition.
- [x] Add reusable timed gesture actions to the line-art renderer; visual quality remains unverified.
- [x] Add a Line Art unit-test suite and include it in the render workflow test gate.
- [x] Integration direction approved: reusable motion core with style-specific adapters.
- [x] Plan and acceptance criteria recorded in this README.
- [x] User approved Line Art Animation as the final motion-engine foundation for Hyper-TS.
- [x] Visually inspect all 16 Honest Woodcutter images and align the manifest captions/descriptions without reordering assets.
- [x] Render the corrected 90-second Honest Woodcutter sequence; run #110 passed the regression tests and strict MP4 QC, and sampled frames were visually checked.
- [x] Add a regression test locking the canonical image order and critical fairy/pond chronology.
- [x] Add a dedicated Line Art proof workflow for repeatable build, render and strict QC.
- [x] Fix the GSAP root-transform conflict found by the first HyperFrames proof lint; the revised Line Art tests pass.
- [x] Render an 8-second Line Art proof MP4 and pass FFprobe/strict QC.
- [x] Correct the demo title/character overlap and visually approve the proof's composition.
- [ ] Upstream commit pinned and full dependency/license audit completed.
- [x] First style-neutral motion contract implemented; richer rig/joint schema and cross-style adapter contract remain pending.
- [ ] Universal motion core integrated beyond the first gait adapter.
- [ ] Automatic character preparation/rigging implemented.
- [x] First line-art adapter integrated.
- [ ] Non-line-art style adapter validated.
- [ ] Story-aware motion direction integrated.
- [x] Opt-in Line Art path integrated into the Hyper-TS build/render pipeline; mixed generated characters plus authored illustration/prop scenes remain to be validated.
- [x] Real 8-second MP4 proof rendered, FFprobe-checked and visually sampled; procedural limb movement is verified and the character is clear of title overlays.
- [ ] Regression tests and production acceptance completed.

**Current status:** The first Line Art adapter milestone is complete (100% for the adapter foundation). Upstream source commit `f9be468823ce9efa763be038dca1a90077d2404e` is pinned; vendored gait, motion and ink modules plus MIT license were verified byte-for-byte against that commit. Hyper-TS now has a style-neutral motion/action contract, normalized articulated-rig schema, an SVG Line Art adapter integrated into HyperFrames, and an auditable `line-art-motion-report.json`. The dedicated proof workflow passed on run #10: tests, build, camera pass, MP4 render and strict QC all succeeded. The final proof is 8 seconds, 1920×1080, 30fps H.264, silent, and has been visually sampled; walk, wave/explain, bow and turn motion are visible, with the character repositioned clear of the title. The Line Art adapter milestone is verified, but the universal animation system is not complete: automatic character segmentation/rigging, story-specific articulated character preparation, richer artwork-driven joint chains, secondary motion and a second visual-style adapter remain open.

**Honest Woodcutter sequence correction:** Workflow run #110 passed the order regression test, build, HyperFrames render and strict QC. It produced a 90-second, 1920×1080, 30fps H.264 silent MP4 (152,214,892 bytes). Sampled frames from the opening, fairy encounter, axe offers and ending confirm that the captions/descriptions now follow the existing `img_01.png`–`img_16.png` order. This remains the illustration-and-camera render path; it does not yet animate the watercolor woodcutter as an articulated character.

**Earlier pipeline verification:** PR #1 is merged into `main`. The full workflow passed on commit `b53cf76d48b5def3902a58ba7002025bdec87d2e5d3fef0f012e89b7023f354c`, including Line Art tests, shared motion-contract tests, project build, HyperFrames render, strict QC and artifact upload. The workflow produced a 90-second, 1920×1080 H.264 visual-only Honest Woodcutter MP4 using the existing 16 illustration assets and scene-aware camera moves; sampled frames were visually inspected. This validates the existing story-image/camera pipeline, not a story-specific articulated woodcutter. The shared motion contract includes a validated rig schema for joint hierarchy, normalized anchors, angle limits and artwork-layer attachments, plus facing, speed, stride-length and easing fields. The Line Art adapter applies facing direction, gait speed, stride length and shared easing choices to gesture transitions. It still uses a generic SVG figure; automatic preparation of the watercolor story characters remains pending.


## Image-aware camera direction

- Each image-backed story needs an image-by-image visual direction plan: move, focal point, strength, duration and optional atmospheric flicker. Close-ups can be held static; wide shots can receive a measured push or pan.
- The first two Honest Woodcutter shots are locked to creator-approved camera directions; the remaining 14 shots have individual directions based on their actual compositions.
- The camera-plan validator blocks image-backed scenes that have no valid direction instead of silently applying a generic move. Applied moves, focal points, rationale and flicker strength are recorded in `artifacts/camera-direction-report.json`.
- The existing Line Art renderer is a separate vector-character engine. It is not forced onto fully painted raster illustrations because doing so would introduce a mismatched character style. Image-based motion uses the shared GSAP camera and atmospheric animation layer instead.


## Native final-edit and mastering engine

Hyper-TS includes an original Node.js/FFmpeg finishing pass; it does not require DaVinci Resolve, a Resolve Studio licence, or a live MCP connection. After the HyperFrames render and caption pass, the final-edit engine creates `artifacts/hyper-ts-final.mp4` and a machine-readable `artifacts/final-edit-report.json`.

The version-1 profile supports:
- restrained global color treatment through brightness, contrast, saturation and gamma;
- opening and closing video fades;
- audio gain, audio fades and peak limiting when an audio stream exists;
- H.264 delivery settings, AAC audio bitrate, yuv420p compatibility and fast-start MP4 output;
- strict post-render checks for stream presence, preserved audio presence, dimensions, duration and output encoding.

The default profile is deliberately neutral. Customize `examples/final-edit-profile.json`, or set `FINISHING_PROFILE` to another profile path. Run `npm run test:final-edit` for the unit tests and `npm run finish` after a HyperFrames render. The engine operates on the already-rendered, captioned master; it does not claim to replace character animation, create missing footage, or provide Resolve's live grading/Fusion workspace.


---

# Conversation-first production and storage contract

## Product goal

HyperAutomation-TS is intended to operate as a conversation-first creative production system. The user supplies the **story and polls/production choices** in ChatGPT. ChatGPT acts as the orchestrator; the production pipeline performs the work from asset preparation through final MP4 delivery. The user should not have to manually populate or curate the ResourceMason-TS repository.

## Approved end-to-end flow

1. The user submits a story and the required polls/choices in chat.
2. Before starting production, the orchestrator asks the storage pipeline for a capacity/admission check.
3. Production starts only if the available capacity can accommodate the estimated assets, previews, metadata and final MP4.
4. The pipeline generates the required assets and stores them directly in the user's ResourceMason-TS repository through the storage-engine boundary.
5. The pipeline renders and validates the final MP4, then stores it alongside the story's assets and registry records.
6. ChatGPT presents the final MP4 for review.
7. If the user rejects the MP4, ChatGPT requests a new render using the already-stored assets and their stable Asset IDs. It must not regenerate or duplicate unchanged assets. Only assets explicitly found to need replacement should be regenerated.

## Storage and pipeline admission are one gate

The per-user ResourceMason-TS storage capacity is **800 MB (800,000,000 bytes)**.

| Usage | Required behaviour |
|---|---|
| Below 700 MB | Normal admission, subject to estimated-output capacity check |
| At/above 700 MB | First storage warning |
| At/above 750 MB | Second storage warning |
| At 800 MB / quota exhausted | Block new asset storage and lock new production-pipeline runs |

Warnings are thresholds, not extra capacity. A run must not start merely because usage is below 800 MB: the admission check must verify that the remaining capacity can hold the estimated complete output. Reserve capacity before generation so concurrent runs cannot overbook storage. If the estimate cannot be established safely, fail closed and do not start production.

At the hard limit, the pipeline itself is locked—not merely its final upload step. A story/poll submission must be rejected or held before expensive generation, rendering, or provider work begins. Existing stored assets remain available for authorized retrieval and regeneration only when the storage admission policy permits the required output; cleanup is the route to restoring production capacity.

## Rejected-video reuse

A rejected final MP4 does not imply rejected source assets. The orchestrator should identify the existing story's assets through the registry, retrieve them through the pipeline, and rerun only the necessary render/finishing stages. Asset identity, version and provenance must remain stable. Never create a second copy of an unchanged asset just to produce another MP4.

## Cleanup choices

When capacity needs to be recovered, there are exactly two supported cleanup paths:

1. **Export then delete:** create an archive ZIP for the selected assets and associated required metadata, verify the ZIP's integrity and completeness, and only then permanently delete the exported source assets.
2. **Permanent deletion:** permanently delete the selected assets through the authorized lifecycle workflow without creating an archive.

There is no Trash, recycle-bin, soft-delete or restore stage in the approved target lifecycle. A failed or unverifiable ZIP export must leave the source assets untouched. Permanent deletion must preserve the required registry tombstone, audit evidence and non-reusable Asset ID history.

## Security and control boundary

ChatGPT is the workflow orchestrator, not a direct storage administrator. It may request asset lookup, retrieval, export, or deletion through approved pipeline operations. It must not receive unrestricted repository credentials or direct repository deletion access. The pipeline validates actor, project, target Asset IDs, operation intent, dependencies, capacity and creator authorization, then performs the provider operation and records the result in the audit trail.

## Component ownership

- **HyperAutomation-TS:** conversation intake, polls, production orchestration, creative decisions, render/review loop and user-facing status.
- **StorageMason-TS:** reusable storage engine, project registration, quota/admission/reservations, trusted-host authorization, asset lifecycle execution, ZIP export verification, permanent deletion and audit.
- **ResourceMason-TS:** project-specific source assets, previews, final MP4s, authoritative registry, project state and audit/operation evidence.

## Implementation status

This section records the approved product and integration contract. It is not a claim that the complete conversation orchestrator, automatic ResourceMason-TS provisioning, production capacity lock, ZIP export workflow, or permanent-delete-only lifecycle is already deployed. Existing modules and tests must be reconciled with this contract before production is enabled.


### Raster character rig renderer

The style-neutral motion contract can describe a 2D joint hierarchy. The raster rig renderer turns that rig into nested, joint-pivoted DOM layers and compiles validated joint-angle keyframes into GSAP timeline statements. Every artwork layer must be a separate, transparent, full-canvas image under `assets/`; retaining the same canvas dimensions keeps all pivots aligned.

The renderer is integrated into scene composition through the optional `engine: "raster-rig"` character type; each character supplies a `rig` plus optional `rigTracks` joint-angle keyframes. Its joint/layer counts are written to `render-project/raster-rig-motion-report.json` and retained with the render artifact.

This is a renderer for **already segmented artwork**, not an automatic image-segmentation model. A single flattened character image is rejected as insufficient input rather than being advertised as rigged. Automatic cutout/segmentation remains a separate future capability.

Run `npm run test:raster-rig` to validate hierarchy, asset paths, joint animation timing and easing.


## Shared scene physics and lighting coordination

**Ownership:** HyperAutomation-TS owns the Director, story/scene orchestration, shared scene-state contract, and cross-engine timeline coordination. Physics and lighting calculations may be implemented as reusable engine modules, while VideoMason-TS supplies animation-engine-specific rig, geometry, material, and render adapters. The Director must coordinate these systems through explicit scene events and timed tracks; VideoMason must not create a competing Director.

### Director-to-engine scene contract

The Director should produce a deterministic, time-addressable scene description containing:
- stable IDs for characters, props, environment objects, surfaces, and light sources;
- transforms, approximate depth/order, dimensions or collision proxies, and parent/attachment relationships;
- action beats and interaction events (push, pull, grab, release, drop, throw, impact, enter/exit);
- material and lighting metadata where available;
- timeline timestamps, durations, and continuity constraints.

Physics and lighting return time-sampled state/tracks and diagnostics. The Director remains authoritative for story intent, event ordering, scene timing, camera intent, and cross-shot continuity. Engine adapters remain authoritative for their domain calculations. Neither subsystem may silently rewrite authored dialogue, story order, or approved character identity.

### Shared physics service — planned

- Rigid-body motion: gravity, mass, velocity, acceleration, momentum, impulse, damping, friction, restitution.
- Collision: broad/narrow phase detection, contact manifolds, collision response, penetration correction, triggers, and collision events.
- Constraints: joints, springs, ropes, distance constraints, attachments, and prop/hand contact anchors.
- Character/environment interaction: push, pull, lift, release, fall, landing, balance response, and foot/surface contact.
- Secondary motion: cloth, hair, rope, chain, and spring-driven follow-through where appropriate.
- Fluid/effects bridge: ripple, splash, droplets, waves, dust, debris, and impact cues. Fluid visuals may use specialized solvers or procedural effects rather than forcing all effects into rigid-body simulation.
- Deterministic fixed-step simulation, seeded effects, event logging, and replayable state snapshots.

### Shared lighting service — planned

- Light-source registry: directional, point, spot/cone, area approximation, emissive, sunlight/moonlight, fire, and vehicle headlights.
- Source transforms: position, orientation, colour, intensity, range, cone angle, softness, attenuation, and animated timeline tracks.
- Scene-aware illumination: receiver surfaces, depth/order, occluders, visibility, light falloff, and per-object response.
- Shadowing: cast shadows, hard/soft shadow approximation, moving shadow updates, and contact-shadow treatment.
- Material response: diffuse, specular/highlight approximation, normal-map support, emissive surfaces, and optional glass/water reflection treatment.
- Environment: ambient fill, time-of-day presets, colour temperature, exposure, and restrained indirect-light approximation.
- Cinematic effects: glow/bloom, light beams, and controlled atmospheric scattering as optional compositing passes.

### Required coordination example — moving vehicle headlights

For a vehicle travelling left-to-right past a character on an evening sidewalk:
1. The Director authors the vehicle path, speed, character placement/orientation, scene time, and headlight activation.
2. Physics supplies vehicle/object transforms and relevant occlusion/collision state.
3. Lighting attaches two headlight sources to the vehicle transform and updates their world-space position and direction every sample.
4. The lighting solver evaluates beam spread, distance attenuation, character/material response, and occlusion by scene geometry.
5. Shadow tracks update as the vehicle moves; illumination on the character rises, sweeps across the visible surfaces, then falls away after the vehicle passes.
6. The compositor applies the resulting light and shadow passes consistently to character, props, and environment layers.
7. The Director checks event timing and shot continuity; render QC checks temporal flicker, light popping, incorrect direction, shadow discontinuity, and frame-to-frame instability.

### Research candidates — not approved dependencies

| Area | Candidate | Intended study |
|---|---|---|
| 2D rigid-body physics | [erincatto/box2d](https://github.com/erincatto/box2d) | Mature collision, rigid bodies, joints, contacts, friction, restitution, and deterministic stepping. |
| JavaScript 2D physics | [liabru/matter-js](https://github.com/liabru/matter-js) | JS bodies, constraints, collision detection, and integration patterns. |
| JavaScript Box2D-style physics | [piqnt/planck.js](https://github.com/piqnt/planck.js) | JS API and 2D contact/constraint workflow. |
| Physics alternative | [dimforge/rapier](https://github.com/dimforge/rapier) | Evaluate WASM/Rust-backed 2D/3D capability and runtime trade-offs. |
| Physics alternative | [slembcke/Chipmunk2D](https://github.com/slembcke/Chipmunk2D) | Collision and constraint solver reference. |
| Verlet/soft motion | [subprotocol/verlet-js](https://github.com/subprotocol/verlet-js) | Constraint-based soft-body, rope, and secondary-motion patterns. |
| Fluid simulation | [Scrawk/GPU-GEMS-2D-Fluid-Simulation](https://github.com/Scrawk/GPU-GEMS-2D-Fluid-Simulation) | 2D fluid velocity and pressure simulation techniques. |
| Fluid simulation | [candycat1992/2DFluidSim](https://github.com/candycat1992/2DFluidSim) | Fluid solver and visualization techniques. |
| 2D lighting | [dobrado76/pixi-lights-and-shadows](https://github.com/dobrado76/pixi-lights-and-shadows) | Dynamic light and shadow implementation patterns. |
| 2D global illumination | [samuelbigos/godot_2d_global_illumination](https://github.com/samuelbigos/godot_2d_global_illumination) | Indirect-light and global illumination approximation. |
| SDF lighting | [greycheeked/SDF-2D-Lighting](https://github.com/greycheeked/SDF-2D-Lighting) | Distance-field light visibility and shadow techniques. |
| Raycast lighting | [DevBoii/sfml-2d-raycasting-lighting](https://github.com/DevBoii/sfml-2d-raycasting-lighting) | Ray-based occlusion and shadow construction. |
| 2D lighting | [Oman395/godot-better-lighting-2d](https://github.com/Oman395/godot-better-lighting-2d) | 2D lighting and shadow rendering patterns. |

### Architecture and acceptance rules

- HyperAutomation-TS owns the shared Director-facing contracts and orchestration. It must not duplicate VideoMason's character rig or renderer.
- VideoMason-TS owns animation-specific adapters, character/prop geometry, material bindings, and visual compositing.
- Prefer a small, replaceable physics backend behind a stable adapter; do not couple the Director to Box2D, Matter.js, or any single solver API.
- Prefer a renderer-neutral lighting scene description, with renderer-specific shader/pass adapters downstream.
- Keep 2D output as the first target while allowing optional 2.5D depth, occlusion geometry, and spatial calculations. A future 3D renderer must not be required for the first proof.
- Physics simulation must use stable time steps and reproducible seeds where possible. Authored animation overrides remain available when simulation is unstable or visually undesirable.
- Research candidates are not selected dependencies. Verify repository identity, source license, transitive dependencies, maintenance, platform/runtime compatibility, model/asset terms, and reproducible build before adoption.
- Do not mark either engine complete based on a README plan or isolated unit test alone.

### Delivery checkpoints

- [ ] Define the shared scene-state, transform, depth, material, and timeline event schemas.
- [ ] Define Director-to-physics and Director-to-lighting adapter interfaces.
- [ ] Prototype a 2D rigid-body scene with gravity, collision, bounce, push, pull, drop, and replayable events.
- [ ] Prototype ripple/splash effects triggered by physics events.
- [ ] Prototype moving point/spot/headlight sources with occlusion and moving shadows.
- [ ] Demonstrate the evening sidewalk / left-to-right car-headlight scene with temporally coherent character illumination.
- [ ] Add deterministic tests, visual regression renders, and QC diagnostics.
- [ ] Audit and pin the selected dependencies and document versioned consumption by VideoMason-TS.
- [ ] Verify the Director coordinates physics, lighting, character motion, camera, and compositing on one timeline.


## Shared sound-design orchestration — planned

**Ownership:** HyperAutomation-TS owns the Director-approved sound plan, cross-engine sound-event contract, scene/timeline coordination, routing policy, and approval state. SfxMason-TS owns SFX design and production. AudioMason-TS owns dialogue/voice production and final audio mixing. BgmMason-TS owns background-music production. VideoMason-TS supplies visual/action/physics event evidence and consumes synchronized timeline markers; it does not become an SFX generator.

### Shared Earshot research

[Leonxlnx/earshot](https://github.com/Leonxlnx/earshot) is a shared research candidate for procedural sound-effect and Foley generation. It is relevant to both VideoMason's action-driven animation events and SfxMason's sound-design workflows, so it is tracked here as a **shared HyperAutomation research capability**, not as a duplicated engine dependency.

The repository is a source of design ideas and evaluation material only. No direct runtime dependency, vendoring, license approval, or production integration is claimed. Audit its exact repository contents, license, maintenance, dependencies, and generated-audio quality before selecting any reusable code.

### Director-owned sound-event contract

A planned event record should support:

- event_id, scene_id, and optional shot_id, action_id, character_id, or prop_id;
- event_type and semantic description (for example footstep, impact, door, water, ambience, whoosh);
- start, optional duration, and timing tolerance in the shared scene time base;
- source/trigger evidence and the producing engine (SfxMason-TS, or an explicitly approved library asset);
- intensity, perspective, distance, surface/material, variation, and spatial hints where relevant;
- approval state, asset reference, license/attribution metadata, and QC status.

VideoMason may emit factual action/physics markers (such as a foot contacting a surface, an object impact, or a door interaction). Those markers are evidence, not automatic permission to add sound. The Director decides whether a sound is wanted and approves the event plan. SfxMason resolves the approved event into generated, procedural, or licensed audio.

### Shared service boundary

- **HyperAutomation-TS:** event schema, Director approval, routing, timeline authority, cross-engine validation, and final acceptance.
- **VideoMason-TS:** visual/action/physics event markers and exact scene-time evidence; no SFX model ownership.
- **SfxMason-TS:** sound interpretation, generation/sourcing, Foley, layering, spatial treatment, sound-specific QC, and SFX stems.
- **AudioMason-TS:** receives approved dialogue, SFX, and BGM stems; applies the final audio mix and export contract.
- **BgmMason-TS:** supplies approved music stems and music timing metadata.

### Implementation checklist

- [ ] Define and version the Director sound-event schema and event approval lifecycle.
- [ ] Define VideoMason-to-Director action/physics event markers.
- [ ] Audit Earshot as a shared research candidate; record license, dependency, maintenance, and quality findings.
- [ ] Define SfxMason generation, procedural-synthesis, and licensed-library adapter contracts.
- [ ] Define SFX stem, timing, asset-provenance, and QC handoff to AudioMason.
- [ ] Validate Story Audio and Visual Only policy at Director, generation, mixing, and final-QC boundaries.
- [ ] Add deterministic event/timeline tests and an end-to-end synchronized SFX proof.

**Status:** architecture and research plan only. Earshot is not an approved dependency, and the shared sound-design service is not claimed implemented.

---

## Quality evaluation and creator-feedback loop

**Ownership:** HyperAutomation-TS owns quality policy, evaluation orchestration, benchmark versioning, creator approval state, feedback records, and the improvement loop. Quality evaluation remains inside this repository for the current architecture; it is not a separate repository or independent service at this stage.

### Evaluation pipeline

1. **Capture evidence:** retain the output reference, source/asset IDs, stage, provider/model and version, configuration, and reproducible run metadata.
2. **Run deterministic checks:** validate schemas, dimensions, alpha/transparency, timing, stream integrity, audio/video synchronization, render completion, and other measurable technical constraints.
3. **Run perceptual assessment:** use an appropriate visual or audio evaluator for qualities that cannot be established by structural tests alone. Record the evaluator/model version, rubric, evidence, and confidence; do not present an automated opinion as creator approval.
4. **Record creator feedback:** the creator can approve, reject, or request a correction. Rejections should identify the affected stage/asset and describe the defect where possible.
5. **Route targeted corrections:** regenerate or revise only the affected assets or stages. Reuse unchanged approved assets and their stable IDs.
6. **Regression-check the result:** compare the corrected output against the same benchmark and ensure previously approved qualities have not regressed.

### Quality dimensions and benchmarks

| Stage | Evaluation dimensions |
|---|---|
| Image | Composition, subject clarity, anatomy, identity/design consistency, and shot relevance |
| Raster segmentation and rigging | Mask completeness, clean antialiased edges, transparent cutouts, correct layer order, joint/pivot placement, overlap/occlusion, and absence of visible gaps |
| Audio | Voice intelligibility, pronunciation, expression, loudness, clipping, timing, and synchronization |
| Motion | Natural timing and spacing, stable joints, smooth transitions, follow-through, and absence of jitter or popping |
| Video | Scene continuity, pacing, framing, temporal stability, audio/video sync, and technical export integrity |
| Story | Narrative clarity, scene-to-scene coherence, emotional intent, and fidelity to the creator-approved story |

Each applicable dimension should have a versioned rubric, measurable checks where possible, severity levels, and an explicit distinction between **automated pass**, **needs review**, and **creator-approved**. A single aggregate score must not hide a critical defect such as broken character identity, missing audio, or visibly broken joints.

### Feedback record

A feedback record should be traceable to a specific production run and output version and include:

- run, story, scene, asset, and pipeline-stage identifiers;
- source and output references, plus provider/model/version and relevant configuration;
- benchmark/rubric version, individual dimension scores, defect labels, severity, and supporting evidence;
- automated evaluator result and confidence, kept separate from creator feedback;
- creator decision, requested correction, resolution, and the result of the subsequent regression check.

Feedback is evaluation data, not permission to alter an immutable creator-supplied story or dialogue.

### Improvement and training boundary

The initial improvement loop should prioritize corrected rules, prompts, thresholds, adapter selection, and configuration calibration. Approved outputs and resolved defects may become a curated regression/benchmark dataset, subject to asset rights and provenance.

**Feedback collection does not automatically train or fine-tune a model.** Model training is a separate, evidence-based decision requiring sufficient representative data, a defined target failure, appropriate rights, a reproducible evaluation split, and measurable improvement over the existing baseline. Until then, use pretrained models and improve the orchestration, validation, and calibration around them.

### Implementation status and acceptance path

This section defines the approved target behavior; it does **not** claim that a complete perceptual evaluator, creator-feedback interface, benchmark dataset, or automatic learning system is already implemented.

- [ ] Define versioned quality-report and creator-feedback schemas.
- [ ] Connect existing technical validators and render/audio QC reports to a common run-level evaluation record.
- [ ] Establish stage-specific rubrics, severity levels, and pass/review/reject thresholds.
- [ ] Add explicit creator approve/reject/correction capture.
- [ ] Implement targeted rerender/rework routing with unchanged-asset reuse.
- [ ] Build a curated set of representative stories, styles, formats, and known failure cases.
- [ ] Add regression comparisons so fixes do not silently reduce previously accepted quality.
- [ ] Evaluate the system across 10–20 diverse stories before deciding whether any model replacement or fine-tuning is justified.
- [ ] Reassess extraction into a separate repository only if the quality engine becomes independently reusable and has a distinct release lifecycle.

**Current decision:** keep Quality Evaluation and the Feedback Loop within HyperAutomation-TS. Reconsider a dedicated repository only after practical implementation and multi-project reuse demonstrate a real boundary.
