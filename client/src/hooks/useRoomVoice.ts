import { useCallback, useEffect, useRef, useState } from 'react';
import { realtimeClient } from '../api/realtime.js';
import { roomsApi } from '../api/rooms.js';
import { duckMusic, getAudioSettings, subscribeAudioSettings } from '../audio/index.js';
import type { IUser, RoomDocument } from '../types.js';

export interface RoomVoiceState {
  supported: boolean;
  micOn: boolean;
  micBusy: boolean;
  speakerOn: boolean;
  playbackBlocked: boolean;
  remoteMicByUserId: Record<string, boolean>;
  mutedPeers: Record<string, boolean>;
  speakingByUserId: Record<string, boolean>;
  voiceError: string | null;
  isBlocked: (peerUserId: string) => boolean;
  toggleMic: () => Promise<void>;
  toggleSpeaker: () => void;
  unlockAudio: () => void;
  togglePeerMute: (peerUserId: string) => void;
  clearVoiceError: () => void;
}

interface UseRoomVoiceOptions {
  room: RoomDocument | null;
  user: IUser | null;
  enabled: boolean;
  blockedPlayerIds?: readonly string[];
  onNotice?: (message: string) => void;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  remoteStream: MediaStream | null;
  iceRestartAttempted: boolean;
  disconnectTimer: number | null;
}

interface MeterEntry {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
  lastSpokeAt: number;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const SPEAKING_RMS_THRESHOLD = 0.022;
const SPEAKING_HANG_MS = 340;
const METER_INTERVAL_MS = 120;

const RELAY_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const RELAY_INITIAL_WAIT_MS = 1500;

const parseBaseIceServers = (): RTCIceServer[] => {
  const raw = import.meta.env.VITE_ICE_SERVERS as string | undefined;
  if (!raw) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(raw) as RTCIceServer[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // fall back to default STUN servers
  }
  return DEFAULT_ICE_SERVERS;
};

const isVoiceSupported = (): boolean =>
  typeof window !== 'undefined' &&
  typeof RTCPeerConnection !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia);

export function useRoomVoice({
  room,
  user,
  enabled,
  blockedPlayerIds = [],
  onNotice,
}: UseRoomVoiceOptions): RoomVoiceState {
  const supported = isVoiceSupported();
  const [micOn, setMicOn] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [remoteMicByUserId, setRemoteMicByUserId] = useState<Record<string, boolean>>({});
  const [mutedPeers, setMutedPeers] = useState<Record<string, boolean>>({});
  const [speakingByUserId, setSpeakingByUserId] = useState<Record<string, boolean>>({});
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const roomId = enabled && room ? room.id : null;
  const userId = user?.id ?? null;

  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const pendingIceByUserRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const voiceGenRef = useRef(0);
  const localStreamRef = useRef<MediaStream | null>(null);
  const micOnRef = useRef(false);
  const speakerOnRef = useRef(true);
  const playbackBlockedRef = useRef(false);
  const mutedPeersRef = useRef<Record<string, boolean>>({});
  const remoteMicRef = useRef<Record<string, boolean>>({});
  const voiceVolumeRef = useRef(getAudioSettings().voiceVolume);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const metersRef = useRef<Map<string, MeterEntry>>(new Map());
  const lastDuckAtRef = useRef(0);
  const onNoticeRef = useRef(onNotice);
  const blockedSetRef = useRef<Set<string>>(new Set(blockedPlayerIds));
  const roomPlayersRef = useRef<string[]>([]);
  const baseIceServersRef = useRef<RTCIceServer[]>(parseBaseIceServers());
  const relayServersRef = useRef<RTCIceServer[]>([]);
  const relayPendingRef = useRef<Promise<void> | null>(null);

  onNoticeRef.current = onNotice;
  micOnRef.current = micOn;
  speakerOnRef.current = speakerOn;
  playbackBlockedRef.current = playbackBlocked;
  mutedPeersRef.current = mutedPeers;
  remoteMicRef.current = remoteMicByUserId;
  blockedSetRef.current = new Set(blockedPlayerIds);
  roomPlayersRef.current = (room?.players ?? [])
    .map((p) => p.id)
    .filter((id) => !blockedSetRef.current.has(id));

  const getIceServers = useCallback(
    (): RTCIceServer[] => [...baseIceServersRef.current, ...relayServersRef.current],
    [],
  );

  const waitForRelay = useCallback(async (timeoutMs = RELAY_INITIAL_WAIT_MS): Promise<void> => {
    const pending = relayPendingRef.current;
    if (!pending) return;
    await Promise.race([
      pending,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, timeoutMs);
      }),
    ]);
  }, []);

  const ensureMeterContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!meterCtxRef.current) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      meterCtxRef.current = new Ctor();
    }
    if (meterCtxRef.current.state === 'suspended') {
      void meterCtxRef.current.resume().catch(() => {});
    }
    return meterCtxRef.current;
  }, []);

  const attachMeter = useCallback(
    (id: string, stream: MediaStream) => {
      const existing = metersRef.current.get(id);
      if (existing) {
        try {
          existing.source.disconnect();
        } catch {
          // ignore
        }
        metersRef.current.delete(id);
      }
      const ctx = ensureMeterContext();
      if (!ctx || stream.getAudioTracks().length === 0) return;
      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5;
        source.connect(analyser);
        metersRef.current.set(id, {
          source,
          analyser,
          data: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
          lastSpokeAt: 0,
        });
      } catch {
        // ignore WebAudio metering errors
      }
    },
    [ensureMeterContext],
  );

  const detachMeter = useCallback((id: string) => {
    const entry = metersRef.current.get(id);
    if (!entry) return;
    try {
      entry.source.disconnect();
    } catch {
      // ignore
    }
    metersRef.current.delete(id);
    setSpeakingByUserId((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const syncPeerAudioElement = useCallback((peerId: string, entry: PeerEntry) => {
    const isMuted = !speakerOnRef.current || Boolean(mutedPeersRef.current[peerId]);
    entry.audioEl.muted = isMuted;
    entry.audioEl.volume = Math.max(0, Math.min(1, voiceVolumeRef.current));
  }, []);

  const refreshPlaybackBlockedState = useCallback(() => {
    if (!speakerOnRef.current) {
      setPlaybackBlocked(false);
      return;
    }
    let anyBlocked = false;
    peersRef.current.forEach((entry, peerId) => {
      if (
        entry.audioEl.srcObject &&
        !mutedPeersRef.current[peerId] &&
        entry.audioEl.paused
      ) {
        anyBlocked = true;
      }
    });
    if (!anyBlocked) {
      setPlaybackBlocked(false);
    }
  }, []);

  const attemptPlay = useCallback(
    (peerId: string, entry: PeerEntry) => {
      if (!entry.audioEl.srcObject) return;
      void entry.audioEl
        .play()
        .then(() => {
          refreshPlaybackBlockedState();
        })
        .catch(() => {
          if (speakerOnRef.current && !mutedPeersRef.current[peerId]) {
            setPlaybackBlocked(true);
          }
        });
    },
    [refreshPlaybackBlockedState],
  );

  const syncAllAudioElements = useCallback(() => {
    peersRef.current.forEach((entry, peerId) => {
      syncPeerAudioElement(peerId, entry);
    });
    if (!speakerOnRef.current) {
      setPlaybackBlocked(false);
    }
  }, [syncPeerAudioElement]);

  // Subscribe to voiceVolume changes from SettingsModal
  useEffect(() => {
    return subscribeAudioSettings((next) => {
      voiceVolumeRef.current = next.voiceVolume;
      syncAllAudioElements();
    });
  }, [syncAllAudioElements]);

  useEffect(() => {
    syncAllAudioElements();
  }, [speakerOn, mutedPeers, syncAllAudioElements]);

  const closePeer = useCallback(
    (peerId: string) => {
      pendingIceByUserRef.current.delete(peerId);
      const entry = peersRef.current.get(peerId);
      if (!entry) return;
      peersRef.current.delete(peerId);
      if (entry.disconnectTimer !== null) {
        window.clearTimeout(entry.disconnectTimer);
        entry.disconnectTimer = null;
      }
      detachMeter(peerId);
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onnegotiationneeded = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // ignore
      }
      try {
        entry.audioEl.pause();
        entry.audioEl.srcObject = null;
      } catch {
        // ignore
      }
    },
    [detachMeter],
  );

  const ensurePeerConnection = useCallback(
    (peerId: string, activeRoomId: string, myUserId: string): PeerEntry | null => {
      if (blockedSetRef.current.has(peerId)) return null;
      const existing = peersRef.current.get(peerId);
      if (existing) {
        const state = existing.pc.connectionState;
        if (state === 'failed' || state === 'closed' || state === 'disconnected') {
          closePeer(peerId);
        } else {
          return existing;
        }
      }
      if (typeof RTCPeerConnection === 'undefined') return null;

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      const audioEl = new Audio();
      audioEl.autoplay = true;
      audioEl.setAttribute('playsinline', 'true');

      const earlyIce = pendingIceByUserRef.current.get(peerId);
      if (earlyIce) {
        pendingIceByUserRef.current.delete(peerId);
      }

      const entry: PeerEntry = {
        pc,
        audioEl,
        pendingIce: earlyIce ? [...earlyIce] : [],
        makingOffer: false,
        ignoreOffer: false,
        remoteStream: null,
        iceRestartAttempted: false,
        disconnectTimer: null,
      };
      peersRef.current.set(peerId, entry);
      syncPeerAudioElement(peerId, entry);

      // Attach existing local audio track if we already captured the mic
      const localStream = localStreamRef.current;
      if (localStream) {
        for (const track of localStream.getAudioTracks()) {
          pc.addTrack(track, localStream);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          realtimeClient.sendVoiceSignal('voice:ice', activeRoomId, peerId, {
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        entry.remoteStream = stream;
        entry.audioEl.srcObject = stream;
        syncPeerAudioElement(peerId, entry);
        attemptPlay(peerId, entry);
        attachMeter(peerId, stream);
      };

      pc.onnegotiationneeded = async () => {
        if (entry.makingOffer || pc.signalingState !== 'stable') return;
        try {
          entry.makingOffer = true;
          const offer = await pc.createOffer({ offerToReceiveAudio: true });
          if (pc.signalingState !== 'stable') return;
          await pc.setLocalDescription(offer);
          if (pc.localDescription) {
            realtimeClient.sendVoiceSignal('voice:offer', activeRoomId, peerId, {
              sdp: pc.localDescription.toJSON(),
            });
          }
        } catch {
          // ignore transient negotiation errors
        } finally {
          entry.makingOffer = false;
        }
      };

      pc.onconnectionstatechange = () => {
        if (peersRef.current.get(peerId) !== entry) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          entry.iceRestartAttempted = false;
          if (entry.disconnectTimer !== null) {
            window.clearTimeout(entry.disconnectTimer);
            entry.disconnectTimer = null;
          }
          return;
        }
        if (state === 'disconnected') {
          if (entry.disconnectTimer === null) {
            entry.disconnectTimer = window.setTimeout(() => {
              entry.disconnectTimer = null;
              if (peersRef.current.get(peerId) !== entry) return;
              if (pc.connectionState !== 'disconnected') return;
              if (
                !entry.iceRestartAttempted &&
                pc.signalingState === 'stable' &&
                typeof pc.restartIce === 'function'
              ) {
                entry.iceRestartAttempted = true;
                try {
                  pc.restartIce();
                } catch {
                  closePeer(peerId);
                }
              } else {
                closePeer(peerId);
                if (micOnRef.current && localStreamRef.current && !blockedSetRef.current.has(peerId)) {
                  ensurePeerConnection(peerId, activeRoomId, myUserId);
                }
              }
            }, 3500);
          }
          return;
        }
        if (state === 'failed') {
          if (
            !entry.iceRestartAttempted &&
            pc.signalingState === 'stable' &&
            typeof pc.restartIce === 'function'
          ) {
            entry.iceRestartAttempted = true;
            try {
              pc.restartIce();
            } catch {
              closePeer(peerId);
            }
          } else {
            closePeer(peerId);
            if (micOnRef.current && localStreamRef.current && !blockedSetRef.current.has(peerId)) {
              ensurePeerConnection(peerId, activeRoomId, myUserId);
            }
          }
          return;
        }
        if (state === 'closed') {
          closePeer(peerId);
        }
      };

      // Deterministic polite peer: lexicographically smaller userId initiates when both exist
      void myUserId;
      return entry;
    },
    [attachMeter, attemptPlay, closePeer, getIceServers, syncPeerAudioElement],
  );

  // Voice Activity Detection polling loop (smooth speaking glow + gentle BGM ducking)
  useEffect(() => {
    if (!roomId || !userId) return;

    const timer = window.setInterval(() => {
      const now = Date.now();
      let anyRemoteSpeaking = false;
      const computedSpeaking: Record<string, boolean> = {};

      metersRef.current.forEach((meter, id) => {
        const isSelf = id === userId;
        const isAllowed = isSelf
          ? micOnRef.current
          : Boolean(remoteMicRef.current[id]) &&
            speakerOnRef.current &&
            !mutedPeersRef.current[id];

        let speaking = false;
        if (isAllowed) {
          meter.analyser.getByteTimeDomainData(meter.data);
          let sumSq = 0;
          for (let i = 0; i < meter.data.length; i += 1) {
            const normalized = (meter.data[i] - 128) / 128;
            sumSq += normalized * normalized;
          }
          const rms = Math.sqrt(sumSq / meter.data.length);
          if (rms >= SPEAKING_RMS_THRESHOLD) {
            meter.lastSpokeAt = now;
            speaking = true;
          } else if (now - meter.lastSpokeAt < SPEAKING_HANG_MS) {
            speaking = true;
          }
        }

        if (speaking) {
          computedSpeaking[id] = true;
          if (!isSelf) {
            anyRemoteSpeaking = true;
          }
        }
      });

      setSpeakingByUserId((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(computedSpeaking);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => Boolean(prev[k]) === Boolean(computedSpeaking[k]))
        ) {
          return prev;
        }
        return computedSpeaking;
      });

      if (anyRemoteSpeaking && now - lastDuckAtRef.current > 420) {
        lastDuckAtRef.current = now;
        duckMusic(0.55, 0.42);
      }
    }, METER_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [roomId, userId]);

  const releaseLocalMic = useCallback(
    (myUserId: string | null) => {
      const stream = localStreamRef.current;
      if (!stream) return;
      const tracks = stream.getAudioTracks();
      for (const entry of peersRef.current.values()) {
        for (const sender of entry.pc.getSenders()) {
          if (sender.track && tracks.some((t) => t.id === sender.track?.id)) {
            try {
              entry.pc.removeTrack(sender);
            } catch {
              // ignore if peer closed concurrently
            }
          }
        }
      }
      for (const track of stream.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
      if (myUserId) detachMeter(myUserId);
    },
    [detachMeter],
  );

  const unlockAudio = useCallback(() => {
    if (meterCtxRef.current?.state === 'suspended') {
      void meterCtxRef.current.resume().catch(() => {});
    }
    let anyAudio = false;
    peersRef.current.forEach((entry, peerId) => {
      if (entry.audioEl.srcObject) {
        anyAudio = true;
        attemptPlay(peerId, entry);
      }
    });
    if (!anyAudio) {
      setPlaybackBlocked(false);
    }
  }, [attemptPlay]);

  // WebSocket voice signaling listener, TURN credential loader, & room lifecycle cleanup
  useEffect(() => {
    if (!roomId || !userId || !supported) {
      return;
    }

    const activeRoomId = roomId;
    const myUserId = userId;
    let active = true;
    let relayRequestId = 0;

    const loadRelay = (): Promise<void> => {
      const reqId = ++relayRequestId;
      const promise = roomsApi
        .getIceServers(activeRoomId)
        .then(({ iceServers, relayConfigured }) => {
          if (!active || reqId !== relayRequestId) return;
          if (!relayConfigured || iceServers.length === 0) {
            console.warn('[voice] TURN relay is not configured on backend; using STUN fallback only.');
          }
          relayServersRef.current = iceServers;
          const combined = getIceServers();
          for (const [peerId, entry] of [...peersRef.current.entries()]) {
            try {
              entry.pc.setConfiguration({ iceServers: combined });
            } catch {
              // ignore if peer is closed or browser rejects config update
            }
            if (iceServers.length > 0 && entry.pc.connectionState !== 'connected') {
              if (
                entry.pc.signalingState === 'stable' &&
                typeof entry.pc.restartIce === 'function'
              ) {
                try {
                  entry.pc.restartIce();
                } catch {
                  // ignore
                }
              } else if (
                entry.pc.connectionState === 'failed' ||
                entry.pc.connectionState === 'disconnected'
              ) {
                closePeer(peerId);
                if (micOnRef.current && localStreamRef.current && !blockedSetRef.current.has(peerId)) {
                  ensurePeerConnection(peerId, activeRoomId, myUserId);
                }
              }
            }
          }
        })
        .catch(() => {
          if (!active || reqId !== relayRequestId) return;
          console.warn('[voice] Failed to load TURN relay credentials; using STUN fallback only.');
        });
      relayPendingRef.current = promise;
      return promise;
    };

    void loadRelay();
    const relayRefreshTimer = window.setInterval(() => {
      if (!document.hidden) void loadRelay();
    }, RELAY_REFRESH_INTERVAL_MS);

    const handleSignalOffer = async (fromUserId: string, sdp: RTCSessionDescriptionInit) => {
      if (blockedSetRef.current.has(fromUserId)) return;
      await waitForRelay();
      if (!active || blockedSetRef.current.has(fromUserId)) return;
      const entry = ensurePeerConnection(fromUserId, activeRoomId, myUserId);
      if (!entry) return;
      const { pc } = entry;
      const polite = myUserId > fromUserId;
      const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
      entry.ignoreOffer = !polite && offerCollision;
      if (entry.ignoreOffer) return;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const earlyIce = pendingIceByUserRef.current.get(fromUserId);
        if (earlyIce) {
          pendingIceByUserRef.current.delete(fromUserId);
          entry.pendingIce.push(...earlyIce);
        }
        for (const ice of entry.pendingIce.splice(0)) {
          await pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (pc.localDescription) {
          realtimeClient.sendVoiceSignal('voice:answer', activeRoomId, fromUserId, {
            sdp: pc.localDescription.toJSON(),
          });
        }
      } catch {
        // ignore signaling race
      }
    };

    const handleSignalAnswer = async (fromUserId: string, sdp: RTCSessionDescriptionInit) => {
      if (blockedSetRef.current.has(fromUserId)) return;
      const entry = peersRef.current.get(fromUserId);
      if (!entry) return;
      try {
        if (entry.pc.signalingState === 'have-local-offer') {
          entry.ignoreOffer = false;
          await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
          const earlyIce = pendingIceByUserRef.current.get(fromUserId);
          if (earlyIce) {
            pendingIceByUserRef.current.delete(fromUserId);
            entry.pendingIce.push(...earlyIce);
          }
          for (const ice of entry.pendingIce.splice(0)) {
            await entry.pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
          }
        }
      } catch {
        // ignore stale answer
      }
    };

    const handleSignalIce = async (fromUserId: string, candidate: RTCIceCandidateInit) => {
      if (blockedSetRef.current.has(fromUserId)) return;
      const entry = peersRef.current.get(fromUserId);
      if (!entry) {
        const queued = pendingIceByUserRef.current.get(fromUserId) ?? [];
        if (queued.length < 64) {
          queued.push(candidate);
          pendingIceByUserRef.current.set(fromUserId, queued);
        }
        return;
      }
      if (entry.ignoreOffer) return;
      if (!entry.pc.remoteDescription) {
        if (entry.pendingIce.length < 64) {
          entry.pendingIce.push(candidate);
        }
        return;
      }
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore invalid/stale ICE
      }
    };

    const unsub = realtimeClient.addListener((event) => {
      if (event.type === 'session:replaced') {
        releaseLocalMic(myUserId);
        for (const peerId of [...peersRef.current.keys()]) {
          closePeer(peerId);
        }
        setMicOn(false);
        setPlaybackBlocked(false);
        const msg = event.message ?? 'Your account was opened in another tab or device.';
        setVoiceError(msg);
        onNoticeRef.current?.(msg);
        return;
      }

      if (
        event.type === 'error' &&
        (event.code === 'VOICE_RATE_LIMITED' || event.code === 'VOICE_SIGNAL_FAILED')
      ) {
        setVoiceError(event.message ?? 'Voice signaling failed. Please try again.');
        return;
      }

      if (event.type === 'room:subscribed' && event.roomId === activeRoomId) {
        // Clear any dead/disconnected peers after WebSocket reconnect before re-syncing
        for (const [peerId, entry] of [...peersRef.current.entries()]) {
          const st = entry.pc.connectionState;
          if (st === 'failed' || st === 'disconnected' || st === 'closed') {
            closePeer(peerId);
          }
        }
        realtimeClient.sendVoiceSyncRequest(activeRoomId);
        realtimeClient.sendVoiceState(activeRoomId, micOnRef.current, true);
        if (micOnRef.current && localStreamRef.current) {
          void waitForRelay().then(() => {
            if (!active || !micOnRef.current || !localStreamRef.current) return;
            for (const peerId of roomPlayersRef.current) {
              if (peerId !== myUserId && !blockedSetRef.current.has(peerId)) {
                ensurePeerConnection(peerId, activeRoomId, myUserId);
              }
            }
          });
        }
        return;
      }

      if (event.roomId !== activeRoomId) return;

      if (event.type === 'voice:sync-request' && event.userId && event.userId !== myUserId) {
        if (blockedSetRef.current.has(event.userId)) return;
        // Reply with our current mic state so newcomers immediately see our status
        realtimeClient.sendVoiceState(activeRoomId, micOnRef.current, true);
        // If our mic is already active, proactively connect (or recreate dead peer) to the newcomer
        if (micOnRef.current && localStreamRef.current) {
          const existing = peersRef.current.get(event.userId);
          if (existing) {
            closePeer(event.userId);
          }
          ensurePeerConnection(event.userId, activeRoomId, myUserId);
        }
        return;
      }

      if (event.type === 'voice:state' && event.userId && event.userId !== myUserId) {
        const peerId = event.userId;
        if (blockedSetRef.current.has(peerId)) return;
        const peerMicOn = Boolean(event.micOn);
        const peerJoined = event.joined !== false;
        setRemoteMicByUserId((prev) => {
          if (!peerJoined) {
            if (!(peerId in prev)) return prev;
            const next = { ...prev };
            delete next[peerId];
            return next;
          }
          if (prev[peerId] === peerMicOn) return prev;
          return { ...prev, [peerId]: peerMicOn };
        });
        if (!peerJoined) {
          closePeer(peerId);
        } else if (micOnRef.current && localStreamRef.current) {
          // Recover one-way voice when speaker reconnects and a listen-only peer replies with voice:state
          const existing = peersRef.current.get(peerId);
          const state = existing?.pc.connectionState;
          if (!existing || state === 'failed' || state === 'disconnected' || state === 'closed') {
            ensurePeerConnection(peerId, activeRoomId, myUserId);
          }
        }
        return;
      }

      if (event.type === 'voice:leave' && event.userId && event.userId !== myUserId) {
        const peerId = event.userId;
        setRemoteMicByUserId((prev) => {
          if (!(peerId in prev)) return prev;
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        closePeer(peerId);
        return;
      }

      if (
        event.type === 'voice:offer' &&
        event.fromUserId &&
        event.payload &&
        typeof event.payload.sdp === 'object' &&
        event.payload.sdp !== null
      ) {
        void handleSignalOffer(event.fromUserId, event.payload.sdp as RTCSessionDescriptionInit);
        return;
      }

      if (
        event.type === 'voice:answer' &&
        event.fromUserId &&
        event.payload &&
        typeof event.payload.sdp === 'object' &&
        event.payload.sdp !== null
      ) {
        void handleSignalAnswer(event.fromUserId, event.payload.sdp as RTCSessionDescriptionInit);
        return;
      }

      if (
        event.type === 'voice:ice' &&
        event.fromUserId &&
        event.payload &&
        typeof event.payload.candidate === 'object' &&
        event.payload.candidate !== null
      ) {
        void handleSignalIce(event.fromUserId, event.payload.candidate as RTCIceCandidateInit);
      }
    });

    // If socket is already open (e.g., transitioning Lobby -> Game or late mount), sync now
    realtimeClient.sendVoiceSyncRequest(activeRoomId);
    realtimeClient.sendVoiceState(activeRoomId, micOnRef.current, true);

    return () => {
      active = false;
      window.clearInterval(relayRefreshTimer);
      relayServersRef.current = [];
      relayPendingRef.current = null;
      voiceGenRef.current += 1;
      unsub();
      realtimeClient.sendVoiceState(activeRoomId, false, false);
      pendingIceByUserRef.current.clear();
      for (const peerId of [...peersRef.current.keys()]) {
        closePeer(peerId);
      }
      releaseLocalMic(myUserId);
      if (meterCtxRef.current) {
        void meterCtxRef.current.close().catch(() => {});
        meterCtxRef.current = null;
      }
      setMicOn(false);
      setMicBusy(false);
      setPlaybackBlocked(false);
      setRemoteMicByUserId({});
      setMutedPeers({});
      setSpeakingByUserId({});
      setVoiceError(null);
    };
  }, [
    roomId,
    userId,
    supported,
    ensurePeerConnection,
    closePeer,
    getIceServers,
    waitForRelay,
    releaseLocalMic,
  ]);

  // Prune peers who left the room roster or were blocked
  useEffect(() => {
    if (!room) return;
    const blocked = new Set(blockedPlayerIds);
    const validIds = new Set(room.players.map((p) => p.id).filter((id) => !blocked.has(id)));
    for (const peerId of [...peersRef.current.keys()]) {
      if (!validIds.has(peerId)) {
        closePeer(peerId);
      }
    }
    for (const peerId of [...pendingIceByUserRef.current.keys()]) {
      if (!validIds.has(peerId)) {
        pendingIceByUserRef.current.delete(peerId);
      }
    }
    setRemoteMicByUserId((prev) => {
      let changed = false;
      const next: Record<string, boolean> = {};
      for (const [id, val] of Object.entries(prev)) {
        if (validIds.has(id)) {
          next[id] = val;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setMutedPeers((prev) => {
      let changed = false;
      const next: Record<string, boolean> = {};
      for (const [id, val] of Object.entries(prev)) {
        if (validIds.has(id)) {
          next[id] = val;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [room, blockedPlayerIds, closePeer]);

  const toggleMic = useCallback(async () => {
    if (!roomId || !userId || micBusy) return;
    if (!supported) {
      const msg = 'Voice chat requires microphone support (HTTPS / modern browser).';
      setVoiceError(msg);
      onNoticeRef.current?.(msg);
      return;
    }

    // Resume meter AudioContext and unlock audio elements on user gesture
    unlockAudio();

    // Turning mic OFF: release capture immediately so browser mic indicator turns off
    if (micOnRef.current || localStreamRef.current) {
      voiceGenRef.current += 1;
      releaseLocalMic(userId);
      setMicOn(false);
      setVoiceError(null);
      realtimeClient.sendVoiceState(roomId, false, true);
      return;
    }

    // Turning mic ON: request microphone capture and wait briefly for TURN relay config
    const gen = ++voiceGenRef.current;
    setMicBusy(true);
    setVoiceError(null);
    try {
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        }),
        waitForRelay(),
      ]);

      if (voiceGenRef.current !== gen) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      localStreamRef.current = stream;
      attachMeter(userId, stream);
      setMicOn(true);
      realtimeClient.sendVoiceState(roomId, true, true);

      // Attach audio track to existing peers & connect to any other non-blocked players in the room
      for (const peerId of roomPlayersRef.current) {
        if (peerId === userId || blockedSetRef.current.has(peerId)) continue;
        const existing = peersRef.current.get(peerId);
        if (existing) {
          const existingTrackIds = new Set(
            existing.pc.getSenders().map((s) => s.track?.id).filter(Boolean),
          );
          for (const track of stream.getAudioTracks()) {
            if (!existingTrackIds.has(track.id)) {
              existing.pc.addTrack(track, stream);
            }
          }
        } else {
          ensurePeerConnection(peerId, roomId, userId);
        }
      }
    } catch (err) {
      if (voiceGenRef.current !== gen) return;
      const name = err instanceof DOMException ? err.name : '';
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Microphone permission blocked — allow mic in browser settings.'
          : name === 'NotFoundError'
            ? 'No microphone found on this device.'
            : 'Could not access microphone.';
      setVoiceError(msg);
      onNoticeRef.current?.(msg);
    } finally {
      if (voiceGenRef.current === gen) {
        setMicBusy(false);
      }
    }
  }, [
    roomId,
    userId,
    micBusy,
    supported,
    attachMeter,
    ensurePeerConnection,
    releaseLocalMic,
    unlockAudio,
    waitForRelay,
  ]);

  const toggleSpeaker = useCallback(() => {
    if (meterCtxRef.current?.state === 'suspended') {
      void meterCtxRef.current.resume().catch(() => {});
    }
    // If browser blocked autoplay while speaker is already ON, first tap unlocks playback instead of muting
    if (speakerOnRef.current && playbackBlockedRef.current) {
      unlockAudio();
      return;
    }
    setSpeakerOn((prev) => {
      const next = !prev;
      if (next) {
        // Resume any deferred remote audio playback on user gesture
        peersRef.current.forEach((entry, peerId) => {
          if (entry.audioEl.srcObject && entry.audioEl.paused) {
            attemptPlay(peerId, entry);
          }
        });
      } else {
        setPlaybackBlocked(false);
      }
      return next;
    });
  }, [attemptPlay, unlockAudio]);

  const togglePeerMute = useCallback(
    (peerUserId: string) => {
      if (meterCtxRef.current?.state === 'suspended') {
        void meterCtxRef.current.resume().catch(() => {});
      }
      // If global speaker is OFF and user taps a specific player's speaker,
      // turn global speaker ON while keeping all other peers muted and unmuting only peerUserId.
      if (!speakerOnRef.current) {
        setSpeakerOn(true);
        setMutedPeers((prev) => {
          const next: Record<string, boolean> = { ...prev };
          for (const id of roomPlayersRef.current) {
            if (id !== userId && id !== peerUserId) {
              next[id] = true;
            }
          }
          for (const id of peersRef.current.keys()) {
            if (id !== userId && id !== peerUserId) {
              next[id] = true;
            }
          }
          delete next[peerUserId];
          return next;
        });
        const entry = peersRef.current.get(peerUserId);
        if (entry && entry.audioEl.srcObject && entry.audioEl.paused) {
          attemptPlay(peerUserId, entry);
        }
        return;
      }

      setMutedPeers((prev) => {
        const next = { ...prev };
        if (next[peerUserId]) {
          delete next[peerUserId];
        } else {
          next[peerUserId] = true;
        }
        return next;
      });
    },
    [userId, attemptPlay],
  );

  const isBlocked = useCallback(
    (peerUserId: string) => blockedSetRef.current.has(peerUserId),
    [],
  );

  const clearVoiceError = useCallback(() => setVoiceError(null), []);

  return {
    supported,
    micOn,
    micBusy,
    speakerOn,
    playbackBlocked,
    remoteMicByUserId,
    mutedPeers,
    speakingByUserId,
    voiceError,
    isBlocked,
    toggleMic,
    toggleSpeaker,
    unlockAudio,
    togglePeerMute,
    clearVoiceError,
  };
}
