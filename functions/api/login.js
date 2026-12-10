import {
  clearedSessionCookie,
  createSession,
  deleteSession,
  ensureAuthTables,
  isAuthenticated,
  jsonResponse,
  sessionCookie,
  sessionTokenFromRequest,
  verifyPassword,
} from "../_auth.js";

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "GET") {
    const authenticated = await isAuthenticated(request, env);
    const headers = authenticated
      ? { "Set-Cookie": sessionCookie(sessionTokenFromRequest(request)) }
      : {};
    return jsonResponse({ authenticated }, 200, headers);
  }

  if (request.method === "DELETE") {
    await deleteSession(request, env);
    return jsonResponse({ ok: true }, 200, {
      "Set-Cookie": clearedSessionCookie(),
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  if (!env.AUTH_USERNAME || !env.AUTH_PASSWORD_HASH) {
    return jsonResponse({ error: "Login non configurato" }, 503);
  }

  await ensureAuthTables(env);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  const attempt = await env.DB.prepare(
    "SELECT failures, window_start FROM auth_attempts WHERE ip = ?"
  )
    .bind(ip)
    .first();
  const inWindow = attempt && now - attempt.window_start < 15 * 60 * 1000;
  if (inWindow && attempt.failures >= 10) {
    return jsonResponse({ error: "Troppi tentativi. Riprova più tardi." }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Dati non validi" }, 400);
  }

  const usernameOk = String(body.username || "") === env.AUTH_USERNAME;
  const passwordOk = await verifyPassword(
    String(body.password || ""),
    env.AUTH_PASSWORD_HASH
  );

  if (!usernameOk || !passwordOk) {
    const failures = inWindow ? attempt.failures + 1 : 1;
    const windowStart = inWindow ? attempt.window_start : now;
    await env.DB.prepare(
      "INSERT INTO auth_attempts (ip, failures, window_start) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET failures = excluded.failures, window_start = excluded.window_start"
    )
      .bind(ip, failures, windowStart)
      .run();
    return jsonResponse({ error: "Utente o password errati" }, 401);
  }

  await env.DB.prepare("DELETE FROM auth_attempts WHERE ip = ?").bind(ip).run();
  const token = await createSession(env);
  return jsonResponse({ ok: true }, 200, {
    "Set-Cookie": sessionCookie(token),
  });
}
