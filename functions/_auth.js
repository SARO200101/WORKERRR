const SESSION_COOKIE = "officina_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 180;

const encoder = new TextEncoder();

const bytesToBase64Url = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const base64ToBytes = (value) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

const sha256Hex = async (value) => {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

export const ensureAuthTables = async (env) => {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)"
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS auth_attempts (ip TEXT PRIMARY KEY, failures INTEGER NOT NULL, window_start INTEGER NOT NULL)"
  ).run();
};

export const verifyPassword = async (password, encoded) => {
  const [iterationsText, saltText, hashText] = String(encoded || "").split(":");
  const iterations = Number(iterationsText);
  if (!iterations || !saltText || !hashText) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: base64ToBytes(saltText),
      iterations,
    },
    key,
    256
  );
  const actual = new Uint8Array(bits);
  const expected = base64ToBytes(hashText);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < actual.length; i += 1) {
    difference |= actual[i] ^ expected[i];
  }
  return difference === 0;
};

export const createSession = async (env) => {
  await ensureAuthTables(env);
  const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = Date.now() + SESSION_MAX_AGE * 1000;
  await env.DB.prepare(
    "INSERT INTO auth_sessions (token_hash, expires_at) VALUES (?, ?)"
  )
    .bind(await sha256Hex(token), expiresAt)
    .run();
  await env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at < ?")
    .bind(Date.now())
    .run();
  return token;
};

const sessionTokenFromRequest = (request) => {
  const cookie = request.headers.get("Cookie") || "";
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=");
  }
  return "";
};

export const isAuthenticated = async (request, env) => {
  const token = sessionTokenFromRequest(request);
  if (!token) return false;
  await ensureAuthTables(env);
  const row = await env.DB.prepare(
    "SELECT expires_at FROM auth_sessions WHERE token_hash = ?"
  )
    .bind(await sha256Hex(token))
    .first();
  return Boolean(row && row.expires_at > Date.now());
};

export const deleteSession = async (request, env) => {
  const token = sessionTokenFromRequest(request);
  if (!token) return;
  await ensureAuthTables(env);
  await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?")
    .bind(await sha256Hex(token))
    .run();
};

export const sessionCookie = (token) =>
  `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;

export const clearedSessionCookie = () =>
  `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export const jsonResponse = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
