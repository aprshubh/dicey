import { useCallback, useEffect, useRef, useState } from 'react';
import {
  friendsApi,
  type FriendEntry,
  type FriendRequestEntry,
  type RoomInviteEntry,
} from '../api/friends.js';
import { realtimeClient } from '../api/realtime.js';
import { soundFx } from '../audio/index.js';
import type { IUser } from '../types.js';

export type FriendsState = ReturnType<typeof useFriends>;

const POLL_INTERVAL_MS = 18_000;
const WS_REFRESH_DEBOUNCE_MS = 250;
const WS_REFRESH_SKIP_WINDOW_MS = 500;
const INVITE_COOLDOWN_MS = 30_000;

export function useFriends(user: IUser | null) {
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestEntry[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestEntry[]>([]);
  const [roomInvites, setRoomInvites] = useState<RoomInviteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [invitedByRoom, setInvitedByRoom] = useState<Record<string, string[]>>({});

  const userId = user?.id ?? null;
  const seenInviteIdsRef = useRef<Set<string>>(new Set());
  const refreshGenRef = useRef(0);
  const wsRefreshTimerRef = useRef<number | null>(null);
  const lastRefreshAtRef = useRef(0);
  const inviteTimersRef = useRef<Map<string, number>>(new Map());

  const clearAllInviteTimers = useCallback(() => {
    for (const timerId of inviteTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    inviteTimersRef.current.clear();
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (wsRefreshTimerRef.current !== null) {
      window.clearTimeout(wsRefreshTimerRef.current);
      wsRefreshTimerRef.current = null;
    }
    lastRefreshAtRef.current = Date.now();
    const gen = ++refreshGenRef.current;
    setLoading(true);
    try {
      const data = await friendsApi.getOverview();
      if (refreshGenRef.current !== gen) return;
      setFriends(data.friends);
      setIncomingRequests(data.incomingRequests);
      setOutgoingRequests(data.outgoingRequests);
      setRoomInvites(data.roomInvites);
      for (const inv of data.roomInvites) {
        if (!seenInviteIdsRef.current.has(inv.id)) {
          seenInviteIdsRef.current.add(inv.id);
        }
      }
    } catch {
      // Keep existing state on transient error
    } finally {
      if (refreshGenRef.current === gen) {
        setLoading(false);
      }
    }
  }, [userId]);

  // Initial load + window focus refresh + light polling for live invites on Home/Lobby
  useEffect(() => {
    refreshGenRef.current += 1;
    if (wsRefreshTimerRef.current !== null) {
      window.clearTimeout(wsRefreshTimerRef.current);
      wsRefreshTimerRef.current = null;
    }

    if (!userId) {
      clearAllInviteTimers();
      setFriends([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setRoomInvites([]);
      setInvitedByRoom({});
      setLoading(false);
      seenInviteIdsRef.current.clear();
      return;
    }

    void refresh();

    const onFocus = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_INTERVAL_MS);

    const unsub = realtimeClient.addListener((event) => {
      if (event.type === 'friends:updated') {
        if (Date.now() - lastRefreshAtRef.current < WS_REFRESH_SKIP_WINDOW_MS) {
          return;
        }
        if (wsRefreshTimerRef.current !== null) {
          window.clearTimeout(wsRefreshTimerRef.current);
        }
        wsRefreshTimerRef.current = window.setTimeout(() => {
          wsRefreshTimerRef.current = null;
          void refresh();
        }, WS_REFRESH_DEBOUNCE_MS);
        return;
      }
      if (event.type === 'room:invite' && event.invite) {
        const incoming = event.invite;
        if (!seenInviteIdsRef.current.has(incoming.id)) {
          seenInviteIdsRef.current.add(incoming.id);
          soundFx.chatMessage();
        }
        setRoomInvites((prev) => {
          const filtered = prev.filter((item) => item.roomId !== incoming.roomId && item.id !== incoming.id);
          return [incoming, ...filtered];
        });
      }
    });

    return () => {
      refreshGenRef.current += 1;
      if (wsRefreshTimerRef.current !== null) {
        window.clearTimeout(wsRefreshTimerRef.current);
        wsRefreshTimerRef.current = null;
      }
      clearAllInviteTimers();
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
      unsub();
    };
  }, [userId, refresh, clearAllInviteTimers]);

  const sendRequest = useCallback(
    async (input: { targetUserId?: string; username?: string }) => {
      const result = await friendsApi.sendRequest(input);
      await refresh();
      return result;
    },
    [refresh],
  );

  const acceptRequest = useCallback(
    async (requestId: string) => {
      await friendsApi.acceptRequest(requestId);
      await refresh();
    },
    [refresh],
  );

  const deleteRequest = useCallback(
    async (requestId: string) => {
      await friendsApi.deleteRequest(requestId);
      await refresh();
    },
    [refresh],
  );

  const removeFriend = useCallback(
    async (friendId: string) => {
      await friendsApi.removeFriend(friendId);
      await refresh();
    },
    [refresh],
  );

  const inviteToRoom = useCallback(async (roomId: string, friendId: string) => {
    await friendsApi.sendRoomInvite(roomId, friendId);
    setInvitedByRoom((prev) => {
      const list = prev[roomId] ?? [];
      const nextList = list.includes(friendId) ? list : [...list, friendId];
      // Only retain entries for the current roomId so stale rooms don't accumulate
      return { [roomId]: nextList };
    });

    // Clear timers belonging to any other room
    for (const [key, timerId] of inviteTimersRef.current.entries()) {
      if (!key.startsWith(`${roomId}:`)) {
        window.clearTimeout(timerId);
        inviteTimersRef.current.delete(key);
      }
    }

    const timerKey = `${roomId}:${friendId}`;
    const existingTimer = inviteTimersRef.current.get(timerKey);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    const timerId = window.setTimeout(() => {
      inviteTimersRef.current.delete(timerKey);
      setInvitedByRoom((prev) => {
        const list = prev[roomId];
        if (!list) return prev;
        const filtered = list.filter((id) => id !== friendId);
        if (filtered.length === 0) {
          const { [roomId]: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, [roomId]: filtered };
      });
    }, INVITE_COOLDOWN_MS);
    inviteTimersRef.current.set(timerKey, timerId);
  }, []);

  const dismissInvite = useCallback(async (inviteId: string) => {
    setRoomInvites((prev) => prev.filter((i) => i.id !== inviteId));
    try {
      await friendsApi.dismissRoomInvite(inviteId);
    } catch {
      // ignore dismiss error
    }
  }, []);

  const badgeCount = incomingRequests.length + roomInvites.length;

  return {
    friends,
    incomingRequests,
    outgoingRequests,
    roomInvites,
    loading,
    badgeCount,
    invitedByRoom,
    refresh,
    sendRequest,
    acceptRequest,
    deleteRequest,
    removeFriend,
    inviteToRoom,
    dismissInvite,
  };
}
