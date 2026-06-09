/** RMS below this ≈ silence (0–1 scale, tuned for boosted mic). */
export const SILENCE_RMS = 0.012;
const ANALYSER_FFT = 2048;

export function readSilenceRms(analyser: AnalyserNode, buf: Float32Array): number {
  analyser.getFloatTimeDomainData(buf as Float32Array<ArrayBuffer>);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i]!;
    sum += v * v;
  }
  return Math.sqrt(sum / buf.length);
}

export function attachMicAnalyser(stream: MediaStream): {
  analyser: AnalyserNode;
  audioContext: AudioContext;
  buf: Float32Array;
  dispose: () => void;
} {
  const audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = ANALYSER_FFT;
  source.connect(analyser);
  return {
    analyser,
    audioContext,
    buf: new Float32Array(analyser.fftSize),
    dispose: () => {
      try {
        source.disconnect();
        analyser.disconnect();
        void audioContext.close();
      } catch {
        /* ignore */
      }
    },
  };
}
