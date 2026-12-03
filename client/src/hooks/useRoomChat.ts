import { useCallback, useEffect, useRef, useState } from 'react';
import { realtimeClient } from '../api/realtime.js';
import type {
  ChatMessage,
  ChatNotificationBubble,
  IUser,
  RoomDocument,
} from '../types.js';
import { soundFx } from '../audio/index.js';

const MAX_CLIENT_MESSAGES = 50;
const BUBBLE_DURATION_MS = 4000;
const DELIVERY_TIMEOUT_MS = 10_000;
const CHAT_ERROR_CODES = new Set([
  'INVALID_CHAT_MESSAGE',
  'ROOM_NOT_SUBSCRIBED',
  'ROOM_ACCESS_DENIED',
  'ROOM_FINISHED',
]);

// Strip zero-width space/non-joiner, BiDi override chars, and ASCII control chars
// Preserve U+200D (ZWJ) so compound emoji like 👩‍💻 stay intact
// eslint-disable-next-line no-control-regex
const DISALLOWED_CHAT_CHARS = /[\u200B-\u200C\uFEFF\u202A-\u202E\u2066-\u2069\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export const normalizeWebChatText = (text: string): string =>
  text.replace(DISALLOWED_CHAT_CHARS, '').replace(/\s+/g, ' ').trim();

export function mergeWebChatMessages(previous: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(previous.map((msg) => [msg.id, msg]));
  for (const msg of incoming) {
    byId.set(msg.id, msg);
  }
  return [...byId.values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-MAX_CLIENT_MESSAGES);
}

function generateClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

interface PendingDelivery {
  clientMessageId: string;
  draft?: string;
  timeoutId: number;
}

interface UseRoomChatOptions {
  room: RoomDocument | null;
  user: IUser | null;
  enabled: boolean;
  blockedPlayerIds?: readonly string[];
}

export type RoomChatState = ReturnType<typeof useRoomChat>;

export function useRoomChat({ room, user, enabled, blockedPlayerIds = [] }: UseRoomChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bubblesByPlayerId, setBubblesByPlayerId] = useState<
    Record<string, ChatNotificationBubble>
  >({});
  const [chatError, setChatError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const isOpenRef = useRef(false);
  const bubbleTimersRef = useRef<Map<string, number>>(new Map());
  const errorTimerRef = useRef<number | null>(null);
  const pendingRef = useRef<PendingDelivery | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedHistoryRef = useRef(false);
  const blockedSetRef = useRef<Set<string>>(new Set(blockedPlayerIds));

  isOpenRef.current = isOpen;
  blockedSetRef.current = new Set(blockedPlayerIds);

  const clearPendingDelivery = useCallback(() => {
    if (pendingRef.current) {
      window.clearTimeout(pendingRef.current.timeoutId);
      pendingRef.current = null;
    }
    setSending(false);
  }, []);

  const flashError = useCallback((message: string) => {
    setChatError(message);
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      errorTimerRef.current = null;
      setChatError('');
    }, 4000);
  }, []);

  useEffect(() => {
    const blocked = new Set(blockedPlayerIds);
    if (blocked.size === 0) return;
    setMessages((prev) => prev.filter((m) => !blocked.has(m.senderId)));
    setBubblesByPlayerId((prev) => {
      let changed = false;
      const next: Record<string, ChatNotificationBubble> = {};
      for (const [id, bubble] of Object.entries(prev)) {
        if (blocked.has(id)) {
          changed = true;
        } else {
          next[id] = bubble;
        }
      }
      return changed ? next : prev;
    });
  }, [blockedPlayerIds]);

  const clearAllBubbleTimers = useCallback(() => {
    for (const timerId of bubbleTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    bubbleTimersRef.current.clear();
  }, []);

  const resetChat = useCallback(() => {
    clearAllBubbleTimers();
    clearPendingDelivery();
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setMessages([]);
    setIsOpen(false);
    setUnreadCount(0);
    setBubblesByPlayerId({});
    setChatError('');
    setDraft('');
  }, [clearAllBubbleTimers, clearPendingDelivery]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      clearAllBubbleTimers();
      clearPendingDelivery();
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, [clearAllBubbleTimers, clearPendingDelivery]);

  const roomId = room?.id ?? null;
  const roomRound = room?.round ?? 1;
  const sessionKey = roomId ? `${roomId}:${roomRound}` : null;
  const userId = user?.id ?? null;
  const isFinished =
    room?.status === 'finished' || room?.game?.phase === 'finished';

  // Reset chat state whenever roomId or rematch round changes
  const prevSessionRef = useRef<{ roomId: string | null; round: number }>({
    roomId: null,
    round: 1,
  });
  useEffect(() => {
    const prev = prevSessionRef.current;
    if (roomId && prev.roomId === roomId && roomRound > prev.round) {
      realtimeClient.clearCachedChatHistory(roomId);
    }
    prevSessionRef.current = { roomId, round: roomRound };
    resetChat();
    seenMessageIdsRef.current.clear();
    hasInitializedHistoryRef.current = false;
  }, [sessionKey, roomId, roomRound, resetChat]);

  // Wipe chat completely when room leaves, finishes, or chat is disabled
  useEffect(() => {
    if (!roomId || isFinished || !enabled) {
      if (roomId && isFinished) {
        realtimeClient.clearCachedChatHistory(roomId);
      }
      resetChat();
      seenMessageIdsRef.current.clear();
      hasInitializedHistoryRef.current = false;
    }
  }, [roomId, isFinished, enabled, resetChat]);

  // Listen to WebSocket chat events for the active room & round
  useEffect(() => {
    if (!roomId || isFinished || !enabled) return;

    const cached = realtimeClient.getCachedChatHistory(roomId);
    if (cached && cached.length > 0) {
      const sliced = cached
        .filter((msg) => !blockedSetRef.current.has(msg.senderId))
        .slice(-MAX_CLIENT_MESSAGES);
      for (const msg of sliced) {
        seenMessageIdsRef.current.add(msg.id);
      }
      hasInitializedHistoryRef.current = true;
      setMessages((prev) => mergeWebChatMessages(prev, sliced));
    }

    const confirmPending = (msg: ChatMessage) => {
      const pending = pendingRef.current;
      if (!pending || !userId || msg.senderId !== userId) return;
      if (msg.clientMessageId && msg.clientMessageId === pending.clientMessageId) {
        window.clearTimeout(pending.timeoutId);
        pendingRef.current = null;
        setSending(false);
        setChatError('');
        if (pending.draft !== undefined) {
          setDraft((current) => (current === pending.draft ? '' : current));
        }
      }
    };

    const unsub = realtimeClient.addListener((event) => {
      if (
        event.type === 'room:chat-history' &&
        event.roomId === roomId &&
        Array.isArray(event.messages)
      ) {
        const sliced = event.messages
          .filter((msg) => !blockedSetRef.current.has(msg.senderId))
          .slice(-MAX_CLIENT_MESSAGES);
        for (const msg of sliced) {
          confirmPending(msg);
        }
        if (hasInitializedHistoryRef.current) {
          let missedFromOthers = 0;
          for (const msg of sliced) {
            if (!seenMessageIdsRef.current.has(msg.id)) {
              seenMessageIdsRef.current.add(msg.id);
              if (!userId || msg.senderId !== userId) {
                missedFromOthers += 1;
              }
            }
          }
          if (missedFromOthers > 0 && !isOpenRef.current) {
            setUnreadCount((count) => Math.min(99, count + missedFromOthers));
          }
        } else {
          for (const msg of sliced) {
            seenMessageIdsRef.current.add(msg.id);
          }
          hasInitializedHistoryRef.current = true;
        }
        setMessages((prev) => mergeWebChatMessages(prev, sliced));
        return;
      }

      if (
        event.type === 'room:chat' &&
        event.roomId === roomId &&
        event.chatMessage
      ) {
        const incoming = event.chatMessage;
        confirmPending(incoming);
        if (blockedSetRef.current.has(incoming.senderId)) return;
        const alreadySeen = seenMessageIdsRef.current.has(incoming.id);
        seenMessageIdsRef.current.add(incoming.id);
        hasInitializedHistoryRef.current = true;
        setMessages((prev) => mergeWebChatMessages(prev, [incoming]));

        if (!alreadySeen) {
          const isFromOther = !userId || incoming.senderId !== userId;
          if (isFromOther) {
            soundFx.chatMessage();
            if (!isOpenRef.current) {
              setUnreadCount((count) => Math.min(99, count + 1));
              setBubblesByPlayerId((prev) => ({
                ...prev,
                [incoming.senderId]: {
                  id: incoming.id,
                  text: incoming.text,
                },
              }));

              const existingTimer = bubbleTimersRef.current.get(incoming.senderId);
              if (existingTimer !== undefined) {
                window.clearTimeout(existingTimer);
              }
              const timerId = window.setTimeout(() => {
                bubbleTimersRef.current.delete(incoming.senderId);
                setBubblesByPlayerId((prev) => {
                  if (prev[incoming.senderId]?.id !== incoming.id) return prev;
                  const copy = { ...prev };
                  delete copy[incoming.senderId];
                  return copy;
                });
              }, BUBBLE_DURATION_MS);
              bubbleTimersRef.current.set(incoming.senderId, timerId);
            }
          }
        }
        return;
      }

      if (
        event.type === 'error' &&
        event.code &&
        (event.code.startsWith('CHAT_') ||
          (CHAT_ERROR_CODES.has(event.code) && !/\bvoice\b/i.test(event.message ?? '')))
      ) {
        const pending = pendingRef.current;
        if (pending && (!event.clientMessageId || event.clientMessageId === pending.clientMessageId)) {
          window.clearTimeout(pending.timeoutId);
          pendingRef.current = null;
          setSending(false);
        }
        flashError(event.message ?? 'Could not send message.');
      }
    });

    return unsub;
  }, [roomId, roomRound, isFinished, enabled, userId, flashError]);

  const openChat = useCallback(() => {
    if (!roomId || isFinished || !enabled) return;
    soundFx.click();
    clearAllBubbleTimers();
    setBubblesByPlayerId({});
    setUnreadCount(0);
    setIsOpen(true);
  }, [roomId, isFinished, enabled, clearAllBubbleTimers]);

  const closeChat = useCallback(() => {
    soundFx.click();
    setIsOpen(false);
  }, []);

  const toggleChat = useCallback(() => {
    if (isOpenRef.current) closeChat();
    else openChat();
  }, [openChat, closeChat]);

  const sendMessage = useCallback(
    (rawText: string, fromDraft = false): boolean => {
      if (!roomId || isFinished || !enabled || pendingRef.current) return false;
      const text = normalizeWebChatText(rawText);
      if (!text || text.length > 200) return false;
      const clientMessageId = generateClientMessageId();
      const sent = realtimeClient.sendChatMessage(roomId, text, clientMessageId);
      if (!sent) {
        flashError('Chat is connecting. Try again when it’s ready.');
        return false;
      }
      const timeoutId = window.setTimeout(() => {
        pendingRef.current = null;
        setSending(false);
        flashError('Delivery couldn’t be confirmed. Check the chat before retrying.');
      }, DELIVERY_TIMEOUT_MS);
      pendingRef.current = {
        clientMessageId,
        draft: fromDraft ? rawText : undefined,
        timeoutId,
      };
      setSending(true);
      setChatError('');
      return true;
    },
    [roomId, isFinished, enabled, flashError],
  );

  return {
    messages,
    isOpen,
    unreadCount,
    bubblesByPlayerId,
    chatError,
    draft,
    setDraft,
    sending,
    openChat,
    closeChat,
    toggleChat,
    sendMessage,
  };
}
