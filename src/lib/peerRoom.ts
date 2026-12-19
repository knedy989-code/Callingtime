import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type { ChatMessage, PeerInfo } from '../types/call';

const ROOM_PREFIX = 'callingtime-v1-room-';
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function roomPeerId(code: string): string {
  return `${ROOM_PREFIX}${code}`;
}

function randomCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] % 10000).toString().padStart(4, '0');
}

function randomPeerId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return `callingtime-p-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `callingtime-p-${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
}

// Lightweight fallback video track used solely when a user joins without a camera/mic
// so PeerJS MediaConnections still negotiate cleanly for receiving remote video/audio.
function createSilentFallbackStream(): { stream: MediaStream; cleanup: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090b0f';
    ctx.fillRect(0, 0, 2, 2);
  }
  const stream = canvas.captureStream(1);
  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop());
  };
  return { stream, cleanup };
}

type DataPacket =
  | { type: 'room:join'; peer: PeerInfo }
  | { type: 'room:joined'; code: string; peers: PeerInfo[]; chatHistory: ChatMessage[] }
  | { type: 'room:redirect'; targetHostId: string; code: string }
  | { type: 'room:code-changed'; code: string; changedByName: string }
  | { type: 'peer:joined'; peer: PeerInfo }
  | { type: 'peer:updated'; peer: PeerInfo }
  | { type: 'peer:left'; peerId: string }
  | { type: 'chat:message'; message: ChatMessage };

export interface PeerRoomCallbacks {
  onJoined: (payload: {
    code: string;
    selfId: string;
    peers: PeerInfo[];
    chatHistory: ChatMessage[];
  }) => void;
  onCodeChanged: (code: string, changedByName: string) => void;
  onPeerJoined: (peer: PeerInfo) => void;
  onPeerUpdated: (peer: PeerInfo) => void;
  onPeerLeft: (peerId: string) => void;
  onPeerStream: (peerId: string, stream: MediaStream) => void;
  onPeerStateChange: (peerId: string, state: RTCPeerConnectionState) => void;
  onChatMessage: (message: ChatMessage) => void;
  onError: (context: 'create' | 'join' | 'rename', message: string) => void;
}

export class PeerRoomClient {
  private peer: Peer | null = null;
  private aliasPeers: Peer[] = [];
  private dataConns = new Map<string, DataConnection>();
  private mediaConns = new Map<string, MediaConnection>();
  private knownPeers = new Map<string, PeerInfo>();
  private chatHistory: ChatMessage[] = [];
  private selfInfo: PeerInfo | null = null;
  private roomCode: string | null = null;
  private hostPeerId: string | null = null;
  private isHost = false;
  private currentStream: MediaStream | null = null;
  private fallbackStream: { stream: MediaStream; cleanup: () => void } | null = null;
  private callbacks: PeerRoomCallbacks;
  private destroyed = false;

  constructor(callbacks: PeerRoomCallbacks) {
    this.callbacks = callbacks;
  }

  private getOutgoingStream(): MediaStream {
    if (
      this.currentStream &&
      this.currentStream.getTracks().some((t) => t.readyState === 'live')
    ) {
      return this.currentStream;
    }
    if (!this.fallbackStream) {
      this.fallbackStream = createSilentFallbackStream();
    }
    return this.fallbackStream.stream;
  }

  public setLocalStream(stream: MediaStream | null): void {
    this.currentStream = stream;
    if (!stream) return;

    const audioTrack = stream.getAudioTracks()[0] ?? null;
    const videoTrack = stream.getVideoTracks()[0] ?? null;

    for (const call of this.mediaConns.values()) {
      const pc = call.peerConnection;
      if (!pc) continue;
      if (audioTrack) {
        const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
        if (audioSender) {
          audioSender.replaceTrack(audioTrack).catch(() => undefined);
        }
      }
      if (videoTrack) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          videoSender.replaceTrack(videoTrack).catch(() => undefined);
        }
      }
    }
  }

  public replaceOutgoingVideoTrack(track: MediaStreamTrack | null): void {
    for (const call of this.mediaConns.values()) {
      const pc = call.peerConnection;
      if (!pc) continue;
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        videoSender.replaceTrack(track).catch(() => undefined);
      }
    }
  }

  private makePeer(id: string): Peer {
    return new Peer(id, {
      config: { iceServers: ICE_SERVERS },
    });
  }

  private bindIncomingHandlers(p: Peer, isAliasForCode?: string): void {
    p.on('connection', (conn) => {
      if (isAliasForCode && this.hostPeerId && this.roomCode) {
        conn.on('open', () => {
          conn.send({
            type: 'room:redirect',
            targetHostId: this.hostPeerId!,
            code: this.roomCode!,
          } satisfies DataPacket);
          window.setTimeout(() => conn.close(), 400);
        });
        return;
      }
      this.wireDataConnection(conn);
    });

    p.on('call', (call) => {
      if (isAliasForCode) {
        call.close();
        return;
      }
      this.wireMediaConnection(call, true);
    });
  }

  private wireDataConnection(conn: DataConnection): void {
    const remoteId = conn.peer;

    conn.on('data', (raw) => {
      if (this.destroyed || !raw || typeof raw !== 'object') return;
      const packet = raw as DataPacket;

      if (packet.type === 'room:redirect') {
        conn.close();
        if (this.selfInfo && !this.isHost) {
          this.roomCode = packet.code;
          this.hostPeerId = packet.targetHostId;
          this.connectToHost(packet.targetHostId, packet.code, this.selfInfo);
        }
        return;
      }

      if (packet.type === 'room:join' && this.isHost && this.roomCode && this.selfInfo) {
        const newcomer: PeerInfo = { ...packet.peer, id: remoteId };
        this.dataConns.set(remoteId, conn);

        const existingPeers: PeerInfo[] = [
          this.selfInfo,
          ...Array.from(this.knownPeers.values()).filter((p) => p.id !== remoteId),
        ];

        conn.send({
          type: 'room:joined',
          code: this.roomCode,
          peers: existingPeers,
          chatHistory: this.chatHistory.slice(-200),
        } satisfies DataPacket);

        const isNew = !this.knownPeers.has(remoteId);
        this.knownPeers.set(remoteId, newcomer);
        if (isNew) {
          this.callbacks.onPeerJoined(newcomer);
        } else {
          this.callbacks.onPeerUpdated(newcomer);
        }

        // Notify other connected peers about the newcomer
        this.broadcastData({ type: 'peer:joined', peer: newcomer }, remoteId);
        this.ensureMediaCall(remoteId);
        return;
      }

      if (packet.type === 'room:joined') {
        this.roomCode = packet.code;
        this.chatHistory = Array.isArray(packet.chatHistory) ? packet.chatHistory : [];
        const otherPeers = packet.peers.filter((p) => p.id !== this.selfInfo?.id);
        for (const info of otherPeers) {
          this.knownPeers.set(info.id, info);
          this.connectToPeerMesh(info.id);
        }
        this.callbacks.onJoined({
          code: packet.code,
          selfId: this.selfInfo?.id ?? '',
          peers: otherPeers,
          chatHistory: this.chatHistory,
        });
        return;
      }

      if (packet.type === 'peer:joined') {
        if (packet.peer.id === this.selfInfo?.id) return;
        const already = this.knownPeers.has(packet.peer.id);
        this.knownPeers.set(packet.peer.id, packet.peer);
        if (!already) {
          this.callbacks.onPeerJoined(packet.peer);
        }
        this.connectToPeerMesh(packet.peer.id);
        return;
      }

      if (packet.type === 'peer:updated') {
        if (packet.peer.id === this.selfInfo?.id) return;
        this.knownPeers.set(packet.peer.id, packet.peer);
        this.callbacks.onPeerUpdated(packet.peer);
        return;
      }

      if (packet.type === 'peer:left') {
        this.cleanupRemotePeer(packet.peerId);
        return;
      }

      if (packet.type === 'room:code-changed') {
        this.roomCode = packet.code;
        this.callbacks.onCodeChanged(packet.code, packet.changedByName);
        return;
      }

      if (packet.type === 'chat:message') {
        if (!this.chatHistory.some((m) => m.id === packet.message.id)) {
          this.chatHistory.push(packet.message);
          if (this.chatHistory.length > 200) {
            this.chatHistory.splice(0, this.chatHistory.length - 200);
          }
          this.callbacks.onChatMessage(packet.message);
        }
      }
    });

    conn.on('open', () => {
      if (!this.dataConns.has(remoteId)) {
        this.dataConns.set(remoteId, conn);
      }
    });

    conn.on('close', () => {
      if (this.dataConns.get(remoteId) === conn) {
        this.cleanupRemotePeer(remoteId);
      }
    });

    conn.on('error', () => {
      if (this.dataConns.get(remoteId) === conn) {
        this.cleanupRemotePeer(remoteId);
      }
    });
  }

  private wireMediaConnection(call: MediaConnection, answerIncoming: boolean): void {
    const remoteId = call.peer;
    const prev = this.mediaConns.get(remoteId);
    if (prev && prev !== call) {
      prev.close();
    }
    this.mediaConns.set(remoteId, call);

    if (answerIncoming) {
      call.answer(this.getOutgoingStream());
    }

    call.on('stream', (remoteStream) => {
      if (this.destroyed) return;
      this.callbacks.onPeerStream(remoteId, remoteStream);
    });

    call.on('close', () => {
      if (this.mediaConns.get(remoteId) === call) {
        this.mediaConns.delete(remoteId);
      }
    });

    const pc = call.peerConnection;
    if (pc) {
      pc.onconnectionstatechange = () => {
        this.callbacks.onPeerStateChange(remoteId, pc.connectionState);
      };
    }
  }

  private connectToPeerMesh(remoteId: string): void {
    if (!this.selfInfo || remoteId === this.selfInfo.id) return;
    if (!this.dataConns.has(remoteId) && this.peer && !this.peer.destroyed) {
      const conn = this.peer.connect(remoteId, { reliable: true });
      this.dataConns.set(remoteId, conn);
      this.wireDataConnection(conn);
    }
    this.ensureMediaCall(remoteId);
  }

  private ensureMediaCall(remoteId: string): void {
    if (!this.peer || this.peer.destroyed || !this.selfInfo) return;
    if (this.mediaConns.has(remoteId)) return;
    // Deterministic caller selection avoids dual-offer race conditions
    if (this.selfInfo.id < remoteId) {
      const call = this.peer.call(remoteId, this.getOutgoingStream());
      this.wireMediaConnection(call, false);
    }
  }

  private cleanupRemotePeer(remoteId: string): void {
    const conn = this.dataConns.get(remoteId);
    if (conn) {
      this.dataConns.delete(remoteId);
      conn.close();
    }
    const call = this.mediaConns.get(remoteId);
    if (call) {
      this.mediaConns.delete(remoteId);
      call.close();
    }
    if (this.knownPeers.delete(remoteId)) {
      this.callbacks.onPeerLeft(remoteId);
    }
  }

  private broadcastData(packet: DataPacket, excludeId?: string): void {
    for (const [id, conn] of this.dataConns.entries()) {
      if (id === excludeId) continue;
      if (conn.open) {
        conn.send(packet);
      }
    }
  }

  public async createRoom(
    selfBase: Omit<PeerInfo, 'id' | 'joinedAt'>,
    customCode?: string,
  ): Promise<void> {
    this.destroy();
    this.destroyed = false;
    this.isHost = true;

    const maxAttempts = customCode ? 1 : 8;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const code = customCode ?? randomCode();
      const targetId = roomPeerId(code);

      const opened = await new Promise<'ok' | 'taken' | 'error'>((resolve) => {
        const candidate = this.makePeer(targetId);
        let settled = false;

        const finish = (status: 'ok' | 'taken' | 'error') => {
          if (settled) return;
          settled = true;
          resolve(status);
        };

        candidate.on('open', () => {
          this.peer = candidate;
          this.hostPeerId = targetId;
          this.roomCode = code;
          this.selfInfo = {
            ...selfBase,
            id: targetId,
            joinedAt: Date.now(),
          };
          this.bindIncomingHandlers(candidate);
          finish('ok');
        });

        candidate.on('error', (err) => {
          const type = (err as { type?: string })?.type;
          if (!settled) {
            candidate.destroy();
            if (type === 'unavailable-id') {
              finish('taken');
            } else {
              finish('error');
            }
          }
        });

        window.setTimeout(() => {
          if (!settled) {
            candidate.destroy();
            finish('error');
          }
        }, 8000);
      });

      if (opened === 'ok' && this.selfInfo) {
        this.callbacks.onJoined({
          code,
          selfId: this.selfInfo.id,
          peers: [],
          chatHistory: [],
        });
        return;
      }

      if (opened === 'taken' && customCode) {
        this.callbacks.onError(
          'create',
          `Code ${customCode} is already in use. Choose another 4-digit code or leave it blank.`,
        );
        return;
      }

      if (opened === 'error') {
        this.callbacks.onError(
          'create',
          'Could not connect to the peer signaling service. Check your internet connection and try again.',
        );
        return;
      }
    }

    this.callbacks.onError('create', 'Unable to reserve a free 4-digit code. Try again.');
  }

  public joinRoom(code: string, selfBase: Omit<PeerInfo, 'id' | 'joinedAt'>): void {
    this.destroy();
    this.destroyed = false;
    this.isHost = false;
    this.roomCode = code;

    const myId = randomPeerId();
    const myInfo: PeerInfo = { ...selfBase, id: myId, joinedAt: Date.now() };
    this.selfInfo = myInfo;
    const hostId = roomPeerId(code);
    this.hostPeerId = hostId;

    const peer = this.makePeer(myId);
    this.peer = peer;
    this.bindIncomingHandlers(peer);

    let failed = false;
    peer.on('error', (err) => {
      const type = (err as { type?: string })?.type;
      if (type === 'peer-unavailable' && !failed) {
        failed = true;
        this.callbacks.onError(
          'join',
          `No active call found for code ${code}. Double-check the code or start a new call.`,
        );
      }
    });

    peer.on('open', () => {
      if (this.destroyed) return;
      this.connectToHost(hostId, code, myInfo);
    });
  }

  private connectToHost(hostId: string, code: string, myInfo: PeerInfo): void {
    if (!this.peer || this.peer.destroyed) return;
    const conn = this.peer.connect(hostId, { reliable: true });
    this.dataConns.set(hostId, conn);

    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled && !conn.open) {
        settled = true;
        this.callbacks.onError(
          'join',
          `No active call found for code ${code}. Double-check the code or start a new call.`,
        );
      }
    }, 8000);

    conn.on('open', () => {
      settled = true;
      window.clearTimeout(timer);
      conn.send({ type: 'room:join', peer: myInfo } satisfies DataPacket);
    });

    conn.on('error', () => {
      settled = true;
      window.clearTimeout(timer);
      this.callbacks.onError(
        'join',
        `No active call found for code ${code}. Double-check the code or start a new call.`,
      );
    });

    this.wireDataConnection(conn);
  }

  public async renameCode(newCode: string): Promise<boolean> {
    if (!this.selfInfo || !this.roomCode) {
      this.callbacks.onError('rename', 'Start or join a call before customizing the code.');
      return false;
    }
    if (newCode === this.roomCode) {
      this.callbacks.onCodeChanged(newCode, this.selfInfo.displayName);
      return true;
    }

    const aliasId = roomPeerId(newCode);
    const result = await new Promise<'ok' | 'taken' | 'error'>((resolve) => {
      const aliasPeer = this.makePeer(aliasId);
      let settled = false;

      aliasPeer.on('open', () => {
        if (settled) return;
        settled = true;
        this.aliasPeers.push(aliasPeer);
        this.bindIncomingHandlers(aliasPeer, newCode);
        resolve('ok');
      });

      aliasPeer.on('error', (err) => {
        if (settled) return;
        settled = true;
        aliasPeer.destroy();
        const type = (err as { type?: string })?.type;
        resolve(type === 'unavailable-id' ? 'taken' : 'error');
      });

      window.setTimeout(() => {
        if (!settled) {
          settled = true;
          aliasPeer.destroy();
          resolve('error');
        }
      }, 6000);
    });

    if (result === 'taken') {
      this.callbacks.onError('rename', `Code ${newCode} is already in use by another call.`);
      return false;
    }
    if (result === 'error') {
      this.callbacks.onError('rename', 'Could not update the call code right now.');
      return false;
    }

    this.roomCode = newCode;
    const packet: DataPacket = {
      type: 'room:code-changed',
      code: newCode,
      changedByName: this.selfInfo.displayName,
    };
    this.broadcastData(packet);
    this.callbacks.onCodeChanged(newCode, this.selfInfo.displayName);
    return true;
  }

  public updateSelfState(patch: Partial<Pick<PeerInfo, 'isMuted' | 'isCameraOff' | 'isScreenSharing' | 'displayName'>>): void {
    if (!this.selfInfo) return;
    this.selfInfo = { ...this.selfInfo, ...patch };
    this.broadcastData({ type: 'peer:updated', peer: this.selfInfo });
  }

  public sendChat(text: string): boolean {
    if (!this.selfInfo || !this.roomCode) return false;
    const cleaned = text.trim().slice(0, 500);
    if (!cleaned) return false;
    const message: ChatMessage = {
      id:
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      senderId: this.selfInfo.id,
      senderName: this.selfInfo.displayName,
      avatarHue: this.selfInfo.avatarHue,
      text: cleaned,
      timestamp: Date.now(),
    };
    this.chatHistory.push(message);
    if (this.chatHistory.length > 200) {
      this.chatHistory.splice(0, this.chatHistory.length - 200);
    }
    this.callbacks.onChatMessage(message);
    this.broadcastData({ type: 'chat:message', message });
    return true;
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.selfInfo) {
      this.broadcastData({ type: 'peer:left', peerId: this.selfInfo.id });
    }
    for (const conn of this.dataConns.values()) {
      conn.close();
    }
    this.dataConns.clear();
    for (const call of this.mediaConns.values()) {
      call.close();
    }
    this.mediaConns.clear();
    this.knownPeers.clear();
    this.chatHistory = [];
    for (const alias of this.aliasPeers) {
      alias.destroy();
    }
    this.aliasPeers = [];
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    if (this.fallbackStream) {
      this.fallbackStream.cleanup();
      this.fallbackStream = null;
    }
    this.selfInfo = null;
    this.roomCode = null;
    this.hostPeerId = null;
    this.isHost = false;
  }
}
