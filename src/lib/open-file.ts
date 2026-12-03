/**
 * Opens a chat/task file link so it lands in a real browser tab even from the installed
 * app. Android keeps a same-origin `target="_blank"` click inside the installed app's own
 * window instead of popping a tab; resolving the signed storage URL first and navigating
 * straight to that already-external address makes Android treat it as leaving the app.
 */
export function openFileInNewTab(apiUrl: string) {
  const win = window.open("", "_blank", "noopener,noreferrer");
  const sep = apiUrl.includes("?") ? "&" : "?";
  fetch(`${apiUrl}${sep}resolve=1`)
    .then((res) => (res.ok ? (res.json() as Promise<{ url?: string }>) : null))
    .then((data) => {
      if (data?.url && win) {
        win.location.href = data.url;
      } else if (win) {
        win.location.href = apiUrl;
      }
    })
    .catch(() => {
      if (win) win.location.href = apiUrl;
    });
}
