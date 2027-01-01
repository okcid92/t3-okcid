const { ipcMain } = require("electron");
// The public graph of a GitHub profile, which github.com serves without the CORS headers a page needs.
ipcMain.handle("local-github-contributions", async (event, login) => {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame || !frame.url.startsWith("t3code://app/"))
    return null;
  if (typeof login !== "string" || !/^[a-z\d-]{1,39}$/i.test(login)) return null;
  const response = await fetch(`https://github.com/users/${login}/contributions`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return null;
  const html = await response.text();
  const counts = new Map();
  for (const [, id, count] of html.matchAll(
    /<tool-tip[^>]*\bfor="([^"]+)"[^>]*>\s*([\d,]+) contribution/g,
  ))
    counts.set(id, Number(count.replaceAll(",", "")));
  const days = [];
  for (const [cell] of html.matchAll(/<td[^>]*ContributionCalendar-day[^>]*>/g)) {
    const read = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(cell)?.[1];
    const day = read("data-date");
    if (day)
      days.push({ day, level: Number(read("data-level")), count: counts.get(read("id")) ?? 0 });
  }
  return days;
});
