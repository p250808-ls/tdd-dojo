// 偵測 Firebase 有沒有開「匿名登入」：Google 的公開設定裡查不到這一項，
// 所以實際申請一個匿名帳號試試看，成功就馬上刪掉。

const BASE = "https://identitytoolkit.googleapis.com/v1";

/** 回傳 true（有開）、false（Firebase 拒絕）、null（連不上，不知道） */
export function anonymousProbe(apiKey: string, fetchFn: typeof fetch = fetch): () => Promise<boolean | null> {
  const post = (action: string, body: unknown) =>
    fetchFn(`${BASE}/accounts:${action}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  return async () => {
    let res: Response;
    try {
      res = await post("signUp", { returnSecureToken: true });
    } catch {
      return null;
    }
    if (!res.ok) return false;
    const { idToken } = (await res.json().catch(() => ({}))) as { idToken?: string };
    // 試用的帳號馬上刪掉，不留在 Firebase 的使用者清單
    if (idToken) await post("delete", { idToken }).catch(() => undefined);
    return true;
  };
}

/** 把偵測結果記 ttlMs 毫秒；不知道時沿用上次的結果，第一次就不知道時當作有開 */
export function cachedSwitch(
  check: () => Promise<boolean | null>,
  ttlMs: number,
  now: () => number = Date.now,
): () => Promise<boolean> {
  let value = true;
  let checkedAt = -Infinity;
  let pending: Promise<boolean> | null = null;
  return () => {
    if (now() - checkedAt < ttlMs) return Promise.resolve(value);
    pending ??= check()
      .catch(() => null)
      .then((result) => {
        if (result !== null) value = result;
        checkedAt = now();
        pending = null;
        return value;
      });
    return pending;
  };
}
