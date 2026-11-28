import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { EASE_IN, EASE_OUT, backdropVariants } from '../motion/index.js';
import type { ChatMessage } from '../types.js';
import { soundFx } from '../utils/sound.js';
import { COLOR_PALETTE } from './LudoBoard.js';

const QUICK_MESSAGES = [
  'GG!',
  'Nice roll! 🎲',
  'Hurry up! ⏳',
  'Oops 😅',
  'Watch out! 👀',
  '😂',
];

interface RoomChatPanelProps {
  open: boolean;
  messages: ChatMessage[];
  currentUserId: string | null;
  error: string;
  disabled: boolean;
  onClose: () => void;
  onSend: (text: string) => boolean;
}

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export const RoomChatPanel: React.FC<RoomChatPanelProps> = ({
  open,
  messages,
  currentUserId,
  error,
  disabled,
  onClose,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (onSend(trimmed)) {
      setDraft('');
    }
  };

  const handleQuickSend = (text: string) => {
    if (disabled) return;
    soundFx.click();
    onSend(text);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            className="chat-drawer-backdrop"
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
            role="presentation"
          >
            <motion.section
              className="chat-drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Room chat"
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: 0.2, ease: EASE_OUT },
              }}
              exit={{
                opacity: 0,
                y: 14,
                scale: 0.98,
                transition: { duration: 0.14, ease: EASE_IN },
              }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <header className="chat-drawer-header">
                <div className="chat-drawer-heading">
                  <h2 className="chat-drawer-title">Room Chat</h2>
                  <span className="chat-drawer-sub">Clears when match ends</span>
                </div>
                <button
                  type="button"
                  className="icon-pill-btn chat-close-btn"
                  onClick={onClose}
                  aria-label="Close chat"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </header>

              <div ref={listRef} className="chat-messages-list" role="log" aria-live="polite">
                {messages.length === 0 ? (
                  <div className="chat-empty-state">
                    No messages yet. Say hi or tap a quick message below!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isOwn = Boolean(currentUserId && msg.senderId === currentUserId);
                    const accent = COLOR_PALETTE[msg.senderColor]?.main ?? '#22a7f2';
                    return (
                      <div
                        key={msg.id}
                        className={`chat-msg-row ${isOwn ? 'is-own' : 'is-other'}`}
                      >
                        <div
                          className="chat-msg-bubble"
                          style={{ '--msg-accent': accent } as React.CSSProperties}
                        >
                          <div className="chat-msg-meta">
                            <span className="chat-msg-dot" aria-hidden="true" />
                            <span className="chat-msg-sender">
                              {isOwn ? 'You' : msg.senderName}
                            </span>
                            <span className="chat-msg-time">{formatTime(msg.createdAt)}</span>
                          </div>
                          <p className="chat-msg-text">{msg.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {error && (
                <div className="chat-error-banner" role="alert">
                  {error}
                </div>
              )}

              <div className="chat-quick-row" aria-label="Quick messages">
                {QUICK_MESSAGES.map((text) => (
                  <button
                    key={text}
                    type="button"
                    className="chat-quick-chip"
                    disabled={disabled}
                    onClick={() => handleQuickSend(text)}
                  >
                    {text}
                  </button>
                ))}
              </div>

              <form className="chat-input-form" onSubmit={handleSubmit}>
                <input
                  ref={inputRef}
                  type="text"
                  className="chat-input"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Type a message..."
                  maxLength={200}
                  disabled={disabled}
                  aria-label="Chat message"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="chat-send-btn"
                  disabled={disabled || !draft.trim()}
                >
                  Send
                </button>
              </form>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>,
    document.body,
  );
};
