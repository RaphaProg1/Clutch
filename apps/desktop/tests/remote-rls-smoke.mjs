// Run only with two disposable, confirmed accounts. No administrative key is used.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from 'vite';

const config = loadEnv('development', process.cwd(), 'VITE_');
const url = config.VITE_SUPABASE_URL;
const key = config.VITE_SUPABASE_PUBLISHABLE_KEY;
const emailA = process.env.CLUTCH_TEST_EMAIL_A;
const passwordA = process.env.CLUTCH_TEST_PASSWORD_A;
const emailB = process.env.CLUTCH_TEST_EMAIL_B;
const passwordB = process.env.CLUTCH_TEST_PASSWORD_B;
if (!url || !key || !emailA || !passwordA || !emailB || !passwordB || process.env.CLUTCH_TEST_DISPOSABLE !== 'YES') {
  throw Error('Set public VITE_* config, two disposable CLUTCH_TEST_* account pairs, and CLUTCH_TEST_DISPOSABLE=YES.');
}
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const a = client(), b = client();
const marker = `clutch-rls-${randomUUID()}`;
let ownerA, ownerB, createdA = false, createdB = false;
async function login(api, email, password) {
  const { data, error } = await api.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw Error(`Test sign-in failed (${error?.code ?? 'unknown'}).`);
  return data.user.id;
}
async function ownBackup(api, owner) {
  const { data, error } = await api.from('backups').select('owner,data,revision').eq('owner', owner).maybeSingle();
  if (error) throw Error(`Backup read failed (${error.code ?? 'unknown'}).`);
  return data;
}
try {
  ownerA = await login(a, emailA, passwordA);
  ownerB = await login(b, emailB, passwordB);
  if (ownerA === ownerB) throw Error('The test accounts must be different.');
  if (await ownBackup(a, ownerA) || await ownBackup(b, ownerB)) throw Error('Use disposable accounts with no existing backup.');
  const payload = { schema: 1, smoke_marker: marker };
  let response = await a.rpc('write_own_backup', { payload, expected_revision: 0 });
  if (response.error) throw Error(`Backup RPC A failed (${response.error.code ?? 'unknown'}). Apply migration 003.`);
  createdA = true;
  response = await b.rpc('write_own_backup', { payload, expected_revision: 0 });
  if (response.error) throw Error(`Backup RPC B failed (${response.error.code ?? 'unknown'}). Apply migration 003.`);
  createdB = true;
  if ((await ownBackup(a, ownerA))?.data?.smoke_marker !== marker || (await ownBackup(b, ownerB))?.data?.smoke_marker !== marker) {
    throw Error('An owner could not read their own backup.');
  }
  if (await ownBackup(a, ownerB) || await ownBackup(b, ownerA)) throw Error('RLS leaked another user backup.');
  const blocked = await b.from('backups').update({ data: { schema: 1, smoke_marker: 'tampered' } }).eq('owner', ownerA).select('owner');
  if (!blocked.error && blocked.data?.length) throw Error('A client modified another user backup.');
  if ((await ownBackup(a, ownerA))?.data?.smoke_marker !== marker) throw Error('Another user changed the backup.');
  console.log('PASS: two distinct accounts, own backup reads, cross-account reads blocked, cross-account write blocked.');
} finally {
  if (createdA) await a.from('backups').delete().eq('owner', ownerA);
  if (createdB) await b.from('backups').delete().eq('owner', ownerB);
  await Promise.all([a.auth.signOut({ scope: 'local' }), b.auth.signOut({ scope: 'local' })]);
}
