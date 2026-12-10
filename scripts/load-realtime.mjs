import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { scenario, vu } from 'k6/execution';
import http from 'k6/http';
import { Rate, Trend } from 'k6/metrics';
import ws from 'k6/ws';

const users = Number(__ENV.USERS || 100);
const rampSeconds = Number(__ENV.RAMP_SECONDS || Math.ceil(users * 2.2));
const holdSeconds = Number(__ENV.HOLD_SECONDS || 60);
if (![1, 100, 500, 1000].includes(users)) throw new Error('USERS must be 1 (smoke), 100, 500 or 1000.');
if (!Number.isInteger(rampSeconds) || rampSeconds < 1 || rampSeconds > 7200 ||
    !Number.isInteger(holdSeconds) || holdSeconds < 25 || holdSeconds > 1800) {
    throw new Error('Use RAMP_SECONDS in 1–7200 and HOLD_SECONDS in 25–1800.');
}

const baseUrl = (__ENV.BASE_URL || 'http://127.0.0.1:10000').replace(/\/$/, '');
const authority = baseUrl.match(/^https?:\/\/([a-z0-9.-]+)(?::\d+)?$/i)?.[1].toLowerCase();
const local = authority === 'localhost' || authority === '127.0.0.1';
if (!authority || authority === 'dicey.in' || (authority.endsWith('.dicey.in') && authority !== 'staging.dicey.in') ||
    (!local && (!baseUrl.startsWith('https://') || __ENV.DICEY_LOAD_CONFIRM !== authority))) {
    throw new Error('Use loopback or confirm an authorized HTTPS staging hostname with DICEY_LOAD_CONFIRM.');
}
const origin = __ENV.WS_ORIGIN || (local ? 'http://localhost:5173' : baseUrl);
const api = baseUrl + '/api/v1';
const websocketBase = baseUrl.replace(/^http/, 'ws');
const fixturePath = __ENV.FIXTURES;
if (!fixturePath) throw new Error('Set FIXTURES to the path of a JSON array of verified staging sessions.');

const fixtures = new SharedArray('Dicey staging sessions', () => {
    const rows = JSON.parse(open(fixturePath));
    if (!Array.isArray(rows) || rows.length < users) throw new Error('Provide at least USERS fixture rows.');
    const selected = rows.slice(0, users);
    const userIds = new Set();
    const tokens = new Set();
    for (const row of selected) {
        if (!row || typeof row.userId !== 'string' || !row.userId ||
            typeof row.accessToken !== 'string' || !row.accessToken ||
            typeof row.roomId !== 'string' ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.roomId)) {
            throw new Error('Each fixture needs a userId, accessToken and UUID roomId.');
        }
        if (userIds.has(row.userId) || tokens.has(row.accessToken)) {
            throw new Error('Each virtual user needs a distinct account and access token.');
        }
        userIds.add(row.userId);
        tokens.add(row.accessToken);
    }
    return selected;
});

const completed = new Rate('dicey_completed_session');
const subscribeMs = new Trend('dicey_subscribe_ms', true);
const heartbeatMs = new Trend('dicey_heartbeat_ms', true);
const joinAllowanceMs = 30_000;

export const options = {
    maxRedirects: 0,
    thresholds: {
        iterations: [`count>=${users}`],
        dicey_completed_session: ['rate==1'],
        http_req_failed: ['rate==0'],
        checks: ['rate==1'],
    },
    scenarios: {
        rooms: {
            executor: 'per-vu-iterations',
            vus: users,
            iterations: 1,
            maxDuration: `${rampSeconds + holdSeconds + 40}s`,
        },
    },
};

export default function () {
    const fixture = fixtures[vu.idInTest - 1];
    const scheduledStart = scenario.startTime + ((vu.idInTest - 1) / users) * rampSeconds * 1000;
    const delay = scheduledStart - Date.now();
    if (delay > 0) sleep(delay / 1000);
    const committedAt = scenario.startTime + rampSeconds * 1000 + joinAllowanceMs;
    const finishAt = committedAt + holdSeconds * 1000;
    const headers = { Authorization: 'Bearer ' + fixture.accessToken, Origin: origin };
    const requestOptions = { headers, timeout: '10s' };
    let passed = false;
    try {
        const room = http.get(api + '/rooms/' + fixture.roomId, {
            ...requestOptions, tags: { name: 'GET /api/v1/rooms/:roomId' },
        });
        if (!check(room, { 'authenticated room read': (res) => res.status === 200 })) return;

        const ticket = http.post(api + '/realtime/ticket', null, {
            ...requestOptions, tags: { name: 'POST /api/v1/realtime/ticket' },
        });
        if (!check(ticket, { 'ticket issued': (res) => res.status === 201 })) return;
        const data = ticket.json('data');
        if (!data || typeof data.ticket !== 'string' || !data.ticket || data.websocketPath !== '/realtime') return;

        let subscribedAt = 0;
        let snapshotReceivedAt = 0;
        let pendingPing = 0;
        let lastPongAt = 0;
        let protocolError = false;
        const response = ws.connect(websocketBase + '/realtime?ticket=' + encodeURIComponent(data.ticket), {
            headers: { Origin: origin },
            tags: { name: 'WS /realtime', url: websocketBase + '/realtime' },
        }, (socket) => {
            const ping = () => {
                if (pendingPing) {
                    protocolError = true;
                    socket.close();
                    return;
                }
                pendingPing = Date.now();
                socket.send(JSON.stringify({ type: 'ping' }));
            };
            socket.on('open', () => {
                const sentAt = Date.now();
                socket.on('message', (raw) => {
                    let event;
                    try {
                        event = JSON.parse(raw);
                    } catch {
                        protocolError = true;
                        socket.close();
                        return;
                    }
                    if (event.type === 'room:subscribed' && event.roomId === fixture.roomId && !subscribedAt) {
                        subscribedAt = Date.now();
                        subscribeMs.add(subscribedAt - sentAt);
                    } else if (event.type === 'room:snapshot' && event.room?.id === fixture.roomId && !snapshotReceivedAt) {
                        snapshotReceivedAt = Date.now();
                    } else if (event.type === 'pong' && pendingPing) {
                        lastPongAt = Date.now();
                        heartbeatMs.add(lastPongAt - pendingPing);
                        pendingPing = 0;
                    } else if (event.type === 'error' || event.type === 'session:replaced') {
                        protocolError = true;
                        socket.close();
                    }
                });
                socket.send(JSON.stringify({ type: 'room:subscribe', roomId: fixture.roomId }));
                ping();
                socket.setInterval(ping, 20_000);
                socket.setTimeout(() => {
                    passed = !protocolError && subscribedAt > 0 && subscribedAt <= committedAt &&
                        snapshotReceivedAt > 0 && snapshotReceivedAt <= committedAt && lastPongAt >= committedAt;
                    socket.close();
                }, Math.max(1, finishAt - Date.now()));
            });
            socket.on('error', () => { protocolError = true; });
        });
        const upgraded = check(response, { 'WebSocket upgraded': (res) => res?.status === 101 });
        passed = passed && upgraded && !protocolError;
    } finally {
        check(passed, { 'subscribed and responsive through the hold period': (ok) => ok });
        completed.add(passed);
    }
}
