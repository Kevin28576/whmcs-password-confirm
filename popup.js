const $ = (id) => document.getElementById(id);
const { local, session } = chrome.storage;

/** 整理成「https://網域/後台資料夾」，不符合時回傳 null。 */
function parseSite(text) {
  try {
    const url = new URL(text.trim());
    const path = url.pathname.replace(/\/[^/]*\.php$/, '').replace(/\/+$/, '');
    return url.protocol === 'https:' && path ? url.origin + path : null;
  } catch {
    return null;
  }
}

function show(text, bad = false) {
  $('status').className = bad ? 'bad' : '';
  $('status').textContent = text;
}

async function render() {
  const { enabled = true, site, credential: saved } = await local.get(['enabled', 'site', 'credential']);
  const { credential, failed } = await session.get(['credential', 'failed']);
  $('enabled').checked = enabled;
  $('remember').checked = Boolean(saved);
  $('site').value = site ?? '';
  if (!site) {
    show('請填入後台網址和密碼。');
  } else if (!await chrome.permissions.contains({ origins: [`${new URL(site).origin}/*`] })) {
    show('還沒有允許存取這個網站，請重新儲存並按「允許」。', true);
  } else if (failed) {
    show('密碼可能不正確，已停止自動送出。請重新輸入。', true);
  } else if (saved) {
    show('密碼已儲存在這台電腦。');
  } else {
    show(credential ? '密碼已儲存，關閉瀏覽器後清除。' : '請重新輸入密碼。');
  }
}

/** 收回目前設定以外的網站權限。 */
async function dropOrigins(keep) {
  const { origins = [] } = await chrome.permissions.getAll();
  const extra = origins.filter((origin) => origin !== keep);
  if (extra.length) {
    await chrome.permissions.remove({ origins: extra });
  }
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const site = parseSite($('site').value);
  if (!site) {
    show('請填入完整的後台網址，例如 https://example.com/admin', true);
    return;
  }

  const origin = `${new URL(site).origin}/*`;
  const enabled = $('enabled').checked;
  const credential = { site, password: $('password').value };
  // 權限視窗可能會關閉這個畫面，所以先送出儲存，再要求權限。
  const saving = Promise.all([
    local.clear(),
    session.clear(),
    local.set($('remember').checked ? { enabled, site, credential } : { enabled, site }),
    $('remember').checked ? null : session.set({ credential }),
    chrome.action.setBadgeText({ text: '' }),
  ]);
  const granted = await chrome.permissions.request({ origins: [origin] });
  await saving;
  $('password').value = '';
  if (granted) {
    await dropOrigins(origin);
  }
  await render();
});

$('clear').addEventListener('click', async () => {
  await Promise.all([local.clear(), session.clear(), chrome.action.setBadgeText({ text: '' })]);
  await dropOrigins();
  await render();
});
$('enabled').addEventListener('change', () => local.set({ enabled: $('enabled').checked }));

render();
