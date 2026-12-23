// 同一個分頁送出後很快又看到確認表單，代表密碼不正確。
const RETRY_WINDOW = 20000;
const { local, session } = chrome.storage;

// 只有擴充功能本身能讀取，網頁中的程式碼讀不到。
const locked = Promise.all([
  session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
  local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
]);

/** 只在設定的網站執行 content.js。依序處理，避免同時註冊兩次。 */
let queue = Promise.resolve();
function register() {
  queue = queue.then(async () => {
    const { site } = await local.get('site');
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: ['confirm'] });
    if (registered.length) {
      await chrome.scripting.unregisterContentScripts({ ids: ['confirm'] });
    }
    const matches = site ? [`${new URL(site).origin}/*`] : [];
    if (matches.length && await chrome.permissions.contains({ origins: matches })) {
      await chrome.scripting.registerContentScripts([{ id: 'confirm', matches, js: ['content.js'], runAt: 'document_end' }]);
    }
  }).catch(console.error);
}

async function passwordFor(sender) {
  await locked;
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab) {
    return null;
  }
  const { enabled = true, site, credential: saved } = await local.get(['enabled', 'site', 'credential']);
  const url = new URL(sender.url);
  // 客戶端也可能有密碼確認頁，後台密碼只送到後台。
  if (!enabled || !site || !`${url.origin}${url.pathname}`.startsWith(`${site}/`)) {
    return null;
  }

  const key = `sent-${sender.tab.id}`;
  const state = await session.get(['credential', 'failed', key]);
  const credential = state.credential || saved;
  if (credential?.site !== site || state.failed) {
    return null;
  }
  if (Date.now() - (state[key] || 0) < RETRY_WINDOW) {
    await session.set({ failed: true });
    await chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
    await chrome.action.setBadgeText({ text: '!' });
    return null;
  }
  await session.set({ [key]: Date.now() });

  return credential.password;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message !== 'confirm-form') {
    return false;
  }
  passwordFor(sender).then(reply, () => reply(null));
  return true;
});

chrome.tabs.onRemoved.addListener((id) => session.remove(`sent-${id}`));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.site) {
    register();
  }
});
chrome.permissions.onAdded.addListener(register);
chrome.permissions.onRemoved.addListener(register);
chrome.runtime.onInstalled.addListener(register);
