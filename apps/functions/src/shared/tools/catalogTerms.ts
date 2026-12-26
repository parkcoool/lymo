// Only public track labels are indexed. Split a query into the same words on
// both sides so searches with an artist before or after the title agree.
export function catalogWords(text: string) {
  return text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

// Keep exact keys for titles and artists made entirely of symbols.
// Treat width and emoji presentation variants as the same label.
export function symbolKey(label: string) {
  const normalized = label.normalize("NFKC").replace(/[\s\uFE0E\uFE0F]/gu, "");
  return normalized.length <= 240 && /^[\p{P}\p{S}]+$/u.test(normalized) ? "#" + normalized : undefined;
}

export function catalogTerms(title: string, artists: string[]) {
  const titleKey = catalogWords(title.slice(0, 240)).join("");
  // Full-title and artist combinations still find a recording when the
  // most common word alone fills many pages.
  const terms = new Set<string>(["=" + titleKey]);
  for (const value of [title, ...artists.slice(0, 8)]) {
    const symbol = symbolKey(value);
    if (symbol) terms.add(symbol);
  }
  for (const artist of [artists.slice(0, 8).join(" "), ...artists.slice(0, 8)]) {
    const artistKey = catalogWords(artist.slice(0, 240)).join("");
    terms.add("=" + titleKey + artistKey);
    terms.add("=" + artistKey + titleKey);
  }
  const words = [title, ...artists.slice(0, 8)].flatMap(label => {
    const parts = catalogWords(label.slice(0, 240));
    return [...parts, parts.join("")];
  });
  // Bound the number of Firestore entries per public summary and avoid
  // splitting surrogate pairs in a prefix.
  for (const word of words) {
    if (!word) continue;
    terms.add(word);
    let prefix = "";
    for (const ch of Array.from(word).slice(0, 12)) {
      prefix += ch;
      terms.add(prefix);
    }
    if (terms.size >= 180) break;
  }
  return [...terms].slice(0, 192);
}
