import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const create = storage => createClient('https://example.supabase.co', 'sb_publishable_TEST_ONLY', {
  auth: { storage, storageKey: 'clutch-auth', persistSession: true, flowType: 'pkce', detectSessionInUrl: false },
});

test('the previous fixed-key allowlist rejects the SDK before browser authorization', async () => {
  const oldKeys = new Set(['clutch-auth', 'clutch-auth-code-verifier', 'clutch-auth-user', 'clutch-auth-pending']);
  let rejected;
  const storage = {
    getItem: async () => null,
    setItem: async key => {
      if (!oldKeys.has(key)) { rejected = key; throw Error('auth_storage'); }
    },
    removeItem: async () => {},
  };
  await assert.rejects(create(storage).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'clutch://auth/callback', skipBrowserRedirect: true } }), /auth_storage/);
  assert.match(rejected, /^clutch-auth-flow-[A-Za-z0-9_-]{8,64}-code-verifier$/);
});

test('both providers use bounded PKCE slot and index keys', async () => {
  const keys = new Set();
  const items = new Map();
  const storage = {
    getItem: async key => items.get(key) ?? null,
    setItem: async (key, value) => { keys.add(key); items.set(key, value); },
    removeItem: async key => { items.delete(key); },
  };
  const client = create(storage);
  for (const provider of ['google', 'discord']) {
    const { data, error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: 'clutch://auth/callback', skipBrowserRedirect: true } });
    assert.equal(error, null);
    assert.equal(new URL(data.url).searchParams.get('provider'), provider);
  }
  assert([...keys].some(key => /^clutch-auth-flow-[A-Za-z0-9_-]{8,64}-code-verifier$/.test(key)));
  assert(keys.has('clutch-auth-flows-code-verifier'));
  assert(keys.has('clutch-auth-code-verifier'));
});
