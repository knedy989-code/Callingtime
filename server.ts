import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distPath = path.resolve(__dirname, 'dist');
const isProduction =
  process.env.NODE_ENV === 'production' ||
  (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distPath));

const CODE_REGEX = /^\d{4}$/;
const MAX_DISPLAY_NAME_LEN = 40;
const MAX_CHAT_LEN = 500;
const MAX_CHAT_HISTORY = 200;
const MAX_PAYLOAD_BYTES = 256 * 1024;
const AVATAR_HUES = [152, 204, 224, 268, 340, 28, 44, 178, 190, 310];

interface ChatMessageRecord {
  id: string;
  senderId: string;
  senderName: string;
  avatarHue: number;
  text: string;
  timestamp: number;
}

interface RoomState {
  peers: Map<string, PeerRecord>;
  chatHistory: ChatMessageRecord[];
}

interface PeerRecord {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  displayName: string;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
  avatarHue: number;
  lastActionAt: number;
  lastRenameAt: number;
  lastChatAt: number;
  isAlive: boolean;
}

interface PublicPeer {
  id: string;
  displayName: string;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
  avatarHue: number;
}

// Authoritative in-memory signaling state: 4-digit code -> RoomState
const rooms = new Map<string, RoomState>();
const peers = new Map<string, PeerRecord>();

function toPublicPeer(peer: PeerRecord): PublicPeer {
  return {
    id: peer.id,
    displayName: peer.displayName,
    isMuted: peer.isMuted,
    isCameraOff: peer.isCameraOff,
    isScreenSharing: peer.isScreenSharing,
    joinedAt: peer.joinedAt,
    avatarHue: peer.avatarHue,
  };
}

function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Guest';
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_DISPLAY_NAME_LEN);
  return cleaned.length > 0 ? cleaned : 'Guest';
}

function sanitizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return CODE_REGEX.test(trimmed) ? trimmed : null;
}

function generateUniqueCode(): string | null {
  if (rooms.size >= 10000) return null;
  for (let attempt = 0; attempt < 250; attempt += 1) {
    const candidate = crypto.randomInt(0, 10000).toString().padStart(4, '0');
    if (!rooms.has(candidate)) {
      return candidate;
    }
  }
  for (let n = 0; n < 10000; n += 1) {
    const candidate = n.toString().padStart(4, '0');
    if (!rooms.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(
  code: string,
  payload: Record<string, unknown>,
  excludePeerId?: string,
): void {
  const room = rooms.get(code);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const [peerId, member] of room.peers.entries()) {
    if (peerId === excludePeerId) continue;
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(serialized);
    }
  }
}

function leaveCurrentRoom(peer: PeerRecord): void {
  const code = peer.roomCode;
  if (!code) return;
  peer.roomCode = null;
  const room = rooms.get(code);
  if (!room) return;
  room.peers.delete(peer.id);
  if (room.peers.size === 0) {
    rooms.delete(code);
  } else {
    broadcastToRoom(code, {
      type: 'peer:left',
      peerId: peer.id,
    });
  }
}

function createRoomAndJoin(
  peer: PeerRecord,
  displayName: string,
  isMuted: boolean,
  isCameraOff: boolean,
  requestedCode?: unknown,
): void {
  let code: string | null = null;
  if (typeof requestedCode === 'string' && requestedCode.trim().length > 0) {
    const valid = sanitizeCode(requestedCode);
    if (!valid) {
      sendJson(peer.ws, {
        type: 'room:error',
        context: 'create',
        message: 'Custom code must be exactly 4 digits (0000–9999).',
      });
      return;
    }
    if (rooms.has(valid)) {
      sendJson(peer.ws, {
        type: 'room:error',
        context: 'create',
        message: `Code ${valid} is already in use. Choose another 4-digit code or leave it blank.`,
      });
      return;
    }
    code = valid;
  } else {
    code = generateUniqueCode();
  }

  if (!code) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'create',
      message: 'Unable to allocate a 4-digit call code right now. Please try again.',
    });
    return;
  }

  leaveCurrentRoom(peer);
  peer.displayName = displayName;
  peer.isMuted = isMuted;
  peer.isCameraOff = isCameraOff;
  peer.isScreenSharing = false;
  peer.joinedAt = Date.now();
  peer.roomCode = code;

  const room: RoomState = {
    peers: new Map<string, PeerRecord>(),
    chatHistory: [],
  };
  room.peers.set(peer.id, peer);
  rooms.set(code, room);

  sendJson(peer.ws, {
    type: 'room:joined',
    code,
    selfId: peer.id,
    peers: [],
    avatarHue: peer.avatarHue,
    chatHistory: [],
  });
}

function joinExistingRoom(
  peer: PeerRecord,
  rawCode: unknown,
  displayName: string,
  isMuted: boolean,
  isCameraOff: boolean,
): void {
  const code = sanitizeCode(rawCode);
  if (!code) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'join',
      message: 'Enter a valid 4-digit call code.',
    });
    return;
  }

  const room = rooms.get(code);
  if (!room || room.peers.size === 0) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'join',
      message: `No active call found for code ${code}. Double-check the code or start a new call.`,
    });
    return;
  }

  leaveCurrentRoom(peer);
  const existingPeers = Array.from(room.peers.values()).map(toPublicPeer);

  peer.displayName = displayName;
  peer.isMuted = isMuted;
  peer.isCameraOff = isCameraOff;
  peer.isScreenSharing = false;
  peer.joinedAt = Date.now();
  peer.roomCode = code;
  room.peers.set(peer.id, peer);

  sendJson(peer.ws, {
    type: 'room:joined',
    code,
    selfId: peer.id,
    peers: existingPeers,
    avatarHue: peer.avatarHue,
    chatHistory: room.chatHistory,
  });

  broadcastToRoom(
    code,
    {
      type: 'peer:joined',
      peer: toPublicPeer(peer),
    },
    peer.id,
  );
}

function renameRoomCode(peer: PeerRecord, rawNewCode: unknown): void {
  const currentCode = peer.roomCode;
  if (!currentCode) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'rename',
      message: 'Start or join a call before customizing the code.',
    });
    return;
  }

  const newCode = sanitizeCode(rawNewCode);
  if (!newCode) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'rename',
      message: 'Code must be exactly 4 digits (0000–9999).',
    });
    return;
  }

  if (newCode === currentCode) {
    sendJson(peer.ws, {
      type: 'room:code-changed',
      code: newCode,
      changedByName: peer.displayName,
    });
    return;
  }

  if (rooms.has(newCode)) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'rename',
      message: `Code ${newCode} is already in use by another call.`,
    });
    return;
  }

  const room = rooms.get(currentCode);
  if (!room) {
    sendJson(peer.ws, {
      type: 'room:error',
      context: 'rename',
      message: 'This call is no longer active.',
    });
    return;
  }

  rooms.delete(currentCode);
  rooms.set(newCode, room);
  for (const member of room.peers.values()) {
    member.roomCode = newCode;
  }

  broadcastToRoom(newCode, {
    type: 'room:code-changed',
    code: newCode,
    changedByName: peer.displayName,
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rooms/:code/check', (req, res) => {
    const code = sanitizeCode(req.params.code);
    if (!code) {
      res.status(400).json({ valid: false, inUse: false, participantCount: 0 });
      return;
    }
    const room = rooms.get(code);
    res.json({
      valid: true,
      inUse: Boolean(room && room.peers.size > 0),
      participantCount: room ? room.peers.size : 0,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws: WebSocket) => {
    const id = crypto.randomUUID();
    const peer: PeerRecord = {
      id,
      ws,
      roomCode: null,
      displayName: 'Guest',
      isMuted: false,
      isCameraOff: false,
      isScreenSharing: false,
      joinedAt: Date.now(),
      avatarHue: AVATAR_HUES[crypto.randomInt(0, AVATAR_HUES.length)],
      lastActionAt: 0,
      lastRenameAt: 0,
      lastChatAt: 0,
      isAlive: true,
    };
    peers.set(id, peer);

    ws.on('pong', () => {
      peer.isAlive = true;
    });

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(data.toString());
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return;
        }
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'ping') {
        sendJson(ws, { type: 'pong' });
        return;
      }

      if (type === 'room:create') {
        const now = Date.now();
        if (now - peer.lastActionAt < 250) return;
        peer.lastActionAt = now;
        createRoomAndJoin(
          peer,
          sanitizeDisplayName(msg.displayName),
          Boolean(msg.isMuted),
          Boolean(msg.isCameraOff),
          msg.customCode,
        );
        return;
      }

      if (type === 'room:join') {
        const now = Date.now();
        if (now - peer.lastActionAt < 250) return;
        peer.lastActionAt = now;
        joinExistingRoom(
          peer,
          msg.code,
          sanitizeDisplayName(msg.displayName),
          Boolean(msg.isMuted),
          Boolean(msg.isCameraOff),
        );
        return;
      }

      if (type === 'room:rename-code') {
        const now = Date.now();
        if (now - peer.lastRenameAt < 200) return;
        peer.lastRenameAt = now;
        renameRoomCode(peer, msg.newCode);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(peer);
        return;
      }

      if (type === 'peer:state') {
        if (typeof msg.isMuted === 'boolean') peer.isMuted = msg.isMuted;
        if (typeof msg.isCameraOff === 'boolean') peer.isCameraOff = msg.isCameraOff;
        if (typeof msg.isScreenSharing === 'boolean') peer.isScreenSharing = msg.isScreenSharing;
        if (typeof msg.displayName === 'string') {
          peer.displayName = sanitizeDisplayName(msg.displayName);
        }
        if (peer.roomCode) {
          broadcastToRoom(
            peer.roomCode,
            {
              type: 'peer:updated',
              peer: toPublicPeer(peer),
            },
            peer.id,
          );
        }
        return;
      }

      if (type === 'chat:send') {
        if (!peer.roomCode || typeof msg.text !== 'string') return;
        const now = Date.now();
        if (now - peer.lastChatAt < 120) return;
        const cleaned = msg.text.replace(/\r\n/g, '\n').trim().slice(0, MAX_CHAT_LEN);
        if (!cleaned) return;
        peer.lastChatAt = now;

        const room = rooms.get(peer.roomCode);
        if (!room) return;
        const chatMsg: ChatMessageRecord = {
          id: crypto.randomUUID(),
          senderId: peer.id,
          senderName: peer.displayName,
          avatarHue: peer.avatarHue,
          text: cleaned,
          timestamp: now,
        };
        room.chatHistory.push(chatMsg);
        if (room.chatHistory.length > MAX_CHAT_HISTORY) {
          room.chatHistory.splice(0, room.chatHistory.length - MAX_CHAT_HISTORY);
        }
        broadcastToRoom(peer.roomCode, {
          type: 'chat:message',
          message: chatMsg,
        });
        return;
      }

      if (
        (type === 'signal:offer' || type === 'signal:answer' || type === 'signal:ice') &&
        peer.roomCode &&
        typeof msg.targetPeerId === 'string' &&
        msg.payload &&
        typeof msg.payload === 'object'
      ) {
        const room = rooms.get(peer.roomCode);
        const target = room?.peers.get(msg.targetPeerId);
        if (target && target.id !== peer.id && target.ws.readyState === WebSocket.OPEN) {
          sendJson(target.ws, {
            type,
            fromPeerId: peer.id,
            payload: msg.payload as Record<string, unknown>,
          });
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(peer);
      peers.delete(id);
    });

    ws.on('error', () => {
      leaveCurrentRoom(peer);
      peers.delete(id);
    });
  });

  // Periodic keepalive heartbeat
  const heartbeat = setInterval(() => {
    for (const peer of peers.values()) {
      if (!peer.isAlive) {
        peer.ws.terminate();
        continue;
      }
      peer.isAlive = false;
      peer.ws.ping();
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`callingtime listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start callingtime server:', err);
  process.exit(1);
});
