export interface PeerInfo {
  id: string;
  displayName: string;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
  avatarHue: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  avatarHue: number;
  text: string;
  timestamp: number;
}

export interface RemotePeer extends PeerInfo {
  stream: MediaStream | null;
  connectionState: RTCPeerConnectionState;
}

export type ServerMessage =
  | {
      type: 'room:joined';
      code: string;
      selfId: string;
      peers: PeerInfo[];
      avatarHue: number;
      chatHistory: ChatMessage[];
    }
  | {
      type: 'room:code-changed';
      code: string;
      changedByName: string;
    }
  | {
      type: 'room:error';
      message: string;
      context?: 'create' | 'join' | 'rename';
    }
  | {
      type: 'peer:joined';
      peer: PeerInfo;
    }
  | {
      type: 'peer:updated';
      peer: PeerInfo;
    }
  | {
      type: 'peer:left';
      peerId: string;
    }
  | {
      type: 'chat:message';
      message: ChatMessage;
    }
  | {
      type: 'signal:offer';
      fromPeerId: string;
      payload: RTCSessionDescriptionInit;
    }
  | {
      type: 'signal:answer';
      fromPeerId: string;
      payload: RTCSessionDescriptionInit;
    }
  | {
      type: 'signal:ice';
      fromPeerId: string;
      payload: RTCIceCandidateInit;
    }
  | {
      type: 'pong';
    };

export type ClientMessage =
  | {
      type: 'room:create';
      displayName: string;
      customCode?: string;
      isMuted: boolean;
      isCameraOff: boolean;
    }
  | {
      type: 'room:join';
      code: string;
      displayName: string;
      isMuted: boolean;
      isCameraOff: boolean;
    }
  | {
      type: 'room:rename-code';
      newCode: string;
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'peer:state';
      isMuted?: boolean;
      isCameraOff?: boolean;
      isScreenSharing?: boolean;
      displayName?: string;
    }
  | {
      type: 'chat:send';
      text: string;
    }
  | {
      type: 'signal:offer';
      targetPeerId: string;
      payload: RTCSessionDescriptionInit;
    }
  | {
      type: 'signal:answer';
      targetPeerId: string;
      payload: RTCSessionDescriptionInit;
    }
  | {
      type: 'signal:ice';
      targetPeerId: string;
      payload: RTCIceCandidateInit;
    }
  | {
      type: 'ping';
    };

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}
