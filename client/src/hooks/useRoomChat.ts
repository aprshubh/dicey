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
const CHAT_ERROR_CODES = new Set([
  'INVALID_CHAT_MESSAGE',
  'ROOM_NOT_SUBSCRIBED',
  'ROOM_ACCESS_DENIED',
  'ROOM_FINISHED',
]);

interface UseRoomChatOptions {
  room: RoomDocument | null;
  user: IUser | null;
  enabled: boolean;
}

export type RoomChatState = ReturnType<typeof useRoomChat>;

export function useRoomChat({ room, user, enabled }: UseRoomChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bubblesByPlayerId, setBubblesByPlayerId] = useState<
    Record<string, ChatNotificationBubble>
  >({});
  const [chatError, setChatError] = useState('');

  const isOpenRef = useRef(false);
  const bubbleTimersRef = useRef<Map<string, number>>(new Map());
  const errorTimerRef = useRef<number | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedHistoryRef = useRef(false);

  isOpenRef.current = isOpen;

  const clearAllBubbleTimers = useCallback(() => {
    for (const timerId of bubbleTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    bubbleTimersRef.current.clear();
  }, []);

  const resetChat = useCallback(() => {
    clearAllBubbleTimers();
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setMessages([]);
    setIsOpen(false);
    setUnreadCount(0);
    setBubblesByPlayerId({});
    setChatError('');
  }, [clearAllBubbleTimers]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      clearAllBubbleTimers();
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, [clearAllBubbleTimers]);

  const roomId = room?.id ?? null;
  const userId = user?.id ?? null;
  const isFinished =
    room?.status === 'finished' || room?.game?.phase === 'finished';

  // Reset chat state whenever roomId changes (including switching directly from Room A to Room B)
  useEffect(() => {
    resetChat();
    seenMessageIdsRef.current.clear();
    hasInitializedHistoryRef.current = false;
  }, [roomId, resetChat]);

  // Wipe chat completely when room leaves, finishes, or chat is disabled
  useEffect(() => {
    if (!roomId || isFinished || !enabled) {
      resetChat();
      seenMessageIdsRef.current.clear();
      hasInitializedHistoryRef.current = false;
    }
  }, [roomId, isFinished, enabled, resetChat]);

  // Listen to WebSocket chat events for the active room
  useEffect(() => {
    if (!roomId || isFinished || !enabled) return;

    const cached = realtimeClient.getCachedChatHistory(roomId);
    if (cached && cached.length > 0) {
      const sliced = cached.slice(-MAX_CLIENT_MESSAGES);
      for (const msg of sliced) {
        seenMessageIdsRef.current.add(msg.id);
      }
      hasInitializedHistoryRef.current = true;
      setMessages(sliced);
    }

    const unsub = realtimeClient.addListener((event) => {
      if (
        event.type === 'room:chat-history' &&
        event.roomId === roomId &&
        Array.isArray(event.messages)
      ) {
        const sliced = event.messages.slice(-MAX_CLIENT_MESSAGES);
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
        setMessages(sliced);
        return;
      }

      if (
        event.type === 'room:chat' &&
        event.roomId === roomId &&
        event.chatMessage
      ) {
        const incoming = event.chatMessage;
        seenMessageIdsRef.current.add(incoming.id);
        hasInitializedHistoryRef.current = true;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const next = [...prev, incoming];
          return next.length > MAX_CLIENT_MESSAGES
            ? next.slice(-MAX_CLIENT_MESSAGES)
            : next;
        });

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
        return;
      }

      if (
        event.type === 'error' &&
        event.code &&
        (event.code.startsWith('CHAT_') || CHAT_ERROR_CODES.has(event.code))
      ) {
        setChatError(event.message ?? 'Could not send message.');
        if (errorTimerRef.current !== null) {
          window.clearTimeout(errorTimerRef.current);
        }
        errorTimerRef.current = window.setTimeout(() => {
          errorTimerRef.current = null;
          setChatError('');
        }, 3000);
      }
    });

    return unsub;
  }, [roomId, isFinished, enabled, userId]);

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
    (rawText: string): boolean => {
      if (!roomId || isFinished || !enabled) return false;
      const text = rawText.replace(/\s+/g, ' ').trim();
      if (!text) return false;
      const sent = realtimeClient.sendChatMessage(roomId, text);
      if (!sent) {
        setChatError('Connection lost. Reconnecting…');
        if (errorTimerRef.current !== null) {
          window.clearTimeout(errorTimerRef.current);
        }
        errorTimerRef.current = window.setTimeout(() => {
          errorTimerRef.current = null;
          setChatError('');
        }, 3000);
      }
      return sent;
    },
    [roomId, isFinished, enabled],
  );

  return {
    messages,
    isOpen,
    unreadCount,
    bubblesByPlayerId,
    chatError,
    openChat,
    closeChat,
    toggleChat,
    sendMessage,
  };
}
