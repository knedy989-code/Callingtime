import { CallStage } from './components/CallStage';
import { LobbyView } from './components/LobbyView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useCallingTime } from './hooks/useCallingTime';

export default function App() {
  const call = useCallingTime();

  return (
    <div className="relative h-full w-full bg-[#090b0f] text-[#f4f6f9]">
      {call.roomCode ? (
        <CallStage
          roomCode={call.roomCode}
          selfId={call.selfId}
          displayName={call.displayName}
          avatarHue={call.avatarHue}
          callStartedAt={call.callStartedAt}
          isMuted={call.isMuted}
          isCameraOff={call.isCameraOff}
          isScreenSharing={call.isScreenSharing}
          isLocalSpeaking={call.isLocalSpeaking}
          mediaNotice={call.mediaNotice}
          localDisplayStream={call.localDisplayStream}
          remotePeers={call.remotePeers}
          chatMessages={call.chatMessages}
          renameError={call.renameError}
          onClearRenameError={() => call.setRenameError(null)}
          onRenameCode={call.renameCode}
          onCopySuccess={() =>
            call.pushToast(`Call code ${call.roomCode} copied`, 'success')
          }
          onToggleMute={() => void call.toggleMute()}
          onToggleCamera={() => void call.toggleCamera()}
          onToggleScreenShare={() => void call.toggleScreenShare()}
          onSendChatMessage={call.sendChatMessage}
          onLeaveCall={call.leaveCall}
        />
      ) : (
        <LobbyView
          displayName={call.displayName}
          onDisplayNameChange={call.setDisplayName}
          localStream={call.localCameraStream}
          avatarHue={call.avatarHue}
          isMuted={call.isMuted}
          isCameraOff={call.isCameraOff}
          isLocalSpeaking={call.isLocalSpeaking}
          mediaNotice={call.mediaNotice}
          isJoining={call.isJoining}
          connectionStatus={call.connectionStatus}
          createError={call.createError}
          joinError={call.joinError}
          onClearErrors={() => {
            call.setCreateError(null);
            call.setJoinError(null);
          }}
          onToggleMute={() => void call.toggleMute()}
          onToggleCamera={() => void call.toggleCamera()}
          onStartCall={(customCode) => void call.startCall(customCode)}
          onJoinCall={(code) => void call.joinCall(code)}
        />
      )}

      {/* Subtle transient notifications */}
      {call.toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-[76px] z-50 flex flex-col items-center gap-2"
        >
          {call.toasts.map((toast) => (
            <div
              key={toast.id}
              className={`animate-toast-in rounded-xl px-4 py-2 text-xs font-medium shadow-xl ring-1 backdrop-blur-md ${
                toast.tone === 'success'
                  ? 'bg-emerald-950/92 text-emerald-200 ring-emerald-500/35'
                  : toast.tone === 'error'
                    ? 'bg-red-950/92 text-red-200 ring-red-500/35'
                    : 'bg-[#171b24]/92 text-white/90 ring-white/12'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
