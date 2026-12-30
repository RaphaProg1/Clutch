import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

test('Google and Discord PKCE authorization URLs match the desktop callback contract', async () => {
  const items = new Map();
  const storage = {
    getItem: async key => items.get(key) ?? null,
    setItem: async (key, value) => { items.set(key, value); },
    removeItem: async key => { items.delete(key); },
  };
  const client = createClient('https://rmvyihtyizberdinacvd.supabase.co', 'sb_publishable_P9bJc6k739ej3_gKvBpYcw_mz0Tk_Ru', {
    auth: { storage, storageKey: 'clutch-auth', persistSession: true, flowType: 'pkce', detectSessionInUrl: false },
  });
  for (const provider of ['google', 'discord']) {
    const { data, error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: 'clutch://auth/callback', skipBrowserRedirect: true } });
    assert.equal(error, null);
    const url = new URL(data.url);
    assert.equal(url.origin, 'https://rmvyihtyizberdinacvd.supabase.co');
    assert.equal(url.pathname, '/auth/v1/authorize');
    assert.equal(url.searchParams.get('provider'), provider);
    assert.equal(url.searchParams.get('redirect_to'), 'clutch://auth/callback');
    assert.equal(url.searchParams.get('code_challenge_method'), 's256');
    assert.match(url.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
    assert(items.has('clutch-auth-code-verifier'));
  }
});
