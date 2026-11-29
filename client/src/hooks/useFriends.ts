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

export function useFriends(user: IUser | null) {
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestEntry[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestEntry[]>([]);
  const [roomInvites, setRoomInvites] = useState<RoomInviteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [invitedByRoom, setInvitedByRoom] = useState<Record<string, string[]>>({});

  const userId = user?.id ?? null;
  const seenInviteIdsRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const data = await friendsApi.getOverview();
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
      setLoading(false);
    }
  }, [userId]);

  // Initial load + window focus refresh + light polling for live invites on Home/Lobby
  useEffect(() => {
    if (!userId) {
      setFriends([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setRoomInvites([]);
      setInvitedByRoom({});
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
        void refresh();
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
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
      unsub();
    };
  }, [userId, refresh]);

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
      if (list.includes(friendId)) return prev;
      return { ...prev, [roomId]: [...list, friendId] };
    });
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
