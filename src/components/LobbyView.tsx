import { useState } from 'react';
import {
  ArrowRight,
  Mic,
  MicOff,
  SlidersHorizontal,
  Video,
  VideoOff,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { VideoTile } from './VideoTile';

interface LobbyViewProps {
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  localStream: MediaStream | null;
  avatarHue: number;
  isMuted: boolean;
  isCameraOff: boolean;
  isLocalSpeaking: boolean;
  mediaNotice: string | null;
  isJoining: boolean;
  connectionStatus: 'connecting' | 'connected' | 'disconnected';
  createError: string | null;
  joinError: string | null;
  onClearErrors: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onStartCall: (customCode?: string) => void;
  onJoinCall: (code: string) => void;
}

export function LobbyView({
  displayName,
  onDisplayNameChange,
  localStream,
  avatarHue,
  isMuted,
  isCameraOff,
  isLocalSpeaking,
  mediaNotice,
  isJoining,
  connectionStatus,
  createError,
  joinError,
  onClearErrors,
  onToggleMute,
  onToggleCamera,
  onStartCall,
  onJoinCall,
}: LobbyViewProps) {
  const [joinCode, setJoinCode] = useState('');
  const [showCustomCreate, setShowCustomCreate] = useState(false);
  const [customCreateCode, setCustomCreateCode] = useState('');

  const handleCreateSubmit = () => {
    const cleaned = customCreateCode.replace(/\D/g, '').slice(0, 4);
    onStartCall(showCustomCreate && cleaned.length > 0 ? cleaned : undefined);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onJoinCall(joinCode);
  };

  const isConnecting = connectionStatus === 'connecting';

  return (
    <main className="relative flex min-h-full w-full items-center justify-center bg-[#090b0f] px-5 py-8 sm:px-8 lg:px-12">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-16">
        {/* Left action column — no top toolbar */}
        <section className="flex flex-col">
          <div className="font-display text-xl font-bold tracking-tight text-white">
            callingtime
          </div>

          <h1
            className="mt-5 font-display text-[clamp(2.1rem,3.6vw,3.15rem)] font-semibold leading-[1.08] tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Face-to-face in four digits.
          </h1>

          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/60">
            Start a group video call with no participant limit, share the 4-digit code, or customize your own.
          </p>

          {/* Optional display name */}
          <div className="mt-7">
            <label
              htmlFor="display-name-input"
              className="block text-xs font-medium text-white/55"
            >
              Your name
            </label>
            <input
              id="display-name-input"
              type="text"
              maxLength={40}
              value={displayName}
              onChange={(e) => onDisplayNameChange(e.target.value)}
              placeholder="Enter your name"
              className="mt-2 min-h-[46px] w-full rounded-xl bg-[#12151c] px-4 text-sm text-white ring-1 ring-white/10 placeholder:text-white/30 transition-shadow focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Primary action: Create / Start Call */}
          <div className="mt-5">
            <button
              type="button"
              disabled={isJoining || isConnecting}
              onClick={handleCreateSubmit}
              className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-6 text-[15px] font-semibold text-white transition-all duration-150 hover:bg-emerald-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Video className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              {isJoining ? 'Starting call...' : 'Create call'}
            </button>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearErrors();
                  setShowCustomCreate((prev) => !prev);
                }}
                className="inline-flex min-h-[32px] items-center gap-1.5 text-xs font-medium text-white/55 transition-colors hover:text-white"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                {showCustomCreate ? 'Use random code' : 'Set custom 4-digit code'}
              </button>
            </div>

            {showCustomCreate && (
              <div className="mt-2">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={customCreateCode}
                  onChange={(e) => {
                    onClearErrors();
                    setCustomCreateCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                  }}
                  placeholder="Optional code (e.g. 2468)"
                  aria-label="Custom 4-digit code for new call"
                  className="min-h-[44px] w-full rounded-xl bg-[#12151c] px-4 font-mono text-sm tracking-[0.2em] text-white tabular-nums ring-1 ring-white/10 placeholder:font-sans placeholder:tracking-normal placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            {createError && (
              <p role="alert" className="mt-2 text-xs text-red-400">
                {createError}
              </p>
            )}
          </div>

          {/* Hairline divider */}
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/8" />
            <span className="text-xs text-white/40">or join with a code</span>
            <div className="h-px flex-1 bg-white/8" />
          </div>

          {/* Enter Code directly under Create Call */}
          <form onSubmit={handleJoinSubmit}>
            <label
              htmlFor="join-code-input"
              className="block text-xs font-medium text-white/55"
            >
              Enter code
            </label>
            <div className="mt-2 flex items-center gap-2.5">
              <input
                id="join-code-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoComplete="one-time-code"
                value={joinCode}
                onChange={(e) => {
                  onClearErrors();
                  setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="0000"
                className="min-h-[50px] w-full flex-1 rounded-xl bg-[#12151c] px-4 text-center font-mono text-xl font-semibold tracking-[0.4em] text-white tabular-nums ring-1 ring-white/12 placeholder:text-white/25 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={joinCode.length !== 4 || isJoining || isConnecting}
                className="flex min-h-[50px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#090b0f] transition-all duration-150 hover:bg-white/90 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap"
              >
                Join
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
            {joinError && (
              <p role="alert" className="mt-2 text-xs text-red-400">
                {joinError}
              </p>
            )}
          </form>

          {/* Subtle status or PWA install action */}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <PWAInstallButton />
            {connectionStatus === 'disconnected' && (
              <span className="text-xs text-amber-400">
                Reconnecting to calling server...
              </span>
            )}
          </div>
        </section>

        {/* Right live camera preview */}
        <section className="flex flex-col gap-3">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#12151c] shadow-2xl shadow-black/40">
            <VideoTile
              stream={localStream}
              displayName={displayName || 'You'}
              isSelf
              isMuted={isMuted}
              isCameraOff={isCameraOff}
              isSpeaking={isLocalSpeaking}
              avatarHue={avatarHue}
            />

            {/* Pre-call floating mic & camera controls */}
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-[#0d1016]/85 p-1.5 ring-1 ring-white/12 backdrop-blur-md">
              <button
                type="button"
                onClick={onToggleMute}
                aria-pressed={isMuted}
                className={`flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isMuted
                    ? 'bg-red-600/90 text-white hover:bg-red-500'
                    : 'bg-white/10 text-white hover:bg-white/18'
                }`}
              >
                {isMuted ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
                {isMuted ? 'Unmute' : 'Mute'}
              </button>

              <button
                type="button"
                onClick={onToggleCamera}
                aria-pressed={isCameraOff}
                className={`flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isCameraOff
                    ? 'bg-red-600/90 text-white hover:bg-red-500'
                    : 'bg-white/10 text-white hover:bg-white/18'
                }`}
              >
                {isCameraOff ? (
                  <VideoOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Video className="h-4 w-4" aria-hidden="true" />
                )}
                {isCameraOff ? 'Cam on' : 'Cam off'}
              </button>
            </div>
          </div>

          {mediaNotice && (
            <p className="px-1 text-center text-xs text-white/50">{mediaNotice}</p>
          )}
        </section>
      </div>
    </main>
  );
}
