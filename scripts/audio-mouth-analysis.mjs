export function analyzePcm16le(buffer, { sampleRate = 16000, frameMs = 40, minOpenMs = 80 } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 2 || buffer.length % 2 !== 0) {
    throw new Error("PCM input must be a non-empty 16-bit little-endian buffer.");
  }
  if (!(sampleRate > 0) || !(frameMs >= 10 && frameMs <= 200) || !(minOpenMs >= 0)) {
    throw new Error("Invalid PCM mouth-analysis settings.");
  }
  const samplesPerFrame = Math.max(1, Math.round(sampleRate * frameMs / 1000));
  const totalSamples = buffer.length / 2;
  const rmsFrames = [];
  for (let offset = 0; offset < totalSamples; offset += samplesPerFrame) {
    const end = Math.min(totalSamples, offset + samplesPerFrame);
    let energy = 0;
    for (let i = offset; i < end; i++) {
      const sample = buffer.readInt16LE(i * 2);
      energy += sample * sample;
    }
    rmsFrames.push({ time: offset / sampleRate, rms: Math.sqrt(energy / (end - offset)) });
  }
  const sorted = rmsFrames.map(frame => frame.rms).sort((a, b) => a - b);
  const p90 = sorted[Math.floor((sorted.length - 1) * 0.9)] || 0;
  const high = Math.max(180, p90 * 0.14);
  const low = high * 0.62;
  let open = false;
  let openStart = 0;
  let pendingClose = null;
  const changes = [];
  for (const frame of rmsFrames) {
    if (!open && frame.rms >= high) {
      open = true;
      openStart = frame.time;
      pendingClose = null;
      changes.push({ time: frame.time, open: true });
    } else if (open && frame.rms < low) {
      if (pendingClose === null) pendingClose = frame.time;
      if ((frame.time - pendingClose) * 1000 >= minOpenMs) {
        open = false;
        changes.push({ time: pendingClose, open: false });
        pendingClose = null;
      }
    } else if (open && frame.rms >= low) {
      pendingClose = null;
    }
  }
  if (open) changes.push({ time: Math.max(openStart, (totalSamples / sampleRate) - frameMs / 1000), open: false });
  return changes;
}
