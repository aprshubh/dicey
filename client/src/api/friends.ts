import { request } from './client.js';

export interface FriendUserSummary {
  id: string;
  name: string;
  username?: string;
}

export interface FriendEntry extends FriendUserSummary {
  friendshipId: string;
  since: string;
}

export interface FriendRequestEntry {
  id: string;
  user: FriendUserSummary;
  createdAt: string;
}

export interface UserSearchResult extends FriendUserSummary {
  relation: 'none' | 'friends' | 'incoming' | 'outgoing';
  requestId?: string;
}

export interface RoomInviteEntry {
  id: string;
  roomId: string;
  roomCode: string;
  gameType: 'ludo' | 'snakes_and_ladders';
  maxPlayers: number;
  teamMode: boolean;
  tokensToWin: number;
  fromUserId: string;
  fromName: string;
  fromUsername?: string;
  createdAt: string;
}

export interface FriendsOverview {
  friends: FriendEntry[];
  incomingRequests: FriendRequestEntry[];
  outgoingRequests: FriendRequestEntry[];
  roomInvites: RoomInviteEntry[];
}

export const friendsApi = {
  async getOverview(): Promise<FriendsOverview> {
    const res = await request<{ success: boolean; data: FriendsOverview }>('/friends');
    return res.data;
  },

  async searchUsers(query: string): Promise<UserSearchResult[]> {
    const res = await request<{ success: boolean; data: { users: UserSearchResult[] } }>(
      `/friends/search?q=${encodeURIComponent(query)}`,
    );
    return res.data.users;
  },

  async sendRequest(input: { targetUserId?: string; username?: string }): Promise<{
    status: 'pending' | 'accepted';
    friendshipId: string;
  }> {
    const res = await request<{
      success: boolean;
      data: { status: 'pending' | 'accepted'; friendshipId: string };
    }>('/friends/requests', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.data;
  },

  async acceptRequest(requestId: string): Promise<void> {
    await request(`/friends/requests/${encodeURIComponent(requestId)}/accept`, {
      method: 'POST',
    });
  },

  async deleteRequest(requestId: string): Promise<void> {
    await request(`/friends/requests/${encodeURIComponent(requestId)}`, {
      method: 'DELETE',
    });
  },

  async removeFriend(friendId: string): Promise<void> {
    await request(`/friends/${encodeURIComponent(friendId)}`, {
      method: 'DELETE',
    });
  },

  async sendRoomInvite(roomId: string, friendId: string): Promise<RoomInviteEntry> {
    const res = await request<{ success: boolean; data: { invite: RoomInviteEntry } }>(
      '/friends/invites',
      {
        method: 'POST',
        body: JSON.stringify({ roomId, friendId }),
      },
    );
    return res.data.invite;
  },

  async dismissRoomInvite(inviteId: string): Promise<void> {
    await request(`/friends/invites/${encodeURIComponent(inviteId)}`, {
      method: 'DELETE',
    });
  },
};
