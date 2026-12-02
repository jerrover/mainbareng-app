/**
 * Halaman reset kata sandi berbasis web.
 *
 * Kenapa ada? Deep link `mabar://` hanya jalan di dev/production build, jadi
 * tautan recovery dari email tidak bisa dibuka di Expo Go. Supabase juga menolak
 * redirect `exp://`. Halaman ini jadi jembatan: user mengisi sandi baru di
 * browser, lalu login normal di aplikasi.
 *
 * Catatan penting: Supabase mengirim `access_token`/`refresh_token` di URL
 * FRAGMENT (#...), yang tidak pernah sampai ke server. Karena itu halaman
 * SELALU merender form untuk client, lalu client memutuskan tampilan mana yang
 * ditampilkan berdasarkan token di hash.
 */

interface ResetPageParams {
  accessToken?: string | null;
  refreshToken?: string | null;
  errorDescription?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderResetPasswordPage({
  accessToken,
  refreshToken,
  errorDescription
}: ResetPageParams): string {
  // Escape `</` agar JSON tidak menutup tag script lebih awal.
  const bootstrap = JSON.stringify({
    accessToken: accessToken ?? null,
    refreshToken: refreshToken ?? null,
    errorDescription: errorDescription ?? null
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Kata Sandi · Mabar</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #0A0B0E; color: #FFFFFF; min-height: 100vh;
      display: flex; align-items: center; justify-content: center;
      padding: 24px; overflow-x: hidden;
    }
    @media (max-width: 400px) { body { padding: 16px; } }
    .container { width: 100%; max-width: 360px; margin: 0 auto; padding: 20px 16px; }
    .orb {
      width: 64px; height: 64px; border-radius: 50%; background: #12141A;
      border: 1px solid #232938; display: flex; align-items: center; justify-content: center;
      margin: 0 auto 24px; box-shadow: 0 0 35px rgba(213, 255, 64, 0.12);
    }
    .orb svg { width: 28px; height: 28px; stroke: #D5FF40; stroke-width: 2.5; fill: none; stroke-linecap: round; }
    .orb-error { box-shadow: 0 0 35px rgba(255, 59, 48, 0.14); }
    .orb-error svg { stroke: #FF3B30; }
    h1 { font-size: 22px; font-weight: 700; margin-bottom: 8px; letter-spacing: -0.4px; }
    p { font-size: 13px; line-height: 1.6; color: #7D8899; margin-bottom: 24px; }
    label { display: block; font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7D8899; margin-bottom: 6px; }
    input {
      box-sizing: border-box; display: block; width: 100%; max-width: 100%;
      padding: 13px 14px; margin-bottom: 14px; background: #12141A;
      border: 1px solid #232938; border-radius: 10px; color: #FFFFFF; font-size: 14px;
      font-family: inherit;
    }
    input:focus { outline: none; border-color: #D5FF40; }
    button {
      box-sizing: border-box; display: block; width: 100%; max-width: 100%;
      padding: 14px 20px; background: #D5FF40; border: 0; color: #0A0B0E;
      font-weight: 700; font-size: 14px; border-radius: 9999px; cursor: pointer; font-family: inherit;
    }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn {
      box-sizing: border-box; display: block; text-align: center; width: 100%; max-width: 100%;
      padding: 14px 20px; background: #151821; border: 1px solid #2A3245; color: #FFFFFF;
      font-weight: 600; font-size: 13px; text-decoration: none; border-radius: 9999px; margin-top: 10px;
    }
    .btn:hover { background: #1C2230; border-color: #D5FF40; color: #D5FF40; }
    .msg { font-size: 12px; line-height: 1.5; margin: 12px 0 0; min-height: 18px; }
    .msg.ok { color: #00F59B; }
    .msg.err { color: #FF3B30; }
    .hidden { display: none !important; }
    .center { text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div id="view-form" class="hidden">
      <h1>Kata Sandi Baru</h1>
      <p>Buat kata sandi baru untuk akun Mabar kamu.</p>
      <form id="reset-form">
        <label for="pw">Kata sandi baru</label>
        <input id="pw" type="password" autocomplete="new-password" placeholder="Minimal 8 karakter" />
        <label for="pw2">Ulangi kata sandi</label>
        <input id="pw2" type="password" autocomplete="new-password" placeholder="Ketik ulang" />
        <button id="submit" type="submit">Simpan Kata Sandi</button>
      </form>
      <p id="msg-form" class="msg" role="status"></p>
      <a id="done-link" href="mabar://login" class="btn hidden">Buka Aplikasi Mabar</a>
    </div>

    <div id="view-error" class="hidden center">
      <div class="orb orb-error"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16" r="1"/></svg></div>
      <h1>Tautan Tidak Valid</h1>
      <p id="error-text">Tautan ini sudah dipakai atau kedaluwarsa. Minta tautan baru dari aplikasi Mabar lewat tombol "Lupa kata sandi?".</p>
      <a href="mabar://login" class="btn">Buka Aplikasi Mabar</a>
    </div>
  </div>

  <script>
    (function () {
      const BOOT = ${bootstrap};
      const viewForm = document.getElementById('view-form');
      const viewError = document.getElementById('view-error');
      const errorText = document.getElementById('error-text');
      const msg = document.getElementById('msg-form');
      const form = document.getElementById('reset-form');
      const pw = document.getElementById('pw');
      const pw2 = document.getElementById('pw2');
      const submit = document.getElementById('submit');
      const doneLink = document.getElementById('done-link');

      const show = function (el) { el.classList.remove('hidden'); };
      const hide = function (el) { el.classList.add('hidden'); };
      const setMsg = function (text, kind) {
        msg.textContent = text;
        msg.className = 'msg ' + (kind || '');
      };

      // Token datang lewat fragment (#access_token=...), tidak dikirim ke server.
      const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
      const qs = new URLSearchParams(location.search);
      const accessToken = hash.get('access_token') || qs.get('access_token') || BOOT.accessToken;
      const refreshToken = hash.get('refresh_token') || qs.get('refresh_token') || BOOT.refreshToken;
      const failure = hash.get('error_description') || qs.get('error_description') || BOOT.errorDescription;

      if (failure) {
        errorText.textContent = failure;
        show(viewError);
        return;
      }

      if (!accessToken || !refreshToken) {
        show(viewError);
        return;
      }

      show(viewForm);

      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        const password = pw.value;
        if (password.length < 8) { setMsg('Kata sandi minimal 8 karakter.', 'err'); return; }
        if (password !== pw2.value) { setMsg('Kedua kata sandi belum sama.', 'err'); return; }

        submit.disabled = true;
        setMsg('Menyimpan…', '');
        try {
          const res = await fetch('/api/profile/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              access_token: accessToken,
              refresh_token: refreshToken,
              password: password
            })
          });
          const json = await res.json().catch(function () { return {}; });
          if (!res.ok || !json.success) {
            throw new Error(json.error || json.message || 'Gagal menyimpan kata sandi.');
          }
          setMsg('Kata sandi tersimpan. Silakan masuk di aplikasi Mabar.', 'ok');
          form.reset();
          hide(form);
          show(doneLink);
        } catch (err) {
          setMsg(err.message || 'Gagal menyimpan kata sandi.', 'err');
        } finally {
          submit.disabled = false;
        }
      });
    })();
  </script>
</body>
</html>`;
}
