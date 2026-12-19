(function () {
  class RomanticMusicPlayer {
    constructor() {
      const existing = document.getElementById('bg-music-el');
      this.audioEl = existing || new Audio('/media/hona-tha-pyar.mp3');
      this.audioEl.loop = true;
      this.audioEl.volume = 0.55;
      this.audioEl.preload = 'auto';
      this.audioEl.autoplay = true;
      this.audioEl.dataset.src = '/media/hona-tha-pyar.mp3';
      this.desiredSrc = '/media/hona-tha-pyar.mp3';
      this.pendingInteraction = false;

      this._attemptPlay();
      window.addEventListener('DOMContentLoaded', () => this._attemptPlay(), { once: true });
      window.addEventListener('load', () => this._attemptPlay(), { once: true });
      this._bindUnlockRetry();
    }

    _attemptPlay() {
      if (!this.audioEl) return;
      const promise = this.audioEl.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          this.pendingInteraction = true;
        });
      }
    }

    _bindUnlockRetry() {
      const retry = () => {
        if (this.pendingInteraction && this.desiredSrc) {
          this.pendingInteraction = false;
          this.playTrack(this.desiredSrc);
        }
      };
      ['pointerdown', 'keydown', 'touchstart', 'click', 'scroll'].forEach((evt) => {
        document.addEventListener(evt, retry, { passive: true });
      });
    }

    setCustomSrc(src) {
      if (src) {
        this.playTrack(src);
      }
    }

    playTrack(src) {
      if (!src) return;
      if (this.desiredSrc === src && this.audioEl && !this.audioEl.paused) {
        return;
      }
      this.desiredSrc = src;

      if (this.audioEl.dataset.src !== src) {
        this.audioEl.pause();
        this.audioEl.src = src;
        this.audioEl.dataset.src = src;
      }

      this._attemptPlay();
    }

    stop() {
      this.pendingInteraction = false;
      if (this.audioEl) {
        this.audioEl.pause();
      }
    }
  }

  window.romanticMusic = new RomanticMusicPlayer();
})();
