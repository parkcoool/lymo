import type { GroundedFact } from "@lymo/schemas/doc";

function getHttpsSource(value: string) {
  const url = value.trim().replace(/^https:\/\//i, "https://");
  if (/[\\\s]/.test(url) || Array.from(url).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  })) return null;

  const authority = /^https:\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?(?=[/?#]|$)/i.exec(url);
  if (!authority) return null;

  const [, hostname, port] = authority;
  if (!hostname.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) {
    return null;
  }
  if (port && (Number(port) === 0 || Number(port) > 65535)) return null;

  return { url, hostname: hostname.toLowerCase() };
}

export default function getDisplayableGroundedFacts(facts: GroundedFact[] = []) {
  if (!Array.isArray(facts)) return [];
  return facts.flatMap((fact) => {
    if (typeof fact?.claim !== "string" || !Array.isArray(fact.sources)) return [];
    const claim = fact.claim.trim();
    if (!claim) return [];
    const seenUrls = new Set<string>();
    const sources = fact.sources.flatMap((candidate) => {
      if (typeof candidate?.url !== "string") return [];
      const source = getHttpsSource(candidate.url);
      if (!source || seenUrls.has(source.url)) return [];
      seenUrls.add(source.url);
      const title = typeof candidate.title === "string" ? candidate.title.trim() : undefined;
      return [{ ...source, title: title || undefined }];
    });
    return sources.length ? [{ claim, sources }] : [];
  });
}
