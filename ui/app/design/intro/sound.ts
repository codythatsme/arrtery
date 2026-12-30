// Prepare on arrival and reuse the decoded track and audio context on replay.
// Negative elapsed time schedules the first beat after the drop settles.
export function soundtrack(url: string, signal: AbortSignal) {
  let context: AudioContext | undefined
  let source: AudioBufferSourceNode | undefined
  const audio = (async () => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error('Sound unavailable')
    const bytes = await response.arrayBuffer()
    return new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)
  })().catch(() => undefined)
  signal.addEventListener('abort', () => {
    if (context) void context.close().catch(() => {})
    context = undefined
  })
  return {
    async start(elapsed: () => number) {
      try {
        context ??= new AudioContext()
        if (source?.buffer) source.stop()
        const next = context.createBufferSource()
        source = next
        const [, buffer] = await Promise.all([context.resume(), audio])
        if (!buffer || signal.aborted || source !== next) return
        const offset = elapsed()
        if (offset >= buffer.duration) return
        next.buffer = buffer
        next.connect(context.destination)
        next.start(context.currentTime + Math.max(0, -offset), Math.max(0, offset))
      } catch {
        // Playback can continue silently if the browser blocks audio.
      }
    },
    pause(hidden: boolean) {
      if (context) void (hidden ? context.suspend() : context.resume()).catch(() => {})
    },
  }
}
