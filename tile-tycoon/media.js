// Voice chat and screen sharing between the players, sent straight from device to device
// over PeerJS (like Pinochle's media.js, with screen sharing added). Each player calls every
// other player with one stream holding their mic and/or their screen.

export class Media {
  constructor(onUpdate) {
    this.peer = null;
    this.mic = false; this.screen = false;
    this.micTrack = null; this.screenTrack = null;
    this.local = null;          // our MediaStream (mic + screen), or null
    this.out = new Map();       // remote peer id -> our call to them
    this.remote = new Map();    // remote peer id -> their stream
    this.targets = [];
    this.onUpdate = onUpdate;
    this.onScreenEnded = null;
  }
  static canShareScreen() { return !!navigator.mediaDevices?.getDisplayMedia; }

  attach(peer) {
    this.peer = peer;
    peer.on('call', (call) => {
      call.answer();
      call.on('stream', (stream) => { this.remote.set(call.peer, stream); this.onUpdate(); });
      const drop = () => { if (call.remoteStream && this.remote.get(call.peer) === call.remoteStream) { this.remote.delete(call.peer); this.onUpdate(); } };
      call.on('close', drop);
      call.on('error', drop);
    });
  }

  async setMic(on) {
    if (on === this.mic) return;
    if (on) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        this.micTrack = s.getAudioTracks()[0];
      } catch (e) {
        throw new Error(e.name === 'NotAllowedError' ? 'The microphone was blocked. Allow it in your browser settings.' : `Couldn't start the microphone: ${e.message}`);
      }
    } else { this.micTrack?.stop(); this.micTrack = null; }
    this.mic = on;
    this.restream();
  }

  async setScreen(on) {
    if (on === this.screen) return;
    if (on) {
      if (!Media.canShareScreen()) throw new Error("This device can't share its screen. Try from a computer.");
      try {
        const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 10 } }, audio: false });
        this.screenTrack = s.getVideoTracks()[0];
        // The browser's own "Stop sharing" button ends the track.
        this.screenTrack.onended = () => { if (this.screen) { this.screenTrack = null; this.screen = false; this.restream(); this.onScreenEnded?.(); } };
      } catch (e) {
        if (e.name === 'NotAllowedError') return; // they cancelled the picker
        throw new Error(`Couldn't share the screen: ${e.message}`);
      }
    } else { this.screenTrack?.stop(); this.screenTrack = null; }
    this.screen = on;
    this.restream();
  }

  // Our tracks changed: hang up and call everyone again with the new stream.
  restream() {
    const tracks = [this.micTrack, this.screenTrack].filter(Boolean);
    this.local = tracks.length ? new MediaStream(tracks) : null;
    this.hangUpAll();
    this.callAll();
    this.onUpdate();
  }

  hangUpAll() { for (const c of this.out.values()) c.close(); this.out.clear(); }

  setTargets(peerIds) {
    this.targets = peerIds.filter((id) => id && id !== this.peer?.id);
    for (const [id, c] of this.out) if (!this.targets.includes(id)) { c.close(); this.out.delete(id); }
    for (const id of [...this.remote.keys()]) if (!this.targets.includes(id)) this.remote.delete(id);
    this.callAll();
  }

  callAll() {
    if (!this.peer || !this.local) return;
    for (const id of this.targets) {
      if (this.out.has(id)) continue;
      const call = this.peer.call(id, this.local);
      if (!call) continue;
      this.out.set(id, call);
      call.on('close', () => { if (this.out.get(id) === call) this.out.delete(id); });
      call.on('error', () => { if (this.out.get(id) === call) this.out.delete(id); });
    }
  }

  // Someone (re)joined: call them again.
  recall(id) { const c = this.out.get(id); if (c) { c.close(); this.out.delete(id); } this.callAll(); }

  stopAll() {
    this.micTrack?.stop(); this.screenTrack?.stop();
    this.micTrack = this.screenTrack = this.local = null; this.mic = this.screen = false;
    this.hangUpAll(); this.remote.clear();
  }
}
