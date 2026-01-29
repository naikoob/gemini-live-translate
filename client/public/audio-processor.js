class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.silenceThreshold = 0.01;
    this.silenceDuration = 500; // ms
    this.lastActiveTime = Date.now();
    this.isCurrentlySpeaking = false;
    this.bufferSize = 320; // ~20ms at 16kHz
    this.buffer = new Float32Array(this.bufferSize);
    this.bufferIndex = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input.length > 0) {
      const float32Data = input[0];
      
      // Calculate RMS (volume)
      let sum = 0;
      for (let i = 0; i < float32Data.length; i++) {
        sum += float32Data[i] * float32Data[i];
      }
      const rms = Math.sqrt(sum / float32Data.length);

      if (rms > this.silenceThreshold) {
        if (!this.isCurrentlySpeaking) {
          this.isCurrentlySpeaking = true;
          this.port.postMessage({ type: 'speech_start', timestamp: Date.now() });
        }
        this.lastActiveTime = Date.now();
      } else {
        if (this.isCurrentlySpeaking && (Date.now() - this.lastActiveTime > this.silenceDuration)) {
          this.isCurrentlySpeaking = false;
          this.port.postMessage({ type: 'speech_stop', timestamp: this.lastActiveTime });
        }
      }

      // Buffer and send
      for (let i = 0; i < float32Data.length; i++) {
        this.buffer[this.bufferIndex++] = float32Data[i];
        if (this.bufferIndex >= this.bufferSize) {
          this.port.postMessage({ type: 'audio_data', data: this.buffer });
          this.buffer = new Float32Array(this.bufferSize);
          this.bufferIndex = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('pcm-processor', PCMProcessor);