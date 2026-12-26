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

// An isolated symbol label can be the artist or the title. Punctuation
// between words (e.g. "one + two") remains a separator for text search.
export function catalogQuery(query: string) {
  const words = catalogWords(query);
  const literal = symbolKey(query);
  const labels = query.trim().split(/\s+/u);
  const first = labels.length > 1 ? symbolKey(labels[0]) : undefined;
  const last = labels.length > 1 ? symbolKey(labels[labels.length - 1]) : undefined;
  const pair = !!literal && labels.length === 2 && first && last;
  const edge = !literal && (first ?? last);
  const combo = "=" + (first ?? "") + words.join("") + (last ?? "");
  const longest = words.reduce((best, word) => word.length > best.length ? word : best, "");
  const exact = pair ? combo : literal ?? combo;
  const prefix = literal ? (pair ? literal : undefined) : edge || Array.from(longest).slice(0, 12).join("");
  const matches = (title: string, artists: string[]) => {
    const names = [title, ...artists];
    if (literal) {
      return names.some(name => symbolKey(name) === literal) ||
        (!!pair && catalogTerms(title, artists).includes(combo));
    }
    if (edge) {
      const symbols = names.map(symbolKey);
      if ((first && !symbols.includes(first)) || (last && !symbols.includes(last))) return false;
    }
    const text = catalogWords(names.join(" ")).join("");
    return words.length > 0 && (words.every(word => text.includes(word)) || catalogTerms(title, artists).includes(exact));
  };
  return { exact, prefix, hasSymbol: !!(literal || edge), matches };
}

export function catalogTerms(title: string, artists: string[]) {
  const titleKey = symbolKey(title) ?? catalogWords(title.slice(0, 240)).join("");
  // Full-title and artist combinations still find a recording when the
  // most common word alone fills many pages.
  const terms = new Set<string>(["=" + titleKey]);
  for (const value of [title, ...artists.slice(0, 8)]) {
    const symbol = symbolKey(value);
    if (symbol) terms.add(symbol);
  }
  for (const artist of [artists.slice(0, 8).join(" "), ...artists.slice(0, 8)]) {
    const artistKey = symbolKey(artist) ?? catalogWords(artist.slice(0, 240)).join("");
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
