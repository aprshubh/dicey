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
  const isFinished =
    room?.status === 'finished' || room?.game?.phase === 'finished';

  // Wipe chat completely when room changes, leaves, or finishes
  useEffect(() => {
    if (!roomId || isFinished || !enabled) {
      resetChat();
    }
  }, [roomId, isFinished, enabled, resetChat]);

  // Listen to WebSocket chat events for the active room
  useEffect(() => {
    if (!roomId || isFinished || !enabled) return;

    const cached = realtimeClient.getCachedChatHistory(roomId);
    if (cached && cached.length > 0) {
      setMessages(cached.slice(-MAX_CLIENT_MESSAGES));
    }

    const unsub = realtimeClient.addListener((event) => {
      if (
        event.type === 'room:chat-history' &&
        event.roomId === roomId &&
        Array.isArray(event.messages)
      ) {
        setMessages(event.messages.slice(-MAX_CLIENT_MESSAGES));
        return;
      }

      if (
        event.type === 'room:chat' &&
        event.roomId === roomId &&
        event.chatMessage
      ) {
        const incoming = event.chatMessage;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const next = [...prev, incoming];
          return next.length > MAX_CLIENT_MESSAGES
            ? next.slice(-MAX_CLIENT_MESSAGES)
            : next;
        });

        const isFromOther = !user || incoming.senderId !== user.id;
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
        (event.code.startsWith('CHAT_') || event.code === 'INVALID_CHAT_MESSAGE')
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
  }, [roomId, isFinished, enabled, user]);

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
