// Demo/deploy hardening: the storefront origin must not expose the admin API, and the demo owner password
// is generated per install (scripts/demo-env.sh → .env.demo, gitignored), never committed.
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('storefront nginx', () => {
  const conf = read('deploy/nginx.conf.template');
  const proxied = [...conf.matchAll(/location\s+(\S+\s+)?(\S+)\s*\{([^}]*)\}/g)]
    .filter((m) => m[3]!.includes('proxy_pass'))
    .map((m) => m[2]!);

  it('proxies only the storefront API, media and webhooks (+ health)', () => {
    const reaches = (path: string) => proxied.some((loc) => (loc.startsWith('^') || loc.startsWith('~') ? new RegExp(loc).test(path) : path.startsWith(loc)));
    expect(proxied.length).toBeGreaterThan(0);
    for (const p of ['/storefront/api/v1/products', '/media/a.png', '/webhooks/stripe', '/healthz']) expect(reaches(p), p).toBe(true);
    for (const p of ['/admin/api/v1/auth/login', '/admin/api/v1/orders', '/docs', '/openapi.json']) expect(reaches(p), p).toBe(false);
  });

  // The backend rate-limits by client IP (CRK_TRUSTED_PROXY_HOPS=1: one trusted hop from the right of
  // X-Forwarded-For). nginx is the only hop, so it must overwrite the header with the peer address:
  // appending ($proxy_add_x_forwarded_for) keeps whatever the client sent, which lets it pick its own key.
  it('overwrites X-Forwarded-For with the client address and sets X-Real-IP', () => {
    expect(conf).not.toMatch(/\$proxy_add_x_forwarded_for/);
    // whole location blocks (their bodies contain `${API_UPSTREAM}`, so match up to the closing `    }` line)
    const blocks = [...conf.matchAll(/location\s+(\S+\s+)?(\S+)\s*\{([\s\S]*?)\n {4}\}/g)].filter((m) =>
      m[3]!.includes('proxy_pass'),
    );
    const storefront = blocks.find((m) => m[2]!.includes('storefront'))![3]!;
    expect(storefront).toMatch(/proxy_set_header\s+X-Forwarded-For\s+\$remote_addr;/);
    expect(storefront).toMatch(/proxy_set_header\s+X-Real-IP\s+\$remote_addr;/);
    for (const [, , , body] of blocks) {
      const xff = /proxy_set_header\s+X-Forwarded-For\s+(\S+);/.exec(body!)?.[1];
      if (xff) expect(xff).toBe('$remote_addr');
    }
  });
});

/** The `services.<name>:` block of compose.demo.yaml (up to the next top-level service). */
const service = (compose: string, name: string) =>
  new RegExp(`^  ${name}:\\n((?:    .*\\n|\\s*\\n)*)`, 'm').exec(compose)?.[1] ?? '';

describe('demo compose', () => {
  const compose = read('compose.demo.yaml');

  it('api trusts exactly one proxy hop (the storefront nginx) for the client IP', () => {
    const api = service(compose, 'api');
    expect(api).toMatch(/CRK_TRUSTED_PROXY_HOPS: "1"/);
  });

  it('setup bootstraps idempotently with `bootstrap --if-missing` on the runtime image', () => {
    const setup = service(compose, 'setup');
    expect(setup).toMatch(/--if-missing/);
    expect(setup).not.toMatch(/grep -q conflict/);
    expect(setup).not.toMatch(/target: build/);
  });
});

describe('demo owner password', () => {
  it('is not committed: compose takes it from the environment', () => {
    const compose = read('compose.demo.yaml');
    expect(compose).not.toMatch(/e2e-owner-password/);
    expect(compose).toMatch(/CRK_OWNER_PASSWORD: \$\{CRK_OWNER_PASSWORD:\?/);
    expect(read('docs/demo.md')).not.toMatch(/e2e-owner-password/);
    expect(read('justfile')).not.toMatch(/e2e-owner-password/);
    expect(read('.gitignore')).toMatch(/^\/\.env\.demo$/m);
  });

  describe('scripts/demo-env.sh', () => {
    let dir: string;
    const run = () => execFileSync(join(root, 'scripts/demo-env.sh'), [join(dir, '.env.demo')], { encoding: 'utf8' });
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'demo-env-'));
    });

    it('generates a random password once (0600), prints it, and keeps it on later runs', () => {
      const first = run();
      const env = readFileSync(join(dir, '.env.demo'), 'utf8');
      const pw = /^CRK_OWNER_PASSWORD=(\S+)$/m.exec(env)?.[1];
      expect(pw).toBeDefined();
      expect(pw!.length).toBeGreaterThanOrEqual(20);
      expect(first).toContain(pw);
      expect(statSync(join(dir, '.env.demo')).mode & 0o777).toBe(0o600);

      const second = run();
      expect(readFileSync(join(dir, '.env.demo'), 'utf8')).toBe(env);
      expect(second).not.toContain(pw);

      const other = mkdtempSync(join(tmpdir(), 'demo-env-'));
      execFileSync(join(root, 'scripts/demo-env.sh'), [join(other, '.env.demo')]);
      expect(readFileSync(join(other, '.env.demo'), 'utf8')).not.toBe(env);
      expect(existsSync(join(other, '.env.demo'))).toBe(true);
    });
  });
});
