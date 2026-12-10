import express from 'express';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { zPhotoUrl, zPassword } from '../src/middleware/validate.js';

describe('client address used by rate limits', () => {
  // express compiles the TRUST_PROXY setting into a function: (address, hop) => trusted?
  const app = express();
  app.set('trust proxy', config.trustProxy);
  const trusted = app.get('trust proxy fn') as (addr: string, i: number) => boolean;

  it('believes X-Forwarded-For only from proxies on a private network', () => {
    expect(trusted('127.0.0.1', 0)).toBe(true); // nginx on the same machine
    expect(trusted('172.18.0.5', 0)).toBe(true); // nginx container on the docker network
    expect(trusted('10.0.0.2', 0)).toBe(true); // hospital reverse proxy
  });
  it('ignores X-Forwarded-For from an internet address, so a fake header cannot dodge the limits', () => {
    expect(trusted('203.0.113.9', 0)).toBe(false);
    expect(trusted('8.8.8.8', 0)).toBe(false);
  });
});

describe('input checks', () => {
  it('accepts only http(s) picture links', () => {
    expect(zPhotoUrl.safeParse('https://example.com/a.jpg').success).toBe(true);
    expect(zPhotoUrl.safeParse('javascript:alert(1)').success).toBe(false);
    expect(zPhotoUrl.safeParse('data:text/html,<script>alert(1)</script>').success).toBe(false);
    expect(zPhotoUrl.safeParse('file:///etc/passwd').success).toBe(false);
  });
  it('needs strong staff passwords', () => {
    expect(zPassword.safeParse('password').success).toBe(false);
    expect(zPassword.safeParse('12345678').success).toBe(false);
    expect(zPassword.safeParse('Sahana2026').success).toBe(true);
  });
});

describe('CORS for a separately hosted frontend (Vercel)', async () => {
  const { default: request } = await import('supertest');
  const { createApp } = await import('../src/app.js');
  const allowed = config.corsOrigins[0];

  it('lets the configured frontend site call the API', async () => {
    const res = await request(createApp()).options('/api/health').set('Origin', allowed).set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(res.headers['access-control-allow-origin']).toBe(allowed);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });
  it('does not let other sites read API answers', async () => {
    const res = await request(createApp()).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
