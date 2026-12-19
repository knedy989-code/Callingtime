import { useCallback, useEffect, useRef, useState } from 'react';
import { PeerRoomClient } from '../lib/peerRoom';
import type {
  ChatMessage,
  ClientMessage,
  PeerInfo,
  RemotePeer,
  ServerMessage,
  ToastMessage,
} from '../types/call';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const DISPLAY_NAME_KEY = 'callingtime:displayName';

function loadInitialDisplayName(): string {
  try {
    const saved = localStorage.getItem(DISPLAY_NAME_KEY);
    if (saved && saved.trim().length > 0) {
      return saved.trim().slice(0, 40);
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

function getWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function isKnownStaticHost(): boolean {
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.netlify.app')
  );
}

export function useCallingTime() {
  const [displayName, setDisplayNameState] = useState<string>(loadInitialDisplayName);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [avatarHue, setAvatarHue] = useState<number>(152);
  const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<
    'connecting' | 'connected' | 'disconnected'
  >('connecting');

  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const [isJoining, setIsJoining] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const peerRoomRef = useRef<PeerRoomClient | null>(null);
  const modeRef = useRef<'ws' | 'p2p'>(
    typeof window !== 'undefined' && isKnownStaticHost() ? 'p2p' : 'ws',
  );
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const pendingActionRef = useRef<ClientMessage | null>(null);
  const pendingTimeoutRef = useRef<number | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const selfIdRef = useRef<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  const avatarHueRef = useRef<number>(152);
  const localCameraStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const isMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);
  const isScreenSharingRef = useRef(false);
  const toastCounterRef = useRef(0);
  const mountedRef = useRef(true);

  selfIdRef.current = selfId;
  roomCodeRef.current = roomCode;
  avatarHueRef.current = avatarHue;
  localCameraStreamRef.current = localCameraStream;
  localScreenStreamRef.current = localScreenStream;
  isMutedRef.current = isMuted;
  isCameraOffRef.current = isCameraOff;
  isScreenSharingRef.current = isScreenSharing;

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'neutral') => {
      const id = ++toastCounterRef.current;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3200);
    },
    [],
  );

  const sendSignal = useCallback((msg: ClientMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const setDisplayName = useCallback((name: string) => {
    const sliced = name.slice(0, 40);
    setDisplayNameState(sliced);
    try {
      localStorage.setItem(DISPLAY_NAME_KEY, sliced.trim());
    } catch {
      // ignore storage errors
    }
  }, []);

  const ensureLocalMedia = useCallback(async (): Promise<MediaStream | null> => {
    const existing = localCameraStreamRef.current;
    if (existing && existing.getTracks().some((t) => t.readyState === 'live')) {
      return existing;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMediaNotice('Camera and microphone are unavailable in this browser. You can still share your screen or chat.');
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !isMutedRef.current;
      });
      stream.getVideoTracks().forEach((t) => {
        t.enabled = !isCameraOffRef.current;
      });
      if (mountedRef.current) {
        setLocalCameraStream(stream);
        setMediaNotice(null);
      }
      localCameraStreamRef.current = stream;
      if (modeRef.current === 'p2p' && !isScreenSharingRef.current) {
        peerRoomRef.current?.setLocalStream(stream);
      }

      // Attach newly acquired tracks to any already-open peer connections
      for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
        let needsOffer = false;
        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack && !pc.getSenders().some((s) => s.track?.kind === 'audio')) {
          pc.addTrack(audioTrack, stream);
          needsOffer = true;
        }
        const videoTrack = stream.getVideoTracks()[0];
        if (
          videoTrack &&
          !isScreenSharingRef.current &&
          !pc.getSenders().some((s) => s.track?.kind === 'video')
        ) {
          pc.addTrack(videoTrack, stream);
          needsOffer = true;
        }
        if (needsOffer && pc.signalingState === 'stable') {
          pc.createOffer()
            .then(async (offer) => {
              if (pc.signalingState === 'closed') return;
              await pc.setLocalDescription(offer);
              if (pc.localDescription) {
                sendSignal({
                  type: 'signal:offer',
                  targetPeerId: peerId,
                  payload: pc.localDescription.toJSON(),
                });
              }
            })
            .catch(() => undefined);
        }
      }

      return stream;
    } catch {
      // Retry audio-only in case camera is locked or missing
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        audioOnly.getAudioTracks().forEach((t) => {
          t.enabled = !isMutedRef.current;
        });
        if (mountedRef.current) {
          setLocalCameraStream(audioOnly);
          setIsCameraOff(true);
          isCameraOffRef.current = true;
          setMediaNotice('No camera detected — joined with microphone only.');
        }
        localCameraStreamRef.current = audioOnly;
        for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
          const audioTrack = audioOnly.getAudioTracks()[0];
          if (audioTrack && !pc.getSenders().some((s) => s.track?.kind === 'audio')) {
            pc.addTrack(audioTrack, audioOnly);
            if (pc.signalingState === 'stable') {
              pc.createOffer()
                .then(async (offer) => {
                  if (pc.signalingState === 'closed') return;
                  await pc.setLocalDescription(offer);
                  if (pc.localDescription) {
                    sendSignal({
                      type: 'signal:offer',
                      targetPeerId: peerId,
                      payload: pc.localDescription.toJSON(),
                    });
                  }
                })
                .catch(() => undefined);
            }
          }
        }
        return audioOnly;
      } catch {
        if (mountedRef.current) {
          setMediaNotice('Camera and microphone access blocked. You can still chat or share your screen.');
        }
        return null;
      }
    }
  }, []);

  // Attempt lobby camera preview gently on mount
  useEffect(() => {
    mountedRef.current = true;
    void ensureLocalMedia();
    return () => {
      mountedRef.current = false;
    };
  }, [ensureLocalMedia]);

  // Real-time local audio speaking indicator
  useEffect(() => {
    if (!localCameraStream || isMuted) {
      setIsLocalSpeaking(false);
      return;
    }
    const audioTracks = localCameraStream.getAudioTracks();
    if (audioTracks.length === 0) {
      setIsLocalSpeaking(false);
      return;
    }

    let ctx: AudioContext | null = null;
    let rafId = 0;
    let active = true;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const sample = () => {
        if (!active) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          sum += data[i];
        }
        const avg = sum / data.length;
        setIsLocalSpeaking(avg > 22);
        rafId = window.requestAnimationFrame(sample);
      };
      sample();
    } catch {
      // Ignore if AudioContext is restricted before user gesture
    }

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      if (ctx) {
        ctx.close().catch(() => undefined);
      }
    };
  }, [localCameraStream, isMuted]);

  const closePeerConnection = useCallback((peerId: string) => {
    const pc = peerConnectionsRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peerConnectionsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
  }, []);

  const closeAllPeerConnections = useCallback(() => {
    for (const peerId of Array.from(peerConnectionsRef.current.keys())) {
      closePeerConnection(peerId);
    }
  }, [closePeerConnection]);

  const getActiveOutgoingVideoTrack = useCallback((): MediaStreamTrack | null => {
    if (isScreenSharingRef.current && localScreenStreamRef.current) {
      const screenTrack = localScreenStreamRef.current.getVideoTracks()[0];
      if (screenTrack && screenTrack.readyState === 'live') return screenTrack;
    }
    const camStream = localCameraStreamRef.current;
    const camTrack = camStream?.getVideoTracks()[0];
    if (camTrack && camTrack.readyState === 'live') return camTrack;
    return null;
  }, [sendSignal]);

  const createPeerConnection = useCallback(
    (peerId: string, isInitiator: boolean): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peerConnectionsRef.current.set(peerId, pc);

      // Attach local audio & active video/screen tracks
      const camStream = localCameraStreamRef.current;
      const audioTrack = camStream?.getAudioTracks()[0];
      if (audioTrack) {
        pc.addTrack(audioTrack, camStream);
      }
      const videoTrack = getActiveOutgoingVideoTrack();
      if (videoTrack) {
        const videoStream =
          isScreenSharingRef.current && localScreenStreamRef.current
            ? localScreenStreamRef.current
            : camStream || new MediaStream([videoTrack]);
        pc.addTrack(videoTrack, videoStream);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'signal:ice',
            targetPeerId: peerId,
            payload: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        setRemotePeers((prev) =>
          prev.map((p) => {
            if (p.id !== peerId) return p;
            if (remoteStream) {
              return { ...p, stream: remoteStream };
            }
            const nextStream = p.stream ? new MediaStream(p.stream.getTracks()) : new MediaStream();
            if (!nextStream.getTracks().some((t) => t.id === event.track.id)) {
              nextStream.addTrack(event.track);
            }
            return { ...p, stream: nextStream };
          }),
        );
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        setRemotePeers((prev) =>
          prev.map((p) => (p.id === peerId ? { ...p, connectionState: state } : p)),
        );
      };

      if (isInitiator) {
        pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        })
          .then(async (offer) => {
            if (pc.signalingState === 'closed') return;
            await pc.setLocalDescription(offer);
            if (pc.localDescription) {
              sendSignal({
                type: 'signal:offer',
                targetPeerId: peerId,
                payload: pc.localDescription.toJSON(),
              });
            }
          })
          .catch(() => undefined);
      }

      return pc;
    },
    [getActiveOutgoingVideoTrack, sendSignal],
  );

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const stopScreenShareInternal = useCallback(
    async (notifyServer = true) => {
      const screenStream = localScreenStreamRef.current;
      if (screenStream) {
        screenStream.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
      }
      localScreenStreamRef.current = null;
      if (mountedRef.current) {
        setLocalScreenStream(null);
        setIsScreenSharing(false);
      }
      isScreenSharingRef.current = false;

      const camTrack = localCameraStreamRef.current?.getVideoTracks()[0] ?? null;
      if (camTrack) {
        camTrack.enabled = !isCameraOffRef.current;
      }

      if (modeRef.current === 'p2p') {
        peerRoomRef.current?.replaceOutgoingVideoTrack(camTrack);
        if (notifyServer && roomCodeRef.current) {
          peerRoomRef.current?.updateSelfState({ isScreenSharing: false });
        }
        return;
      }

      for (const pc of peerConnectionsRef.current.values()) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          try {
            await videoSender.replaceTrack(camTrack);
          } catch {
            // ignore closed sender
          }
        }
      }

      if (notifyServer && roomCodeRef.current) {
        sendSignal({ type: 'peer:state', isScreenSharing: false });
      }
    },
    [sendSignal],
  );

  const handleServerMessage = useCallback(
    (msg: ServerMessage) => {
      if (msg.type === 'pong') return;

      if (msg.type === 'room:joined') {
        closeAllPeerConnections();
        setIsJoining(false);
        setCreateError(null);
        setJoinError(null);
        setRenameError(null);
        setRoomCode(msg.code);
        setSelfId(msg.selfId);
        setAvatarHue(msg.avatarHue);
        setCallStartedAt(Date.now());
        setChatMessages(Array.isArray(msg.chatHistory) ? msg.chatHistory : []);

        const peers: RemotePeer[] = msg.peers.map((p) => ({
          ...p,
          stream: null,
          connectionState: 'connecting',
        }));
        setRemotePeers(peers);

        // Initiate WebRTC connections deterministically
        for (const p of msg.peers) {
          const isInitiator = msg.selfId < p.id;
          createPeerConnection(p.id, isInitiator);
        }
        return;
      }

      if (msg.type === 'room:code-changed') {
        setRoomCode(msg.code);
        setRenameError(null);
        pushToast(`Call code updated to ${msg.code}`, 'success');
        return;
      }

      if (msg.type === 'room:error') {
        setIsJoining(false);
        if (msg.context === 'create') {
          setCreateError(msg.message);
        } else if (msg.context === 'rename') {
          setRenameError(msg.message);
        } else {
          setJoinError(msg.message);
        }
        return;
      }

      if (msg.type === 'peer:joined') {
        const peer: PeerInfo = msg.peer;
        setRemotePeers((prev) => {
          if (prev.some((p) => p.id === peer.id)) return prev;
          return [...prev, { ...peer, stream: null, connectionState: 'connecting' }];
        });
        pushToast(`${peer.displayName} joined the call`, 'neutral');
        const myId = selfIdRef.current;
        if (myId) {
          const isInitiator = myId < peer.id;
          createPeerConnection(peer.id, isInitiator);
        }
        return;
      }

      if (msg.type === 'peer:updated') {
        setRemotePeers((prev) =>
          prev.map((p) => (p.id === msg.peer.id ? { ...p, ...msg.peer } : p)),
        );
        return;
      }

      if (msg.type === 'peer:left') {
        closePeerConnection(msg.peerId);
        setRemotePeers((prev) => {
          const leaving = prev.find((p) => p.id === msg.peerId);
          if (leaving) {
            pushToast(`${leaving.displayName} left the call`, 'neutral');
          }
          return prev.filter((p) => p.id !== msg.peerId);
        });
        return;
      }

      if (msg.type === 'chat:message') {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === msg.message.id)) return prev;
          return [...prev, msg.message];
        });
        return;
      }

      if (msg.type === 'signal:offer') {
        const fromId = msg.fromPeerId;
        const pc = createPeerConnection(fromId, false);
        pc.setRemoteDescription(new RTCSessionDescription(msg.payload))
          .then(async () => {
            await flushPendingIce(fromId, pc);
            const answer = await pc.createAnswer();
            if (pc.signalingState === 'closed') return;
            await pc.setLocalDescription(answer);
            if (pc.localDescription) {
              sendSignal({
                type: 'signal:answer',
                targetPeerId: fromId,
                payload: pc.localDescription.toJSON(),
              });
            }
          })
          .catch(() => undefined);
        return;
      }

      if (msg.type === 'signal:answer') {
        const pc = peerConnectionsRef.current.get(msg.fromPeerId);
        if (!pc) return;
        pc.setRemoteDescription(new RTCSessionDescription(msg.payload))
          .then(() => flushPendingIce(msg.fromPeerId, pc))
          .catch(() => undefined);
        return;
      }

      if (msg.type === 'signal:ice') {
        const pc = peerConnectionsRef.current.get(msg.fromPeerId);
        if (!pc || !pc.remoteDescription) {
          const list = pendingIceRef.current.get(msg.fromPeerId) ?? [];
          list.push(msg.payload);
          pendingIceRef.current.set(msg.fromPeerId, list);
          return;
        }
        pc.addIceCandidate(new RTCIceCandidate(msg.payload)).catch(() => undefined);
      }
    },
    [
      closeAllPeerConnections,
      closePeerConnection,
      createPeerConnection,
      flushPendingIce,
      pushToast,
      sendSignal,
    ],
  );

  const handleServerMessageRef = useRef(handleServerMessage);
  handleServerMessageRef.current = handleServerMessage;

  const getOrCreatePeerRoom = useCallback((): PeerRoomClient => {
    if (peerRoomRef.current) return peerRoomRef.current;
    const client = new PeerRoomClient({
      onJoined: ({ code, selfId: myId, peers, chatHistory }) => {
        setIsJoining(false);
        setCreateError(null);
        setJoinError(null);
        setRenameError(null);
        setRoomCode(code);
        setSelfId(myId);
        setCallStartedAt(Date.now());
        setChatMessages(chatHistory);
        setRemotePeers(
          peers.map((p) => ({
            ...p,
            stream: null,
            connectionState: 'connecting',
          })),
        );
      },
      onCodeChanged: (code) => {
        setRoomCode(code);
        setRenameError(null);
        pushToast(`Call code updated to ${code}`, 'success');
      },
      onPeerJoined: (peer) => {
        setRemotePeers((prev) => {
          if (prev.some((p) => p.id === peer.id)) return prev;
          return [...prev, { ...peer, stream: null, connectionState: 'connecting' }];
        });
        pushToast(`${peer.displayName} joined the call`, 'neutral');
      },
      onPeerUpdated: (peer) => {
        setRemotePeers((prev) =>
          prev.map((p) => (p.id === peer.id ? { ...p, ...peer } : p)),
        );
      },
      onPeerLeft: (peerId) => {
        setRemotePeers((prev) => {
          const leaving = prev.find((p) => p.id === peerId);
          if (leaving) {
            pushToast(`${leaving.displayName} left the call`, 'neutral');
          }
          return prev.filter((p) => p.id !== peerId);
        });
      },
      onPeerStream: (peerId, stream) => {
        setRemotePeers((prev) =>
          prev.map((p) => (p.id === peerId ? { ...p, stream } : p)),
        );
      },
      onPeerStateChange: (peerId, state) => {
        setRemotePeers((prev) =>
          prev.map((p) => (p.id === peerId ? { ...p, connectionState: state } : p)),
        );
      },
      onChatMessage: (message) => {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message];
        });
      },
      onError: (context, message) => {
        setIsJoining(false);
        if (context === 'create') setCreateError(message);
        else if (context === 'rename') setRenameError(message);
        else setJoinError(message);
      },
    });
    peerRoomRef.current = client;
    return client;
  }, [pushToast]);

  // WebSocket lifecycle with automatic PeerJS fallback for static hosts (GitHub Pages)
  useEffect(() => {
    if (isKnownStaticHost()) {
      modeRef.current = 'p2p';
      setConnectionStatus('connected');
      return () => {
        peerRoomRef.current?.destroy();
        peerRoomRef.current = null;
        if (localCameraStreamRef.current) {
          localCameraStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        if (localScreenStreamRef.current) {
          localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        }
      };
    }

    let closedByUnmount = false;
    let failedAttempts = 0;

    const connect = () => {
      if (closedByUnmount) return;
      setConnectionStatus('connecting');
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedByUnmount) {
          ws.close();
          return;
        }
        failedAttempts = 0;
        modeRef.current = 'ws';
        setConnectionStatus('connected');
        if (pendingActionRef.current) {
          const pending = pendingActionRef.current;
          pendingActionRef.current = null;
          if (pendingTimeoutRef.current) {
            window.clearTimeout(pendingTimeoutRef.current);
            pendingTimeoutRef.current = null;
          }
          ws.send(JSON.stringify(pending));
        }
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as ServerMessage;
          handleServerMessageRef.current(parsed);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (closedByUnmount) return;
        failedAttempts += 1;
        if (failedAttempts >= 2 && !roomCodeRef.current) {
          // Switch cleanly to serverless PeerJS mode if no /ws backend exists
          modeRef.current = 'p2p';
          setConnectionStatus('connected');
          if (pendingActionRef.current) {
            const pending = pendingActionRef.current;
            pendingActionRef.current = null;
            if (pendingTimeoutRef.current) {
              window.clearTimeout(pendingTimeoutRef.current);
              pendingTimeoutRef.current = null;
            }
            const client = getOrCreatePeerRoom();
            client.setLocalStream(localCameraStreamRef.current);
            if (pending.type === 'room:create') {
              void client.createRoom(
                {
                  displayName: pending.displayName,
                  isMuted: pending.isMuted,
                  isCameraOff: pending.isCameraOff,
                  isScreenSharing: false,
                  avatarHue: avatarHueRef.current,
                },
                pending.customCode,
              );
            } else if (pending.type === 'room:join') {
              client.joinRoom(pending.code, {
                displayName: pending.displayName,
                isMuted: pending.isMuted,
                isCameraOff: pending.isCameraOff,
                isScreenSharing: false,
                avatarHue: avatarHueRef.current,
              });
            }
          }
          return;
        }
        setConnectionStatus('disconnected');
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pendingTimeoutRef.current) window.clearTimeout(pendingTimeoutRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      peerRoomRef.current?.destroy();
      peerRoomRef.current = null;
      closeAllPeerConnections();
      if (localCameraStreamRef.current) {
        localCameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [closeAllPeerConnections, getOrCreatePeerRoom]);

  const queueOrSendCallAction = useCallback(
    (payload: ClientMessage, target: 'create' | 'join') => {
      if (pendingTimeoutRef.current) {
        window.clearTimeout(pendingTimeoutRef.current);
        pendingTimeoutRef.current = null;
      }

      const sent = sendSignal(payload);
      if (sent) {
        pendingActionRef.current = null;
        return;
      }

      // Queue until WebSocket connects (with timeout so button never spins forever)
      pendingActionRef.current = payload;
      pendingTimeoutRef.current = window.setTimeout(() => {
        if (pendingActionRef.current === payload) {
          pendingActionRef.current = null;
          setIsJoining(false);
          const message = window.location.hostname.endsWith('.github.io')
            ? 'Live calling requires the callingtime server (GitHub Pages only hosts static files). Open the hosted app URL to start or join calls.'
            : 'Unable to reach the calling server. Check your connection and try again.';
          if (target === 'create') {
            setCreateError(message);
          } else {
            setJoinError(message);
          }
        }
      }, 6000);
    },
    [sendSignal],
  );

  const startCall = useCallback(
    (customCode?: string) => {
      setCreateError(null);
      setJoinError(null);
      if (customCode && !/^\d{4}$/.test(customCode)) {
        setCreateError('Custom code must be exactly 4 digits.');
        return;
      }
      setIsJoining(true);
      void ensureLocalMedia();
      const name = displayName.trim() || 'Guest';

      if (modeRef.current === 'p2p') {
        const client = getOrCreatePeerRoom();
        client.setLocalStream(localCameraStreamRef.current);
        void client.createRoom(
          {
            displayName: name,
            isMuted: isMutedRef.current,
            isCameraOff: isCameraOffRef.current,
            isScreenSharing: false,
            avatarHue,
          },
          customCode || undefined,
        );
        return;
      }

      queueOrSendCallAction(
        {
          type: 'room:create',
          displayName: name,
          customCode: customCode || undefined,
          isMuted: isMutedRef.current,
          isCameraOff: isCameraOffRef.current,
        },
        'create',
      );
    },
    [avatarHue, displayName, ensureLocalMedia, getOrCreatePeerRoom, queueOrSendCallAction],
  );

  const joinCall = useCallback(
    (code: string) => {
      setJoinError(null);
      setCreateError(null);
      const cleaned = code.replace(/\D/g, '').slice(0, 4);
      if (cleaned.length !== 4) {
        setJoinError('Enter a 4-digit call code to join.');
        return;
      }
      setIsJoining(true);
      void ensureLocalMedia();
      const name = displayName.trim() || 'Guest';

      if (modeRef.current === 'p2p') {
        const client = getOrCreatePeerRoom();
        client.setLocalStream(localCameraStreamRef.current);
        client.joinRoom(cleaned, {
          displayName: name,
          isMuted: isMutedRef.current,
          isCameraOff: isCameraOffRef.current,
          isScreenSharing: false,
          avatarHue,
        });
        return;
      }

      queueOrSendCallAction(
        {
          type: 'room:join',
          code: cleaned,
          displayName: name,
          isMuted: isMutedRef.current,
          isCameraOff: isCameraOffRef.current,
        },
        'join',
      );
    },
    [avatarHue, displayName, ensureLocalMedia, getOrCreatePeerRoom, queueOrSendCallAction],
  );

  const leaveCall = useCallback(() => {
    void stopScreenShareInternal(false);
    if (modeRef.current === 'p2p') {
      peerRoomRef.current?.destroy();
      peerRoomRef.current = null;
    } else {
      sendSignal({ type: 'room:leave' });
      closeAllPeerConnections();
    }
    setRoomCode(null);
    setSelfId(null);
    setCallStartedAt(null);
    setRemotePeers([]);
    setChatMessages([]);
    setRenameError(null);
  }, [closeAllPeerConnections, sendSignal, stopScreenShareInternal]);

  const renameCode = useCallback(
    (newCode: string): boolean => {
      const cleaned = newCode.replace(/\D/g, '').slice(0, 4);
      if (cleaned.length !== 4) {
        setRenameError('Custom code must be exactly 4 digits.');
        return false;
      }
      setRenameError(null);
      if (modeRef.current === 'p2p') {
        void peerRoomRef.current?.renameCode(cleaned);
        return true;
      }
      return sendSignal({ type: 'room:rename-code', newCode: cleaned });
    },
    [sendSignal],
  );

  const toggleMute = useCallback(async () => {
    let stream = localCameraStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) {
      stream = await ensureLocalMedia();
    }
    const nextMuted = !isMutedRef.current;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (stream) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    if (roomCodeRef.current) {
      if (modeRef.current === 'p2p') {
        peerRoomRef.current?.updateSelfState({ isMuted: nextMuted });
      } else {
        sendSignal({ type: 'peer:state', isMuted: nextMuted });
      }
    }
  }, [ensureLocalMedia, sendSignal]);

  const toggleCamera = useCallback(async () => {
    let stream = localCameraStreamRef.current;
    const nextOff = !isCameraOffRef.current;
    if (!nextOff && (!stream || stream.getVideoTracks().length === 0)) {
      stream = await ensureLocalMedia();
    }
    setIsCameraOff(nextOff);
    isCameraOffRef.current = nextOff;
    if (stream) {
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !nextOff;
      });
    }
    if (roomCodeRef.current) {
      if (modeRef.current === 'p2p') {
        peerRoomRef.current?.updateSelfState({ isCameraOff: nextOff });
      } else {
        sendSignal({ type: 'peer:state', isCameraOff: nextOff });
      }
    }
  }, [ensureLocalMedia, sendSignal]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharingRef.current) {
      await stopScreenShareInternal(true);
      pushToast('Screen sharing stopped', 'neutral');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      pushToast('Screen sharing is not supported in this browser.', 'error');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' } as MediaTrackConstraints,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        displayStream.getTracks().forEach((t) => t.stop());
        return;
      }

      localScreenStreamRef.current = displayStream;
      setLocalScreenStream(displayStream);
      setIsScreenSharing(true);
      isScreenSharingRef.current = true;

      screenTrack.onended = () => {
        void stopScreenShareInternal(true);
      };

      if (modeRef.current === 'p2p') {
        peerRoomRef.current?.replaceOutgoingVideoTrack(screenTrack);
        if (roomCodeRef.current) {
          peerRoomRef.current?.updateSelfState({ isScreenSharing: true });
        }
        pushToast('You are sharing your screen', 'success');
        return;
      }

      for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
          try {
            const offer = await pc.createOffer();
            if (pc.signalingState !== 'closed') {
              await pc.setLocalDescription(offer);
              if (pc.localDescription) {
                sendSignal({
                  type: 'signal:offer',
                  targetPeerId: peerId,
                  payload: pc.localDescription.toJSON(),
                });
              }
            }
          } catch {
            // ignore renegotiation error
          }
        }
      }

      if (roomCodeRef.current) {
        sendSignal({ type: 'peer:state', isScreenSharing: true });
      }
      pushToast('You are sharing your screen', 'success');
    } catch (err) {
      const error = err as { name?: string };
      if (error?.name !== 'NotAllowedError' && error?.name !== 'AbortError') {
        pushToast('Could not start screen sharing.', 'error');
      }
    }
  }, [pushToast, sendSignal, stopScreenShareInternal]);

  const sendChatMessage = useCallback(
    (text: string): boolean => {
      const trimmed = text.trim();
      if (!trimmed || !roomCodeRef.current) return false;
      if (modeRef.current === 'p2p') {
        return Boolean(peerRoomRef.current?.sendChat(trimmed));
      }
      return sendSignal({ type: 'chat:send', text: trimmed.slice(0, 500) });
    },
    [sendSignal],
  );

  const localDisplayStream = isScreenSharing && localScreenStream ? localScreenStream : localCameraStream;

  return {
    displayName,
    setDisplayName,
    roomCode,
    selfId,
    avatarHue,
    callStartedAt,
    connectionStatus,
    isMuted,
    isCameraOff,
    isScreenSharing,
    isLocalSpeaking,
    mediaNotice,
    localCameraStream,
    localScreenStream,
    localDisplayStream,
    remotePeers,
    chatMessages,
    isJoining,
    createError,
    joinError,
    renameError,
    setCreateError,
    setJoinError,
    setRenameError,
    toasts,
    pushToast,
    startCall,
    joinCall,
    leaveCall,
    renameCode,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    sendChatMessage,
  };
}
