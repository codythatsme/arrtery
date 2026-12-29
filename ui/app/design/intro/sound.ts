// Prepare on arrival, unlock on the user's gesture. Late audio joins the
// current frame instead of starting the cut again.
export function soundtrack(url: string, signal: AbortSignal, unavailable: () => void) {
  let context: AudioContext | undefined
  let gain: GainNode | undefined
  const audio = (async () => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error('Sound unavailable')
    const bytes = await response.arrayBuffer()
    return new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)
  })().catch(() => {
    if (!signal.aborted) unavailable()
  })
  signal.addEventListener('abort', () => {
    if (context) void context.close().catch(() => {})
    context = undefined
  })
  return {
    start(muted: boolean, elapsed: () => number, cue?: Promise<void>) {
      try {
        context = new AudioContext()
        gain = context.createGain()
        gain.gain.value = muted ? 0 : 1
        gain.connect(context.destination)
        void Promise.all([context.resume(), audio, cue])
          .then(([, buffer]) => {
            if (!context || !gain || !buffer || signal.aborted) return
            const offset = elapsed()
            if (offset >= buffer.duration) return
            const source = context.createBufferSource()
            source.buffer = buffer
            source.connect(gain)
            source.start(0, offset)
          })
          .catch(unavailable)
      } catch {
        unavailable()
      }
    },
    mute(value: boolean) {
      if (gain && context) gain.gain.setTargetAtTime(value ? 0 : 1, context.currentTime, 0.012)
    },
    pause(hidden: boolean) {
      if (context) void (hidden ? context.suspend() : context.resume()).catch(unavailable)
    },
  }
}
