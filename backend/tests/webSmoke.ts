import assert from 'node:assert/strict';
import { chromium, firefox, webkit, type Route } from 'playwright';

const origin = process.env.MABAR_QA_WEB_URL ?? 'http://127.0.0.1:8185';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Use an isolated local Expo web server.');
const user = {
  id: '00000000-0000-4000-8000-000000000011', aud: 'authenticated', role: 'authenticated',
  email: 'host@example.test', app_metadata: {}, user_metadata: { full_name: 'Rani Demo' }
};
const token = 'local-qa-token';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

async function reply(route: Route, json: unknown, status = 200) {
  await route.fulfill(route.request().method() === 'OPTIONS'
    ? { status: 204, headers: cors }
    : { json, status, headers: cors });
}

async function main() {
  const browserName = process.env.MABAR_QA_BROWSER;
  const engine = browserName === 'firefox' ? firefox : browserName === 'webkit' ? webkit : chromium;
  const browser = await engine.launch({ executablePath: process.env.MABAR_QA_BROWSER_PATH });
  try {
    for (const width of [393, 820, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 852 }, timezoneId: 'Asia/Jakarta' });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      let authPosts = 0;
      let sessionFeedStatus = 200;
      const published: Record<string, unknown>[] = [];

      await page.route('https://qa.invalid/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/auth/v1/token') {
          if (route.request().method() === 'POST') authPosts++;
          const password = route.request().method() === 'POST' && route.request().postDataJSON()?.password;
          if (password !== 'valid-test-password') {
            return reply(route, { code: 'invalid_credentials', message: 'Invalid login credentials' }, 400);
          }
          return reply(route, { access_token: token, token_type: 'bearer', refresh_token: 'qa-refresh', expires_in: 3600, user });
        }
        return reply(route, []);
      });
      await page.route('http://127.0.0.1:3301/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/sessions/create' && route.request().method() === 'POST') {
          assert.equal(route.request().headers().authorization, `Bearer ${token}`);
          const payload = route.request().postDataJSON() as Record<string, unknown>;
          published.push(payload);
          return reply(route, { success: true, data: { ...payload, id: '00000000-0000-4000-8000-000000000012' } });
        }
        if (path === '/api/sessions' && sessionFeedStatus === 503) {
          return reply(route, { success: false, error: 'Layanan sementara tidak tersedia.' }, 503);
        }
        return reply(route, { success: true, data: [], recent_messages: [], count: 0 });
      });

      await page.goto(origin, { timeout: 120_000 });
      await page.getByText('Selamat Datang di MainBareng!', { exact: true }).waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Masuk', exact: true }).click();
      const signIn = page.getByRole('button', { name: 'Masuk', exact: true });
      await signIn.click();
      await page.getByText('Silakan isi email dan kata sandi.').waitFor();
      assert.equal(authPosts, 0);
      await page.getByText('Mengerti', { exact: true }).click();

      const email = page.locator('input[autocomplete="email"]');
      const password = page.locator('input[autocomplete="current-password"]');
      await email.fill(user.email);
      await password.fill('wrong-test-password');
      await signIn.click();
      await page.getByText('Email atau kata sandi tidak cocok.').waitFor();
      await page.getByText('Coba Lagi', { exact: true }).click();

      await password.fill('valid-test-password');
      sessionFeedStatus = 503;
      await signIn.click();
      await page.getByText('Gagal Memuat Sesi', { exact: true }).waitFor();
      sessionFeedStatus = 200;
      await page.getByText('Coba Lagi', { exact: true }).click();
      await page.getByText('Belum Ada Sesi Tersedia', { exact: true }).waitFor();

      await page.getByLabel('Buat Sesi Mabar Baru').click();
      await page.getByText('Lanjut · Lokasi & Biaya', { exact: true }).click();
      await page.getByText('Judul Wajib Diisi', { exact: true }).waitFor();
      await page.getByText('Mengerti', { exact: true }).click();
      const title = page.getByPlaceholder('Contoh: Futsal Santai Akhir Pekan');
      assert.equal(await title.getAttribute('maxlength'), '50');
      await title.fill('Futsal Rabu · Liga Kampus');
      await page.getByText('Lanjut · Lokasi & Biaya', { exact: true }).click();
      await page.getByText('Lokasi Kustom', { exact: true }).click();
      await page.getByPlaceholder('Contoh: Lapangan RW 05 Meruya').fill('Arena Kampus A');
      await page.getByText('Besok', { exact: true }).click();
      await page.getByText('Lanjut · Konfirmasi', { exact: true }).click();
      await page.getByText('Buat & Publikasikan Sesi', { exact: true }).click();
      await page.getByText('Sesi Berhasil Dibuat', { exact: true }).waitFor();
      assert.equal(published.length, 1);
      assert.equal(published[0].title, 'Futsal Rabu · Liga Kampus');
      assert.equal(published[0].custom_location, 'Arena Kampus A');
      assert.equal(published[0].estimated_cost_total, 0);
      assert.deepEqual(errors, []);
      console.info(`PASS ${browserName ?? 'chromium'} ${width}px welcome → login → feed error/recovery → create wizard`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
