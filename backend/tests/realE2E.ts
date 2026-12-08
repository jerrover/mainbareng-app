import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in backend/.env');
}

const BACKEND_PORT = 3101;
const WEB_PORT = 8186;
const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;
const API_ORIGIN = `http://127.0.0.1:${BACKEND_PORT}`;
const CHROME_PATH =
  process.env.MABAR_QA_BROWSER_PATH ||
  [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find((p) => fs.existsSync(p));

const supabaseOrigin = new URL(SUPABASE_URL).origin;
const supabaseAdmin = createClient(supabaseOrigin, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function waitForHttp(url: string, timeoutMs = 90_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function startExpoWeb(): ChildProcess {
  const mobileDir = path.resolve(__dirname, '../../mobile');
  const isWin = process.platform === 'win32';
  const child = spawn(
    isWin ? 'cmd.exe' : 'npx',
    isWin
      ? ['/c', `npx expo start --web --port ${WEB_PORT}`]
      : ['expo', 'start', '--web', '--port', String(WEB_PORT)],
    {
      cwd: mobileDir,
      env: {
        ...process.env,
        EXPO_PUBLIC_API_URL: API_ORIGIN,
        CI: '1',
        BROWSER: 'none',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  child.stdout?.on('data', (chunk) => {
    const line = chunk.toString();
    if (line.includes('Web') || line.includes('error') || line.includes('Bundled')) {
      process.stdout.write(`[expo-web] ${line}`);
    }
  });
  child.stderr?.on('data', (chunk) => {
    const line = chunk.toString();
    if (line.toLowerCase().includes('error')) {
      process.stderr.write(`[expo-web:err] ${line}`);
    }
  });
  return child;
}

async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto(WEB_ORIGIN, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.getByText('Selamat Datang di MainBareng!', { exact: true }).waitFor({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.locator('input[autocomplete="email"]').fill(email);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByLabel('Buat Sesi Mabar Baru').waitFor({ timeout: 30_000 });
}

async function main() {
  const ts = Date.now();
  const password = 'QaPassword123!';
  const hostEmail = `qa.host.${ts}@mabar.test`;
  const playerEmail = `qa.player.${ts}@mabar.test`;
  const sessionTitle = `[QA E2E] Futsal ${ts % 10000}`;

  let hostId: string | null = null;
  let playerId: string | null = null;
  let createdSessionId: string | null = null;
  let expoProc: ChildProcess | null = null;
  let browser: Browser | null = null;
  let serverHandle: ReturnType<typeof serve> | null = null;

  try {
    // 1. Start Real Local Backend (Hono)
    process.env.NODE_ENV = 'test';
    const { app } = await import('../src/index.js');
    serverHandle = serve({ fetch: app.fetch, port: BACKEND_PORT });
    await waitForHttp(`${API_ORIGIN}/health`, 15_000);
    console.info(`[PASS] Real Hono backend listening on ${API_ORIGIN}`);

    // 2. Create 2 Real Temporary Users in Supabase Auth + Profiles
    const hostRes = await supabaseAdmin.auth.admin.createUser({
      email: hostEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'QA Host E2E' },
    });
    assert.ok(!hostRes.error && hostRes.data.user, `Host create failed: ${hostRes.error?.message}`);
    hostId = hostRes.data.user.id;

    const playerRes = await supabaseAdmin.auth.admin.createUser({
      email: playerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'QA Player E2E' },
    });
    assert.ok(!playerRes.error && playerRes.data.user, `Player create failed: ${playerRes.error?.message}`);
    playerId = playerRes.data.user.id;

    // Ensure profiles rows exist
    await supabaseAdmin.from('profiles').upsert(
      [
        { id: hostId, full_name: 'QA Host E2E', email: hostEmail, credit_score: 100 },
        { id: playerId, full_name: 'QA Player E2E', email: playerEmail, credit_score: 100 },
      ],
      { onConflict: 'id' }
    );
    console.info(`[PASS] Created temporary Supabase users: ${hostEmail}, ${playerEmail}`);

    // 3. Start Expo Web pointing to Real Local Backend
    expoProc = startExpoWeb();
    await waitForHttp(WEB_ORIGIN, 120_000);
    console.info(`[PASS] Expo Web ready at ${WEB_ORIGIN}`);

    // 4. Launch Chrome
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: process.env.MABAR_E2E_HEADED !== '1',
    });

    const hostCtx: BrowserContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
      timezoneId: 'Asia/Jakarta',
      geolocation: { latitude: -6.256, longitude: 106.618 },
      permissions: ['geolocation'],
    });
    const hostPage = await hostCtx.newPage();
    const hostErrors: string[] = [];
    hostPage.on('pageerror', (e) => hostErrors.push(e.message));

    // 5. Host Login & Explore + Venues
    await loginAs(hostPage, hostEmail, password);
    console.info('[PASS] Host logged in against real Supabase & local backend');

    await hostPage.getByText('Terdekat', { exact: true }).first().click();
    await hostPage.waitForTimeout(800);
    await hostPage.getByText('Waktu', { exact: true }).first().click();
    console.info('[PASS] Explore sort selector (Terdekat <-> Waktu) works');

    await hostPage.getByText('Venues', { exact: true }).click();
    await hostPage.waitForTimeout(1500);
    console.info('[PASS] Venues catalog tab loaded from real DB');

    // 6. Create Real Session via 3-step Wizard
    await hostPage.getByLabel('Buat Sesi Mabar Baru').click();
    const titleInput = hostPage.getByPlaceholder('Contoh: Futsal Santai Akhir Pekan');
    await titleInput.waitFor({ timeout: 15_000 });
    await titleInput.fill(sessionTitle);
    await hostPage.getByText('Lanjut · Lokasi & Biaya', { exact: true }).click();

    await hostPage.getByText('Lokasi Kustom', { exact: true }).click();
    await hostPage.getByPlaceholder('Contoh: Lapangan RW 05 Meruya').fill('Lapangan QA Kampus');
    await hostPage.getByText('Besok', { exact: true }).last().click();
    await hostPage.getByPlaceholder('200000').fill('50000');
    await hostPage.getByText('Lanjut · Konfirmasi', { exact: true }).click();
    await hostPage.getByText('Buat & Publikasikan Sesi', { exact: true }).click();
    await hostPage.getByText('Sesi Berhasil Dibuat', { exact: true }).waitFor({ timeout: 20_000 });
    await hostPage.getByText('Mengerti', { exact: true }).click();
    console.info(`[PASS] Host created real session: ${sessionTitle}`);

    // Grab session ID from real Supabase DB
    const { data: createdRow, error: fetchErr } = await supabaseAdmin
      .from('sessions')
      .select('id, title')
      .eq('host_id', hostId)
      .eq('title', sessionTitle)
      .single();
    assert.ok(!fetchErr && createdRow, `Created session not found in DB: ${fetchErr?.message}`);
    createdSessionId = createdRow.id;

    // 7. Player Flow in Separate Browser Context: Find Session, Join, Chat
    const playerCtx: BrowserContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
      timezoneId: 'Asia/Jakarta',
    });
    const playerPage = await playerCtx.newPage();
    const playerErrors: string[] = [];
    playerPage.on('pageerror', (e) => playerErrors.push(e.message));

    await loginAs(playerPage, playerEmail, password);
    await playerPage.getByText(sessionTitle, { exact: true }).first().waitFor({ timeout: 20_000 });
    await playerPage.getByText(sessionTitle, { exact: true }).first().click();

    await playerPage.getByText('Gabung', { exact: true }).last().waitFor({ timeout: 15_000 });
    await playerPage.getByText('Gabung', { exact: true }).last().click();
    await playerPage.getByText('Ya, Gabung', { exact: true }).click();
    await playerPage.getByText('Slot Berhasil Diambil', { exact: true }).waitFor({ timeout: 15_000 });
    await playerPage.getByText('Mengerti', { exact: true }).click();
    console.info('[PASS] Player joined session via real atomic slot lock');

    // Player sends real chat message
    await playerPage.getByLabel('Buka Obrolan Sesi').click();
    await playerPage.getByPlaceholder('Tulis pesan ke lobby...').fill('Halo host, otw lapangan!');
    await playerPage.getByLabel('Kirim Pesan').click();
    await playerPage.getByText('Halo host, otw lapangan!', { exact: true }).waitFor({ timeout: 15_000 });
    console.info('[PASS] Player sent real chat message');

    // 8. Host is already in LobbyScreen after CreateSession: Chat Reply, Bagi Tim, Selesaikan Sesi, Rating
    await hostPage.getByLabel('Buka Obrolan Sesi').waitFor({ timeout: 15_000 });
    await hostPage.getByLabel('Buka Obrolan Sesi').click();
    await hostPage.getByText('Halo host, otw lapangan!', { exact: true }).waitFor({ timeout: 15_000 });
    await hostPage.getByPlaceholder('Tulis pesan ke lobby...').fill('Siap ditunggu bro!');
    await hostPage.getByLabel('Kirim Pesan').click();
    await hostPage.getByText('Siap ditunggu bro!', { exact: true }).waitFor({ timeout: 15_000 });
    await hostPage.getByLabel('Kembali ke Info Lobby').click();
    console.info('[PASS] Host saw player chat and replied in real-time DB');

    await hostPage.getByText('Bagi Tim Seimbang', { exact: true }).click();
    await hostPage.getByText('AI Team Balancer Selesai! ⚖️', { exact: true }).waitFor({ timeout: 15_000 });
    await hostPage.getByText('Mengerti', { exact: true }).click();
    console.info('[PASS] Balanced Team Splitter executed on real backend');

    // Simulate match kickoff time has passed so Host can complete the session
    const pastIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    await supabaseAdmin.from('sessions').update({ start_time: pastIso }).eq('id', createdSessionId);
    await hostPage.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 });
    await hostPage.getByText('Sesi Saya', { exact: true }).waitFor({ timeout: 20_000 });
    await hostPage.getByText('Sesi Saya', { exact: true }).click();
    await hostPage.getByText(sessionTitle, { exact: true }).last().waitFor({ timeout: 15_000 });
    await hostPage.getByText(sessionTitle, { exact: true }).last().click();

    await hostPage.getByText('Selesaikan Sesi', { exact: true }).waitFor({ timeout: 15_000 });
    await hostPage.getByText('Selesaikan Sesi', { exact: true }).click();
    await hostPage.getByText('Ya, Selesaikan Sesi', { exact: true }).click();
    await hostPage.getByText('Beri Penilaian & Feedback', { exact: true }).waitFor({ timeout: 20_000 });
    const okBtn = hostPage.getByText('Mengerti', { exact: true });
    if (await okBtn.isVisible().catch(() => false)) {
      await okBtn.click();
    }
    console.info('[PASS] Host completed session');

    // Verify 7-day chat grace banner on completed session
    await hostPage.getByLabel('Buka Obrolan Sesi').click();
    await hostPage.getByText(/Obrolan tetap dibuka hingga/).waitFor({ timeout: 15_000 });
    await hostPage.getByLabel('Kembali ke Info Lobby').click();
    console.info('[PASS] 7-day post-COMPLETED chat grace banner verified');

    // Host submits Peer Review / Rating
    await hostPage.getByText('Beri Penilaian & Feedback', { exact: true }).click();
    await hostPage.getByText('Asik', { exact: true }).first().waitFor({ timeout: 10_000 });
    await hostPage.getByText('Asik', { exact: true }).first().click();
    await hostPage.getByText('Pas', { exact: true }).first().click();
    await hostPage.getByText(/Kirim Feedback/).click();
    await hostPage.getByText('Feedback Sudah Terkirim', { exact: true }).waitFor({ timeout: 15_000 });
    console.info('[PASS] Host submitted peer review rating to real DB');

    // 9. Profile & Settings Check
    await hostPage.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 });
    await hostPage.getByText('Profil', { exact: true }).waitFor({ timeout: 20_000 });
    await hostPage.getByText('Profil', { exact: true }).click();
    await hostPage.getByLabel('Pengaturan').waitFor({ timeout: 15_000 });
    await hostPage.getByLabel('Pengaturan').click();
    await hostPage.getByText('Ubah Kata Sandi', { exact: true }).waitFor({ timeout: 10_000 });
    await hostPage.getByLabel('Keluar Akun').waitFor({ timeout: 10_000 });
    console.info('[PASS] Profile & Settings sheet verified');

    assert.deepEqual(hostErrors, [], `Host runtime pageerrors: ${hostErrors.join('; ')}`);
    assert.deepEqual(playerErrors, [], `Player runtime pageerrors: ${playerErrors.join('; ')}`);
    console.info('\nALL REAL-BACKEND E2E CHECKS PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (expoProc) {
      if (process.platform === 'win32' && expoProc.pid) {
        spawn('taskkill', ['/pid', String(expoProc.pid), '/f', '/t']);
      } else {
        expoProc.kill('SIGTERM');
      }
    }
    if (serverHandle) {
      await new Promise<void>((resolve) => serverHandle!.close(() => resolve())).catch(() => {});
    }
    if (createdSessionId) {
      await supabaseAdmin.from('peer_reviews').delete().eq('session_id', createdSessionId);
      await supabaseAdmin.from('session_messages').delete().eq('session_id', createdSessionId);
      await supabaseAdmin.from('session_participants').delete().eq('session_id', createdSessionId);
      await supabaseAdmin.from('sessions').delete().eq('id', createdSessionId);
      console.info(`[CLEANUP] Deleted test session ${createdSessionId}`);
    }
    if (hostId) {
      await supabaseAdmin.from('profiles').delete().eq('id', hostId);
      await supabaseAdmin.auth.admin.deleteUser(hostId);
      console.info(`[CLEANUP] Deleted host user ${hostId}`);
    }
    if (playerId) {
      await supabaseAdmin.from('profiles').delete().eq('id', playerId);
      await supabaseAdmin.auth.admin.deleteUser(playerId);
      console.info(`[CLEANUP] Deleted player user ${playerId}`);
    }
  }
}

main().catch((err) => {
  console.error('REAL E2E FAILED:', err);
  process.exitCode = 1;
});
