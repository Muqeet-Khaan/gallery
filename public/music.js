(function () {
  // Romantic F-major / D-minor gentle piano progression (frequencies in Hz)
  const CHORDS = [
    [349.23, 440.00, 523.25, 659.25], // Fmaj7
    [293.66, 349.23, 440.00, 523.25], // Dm7
    [233.08, 293.66, 349.23, 440.00], // Bbmaj7
    [261.63, 329.63, 392.00, 493.88]  // Cmaj7
  ];

  class RomanticMusicPlayer {
    constructor() {
      this.isPlaying = false;
      this.customSrc = null;
      this.audioEl = null;
      this.ctx = null;
      this.timer = null;
      this.step = 0;
    }

    setCustomSrc(src) {
      const wasPlaying = this.isPlaying;
      this.stop();
      this.customSrc = src || null;
      if (wasPlaying) {
        this.play();
      }
    }

    toggle() {
      if (this.isPlaying) {
        this.stop();
      } else {
        this.play();
      }
      return this.isPlaying;
    }

    play() {
      if (this.isPlaying) return;
      this.isPlaying = true;

      if (this.customSrc) {
        if (!this.audioEl || this.audioEl.dataset.src !== this.customSrc) {
          this.audioEl = new Audio(this.customSrc);
          this.audioEl.dataset.src = this.customSrc;
          this.audioEl.loop = true;
          this.audioEl.volume = 0.55;
        }
        this.audioEl.play().catch(() => {
          this.isPlaying = false;
        });
        return;
      }

      // Built-in gentle Web Audio romantic piano
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        this.isPlaying = false;
        return;
      }
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }

      const playNextNote = () => {
        if (!this.isPlaying || !this.ctx) return;
        const chordIdx = Math.floor(this.step / 8) % CHORDS.length;
        const notePattern = [0, 1, 2, 3, 2, 1, 3, 2];
        const noteIdx = notePattern[this.step % 8];
        const freq = CHORDS[chordIdx][noteIdx];
        this.triggerSoftNote(freq, this.step % 8 === 0 ? 1.6 : 1.1);
        this.step++;
      };

      playNextNote();
      this.timer = setInterval(playNextNote, 560);
    }

    triggerSoftNote(freq, duration) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const subOsc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(freq * 2, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.14;

      osc.connect(filter);
      subOsc.connect(subGain);
      subGain.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      subOsc.start(now);
      osc.stop(now + duration + 0.05);
      subOsc.stop(now + duration + 0.05);
    }

    stop() {
      this.isPlaying = false;
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
      if (this.audioEl) {
        this.audioEl.pause();
      }
    }
  }

  window.romanticMusic = new RomanticMusicPlayer();
})();
