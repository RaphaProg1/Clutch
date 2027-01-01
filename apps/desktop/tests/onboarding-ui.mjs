// Isolated UI test. The session and network responses are fixtures, not proof of a remote sign-in.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { loadEnv } from 'vite';

const authUrl = loadEnv('development', process.cwd(), 'VITE_').VITE_SUPABASE_URL;
if (!authUrl) throw Error('VITE_SUPABASE_URL is required for the isolated UI test');
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '1421'], { cwd: process.cwd(), stdio: 'ignore', windowsHide: true });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch('http://127.0.0.1:1421')).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'fixture@example.invalid', created_at: new Date().toISOString(), app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Fixture Player' } };
  const session = { access_token: 'fixture-access-token', refresh_token: 'fixture-refresh-token', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user };
  let writes = 0;
  page.on('pageerror', error => { throw error; });
  await page.route(`${authUrl}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/rest/v1/profiles' && request.method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
    } else if (url.pathname === '/rest/v1/profiles' && request.method() === 'POST') {
      const body = JSON.parse(request.postData());
      assert.equal(body.display_name, 'Player One');
      assert.equal(body.visibility, 'private');
      writes++;
      await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    } else if (url.pathname === '/auth/v1/user' && request.method() === 'PUT') {
      const body = JSON.parse(request.postData());
      assert.equal(body.data.clutch_onboarding_v1, true);
      assert.deepEqual(body.data.clutch_favorite_modes, ['zero_build']);
      writes++;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...user, user_metadata: { ...user.user_metadata, ...body.data } }) });
    } else throw Error(`Unexpected fixture request: ${request.method()} ${url.pathname}`);
  });
  await page.addInitScript(seed => {
    const prefix = 'fixture-secure-';
    if (!localStorage.getItem(`${prefix}clutch-auth`)) localStorage.setItem(`${prefix}clutch-auth`, JSON.stringify(seed));
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, unregisterCallback: () => {}, invoke: async (cmd, args = {}) => {
      if (cmd === 'auth_read') return localStorage.getItem(`${prefix}${args.key}`);
      if (cmd === 'auth_write') { if (args.value == null) localStorage.removeItem(`${prefix}${args.key}`); else localStorage.setItem(`${prefix}${args.key}`, args.value); return; }
      if (cmd === 'snapshot') return { game: { running: false, windows: [] }, cpu: null, memory: null, disk: null, config: { folder: 'test', height: 720, fps: 30, mbps: 6, quota: 50, cpu: false }, checking: false, encoder: 'libx264', active: null, paused: false, scanning: null, version: 1, notice: null };
      if (cmd === 'history') return [];
      if (cmd === 'plugin:deep-link|get_current') return null;
      return null;
    } };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  }, session);
  await page.goto('http://127.0.0.1:1421');
  await page.getByRole('heading', { name: 'Primeiro acesso' }).waitFor();
  await page.getByLabel('Como quer ser chamado?').fill('Player One');
  await page.getByLabel('Há quanto tempo você joga?').selectOption('1_to_3_years');
  await page.getByLabel('Zero Build').check();
  await page.getByLabel('Como avalia seu nível hoje?').selectOption('intermediate');
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByRole('button', { name: 'Visão geral' }).waitFor();
  assert.equal(writes, 2);
  await page.reload();
  await page.getByRole('button', { name: 'Visão geral' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Primeiro acesso' }).count(), 0);
  console.log('PASS onboarding UI fixture: profile save, metadata marker, returning session skips onboarding. No real remote account was used.');
} finally { await browser?.close(); server.kill(); }
