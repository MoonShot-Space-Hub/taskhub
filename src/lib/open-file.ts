/**
 * Opens a chat/task file link so it lands in a real browser tab even from the installed
 * app. Android keeps a same-origin `target="_blank"` click inside the installed app's own
 * window instead of popping a tab; resolving the signed storage URL first and navigating
 * straight to that already-external address makes Android treat it as leaving the app.
 */
export function openFileInNewTab(apiUrl: string) {
  // No "noopener" here: passing it to window.open makes browsers hand back null for the
  // window, so we could never steer this blank tab anywhere — it would just sit on the
  // browser's own new-tab page. We sever the opener link ourselves below instead, once
  // the real address is known, which protects against reverse-tabnabbing just the same.
  const win = window.open("", "_blank");
  const sep = apiUrl.includes("?") ? "&" : "?";
  const go = (url: string) => {
    if (!win) return;
    win.opener = null;
    win.location.href = url;
  };
  fetch(`${apiUrl}${sep}resolve=1`)
    .then((res) => (res.ok ? (res.json() as Promise<{ url?: string }>) : null))
    .then((data) => go(data?.url ?? apiUrl))
    .catch(() => go(apiUrl));
}
