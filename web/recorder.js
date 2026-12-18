// The input is downmixed by the node. Collect 20 ms even when the render
// quantum is not a multiple of the analysis frame. No audio goes to speakers.
class BagongRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(sampleRate / 50);
    this.used = 0;
  }
  process(inputs) {
    const mono = inputs[0][0];
    if (!mono) return true;
    for (let i = 0; i < mono.length; i++) {
      this.frame[this.used++] = mono[i];
      if (this.used === this.frame.length) {
        this.port.postMessage(this.frame); // structured clone; reuse local storage
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor('bagong-recorder', BagongRecorder);
