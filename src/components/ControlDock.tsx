import {
  MessageSquare,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';

interface ControlDockProps {
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  isChatOpen: boolean;
  isParticipantsOpen: boolean;
  participantCount: number;
  unreadCount: number;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onToggleChat: () => void;
  onToggleParticipants: () => void;
  onLeaveCall: () => void;
}

export function ControlDock({
  isMuted,
  isCameraOff,
  isScreenSharing,
  isChatOpen,
  isParticipantsOpen,
  participantCount,
  unreadCount,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
  onToggleChat,
  onToggleParticipants,
  onLeaveCall,
}: ControlDockProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-4 pt-2 sm:pb-6">
      <nav
        aria-label="Call controls"
        className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 rounded-2xl bg-[#151821]/92 px-2.5 py-2 sm:px-3.5 sm:py-2.5 ring-1 ring-white/12 backdrop-blur-xl shadow-2xl shadow-black/50"
      >
        {/* Mute / Unmute */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={isMuted}
          className={`flex min-h-[48px] min-w-[48px] sm:min-w-[82px] flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-3 sm:px-3.5 text-xs sm:text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0 ${
            isMuted
              ? 'bg-red-600/90 text-white hover:bg-red-500'
              : 'bg-white/10 text-white hover:bg-white/18'
          }`}
        >
          {isMuted ? (
            <MicOff className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          ) : (
            <Mic className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
        </button>

        {/* Camera On / Off */}
        <button
          type="button"
          onClick={onToggleCamera}
          aria-pressed={isCameraOff}
          className={`flex min-h-[48px] min-w-[48px] sm:min-w-[104px] flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-3 sm:px-3.5 text-xs sm:text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0 ${
            isCameraOff
              ? 'bg-red-600/90 text-white hover:bg-red-500'
              : 'bg-white/10 text-white hover:bg-white/18'
          }`}
        >
          {isCameraOff ? (
            <VideoOff className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          ) : (
            <Video className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{isCameraOff ? 'Cam On' : 'Cam Off'}</span>
        </button>

        {/* Screen Share / Unscreenshare */}
        <button
          type="button"
          onClick={onToggleScreenShare}
          aria-pressed={isScreenSharing}
          className={`flex min-h-[48px] min-w-[48px] sm:min-w-[118px] flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-3 sm:px-3.5 text-xs sm:text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0 ${
            isScreenSharing
              ? 'bg-emerald-600 text-white hover:bg-emerald-500'
              : 'bg-white/10 text-white hover:bg-white/18'
          }`}
        >
          {isScreenSharing ? (
            <MonitorOff className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          ) : (
            <MonitorUp className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{isScreenSharing ? 'Stop Share' : 'Share'}</span>
        </button>

        <div className="mx-0.5 hidden h-7 w-px bg-white/12 sm:block" aria-hidden="true" />

        {/* Participants sidebar toggle */}
        <button
          type="button"
          onClick={onToggleParticipants}
          aria-pressed={isParticipantsOpen}
          aria-label={`Participants (${participantCount})`}
          className={`relative flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0 ${
            isParticipantsOpen
              ? 'bg-white text-[#0b0d12] hover:bg-white/90'
              : 'bg-white/10 text-white hover:bg-white/18'
          }`}
        >
          <Users className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          <span className="hidden md:inline tabular-nums">{participantCount}</span>
        </button>

        {/* Chat drawer toggle */}
        <button
          type="button"
          onClick={onToggleChat}
          aria-pressed={isChatOpen}
          aria-label={unreadCount > 0 ? `Chat (${unreadCount} unread)` : 'Chat'}
          className={`relative flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap shrink-0 ${
            isChatOpen
              ? 'bg-white text-[#0b0d12] hover:bg-white/90'
              : 'bg-white/10 text-white hover:bg-white/18'
          }`}
        >
          <MessageSquare className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">Chat</span>
          {!isChatOpen && unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[11px] font-semibold text-[#051a0d] tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {/* End Call */}
        <button
          type="button"
          onClick={onLeaveCall}
          aria-label="End call"
          className="ml-1 flex min-h-[48px] min-w-[52px] sm:min-w-[84px] items-center justify-center gap-2 rounded-xl bg-red-600 px-3.5 sm:px-4 text-sm font-semibold text-white transition-all duration-150 hover:bg-red-500 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 whitespace-nowrap shrink-0"
        >
          <PhoneOff className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">End</span>
        </button>
      </nav>
    </div>
  );
}
