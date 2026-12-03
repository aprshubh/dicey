import { useCallback, useEffect, useMemo, useState } from 'react';

export interface BlockedPlayer {
  id: string;
  name: string;
}

const STORAGE_KEY = 'dicey.blocked-players';

type BlockedPlayersByAccount = Record<string, BlockedPlayer[]>;

function readStore(): BlockedPlayersByAccount {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as BlockedPlayersByAccount;
  } catch {
    return {};
  }
}

function writeStore(data: BlockedPlayersByAccount): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function useBlockedPlayers(accountId: string | null) {
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedPlayer[]>(() =>
    accountId ? readStore()[accountId] ?? [] : [],
  );

  useEffect(() => {
    setBlockedPlayers(accountId ? readStore()[accountId] ?? [] : []);
  }, [accountId]);

  const blockedIds = useMemo(() => blockedPlayers.map((p) => p.id), [blockedPlayers]);

  const isBlocked = useCallback(
    (playerId: string) => blockedPlayers.some((p) => p.id === playerId),
    [blockedPlayers],
  );

  const toggleBlockedPlayer = useCallback(
    (player: BlockedPlayer) => {
      if (!accountId || !player.id || player.id === accountId) return;
      setBlockedPlayers((prev) => {
        const exists = prev.some((p) => p.id === player.id);
        const next = exists ? prev.filter((p) => p.id !== player.id) : [...prev, player];
        const store = readStore();
        store[accountId] = next;
        writeStore(store);
        return next;
      });
    },
    [accountId],
  );

  const clearBlockedPlayers = useCallback(() => {
    if (!accountId) return;
    setBlockedPlayers([]);
    const store = readStore();
    delete store[accountId];
    writeStore(store);
  }, [accountId]);

  return useMemo(
    () => ({
      blockedPlayers,
      blockedIds,
      isBlocked,
      toggleBlockedPlayer,
      clearBlockedPlayers,
    }),
    [blockedPlayers, blockedIds, isBlocked, toggleBlockedPlayer, clearBlockedPlayers],
  );
}

export type BlockedPlayersState = ReturnType<typeof useBlockedPlayers>;
