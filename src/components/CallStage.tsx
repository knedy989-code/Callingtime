import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import type { ChatMessage, RemotePeer } from '../types/call';
import { ChatDrawer } from './ChatDrawer';
import { ControlDock } from './ControlDock';
import { CustomCodeModal } from './CustomCodeModal';
import { ParticipantSidebar } from './ParticipantSidebar';
import { VideoTile } from './VideoTile';

interface CallStageProps {
  roomCode: string;
  selfId: string | null;
  displayName: string;
  avatarHue: number;
  callStartedAt: number | null;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  isLocalSpeaking: boolean;
  mediaNotice: string | null;
  localDisplayStream: MediaStream | null;
  remotePeers: RemotePeer[];
  chatMessages: ChatMessage[];
  renameError: string | null;
  onClearRenameError: () => void;
  onRenameCode: (newCode: string) => boolean;
  onCopySuccess: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onSendChatMessage: (text: string) => boolean;
  onLeaveCall: () => void;
}

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below for restricted iframe contexts
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CallStage({
  roomCode,
  selfId,
  displayName,
  avatarHue,
  callStartedAt,
  isMuted,
  isCameraOff,
  isScreenSharing,
  isLocalSpeaking,
  mediaNotice,
  localDisplayStream,
  remotePeers,
  chatMessages,
  renameError,
  onClearRenameError,
  onRenameCode,
  onCopySuccess,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
  onSendChatMessage,
  onLeaveCall,
}: CallStageProps) {
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [activePanel, setActivePanel] = useState<'none' | 'chat' | 'participants'>('none');
  const [lastReadCount, setLastReadCount] = useState(0);

  // Elapsed duration clock
  useEffect(() => {
    if (!callStartedAt) {
      setElapsed(0);
      return;
    }
    const tick = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - callStartedAt) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [callStartedAt]);

  // Track unread chat messages while chat drawer is closed
  useEffect(() => {
    if (activePanel === 'chat') {
      setLastReadCount(chatMessages.length);
    }
  }, [activePanel, chatMessages.length]);

  const unreadCount =
    activePanel === 'chat' ? 0 : Math.max(0, chatMessages.length - lastReadCount);

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(roomCode);
    if (ok) {
      setCopied(true);
      onCopySuccess();
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const toggleChat = () => {
    setActivePanel((prev) => (prev === 'chat' ? 'none' : 'chat'));
  };

  const toggleParticipants = () => {
    setActivePanel((prev) => (prev === 'participants' ? 'none' : 'participants'));
  };

  // Spotlight any active screen share (remote first, or local)
  const screenShareTile = useMemo(() => {
    const remoteSharing = remotePeers.find((p) => p.isScreenSharing);
    if (remoteSharing) {
      return { kind: 'remote' as const, peer: remoteSharing };
    }
    if (isScreenSharing) {
      return { kind: 'self' as const };
    }
    return null;
  }, [remotePeers, isScreenSharing]);

  const participantCount = remotePeers.length + 1;

  // Responsive unlimited-participant grid classes
  const gridLayoutClass = useMemo(() => {
    if (participantCount <= 1) return 'grid-cols-1 max-w-4xl mx-auto';
    if (participantCount === 2) return 'grid-cols-1 md:grid-cols-2';
    if (participantCount <= 4) return 'grid-cols-1 sm:grid-cols-2';
    if (participantCount <= 6) return 'grid-cols-2 lg:grid-cols-3';
    if (participantCount <= 9) return 'grid-cols-2 lg:grid-cols-3';
    return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 auto-rows-[minmax(180px,1fr)] overflow-y-auto';
  }, [participantCount]);

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#090b0f]">
      {/* Main full-bleed call area */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Minimal floating 4-digit call code pill at the top (no toolbar bar) */}
        <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-center px-3 pt-3 sm:pt-4">
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-[#141821]/88 px-3.5 py-2 ring-1 ring-white/12 backdrop-blur-xl shadow-xl shadow-black/40">
            <span className="hidden text-xs font-medium text-white/50 sm:inline">
              Code
            </span>
            <span className="font-mono text-lg sm:text-xl font-bold tracking-[0.22em] text-white tabular-nums">
              {roomCode}
            </span>

            <button
              type="button"
              onClick={() => void handleCopyCode()}
              aria-label="Copy call code"
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onClearRenameError();
                setShowCustomModal(true);
              }}
              aria-label="Set custom 4-digit call code"
              title="Set custom 4-digit code"
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white/8 px-2.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/16 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Custom</span>
            </button>

            <span className="hidden text-white/20 md:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden text-xs text-white/55 tabular-nums md:inline">
              {participantCount} {participantCount === 1 ? 'person' : 'people'}
            </span>
            <span className="hidden text-white/20 md:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden font-mono text-xs text-white/55 tabular-nums md:inline">
              {formatDuration(elapsed)}
            </span>
          </div>
        </div>

        {/* Media notice if cam/mic was unavailable */}
        {mediaNotice && (
          <div className="pointer-events-none fixed left-1/2 top-[68px] z-20 -translate-x-1/2 px-4">
            <p className="rounded-xl bg-[#181b24]/92 px-3.5 py-1.5 text-xs text-white/70 ring-1 ring-white/10 backdrop-blur-md">
              {mediaNotice}
            </p>
          </div>
        )}

        {/* Video grid / screen-share spotlight */}
        <div className="flex h-full w-full flex-col gap-3 px-3 pb-24 pt-[72px] sm:px-5 sm:pb-28 sm:pt-20">
          {screenShareTile ? (
            <div className="flex h-full min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              {/* Spotlight screen share */}
              <div className="min-h-0 flex-1">
                {screenShareTile.kind === 'self' ? (
                  <VideoTile
                    stream={localDisplayStream}
                    displayName={displayName || 'You'}
                    isSelf
                    isMuted={isMuted}
                    isCameraOff={isCameraOff}
                    isScreenSharing
                    isSpotlight
                    avatarHue={avatarHue}
                  />
                ) : (
                  <VideoTile
                    stream={screenShareTile.peer.stream}
                    displayName={screenShareTile.peer.displayName}
                    isMuted={screenShareTile.peer.isMuted}
                    isCameraOff={screenShareTile.peer.isCameraOff}
                    isScreenSharing
                    isSpotlight
                    avatarHue={screenShareTile.peer.avatarHue}
                  />
                )}
              </div>

              {/* Strip of other participants */}
              <div className="flex shrink-0 gap-2.5 overflow-x-auto lg:w-[220px] lg:flex-col lg:overflow-y-auto">
                {screenShareTile.kind !== 'self' && (
                  <div className="aspect-video w-[180px] shrink-0 lg:w-full">
                    <VideoTile
                      stream={localDisplayStream}
                      displayName={displayName || 'You'}
                      isSelf
                      isMuted={isMuted}
                      isCameraOff={isCameraOff}
                      isSpeaking={isLocalSpeaking}
                      avatarHue={avatarHue}
                    />
                  </div>
                )}
                {remotePeers
                  .filter(
                    (p) =>
                      screenShareTile.kind !== 'remote' || p.id !== screenShareTile.peer.id,
                  )
                  .map((peer) => (
                    <div
                      key={peer.id}
                      className="aspect-video w-[180px] shrink-0 lg:w-full"
                    >
                      <VideoTile
                        stream={peer.stream}
                        displayName={peer.displayName}
                        isMuted={peer.isMuted}
                        isCameraOff={peer.isCameraOff}
                        isScreenSharing={peer.isScreenSharing}
                        avatarHue={peer.avatarHue}
                      />
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            <div className={`grid h-full min-h-0 w-full flex-1 gap-3 ${gridLayoutClass}`}>
              {/* Self tile */}
              <div className="min-h-[180px] w-full">
                <VideoTile
                  stream={localDisplayStream}
                  displayName={displayName || 'You'}
                  isSelf
                  isMuted={isMuted}
                  isCameraOff={isCameraOff}
                  isScreenSharing={isScreenSharing}
                  isSpeaking={isLocalSpeaking}
                  avatarHue={avatarHue}
                />
              </div>

              {/* Remote peers (no limit) */}
              {remotePeers.map((peer) => (
                <div key={peer.id} className="min-h-[180px] w-full">
                  <VideoTile
                    stream={peer.stream}
                    displayName={peer.displayName}
                    isMuted={peer.isMuted}
                    isCameraOff={peer.isCameraOff}
                    isScreenSharing={peer.isScreenSharing}
                    avatarHue={peer.avatarHue}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Side Drawer (Chat OR Participants) */}
      {activePanel !== 'none' && (
        <div className="fixed inset-y-0 right-0 z-40 w-full sm:relative sm:z-auto sm:w-auto">
          {activePanel === 'chat' ? (
            <ChatDrawer
              messages={chatMessages}
              selfId={selfId}
              onSendMessage={onSendChatMessage}
              onClose={() => setActivePanel('none')}
            />
          ) : (
            <ParticipantSidebar
              selfName={displayName || 'You'}
              selfAvatarHue={avatarHue}
              selfMuted={isMuted}
              selfCameraOff={isCameraOff}
              selfScreenSharing={isScreenSharing}
              remotePeers={remotePeers}
              onClose={() => setActivePanel('none')}
            />
          )}
        </div>
      )}

      {/* Floating bottom Control Dock */}
      <ControlDock
        isMuted={isMuted}
        isCameraOff={isCameraOff}
        isScreenSharing={isScreenSharing}
        isChatOpen={activePanel === 'chat'}
        isParticipantsOpen={activePanel === 'participants'}
        participantCount={participantCount}
        unreadCount={unreadCount}
        onToggleMute={onToggleMute}
        onToggleCamera={onToggleCamera}
        onToggleScreenShare={onToggleScreenShare}
        onToggleChat={toggleChat}
        onToggleParticipants={toggleParticipants}
        onLeaveCall={onLeaveCall}
      />

      {/* Custom 4-digit code modal */}
      {showCustomModal && (
        <CustomCodeModal
          currentCode={roomCode}
          serverError={renameError}
          onClearError={onClearRenameError}
          onSubmit={onRenameCode}
          onClose={() => setShowCustomModal(false)}
        />
      )}
    </div>
  );
}
