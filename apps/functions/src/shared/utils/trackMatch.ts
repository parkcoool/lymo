import type { TrackSearch } from "@lymo/schemas/functions";

import calculateSimilarity from "./calculateSimilarity";

const nonNameCharacters = new RegExp("[^\\p{L}\\p{N}]+", "gu");
const credit = /(?:[([]|\s[-–—]\s)\s*(?:feat(?:uring)?|ft)\.?\s+([^()[\]]+?)(?:[)\]]|(?=\s[-–—]\s|[([]|$))/iu;
const featuring = /[\s([](?:feat(?:uring)?|ft)\.?\s+/i;

const recording = /(?:^| )(?:live|acoustic|instrumental|remix|karaoke|sped up|slowed|[\p{L}]+ (?:version|버전)|(?:part|vol) (?:\d+|[ivxlcdm]+))(?= |$)/gu;
// CJK labels need not have a space before the edition or a following year.
const localVersions = /(?<!드)라이브|어쿠스틱|커버|리믹스|반주|(?:한국어|영어|일본어|중국어)?버전|ライブ版?|アコースティック|カバー|リミックス|バージョン|(?:日本語|英語|韓国語|中国語)版/gu;
const mix = /(?:^| )(?:mix|remix)(?= |$)|리믹스|リミックス/u;
const editionWords = /(?:^| )(?:clean|explicit|demo|cover|en|eng|es|esp|fr|fra|ja|jp|jpn|ko|kr|kor|zh|cn|de|pt|vi|english|spanish|french|japanese|korean|chinese|한국어|일본어|영어|日本語版)(?= |$)/gu;
// A long title can make a short subtitle look like a typo. Protect the
// actual suffix, without treating "Piano" in "Piano Man" as a version.
const trailingEditions = [
  /\s(?:\d{4} )?remaster(?:ed)?(?: \d{4})?$/iu,
  /\s(?:live(?: (?:at|in|from) .+)?|acoustic|instrumental|remix|karaoke|sped[ -]up|slowed|[\p{L}]+ (?:ver(?:sion)?\.?|버전)|(?:part|pt\.?|vol\.?) (?:\d+|[ivxlcdm]+))$/iu,
  /\s(?:cover|demo|clean|explicit|(?:radio |extended |club |original )?(?:edit|mix)|inst\.?|piano|short|a ?cap{1,2}ella|unplugged|duet)$/iu,
  /\s(?:라이브|어쿠스틱|커버|리믹스|반주|[가-힣]*버전|ライブ版?|アコースティック|カバー|リミックス|バージョン)$/u,
  /\s\d{4}$/u,
];

// An explicit guest credit is distinct from punctuation in an official name.
export function hasFeaturedArtist(label: string) {
  return featuring.test(label.normalize("NFKC"));
}

function normalize(text: string) {
  const canonical = text.normalize("NFKC").replace(/[\uFE0E\uFE0F]/gu, "").toLowerCase().trim();
  return canonical.replace(nonNameCharacters, " ").trim() || canonical;
}

function titleLabel(text: string) {
  return normalize(text).replace(/\bver\b/g, "version")
    .replace(/\bpt(?= (?:\d+|[ivxlcdm]+)\b)/gu, "part");
}

function titleParts(text: string) {
  const raw = text.normalize("NFKC").trim();
  const guest = raw.match(credit)?.[1];
  // Only the credit may be omitted. Keep the rest, including any following " - Live".
  const printed = raw.replace(credit, " ").trim();
  return { title: titleLabel(printed), guest, printed };
}

export function isEnglishEdition(title: string) {
  // Keep language detection in step with the title comparison, including
  // full-width punctuation and alternate spellings such as "Eng. Ver.".
  // A CJK title and the Latin label may be adjacent without a space.
  return /\b(?:eng?|english) version\b/u.test(titleParts(title).title);
}

// Consume adjacent labels together: "(FR) [Live]" must retain both parts.
// Only fuzzy catalog comparisons need the split. Index keys are unchanged.
function splitEdition({ printed: raw }: ReturnType<typeof titleParts>) {
  // A spaced dash starts a subtitle. Other separators form word boundaries
  // as in "Radio-Edit" and "Title-FR". Preserve the explicit boundary.
  const printed = raw.replace(/(?<!\s)[-–—]|[-–—](?!\s)|[^\p{L}\p{N}()[\]–—-]/gu, " ")
    .replace(/(한국어|영어|일본어|중국어)\s+버전/gu, "$1버전").replace(localVersions, " $& ")
    .trim().replace(/\s+/gu, " ");
  const title = titleLabel(printed);
  // Keep everything from the first explicit qualifier, including nested
  // labels and a trailing word we do not recognize, e.g. "(Live (A)) HD".
  const boundary = printed.search(/(?<=\S)\s*[([]| [-–—] /u);
  let base = boundary > 0 ? printed.slice(0, boundary) : printed;
  while (base) {
    let cut: number | undefined;
    for (const marker of trailingEditions) {
      cut = marker.exec(base)?.index;
      if (cut) break;
    }
    if (!cut) break;
    base = base.slice(0, cut).trimEnd();
  }
  return {
    title,
    explicit: boundary > 0 ? titleLabel(printed.slice(boundary)) : "",
    suffix: titleLabel(printed.slice(base.length)),
    editions: (title.match(editionWords) ?? []).map(value => value.trim()).join(" "),
    version: (title.match(recording) ?? []).map(value => value.trim()).join(" "),
  };
}

// A provider can drop brackets around a multi-word edition. Use the longer
// boundary from either side, but require the whole phrase on both sides.
function scoreTitles(wanted: ReturnType<typeof titleParts>, candidate: ReturnType<typeof titleParts>) {
  if (candidate.title === wanted.title) return 1;
  const numbers = (title: string) => title
    .replace(/\b[1-9]\d{0,2}(?:[,.]\d{3})+\b/gu, value => value.replace(/[,.]/gu, ""))
    .match(/\p{N}+/gu)?.join(" ");
  if (numbers(wanted.printed) !== numbers(candidate.printed)) return -1;
  const similarity = calculateSimilarity(wanted.title, candidate.title);
  const left = splitEdition(wanted);
  const right = splitEdition(candidate);
  // A space inside a word must not create a performance label ("Alive"
  // vs "A (Live)"). Compare the Korean suffix without absorbing the word
  // immediately before it when the title differs only in spacing.
  const versionKey = (label: string) => label.replace(/[가-힣]+ 버전/gu, "버전");
  if (versionKey(left.version) !== versionKey(right.version)) return -1;
  if (left.title === right.title) return similarity;
  if (left.explicit === right.explicit &&
    wanted.title.replace(/ /gu, "") === candidate.title.replace(/ /gu, "")) return similarity;
  if (left.version !== right.version || left.editions !== right.editions) return -1;
  // A mix name can occur before, inside or after brackets, with or without
  // a year. A spelling difference could identify a different remixer.
  if (mix.test(left.suffix) || mix.test(right.suffix) ||
    (left.version && (mix.test(left.title) || mix.test(right.title)))) return -1;
  const mixPrefix = (title: string) => /^(.+) (?:mix|remix)(?= |$)/u.exec(title)?.[1];
  if (mixPrefix(left.title) !== mixPrefix(right.title)) return -1;
  if (left.title.match(localVersions)?.join(" ") !== right.title.match(localVersions)?.join(" ")) return -1;
  const suffix = left.suffix.length >= right.suffix.length ? left.suffix : right.suffix;
  if (suffix && (!left.title.endsWith(" " + suffix) || !right.title.endsWith(" " + suffix))) return -1;
  const base = (title: string) => {
    const name = title.slice(0, title.length - suffix.length).trimEnd();
    return normalize(name.replace(recording, " ")) || name;
  };
  return Math.min(calculateSimilarity(base(left.title), base(right.title)), similarity);
}

// Spotify provides complete names. Only split a free-form label after checking for a band
// whose official name includes a comma or an ampersand.
function credits(names: string | string[], guest: string | undefined, official: string[]) {
  const split = (label: string): string[] => {
    const normalized = normalize(label);
    if (official.includes(normalized)) return [normalized];
    if (official.join(" ") === normalized) return official;
    // Split the unambiguous credit first. A band's punctuation and a trailing X belong
    // to its name when the whole segment is listed as an official artist.
    const separators = [
      featuring,
      /(?<![,;、&]) (?:x|×) /i,
      /[,;、]| & /,
    ];
    for (const separator of separators) {
      const labels = label.trim().replace(/\s+/g, " ").split(separator);
      if (labels.length > 1) return labels.flatMap(split);
    }
    return [normalized];
  };
  // Explicit guests may be written in either the track title or the free-form artist field.
  const artistFields = typeof names === "string" && !official.includes(normalize(names))
    ? names.trim().split(featuring)
    : [];
  const primary = Array.isArray(names) ? names.map(normalize) : split(artistFields[0] ?? names);
  const guests = new Set([...artistFields.slice(1), ...(guest ? [guest] : [])].flatMap(split).filter(Boolean));
  const parts = [...new Set([...primary, ...guests].filter(Boolean))];
  return { ordered: parts.join("\n"), members: [...parts].sort().join("\n"), parts, guests: [...guests] };
}

// Indexing can group alternate credit separators. The lookup still verifies the
// complete stored recording, including the guest and the edition, before reuse.
export function recordingIdentity(input: TrackSearch) {
  const { title, guest } = titleParts(input.title);
  const { members } = credits(input.artist, guest, []);
  // Preserve the existing index bucket. Scoring still distinguishes the
  // Portuguese edition "PT" from the numbered abbreviation "Pt. 1".
  return [title.replace(/\bpt\b/gu, "part"), members] as const;
}

// The index groups different orders under one key. Keep the order when
// substituting a candidate whose credits have already been verified.
export function orderedRecording(input: { title: string; artist: string | string[] }, expectedArtists?: string[]) {
  const { title, guest } = titleParts(input.title);
  const official = expectedArtists ?? (Array.isArray(input.artist) ? input.artist : []);
  return JSON.stringify([title, credits(input.artist, guest, official.map(normalize)).ordered]);
}

type Credits = ReturnType<typeof credits>;

function subset(a: string[], b: string[]) {
  return a.every(name => b.includes(name));
}

function compareCredits(wanted: Credits, other: Credits) {
  if (!wanted.ordered || !other.ordered) return -1;
  // A credited artist may move into the full artist list but cannot swap roles with the lead.
  const a = wanted.guests;
  const b = other.guests;
  if (a.length && b.length) {
    const sameGuests = a.length === b.length && subset(a, b);
    const moved = wanted.members === other.members && (subset(a, b) || subset(b, a));
    if (!sameGuests && !moved) return -1;
  }
  if (wanted.ordered === other.ordered) return 1;
  if (wanted.members === other.members) return 0.99;
  if (wanted.parts[0] === other.parts[0] &&
    (subset(wanted.parts, other.parts) || subset(other.parts, wanted.parts))) return 0.9;
  if (wanted.parts.length > 1 || other.parts.length > 1) return -1;
  return calculateSimilarity(wanted.ordered, other.ordered);
}

// Whole names such as "!!!" or "+" are credits, even when punctuation
// inside an ordinary name ("X.Y.") can safely be ignored. Extract them
// before the full-label comparison or the partial-credit fallback.
function symbolsInCredits(names: string | string[], guest?: string) {
  const fields = Array.isArray(names) ? names : [names];
  const parts = [...fields, ...(guest ? [guest] : [])].flatMap(name => {
    const label = name.normalize("NFKC").replace(/[\uFE0E\uFE0F]/gu, "").trim();
    // Split explicit guests first. "Blue Star X feat. !!!" has one
    // symbolic guest, as does an official artist array ending in "!!!".
    const pieces = label.replace(credit, ",$1,").split(featuring)
      .flatMap(part => part.trim().split(/[,;、]|\s+(?:&|×|x)\s+/iu));
    return pieces.some(piece => piece.trim()) ? pieces : [label];
  }).map(part => part.replace(/\s+/g, "")).filter(part => part && !/[\p{L}\p{N}]/u.test(part));
  return [...new Set(parts)].sort();
}

function symbolCredits(names: string | string[], guest?: string) {
  return symbolsInCredits(names, guest).join("\n");
}

// Keep the edition delimiter independent of spaces around it. Only a
// recording label counts: "f(x)" and "Deliver" are not live editions.
const catalogEdition = /\b(?:live|remix(?:ed|es)?|mix(?:ed|es)?|version|ver|acoustic|instrumental|radio|edit|remaster(?:ed)?|sped up|slowed|karaoke|demo|extended|reprise|mono|stereo|original|cover|unplugged)\b|버전|라이브|리믹스|어쿠스틱|리마스터/iu;

function editionStart(label: string) {
  // Inspect each outer bracket once, including its nested labels and dashes.
  // A leading parenthesis can be part of a name, as in "(G)I-DLE".
  let depth = 0;
  let opening = 0;
  for (let i = 0; i < label.length; i++) {
    const ch = label[i];
    if (ch === "(" || ch === "[") {
      if (depth === 0) opening = i;
      depth++;
    } else if (depth > 0 && (ch === ")" || ch === "]")) {
      depth--;
      if (depth === 0 && opening > 0 && catalogEdition.test(label.slice(opening + 1, i))) return opening;
    } else if (depth === 0 && /[-–—]/u.test(ch) && label[i - 1] === " " && label[i + 1] === " ") {
      return i;
    }
  }
  return label.length;
}

// A nested pair can belong to the artist, as in "feat. f(x)" or
// "(feat. (G)I-DLE)". For a delimited credit scan to its matching close.
// An inline credit instead ends before a separate edition label.
function splitPrintedCredit(raw: string) {
  const prefix = /([([]|\s[-–—]\s|\s)\s?(?:feat(?:uring)?|ft)\.?\s/iu.exec(raw);
  if (!prefix) return;
  const start = prefix.index + prefix[0].length;
  const wrapper = prefix[1];
  let end = raw.length;
  let after = end;
  if (wrapper === "(" || wrapper === "[") {
    const close = wrapper === "(" ? ")" : "]";
    let depth = 1;
    for (let i = start; i < raw.length; i++) {
      if (raw[i] === wrapper) depth++;
      if (raw[i] === close && --depth === 0) {
        end = i;
        after = i + 1;
        break;
      }
    }
    if (depth) return;
  } else {
    end = after = start + editionStart(raw.slice(start));
  }
  const guest = raw.slice(start, end).trim();
  const bare = (raw.slice(0, prefix.index) + " " + raw.slice(after)).replace(/\s+/gu, " ").trim();
  return guest && bare ? { guest, bare } : undefined;
}

// Search is deliberately more permissive than automatic session matching:
// the printed title and a credit-free spelling are both searchable.
export function catalogCredits(title: string, artists: string[]) {
  const raw = title.normalize("NFKC").trim().replace(/\s+/gu, " ");
  const { bare, guest } = splitPrintedCredit(raw) ?? {};
  const names = new Set(symbolsInCredits(artists, guest));
  if (guest) names.add(guest);
  return {
    titles: bare && bare !== raw ? [title, bare] : [title],
    guests: [...names].slice(0, 8),
  };
}

export function matchingSymbolCredits(input: TrackSearch, title: string, artists: string[]) {
  return symbolCredits(input.artist, titleParts(input.title).guest) === symbolCredits(artists, titleParts(title).guest);
}

// The metadata catalog can correct a rounded player duration. This does
// not widen the two-second window for choosing a synchronized lyric file.
export function catalogTolerance(duration: number) {
  return Math.min(12, Math.max(4, duration * 0.05));
}

// Scores are for ranking candidates from the same query. A negative score rules a candidate out.
export function createTrackScorer(
  query: TrackSearch, tolerance: number, expectedArtists?: string[], requireCreditOrder = false
) {
  const wanted = titleParts(query.title);
  const original = expectedArtists?.map(normalize);
  const symbols = symbolCredits(expectedArtists ?? query.artist, wanted.guest);
  return (name: string, artists: string | string[], duration: number) => {
    const difference = Math.abs(duration - query.durationInSeconds);
    if (difference > tolerance) return -1;
    const candidate = titleParts(name);
    if (!candidate.title ||
      symbolCredits(artists, candidate.guest) !== symbols) return -1;
    const titleScore = scoreTitles(wanted, candidate);
    if (titleScore < 0.72) return -1;
    const official = original ?? (Array.isArray(artists) ? artists.map(normalize) : []);
    const left = credits(expectedArtists ?? query.artist, wanted.guest, official);
    const right = credits(artists, candidate.guest, official);
    // A metadata catalog may reorder a band list. An automatic recording
    // match must not turn that freedom into a swap of lead and guest.
    if (requireCreditOrder && left.ordered !== right.ordered) return -1;
    const artistScore = compareCredits(left, right);
    if (artistScore < 0.7) return -1;
    // Duration is rounded to seconds. Put unambiguous matches ahead of partial credits.
    const exact = candidate.title === wanted.title && artistScore >= 0.99;
    return (exact ? 1 : 0) + titleScore * 0.5 + artistScore * 0.3 + (1 - difference / tolerance) * 0.2;
  };
}
