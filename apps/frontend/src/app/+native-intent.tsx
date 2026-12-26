// Only handles links delivered by Android. In-app navigation (including the
// explicit "가사 연동하기" action) goes through the router directly.
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (typeof path !== "string" || path.length > 320) return "/";
  const route = path.replace(/^lymoapp:\/\/\/?/i, "").replace(/^\//, "");
  if (/^(?:sample|library|search|setting(?:\/(?:fonts|activity|insight|data))?)\/?$/.test(route)) {
    return "/" + route.replace(/\/$/, "");
  }
  // Notification links contain a public catalog key. Reject repeated fields,
  // arbitrary query strings and "source=device" before decoding any input.
  const link = /^player\/?\?(?:source=notification&trackId=([A-Za-z0-9_-]{1,128})|trackId=([A-Za-z0-9_-]{1,128})(?:&source=notification)?)$/.exec(route);
  if (!link) return "/";
  return "/player?source=notification&trackId=" + (link[1] ?? link[2]);
}
