// Small client for the deployed backend's API, used to set up preconditions fast.
const url = (p) => process.env.E2E_API_URL + p.replace(/^\//, '');

async function call(method, path, token, body) {
  const res = await fetch(url(path), {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(`${method} ${path} → ${res.status}: ${json?.message || 'no JSON body'}`);
  }
  return json.result;
}

async function login(email, password) {
  return (await call('POST', 'login', null, { email, password })).token;
}

const api = (token) => ({
  get: (path) => call('GET', path, token),
  post: (path, body = {}) => call('POST', path, token, body),
  patch: (path, body = {}) => call('PATCH', path, token, body),
  del: (path) => call('DELETE', path, token),
});

// Vercel cold start + Atlas connect: wait until the backend answers at all
async function warmUp(timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url(''));
      if (res.status < 500) return;
    } catch {}
    if (Date.now() > end) throw new Error(`Backend ${url('')} did not answer within ${timeoutMs / 1000}s`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

module.exports = { api, login, warmUp, url };
