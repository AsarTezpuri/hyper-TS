export function inferCamera(scene) {
  const text = [scene.title, scene.subtitle, scene.description, scene.visualDescription, scene.action, scene.mood]
    .filter(Boolean).join(" ").toLowerCase();
  if (/panic|shock|surprise|sudden|danger|impact|wakes|urgent|fear|realiz|discover/.test(text))
    return { move: "fast-zoom-in", intensity: 1.17, speed: "fast" };
  if (/run|running|chase|races ahead|moving|journey|walk|travel|progress|approach/.test(text))
    return { move: "pan-right", intensity: 1.12, speed: "slow" };
  if (/lesson|memory|reflect|goodbye|ending|peace|calm|steady|quiet|rest|sleep/.test(text))
    return { move: "slow-zoom-out", intensity: 1.07, speed: "slow" };
  if (/challenge|argument|confront|face|meeting|dialogue|conversation|decision/.test(text))
    return { move: "slow-zoom-in", intensity: 1.12, speed: "slow" };
  const legacy = scene.camera;
  if (legacy === "left" || legacy === "right")
    return { move: legacy === "left" ? "pan-left" : "pan-right", intensity: 1.12, speed: "slow" };
  return { move: "slow-zoom-in", intensity: 1.08, speed: "slow" };
}

export function cameraFor(scene) {
  const inferred = inferCamera(scene);
  const authored = typeof scene.camera === "object" && scene.camera ? scene.camera : {};
  const requestedMove = authored.move || scene.cameraMove || inferred.move;
  const move = requestedMove.replace(/^slow-(pan-(?:left|right|up|down))$/, "$1");
  const speed = authored.speed || inferred.speed || (/^fast-/.test(move) ? "fast" : "slow");
  const duration = Number(scene.duration);
  const allowed = new Set(["slow-zoom-in", "slow-zoom-out", "fast-zoom-in", "fast-zoom-out", "pan-left", "pan-right", "pan-up", "pan-down", "push-in", "pull-out", "static"]);
  if (!allowed.has(move)) throw new Error("Unsupported camera move in " + scene.id + ": " + move);
  if (!["fast", "slow"].includes(speed)) throw new Error("Camera speed must be fast or slow in " + scene.id);
  const intensity = Number(authored.intensity ?? inferred.intensity);
  const flickerStrength = Number(authored.flickerStrength ?? 0);
  const panAmount = Number(authored.panAmount ?? 2.4);
  if (!(intensity >= 1 && intensity <= 1.3)) throw new Error("Camera intensity must be between 1 and 1.3 in " + scene.id);
  if (!(flickerStrength >= 0 && flickerStrength <= 0.12)) throw new Error("Camera flickerStrength must be between 0 and 0.12 in " + scene.id);
  if (!(panAmount >= 0 && panAmount <= 3.5)) throw new Error("Camera panAmount must be between 0 and 3.5 in " + scene.id);
  const x = Number(authored.x ?? 0), y = Number(authored.y ?? 0);
  const focusX = Number(authored.focusX ?? 0.5), focusY = Number(authored.focusY ?? 0.5);
  if (![focusX, focusY].every(Number.isFinite) || focusX < 0 || focusX > 1 || focusY < 0 || focusY > 1)
    throw new Error("Camera focus coordinates must be between 0 and 1 in " + scene.id);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 2 || Math.abs(y) > 2)
    throw new Error("Camera base offsets must be between -2 and 2 in " + scene.id);
  const moveDuration = Number(authored.moveDuration ?? (speed === "fast" ? Math.min(1.15, duration * 0.22) : duration));
  if (!(moveDuration > 0 && moveDuration <= duration)) throw new Error("Camera moveDuration must fit inside scene " + scene.id);
  const ease = authored.ease || (speed === "fast" ? "power3.out" : "sine.inOut");
  let fromScale = 1.02, toScale = 1.02, fromX = x, toX = x, fromY = y, toY = y;
  if (move === "slow-zoom-in" || move === "push-in" || move === "fast-zoom-in") { fromScale = 1; toScale = intensity; }
  if (move === "slow-zoom-out" || move === "pull-out" || move === "fast-zoom-out") { fromScale = intensity; toScale = 1.02; }
  if (move === "pan-left") { fromX = x + panAmount; toX = x - panAmount; }
  if (move === "pan-right") { fromX = x - panAmount; toX = x + panAmount; }
  if (move === "pan-up") { fromY = y + panAmount; toY = y - panAmount; }
  if (move === "pan-down") { fromY = y - panAmount; toY = y + panAmount; }
  if (move === "static") fromScale = toScale = 1;
  return { move, speed, duration, moveDuration, fromScale, toScale, fromX, toX, fromY, toY, focusX, focusY, panAmount, flickerStrength, flickerColor: authored.flickerColor || "#f5c76b", transformOrigin: Number((focusX * 100).toFixed(2)) + "% " + Number((focusY * 100).toFixed(2)) + "%", ease };
}

export function applyCameraTimeline(html, sceneId, camera) {
  if (!/^[a-z0-9-]+$/.test(sceneId || "")) throw new Error("Invalid scene id for camera timeline.");
  const line = 'tl.set("#' + sceneId + '-world",{transformOrigin:"' + camera.transformOrigin + '"} ,0);tl.fromTo("#' + sceneId + '-world",{scale:' + camera.fromScale + ',x:"' + camera.fromX + '%",y:"' + camera.fromY + '%"},{scale:' + camera.toScale + ',x:"' + camera.toX + '%",y:"' + camera.toY + '%",duration:' + camera.moveDuration + ',ease:"' + camera.ease + '"},0);';
  const pattern = new RegExp('tl\\.fromTo\\("#' + sceneId + '-world".*?\\);');
  if (!pattern.test(html)) throw new Error("Could not locate generated shared scene camera timeline for " + sceneId);
  let updated = html.replace(pattern, line);
  if (camera.flickerStrength > 0) {
    const glow = 'tl.set("#' + sceneId + '-atmosphere",{background:"radial-gradient(circle at ' + Number((camera.focusX * 100).toFixed(1)) + '% ' + Number((camera.focusY * 100).toFixed(1)) + '%,rgba(255,218,145,.32),transparent 68%)"},0);';
    const flicker = glow + 'tl.to("#' + sceneId + '-atmosphere",{opacity:' + camera.flickerStrength + ',duration:0.42,repeat:' + Math.max(0, Math.floor(camera.duration / 0.42) - 1) + ',yoyo:true,ease:"sine.inOut"},0);';
    updated = updated.replace("</script>", flicker + "</script>");
  }
  return updated;
}
