import { useEffect, useState } from 'react';
import { Dices, X } from 'lucide-react';

interface CustomCodeModalProps {
  currentCode: string;
  serverError: string | null;
  onClearError: () => void;
  onSubmit: (newCode: string) => boolean;
  onClose: () => void;
}

export function CustomCodeModal({
  currentCode,
  serverError,
  onClearError,
  onSubmit,
  onClose,
}: CustomCodeModalProps) {
  const [value, setValue] = useState(currentCode);
  const [availability, setAvailability] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'current'
  >('current');

  useEffect(() => {
    const cleaned = value.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4) {
      setAvailability('idle');
      return;
    }
    if (cleaned === currentCode) {
      setAvailability('current');
      return;
    }

    let cancelled = false;
    setAvailability('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/rooms/${cleaned}/check`);
        if (!res.ok) return;
        const data = (await res.json()) as { inUse?: boolean };
        if (!cancelled) {
          setAvailability(data.inUse ? 'taken' : 'available');
        }
      } catch {
        if (!cancelled) setAvailability('idle');
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, currentCode]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleRandomize = () => {
    onClearError();
    const random = Math.floor(Math.random() * 10000)
      .toString()
      .padStart(4, '0');
    setValue(random);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = value.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4 || availability === 'taken') return;
    if (cleaned === currentCode) {
      onClose();
      return;
    }
    const ok = onSubmit(cleaned);
    if (ok) onClose();
  };

  const isValid = /^\d{4}$/.test(value) && availability !== 'taken';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-code-title"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-sm rounded-2xl bg-[#14171f] p-6 ring-1 ring-white/12 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="custom-code-title"
              className="font-display text-lg font-semibold text-white"
            >
              Custom call code
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Choose any 4-digit code. Everyone in this call updates automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoFocus
                value={value}
                onChange={(e) => {
                  onClearError();
                  setValue(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="0000"
                aria-label="Custom 4-digit call code"
                className="w-full rounded-xl bg-[#0b0d12] px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.45em] text-white tabular-nums ring-1 ring-white/15 placeholder:text-white/25 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={handleRandomize}
                title="Generate random 4-digit code"
                className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-xl bg-white/8 text-white/80 transition-colors hover:bg-white/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <Dices className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 min-h-[20px] text-xs">
              {serverError ? (
                <p className="text-red-400">{serverError}</p>
              ) : availability === 'taken' ? (
                <p className="text-red-400">That code is already in use by another call.</p>
              ) : availability === 'available' ? (
                <p className="text-emerald-400">Code {value} is available.</p>
              ) : availability === 'current' ? (
                <p className="text-white/45">Current active code for this call.</p>
              ) : availability === 'checking' ? (
                <p className="text-white/45">Checking availability...</p>
              ) : (
                <p className="text-white/45">Enter 4 digits from 0000 to 9999.</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-white/75 transition-colors hover:bg-white/8 hover:text-white whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid}
              className="min-h-[42px] rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              Save code
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
