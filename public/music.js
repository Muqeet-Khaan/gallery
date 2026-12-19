(function () {
  class RomanticMusicPlayer {
    constructor() {
      this.audioEl = null;
      this.desiredSrc = null;
      this.pendingInteraction = false;
      this._bindUnlockRetry();
    }

    _bindUnlockRetry() {
      const retry = () => {
        if (this.pendingInteraction && this.desiredSrc) {
          this.pendingInteraction = false;
          this.playTrack(this.desiredSrc);
        }
      };
      ['pointerdown', 'keydown', 'touchstart'].forEach((evt) => {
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

      if (!this.audioEl) {
        this.audioEl = new Audio();
        this.audioEl.loop = true;
        this.audioEl.volume = 0.55;
      }

      if (this.audioEl.dataset.src !== src) {
        this.audioEl.pause();
        this.audioEl.src = src;
        this.audioEl.dataset.src = src;
      }

      const promise = this.audioEl.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Browser blocked unmuted autoplay before first gesture; start immediately on first interaction
          this.pendingInteraction = true;
        });
      }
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
