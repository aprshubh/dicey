import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { backdropVariants, chatDrawerVariants } from '../../animations/index.js';
import { roomsApi, type RoomReportReason } from '../../api/rooms.js';
import { soundFx } from '../../audio/index.js';
import { COLOR_PALETTE } from '../../constants/colors.js';
import { acquireOverlayInert } from '../../utils/overlayInert.js';
import type { ChatMessage } from '../../types.js';

const QUICK_MESSAGES = [
  'GG!',
  'Nice roll! 🎲',
  'Hurry up! ⏳',
  'Oops 😅',
  'Watch out! 👀',
  '😂',
];

const REPORT_REASONS: Array<{ value: RoomReportReason; label: string }> = [
  { value: 'harassment', label: 'Harassment' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Other' },
];

interface RoomChatPanelProps {
  open: boolean;
  roomId?: string | null;
  messages: ChatMessage[];
  currentUserId: string | null;
  error: string;
  disabled: boolean;
  draft?: string;
  onDraftChange?: (value: string) => void;
  sending?: boolean;
  onClose: () => void;
  onSend: (text: string, fromDraft?: boolean) => boolean;
  onBlockPlayer?: (player: { id: string; name: string }) => void;
}

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export const RoomChatPanel: React.FC<RoomChatPanelProps> = ({
  open,
  roomId,
  messages,
  currentUserId,
  error,
  disabled,
  draft: controlledDraft,
  onDraftChange,
  sending = false,
  onClose,
  onSend,
  onBlockPlayer,
}) => {
  const [uncontrolledDraft, setUncontrolledDraft] = useState('');
  const draft = controlledDraft !== undefined ? controlledDraft : uncontrolledDraft;
  const setDraft = onDraftChange ?? setUncontrolledDraft;
  const [reportingMsg, setReportingMsg] = useState<ChatMessage | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportNotice, setReportNotice] = useState('');
  const panelRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pressedBackdropRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const wasOpenRef = useRef(false);

  const lastMessageId = messages[messages.length - 1]?.id ?? null;

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom <= 80;
  };

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;

    if (justOpened || isNearBottomRef.current) {
      const raf = window.requestAnimationFrame(() => {
        if (listRef.current) {
          listRef.current.scrollTop = listRef.current.scrollHeight;
          isNearBottomRef.current = true;
        }
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [open, lastMessageId]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const releaseInert = acquireOverlayInert();

    const raf = window.requestAnimationFrame(() => {
      if (!disabled && inputRef.current) {
        inputRef.current.focus({ preventScroll: true });
      } else if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
        panelRef.current.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKeyDown);
      releaseInert();
      previousFocusRef.current?.focus?.();
    };
  }, [open, disabled, onClose]);

  useEffect(() => {
    if (controlledDraft === undefined) {
      setUncontrolledDraft('');
    }
    setReportingMsg(null);
    setReportNotice('');
  }, [roomId, controlledDraft]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (disabled || sending) return;
    if (!draft.trim()) return;
    const ok = onSend(draft, true);
    if (ok && controlledDraft === undefined) {
      setUncontrolledDraft('');
    }
  };

  const handleQuickSend = (text: string) => {
    if (disabled || sending) return;
    soundFx.click();
    onSend(text, false);
  };

  const handleReportSubmit = async (reason: RoomReportReason) => {
    if (!reportingMsg || !roomId || reportBusy) return;
    setReportBusy(true);
    setReportNotice('');
    try {
      await roomsApi.reportPlayer(roomId, reportingMsg.senderId, reason, reportingMsg.id);
      setReportingMsg(null);
      setReportNotice(`Reported ${reportingMsg.senderName}.`);
    } catch (err) {
      setReportNotice(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setReportBusy(false);
    }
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
              pressedBackdropRef.current = event.target === event.currentTarget;
            }}
            onPointerUp={(event) => {
              if (pressedBackdropRef.current && event.target === event.currentTarget) {
                onClose();
              }
              pressedBackdropRef.current = false;
            }}
            role="presentation"
          >
            <motion.section
              ref={panelRef}
              className="chat-drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Room chat"
              tabIndex={-1}
              variants={chatDrawerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onPointerDown={(event) => {
                pressedBackdropRef.current = false;
                event.stopPropagation();
              }}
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

              <div
                ref={listRef}
                className="chat-messages-list"
                role="log"
                aria-live="polite"
                onScroll={handleListScroll}
              >
                {messages.length === 0 ? (
                  <div className="chat-empty-state">
                    No messages yet — say hi or tap a quick reply.
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isOwn = Boolean(currentUserId && msg.senderId === currentUserId);
                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const isGrouped = Boolean(
                      prev &&
                        prev.senderId === msg.senderId &&
                        Math.abs(
                          new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime(),
                        ) < 120_000,
                    );
                    const accent = COLOR_PALETTE[msg.senderColor]?.main ?? '#22a7f2';
                    return (
                      <div
                        key={msg.id}
                        className={`chat-msg-row ${isOwn ? 'is-own' : 'is-other'} ${isGrouped ? 'is-grouped' : ''}`}
                      >
                        <div
                          className="chat-msg-bubble"
                          style={{ '--msg-accent': accent } as React.CSSProperties}
                        >
                          {!isGrouped && !isOwn && (
                            <div className="chat-msg-meta">
                              <span className="chat-msg-dot" aria-hidden="true" />
                              <span className="chat-msg-sender">{msg.senderName}</span>
                            </div>
                          )}
                          <p className="chat-msg-text">
                            <span>{msg.text}</span>
                            <span className="chat-msg-time">{formatTime(msg.createdAt)}</span>
                          </p>
                          {!isOwn && (roomId || onBlockPlayer) && (
                            <div
                              className="chat-msg-actions"
                              style={{ display: 'flex', gap: 8, marginTop: 4, fontSize: 11, opacity: 0.85 }}
                            >
                              {roomId && (
                                <button
                                  type="button"
                                  className="chat-msg-action-btn"
                                  style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}
                                  onClick={() => {
                                    soundFx.click();
                                    setReportingMsg((prev) => (prev?.id === msg.id ? null : msg));
                                    setReportNotice('');
                                  }}
                                >
                                  Report
                                </button>
                              )}
                              {onBlockPlayer && (
                                <button
                                  type="button"
                                  className="chat-msg-action-btn"
                                  style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}
                                  onClick={() => {
                                    soundFx.click();
                                    onBlockPlayer({ id: msg.senderId, name: msg.senderName });
                                    if (reportingMsg?.senderId === msg.senderId) {
                                      setReportingMsg(null);
                                    }
                                    setReportNotice(`Blocked ${msg.senderName}. Their chat and voice are now hidden.`);
                                  }}
                                >
                                  Block
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {reportingMsg && (
                <div
                  className="chat-report-bar"
                  role="region"
                  aria-label={`Report ${reportingMsg.senderName}`}
                  style={{ padding: '8px 12px', borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.12))', fontSize: 12 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span>Report {reportingMsg.senderName}:</span>
                    <button
                      type="button"
                      onClick={() => setReportingMsg(null)}
                      style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
                      aria-label="Cancel report"
                    >
                      ✕
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {REPORT_REASONS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        className="chat-quick-chip"
                        disabled={reportBusy}
                        onClick={() => void handleReportSubmit(item.value)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {reportNotice && (
                <div className="chat-error-banner" role="status">
                  {reportNotice}
                </div>
              )}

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
                    disabled={disabled || sending}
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
                  disabled={disabled || sending || !draft.trim()}
                >
                  {sending ? 'Sending…' : 'Send'}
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
