// Lightweight camera helper. Returns a controller you can stop().
export async function startCamera({ facing = 'environment' } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera API unavailable in this browser.');
  }
  const constraints = {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60, min: 24 }
    }
  };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    if (err && err.name === 'NotAllowedError') {
      throw new Error('Camera permission denied. Allow access in your browser settings.');
    }
    if (err && err.name === 'NotFoundError') {
      throw new Error('No camera detected on this device.');
    }
    throw new Error(err?.message || 'Could not start camera.');
  }
  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings() ?? {};
  return {
    stream,
    width: settings.width ?? 0,
    height: settings.height ?? 0,
    fps: Math.round(settings.frameRate ?? 0),
    facing: settings.facingMode ?? facing,
    stop() { stream.getTracks().forEach((t) => t.stop()); }
  };
}
