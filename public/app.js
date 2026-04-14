const state = {
  token: localStorage.getItem('demo_token') || '',
  pendingMfaChallengeId: '',
};

const el = (id) => document.getElementById(id);

const log = (message, data) => {
  const pane = el('logPane');
  const line = `[${new Date().toLocaleTimeString()}] ${message}`;
  pane.textContent = `${line}\n${data ? JSON.stringify(data, null, 2) : ''}\n\n${pane.textContent}`;
};

const api = async (path, options = {}) => {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
};

const getForm = () => ({
  subjectType: el('subjectType').value,
  username: el('username').value.trim(),
  password: el('password').value,
  deviceLabel: el('deviceLabel').value.trim(),
  code: el('otpCode').value.trim(),
});

const setToken = (token) => {
  state.token = token;
  if (token) {
    localStorage.setItem('demo_token', token);
  } else {
    localStorage.removeItem('demo_token');
  }
};

const b64urlToBuf = (input) => {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const bufToB64url = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const prepRegistrationOptions = (options) => {
  const copy = structuredClone(options);
  copy.challenge = b64urlToBuf(copy.challenge);
  copy.user.id = b64urlToBuf(copy.user.id);
  if (Array.isArray(copy.excludeCredentials)) {
    copy.excludeCredentials = copy.excludeCredentials.map((item) => ({
      ...item,
      id: b64urlToBuf(item.id),
    }));
  }
  return copy;
};

const prepAuthenticationOptions = (options) => {
  const copy = structuredClone(options);
  copy.challenge = b64urlToBuf(copy.challenge);
  if (Array.isArray(copy.allowCredentials)) {
    copy.allowCredentials = copy.allowCredentials.map((item) => ({
      ...item,
      id: b64urlToBuf(item.id),
    }));
  }
  return copy;
};

const serializeRegistrationCredential = (credential) => ({
  id: credential.id,
  rawId: bufToB64url(credential.rawId),
  type: credential.type,
  response: {
    clientDataJSON: bufToB64url(credential.response.clientDataJSON),
    attestationObject: bufToB64url(credential.response.attestationObject),
    transports: credential.response.getTransports ? credential.response.getTransports() : [],
  },
  clientExtensionResults: credential.getClientExtensionResults(),
});

const serializeAuthenticationCredential = (credential) => ({
  id: credential.id,
  rawId: bufToB64url(credential.rawId),
  type: credential.type,
  response: {
    clientDataJSON: bufToB64url(credential.response.clientDataJSON),
    authenticatorData: bufToB64url(credential.response.authenticatorData),
    signature: bufToB64url(credential.response.signature),
    userHandle: credential.response.userHandle ? bufToB64url(credential.response.userHandle) : null,
  },
  clientExtensionResults: credential.getClientExtensionResults(),
});

const renderMe = async () => {
  if (!state.token) {
    el('mePane').textContent = '尚未登录';
    return;
  }
  try {
    const me = await api('/api/auth/me', { method: 'GET' });
    el('mePane').textContent = JSON.stringify(me, null, 2);
  } catch (error) {
    setToken('');
    el('mePane').textContent = `登录态失效: ${error.message}`;
  }
};

const renderSessions = async () => {
  const pane = el('sessionsPane');
  pane.innerHTML = '';
  if (!state.token) {
    pane.textContent = '请先登录';
    return;
  }

  try {
    const data = await api('/api/sessions', { method: 'GET' });
    data.sessions.forEach((session) => {
      const row = document.createElement('div');
      row.className = `session-item ${session.id === data.currentSessionId ? 'current' : ''}`;

      const details = document.createElement('div');
      details.innerHTML = `<strong>${session.deviceLabel}</strong><br/>${session.authMethod} · ${session.subjectType}<br/><small>${session.createdAt}</small>`;
      row.appendChild(details);

      if (session.id !== data.currentSessionId) {
        const revokeBtn = document.createElement('button');
        revokeBtn.className = 'secondary';
        revokeBtn.textContent = '下线该设备';
        revokeBtn.onclick = async () => {
          try {
            await api(`/api/sessions/${session.id}`, { method: 'DELETE' });
            log('已下线会话', { sessionId: session.id });
            await renderSessions();
          } catch (error) {
            log('下线会话失败', { error: error.message });
          }
        };
        row.appendChild(revokeBtn);
      } else {
        const tag = document.createElement('span');
        tag.className = 'warn';
        tag.textContent = '当前会话';
        row.appendChild(tag);
      }
      pane.appendChild(row);
    });
  } catch (error) {
    pane.textContent = `加载会话失败: ${error.message}`;
  }
};

const renderStore = async () => {
  try {
    const data = await api('/api/admin/store', { method: 'GET' });
    el('storePane').textContent = JSON.stringify(data, null, 2);
  } catch (error) {
    el('storePane').textContent = `加载失败: ${error.message}`;
  }
};

const loadAccountHints = async () => {
  const data = await api('/api/demo/accounts', { method: 'GET' });
  const container = el('accountHints');
  container.innerHTML = '';
  data.accounts.forEach((item) => {
    const row = document.createElement('div');
    row.textContent = `${item.subjectType} | ${item.username} | ${item.password} | ${item.note}`;
    container.appendChild(row);
  });
};

el('passwordLoginBtn').onclick = async () => {
  const form = getForm();
  try {
    const result = await api('/api/auth/password/login', {
      method: 'POST',
      body: JSON.stringify(form),
    });

    if (result.mfaRequired) {
      state.pendingMfaChallengeId = result.challengeId;
      el('otpCode').value = result.demoOtp || '';
      log('密码第一因子完成，等待 MFA 验证', result);
    } else {
      setToken(result.token);
      state.pendingMfaChallengeId = '';
      log('密码登录成功', result.session);
      await renderMe();
      await renderSessions();
    }
    await renderStore();
  } catch (error) {
    log('Password 登录失败', { error: error.message });
  }
};

el('requestOtpBtn').onclick = async () => {
  const form = getForm();
  try {
    const result = await api('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ subjectType: form.subjectType, username: form.username }),
    });
    el('otpCode').value = result.demoOtp;
    log('OTP 已签发（演示环境回显）', result);
    await renderStore();
  } catch (error) {
    log('请求 OTP 失败', { error: error.message });
  }
};

el('otpLoginBtn').onclick = async () => {
  const form = getForm();
  try {
    const result = await api('/api/auth/otp/login', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    setToken(result.token);
    log('OTP 登录成功', result.session);
    await renderMe();
    await renderSessions();
    await renderStore();
  } catch (error) {
    log('OTP 登录失败', { error: error.message });
  }
};

el('verifyMfaBtn').onclick = async () => {
  const form = getForm();
  if (!state.pendingMfaChallengeId) {
    log('没有待验证的 MFA challenge');
    return;
  }
  try {
    const result = await api('/api/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({
        challengeId: state.pendingMfaChallengeId,
        code: form.code,
        deviceLabel: form.deviceLabel,
      }),
    });
    setToken(result.token);
    state.pendingMfaChallengeId = '';
    log('MFA 验证成功，登录完成', result.session);
    await renderMe();
    await renderSessions();
    await renderStore();
  } catch (error) {
    log('MFA 验证失败', { error: error.message });
  }
};

el('registerPasskeyBtn').onclick = async () => {
  const form = getForm();
  if (!window.PublicKeyCredential) {
    log('当前浏览器不支持 WebAuthn/Passkey');
    return;
  }

  try {
    const optionsResult = await api('/api/auth/passkey/register/options', {
      method: 'POST',
      body: JSON.stringify({ subjectType: form.subjectType, username: form.username }),
    });
    const options = prepRegistrationOptions(optionsResult.options);
    const credential = await navigator.credentials.create({ publicKey: options });
    const serialized = serializeRegistrationCredential(credential);

    const verify = await api('/api/auth/passkey/register/verify', {
      method: 'POST',
      body: JSON.stringify({
        subjectType: form.subjectType,
        username: form.username,
        challengeId: optionsResult.challengeId,
        credential: serialized,
      }),
    });
    log('Passkey 注册成功', verify);
    await renderStore();
  } catch (error) {
    log('Passkey 注册失败', { error: error.message });
  }
};

el('passkeyLoginBtn').onclick = async () => {
  const form = getForm();
  if (!window.PublicKeyCredential) {
    log('当前浏览器不支持 WebAuthn/Passkey');
    return;
  }

  try {
    const optionsResult = await api('/api/auth/passkey/login/options', {
      method: 'POST',
      body: JSON.stringify({ subjectType: form.subjectType, username: form.username }),
    });
    const options = prepAuthenticationOptions(optionsResult.options);
    const credential = await navigator.credentials.get({ publicKey: options });
    const serialized = serializeAuthenticationCredential(credential);

    const verify = await api('/api/auth/passkey/login/verify', {
      method: 'POST',
      body: JSON.stringify({
        subjectType: form.subjectType,
        username: form.username,
        challengeId: optionsResult.challengeId,
        credential: serialized,
        deviceLabel: form.deviceLabel,
      }),
    });

    if (verify.mfaRequired) {
      state.pendingMfaChallengeId = verify.challengeId;
      el('otpCode').value = verify.demoOtp || '';
      log('Passkey 第一因子完成，等待 MFA OTP', verify);
    } else {
      setToken(verify.token);
      state.pendingMfaChallengeId = '';
      log('Passkey 登录成功', verify.session);
      await renderMe();
      await renderSessions();
    }
    await renderStore();
  } catch (error) {
    log('Passkey 登录失败', { error: error.message });
  }
};

el('logoutBtn').onclick = async () => {
  if (!state.token) {
    log('当前未登录');
    return;
  }

  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch (error) {
    log('退出失败', { error: error.message });
  }

  setToken('');
  state.pendingMfaChallengeId = '';
  await renderMe();
  await renderSessions();
  await renderStore();
  log('已退出当前会话');
};

el('refreshSessionsBtn').onclick = async () => {
  await renderSessions();
};

const bootstrap = async () => {
  await loadAccountHints();
  await renderMe();
  await renderSessions();
  await renderStore();
  log('页面初始化完成');
};

void bootstrap();
