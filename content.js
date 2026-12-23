(async () => {
  const input = document.querySelector('.auth-container form #inputConfirmPassword[type="password"][name="confirmpw"]');
  const form = input?.form;
  // 只處理「Confirm password to continue」，不處理登入頁或其他密碼欄位。
  if (!form || form.method !== 'post' || !form.querySelector('input[name="authconfirm"][value="1"]')
    || new URL(form.getAttribute('action') || '', location.href).origin !== location.origin) {
    return;
  }

  const password = await chrome.runtime.sendMessage('confirm-form');
  // 已經自己開始輸入時不覆蓋。
  if (password && !input.value) {
    input.value = password;
    form.requestSubmit();
  }
})();
