#!/usr/bin/env node

import { performance } from 'node:perf_hooks';

const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:10000').replace(/\/$/, '');
const path = process.env.LOAD_PATH || '/health';
const totalRequests = Number(process.env.REQUESTS || 500);
const concurrency = Number(process.env.CONCURRENCY || 20);
const authToken = process.env.LOAD_AUTH_TOKEN;

if (!Number.isInteger(totalRequests) || totalRequests < 1 ||
    !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 500) {
    throw new Error('REQUESTS must be positive and CONCURRENCY must be between 1 and 500.');
}
if (!path.startsWith('/') || path.includes('://')) {
    throw new Error('LOAD_PATH must be a relative API path beginning with /.');
}

const durations = [];
let completed = 0;
let failures = 0;
let nextRequest = 0;

const worker = async () => {
    while (true) {
        const index = nextRequest;
        nextRequest += 1;
        if (index >= totalRequests) return;

        const startedAt = performance.now();
        try {
            const response = await fetch(baseUrl + path, {
                headers: authToken ? { Authorization: 'Bearer ' + authToken } : {},
                signal: AbortSignal.timeout(10_000),
            });
            if (!response.ok) failures += 1;
            await response.body?.cancel();
        } catch {
            failures += 1;
        } finally {
            durations.push(performance.now() - startedAt);
            completed += 1;
        }
    }
};

const startedAt = performance.now();
await Promise.all(Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker()));
const elapsedMs = performance.now() - startedAt;
durations.sort((a, b) => a - b);
const percentile = (p) => durations[Math.min(durations.length - 1, Math.ceil(durations.length * p) - 1)] ?? 0;
const requestsPerSecond = completed / (elapsedMs / 1000);

console.log(JSON.stringify({
    target: baseUrl + path,
    requests: completed,
    concurrency,
    failures,
    durationMs: Math.round(elapsedMs),
    requestsPerSecond: Math.round(requestsPerSecond * 100) / 100,
    latencyMs: {
        p50: Math.round(percentile(0.50) * 100) / 100,
        p95: Math.round(percentile(0.95) * 100) / 100,
        p99: Math.round(percentile(0.99) * 100) / 100,
    },
}, null, 2));

if (failures > 0) process.exitCode = 1;
