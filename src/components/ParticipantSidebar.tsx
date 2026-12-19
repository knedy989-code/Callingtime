import { Mic, MicOff, MonitorUp, Video, VideoOff, X } from 'lucide-react';
import type { RemotePeer } from '../types/call';

interface ParticipantEntry {
  id: string;
  displayName: string;
  isSelf: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  avatarHue: number;
}

interface ParticipantSidebarProps {
  selfName: string;
  selfAvatarHue: number;
  selfMuted: boolean;
  selfCameraOff: boolean;
  selfScreenSharing: boolean;
  remotePeers: RemotePeer[];
  onClose: () => void;
}

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'G';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function ParticipantSidebar({
  selfName,
  selfAvatarHue,
  selfMuted,
  selfCameraOff,
  selfScreenSharing,
  remotePeers,
  onClose,
}: ParticipantSidebarProps) {
  const participants: ParticipantEntry[] = [
    {
      id: 'self',
      displayName: selfName || 'Guest',
      isSelf: true,
      isMuted: selfMuted,
      isCameraOff: selfCameraOff,
      isScreenSharing: selfScreenSharing,
      avatarHue: selfAvatarHue,
    },
    ...remotePeers.map((peer) => ({
      id: peer.id,
      displayName: peer.displayName,
      isSelf: false,
      isMuted: peer.isMuted,
      isCameraOff: peer.isCameraOff,
      isScreenSharing: peer.isScreenSharing,
      avatarHue: peer.avatarHue,
    })),
  ];

  return (
    <aside
      aria-label="Participants"
      className="flex h-full w-full sm:w-[300px] shrink-0 flex-col bg-[#11141b] ring-1 ring-white/10"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/8 px-4">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display text-base font-semibold text-white">People</h2>
          <span className="text-xs text-white/45 tabular-nums">
            {participants.length} in call
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse participant list"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <ul className="flex-1 overflow-y-auto divide-y divide-white/6">
        {participants.map((person) => (
          <li
            key={person.id}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-semibold text-white ring-1 ring-white/15"
                style={{ backgroundColor: `hsl(${person.avatarHue} 42% 32%)` }}
              >
                {getInitials(person.displayName)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">
                  {person.displayName}
                  {person.isSelf && (
                    <span className="ml-1.5 font-normal text-white/45">(You)</span>
                  )}
                </p>
                {person.isScreenSharing && (
                  <p className="flex items-center gap-1 text-xs text-emerald-400">
                    <MonitorUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Sharing screen
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span
                title={person.isMuted ? 'Microphone muted' : 'Microphone on'}
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  person.isMuted
                    ? 'bg-red-500/15 text-red-400'
                    : 'bg-white/8 text-emerald-400'
                }`}
              >
                {person.isMuted ? (
                  <MicOff className="h-3.5 w-3.5" aria-label="Microphone muted" />
                ) : (
                  <Mic className="h-3.5 w-3.5" aria-label="Microphone on" />
                )}
              </span>

              <span
                title={person.isCameraOff ? 'Camera off' : 'Camera on'}
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  person.isCameraOff
                    ? 'bg-red-500/15 text-red-400'
                    : 'bg-white/8 text-emerald-400'
                }`}
              >
                {person.isCameraOff ? (
                  <VideoOff className="h-3.5 w-3.5" aria-label="Camera off" />
                ) : (
                  <Video className="h-3.5 w-3.5" aria-label="Camera on" />
                )}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
