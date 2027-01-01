// UI layout contract with a fixture session. This never contacts a real account.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { loadEnv } from 'vite';

const authUrl = loadEnv('development', process.cwd(), 'VITE_').VITE_SUPABASE_URL;
if (!authUrl) throw Error('VITE_SUPABASE_URL is required for this isolated UI test');
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '1422'], { cwd: process.cwd(), stdio: 'ignore', windowsHide: true });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch('http://127.0.0.1:1422')).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => console.error('PAGE ERROR', error.message));
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'fixture@example.invalid', created_at: new Date().toISOString(), app_metadata: { provider: 'google' }, user_metadata: { clutch_onboarding_v1: true } };
  const session = { access_token: 'fixture-access-token', refresh_token: 'fixture-refresh-token', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user };
  await page.route(`${authUrl}/**`, async route => {
    const url = new URL(route.request().url());
    let body;
    if (url.pathname === '/rest/v1/profiles') body = url.searchParams.has('visibility') ? [] : { display_name: 'Fixture Player', visibility: 'private' };
    else if (['/rest/v1/friend_requests', '/rest/v1/user_blocks', '/rest/v1/reports', '/rest/v1/community_scores'].includes(url.pathname)) body = [];
    else throw Error(`Unexpected fixture request: ${url.pathname}`);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.addInitScript(seed => {
    const storage = { 'clutch-auth': JSON.stringify(seed) };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, unregisterCallback: () => {}, invoke: async (cmd, args = {}) => {
      if (cmd === 'auth_read') return storage[args.key] ?? null;
      if (cmd === 'auth_write') { storage[args.key] = args.value; return; }
      if (cmd === 'snapshot') return { game: { running: false, windows: [] }, cpu: null, memory: null, disk: null, config: { folder: 'test', height: 720, fps: 30, mbps: 6, quota: 50, cpu: false }, checking: false, encoder: 'libx264', active: null, paused: false, scanning: null, version: 1, notice: null };
      if (cmd === 'history' || cmd === 'practice_history') return [];
      if (cmd === 'plugin:deep-link|get_current') return null;
      return null;
    } };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  }, session);
  await page.goto('http://127.0.0.1:1422');
  const heroSize = await page.getByRole('heading', { name: 'FORTNITE' }).evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  assert(heroSize >= 60, `Overview display title lost its scale: ${heroSize}px`);
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Seções da conta' });
  await nav.getByRole('button', { name: 'Perfil' }).waitFor();
  assert.equal(await page.getByLabel('Nome de exibição').count(), 1);
  const output = resolve(process.cwd(), '../../local/smoke');
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: resolve(output, 'account-profile.png') });
  await nav.getByRole('button', { name: 'Amigos' }).click();
  await page.getByRole('heading', { name: 'Solicitações recebidas' }).waitFor();
  const headingSize = await page.getByRole('heading', { name: 'Solicitações recebidas' }).evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  assert(headingSize <= 24, `Friends heading is too large: ${headingSize}px`);
  await page.screenshot({ path: resolve(output, 'account-friends.png') });
  await nav.getByRole('button', { name: 'Comunidade' }).click();
  await page.getByRole('heading', { name: 'Comunidade e relatórios' }).waitFor();
  assert.equal(await page.getByPlaceholder('Nome público').count(), 0);
  await page.screenshot({ path: resolve(output, 'account-community.png') });
  await nav.getByRole('button', { name: 'Backup' }).click();
  await page.getByRole('heading', { name: 'Backup online opcional' }).waitFor();
  await page.screenshot({ path: resolve(output, 'account-backup.png') });
  await nav.getByRole('button', { name: 'Segurança' }).click();
  await page.getByLabel('Nova senha').waitFor();
  await page.screenshot({ path: resolve(output, 'account-security.png') });
  await page.setViewportSize({ width: 900, height: 700 });
  await nav.getByRole('button', { name: 'Amigos' }).click();
  await page.screenshot({ path: resolve(output, 'account-friends-compact.png') });
  console.log('PASS account menu fixture: tabs, compact headings, one profile editor, backup/security navigation and 900px layout.');
} finally { await browser?.close(); server.kill(); }
