// Keep detected titles in memory until the search tab consumes them.
// No playback metadata enters a deep link or navigation logs.
let draft: string | undefined;

export function suggestSearch(title: string, artist?: string) {
  draft = [title, artist].filter(Boolean).join(" ").slice(0, 120).trim();
}

export function takeSuggestion() {
  const text = draft;
  draft = undefined;
  return text;
}
