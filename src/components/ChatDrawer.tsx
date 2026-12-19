import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import type { ChatMessage } from '../types/call';

interface ChatDrawerProps {
  messages: ChatMessage[];
  selfId: string | null;
  onSendMessage: (text: string) => boolean;
  onClose: () => void;
}

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function ChatDrawer({
  messages,
  selfId,
  onSendMessage,
  onClose,
}: ChatDrawerProps) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const sent = onSendMessage(text);
    if (sent) {
      setDraft('');
    }
  };

  return (
    <aside
      aria-label="In-call chat"
      className="flex h-full w-full sm:w-[340px] shrink-0 flex-col bg-[#11141b] ring-1 ring-white/10"
    >
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/8 px-4">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display text-base font-semibold text-white">Chat</h2>
          <span className="text-xs text-white/45 tabular-nums">
            {messages.length} {messages.length === 1 ? 'message' : 'messages'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Messages list */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-sm font-medium text-white/75">No messages yet</p>
            <p className="mt-1 text-xs leading-relaxed text-white/45">
              Messages sent here are visible to everyone in this call.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = selfId !== null && msg.senderId === selfId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[11px] text-white/45">
                  {!isMine && (
                    <span className="font-medium text-white/70">{msg.senderName}</span>
                  )}
                  <span className="tabular-nums">{formatMessageTime(msg.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    isMine
                      ? 'rounded-tr-sm bg-emerald-600 text-white'
                      : 'rounded-tl-sm bg-white/10 text-white/95'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-white/8 p-3"
      >
        <div className="flex items-end gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, 500))}
            placeholder="Message everyone..."
            aria-label="Type a chat message"
            className="min-h-[44px] flex-1 rounded-xl bg-[#0a0c10] px-3.5 text-sm text-white ring-1 ring-white/12 placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </aside>
  );
}
