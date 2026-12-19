import { useEffect, useRef } from 'react';
import { MicOff, MonitorUp, VideoOff } from 'lucide-react';

interface VideoTileProps {
  stream: MediaStream | null;
  displayName: string;
  isSelf?: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing?: boolean;
  isSpeaking?: boolean;
  avatarHue: number;
  isSpotlight?: boolean;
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

export function VideoTile({
  stream,
  displayName,
  isSelf = false,
  isMuted,
  isCameraOff,
  isScreenSharing = false,
  isSpeaking = false,
  avatarHue,
  isSpotlight = false,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      el.play().catch(() => undefined);
    }
  }, [stream]);

  const hasVideoTrack = Boolean(
    stream && stream.getVideoTracks().some((t) => t.readyState === 'live'),
  );
  const showVideo = hasVideoTrack && (isScreenSharing || !isCameraOff);
  const label = isSelf ? `${displayName || 'You'} (You)` : displayName || 'Guest';

  return (
    <div
      className={`relative h-full w-full overflow-hidden rounded-2xl bg-[#13161d] ring-1 ring-white/10 transition-shadow duration-200 ${
        isSpeaking && !isMuted ? 'speaking-active' : ''
      }`}
    >
      {/* Live video or screen share */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isSelf}
        className={`h-full w-full transition-opacity duration-200 ${
          isScreenSharing || isSpotlight ? 'object-contain bg-[#090b0f]' : 'object-cover'
        } ${isSelf && !isScreenSharing ? '-scale-x-100' : ''} ${
          showVideo ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Camera-off avatar fallback */}
      {!showVideo && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-3"
          style={{
            background: `radial-gradient(circle at 50% 42%, hsl(${avatarHue} 28% 20% / 0.85), #11141b 72%)`,
          }}
        >
          <div
            className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-full font-display text-2xl sm:text-3xl font-semibold text-white ring-1 ring-white/15"
            style={{
              backgroundColor: `hsl(${avatarHue} 42% 32%)`,
            }}
          >
            {getInitials(displayName)}
          </div>
          {isCameraOff && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-white/60">
              <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
              Camera off
            </span>
          )}
        </div>
      )}

      {/* Bottom measured gradient scrim for crisp name & state legibility */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3.5 pb-3 pt-10">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-white">
            {label}
          </span>
          {isScreenSharing && (
            <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-400">
              <MonitorUp className="h-3.5 w-3.5" aria-hidden="true" />
              Sharing
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isMuted && (
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full bg-red-600/90 text-white"
              title="Microphone muted"
            >
              <MicOff className="h-3.5 w-3.5" aria-label="Muted" />
            </span>
          )}
          {isCameraOff && !isScreenSharing && (
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-white/90"
              title="Camera off"
            >
              <VideoOff className="h-3.5 w-3.5" aria-label="Camera off" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
