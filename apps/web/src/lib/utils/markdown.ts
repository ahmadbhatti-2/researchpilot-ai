/**
 * Report Markdown helpers.
 *
 * Reports cite sources as `[3]`. Rendering turns each marker into a link to the matching source
 * entry, and the headings are collected once so the table of contents and the article agree on ids.
 */

export interface TocHeading {
  id: string;
  text: string;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** `[3]` becomes a link; existing markdown links and the bibliography are untouched. */
export function linkCitations(markdown: string): string {
  return markdown.replace(/\[(\d+)\](?!\()/g, (_match, key: string) => `[[${key}]](#citation-${key})`);
}

export function extractHeadings(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  for (const line of markdown.split("\n")) {
    if (!line.startsWith("## ")) continue;
    const text = line.slice(3).trim();
    if (!text || text.toLowerCase() === "sources") continue;
    headings.push({ id: slugify(text), text });
  }
  return headings;
}

/** The stored content repeats the title as an H1; the page header already shows it. */
export function stripLeadingTitle(markdown: string): { title: string | null; body: string } {
  const match = /^#\s+(.+)\n+/.exec(markdown);
  if (!match) return { title: null, body: markdown };
  return { title: match[1]?.trim() ?? null, body: markdown.slice(match[0].length) };
}

export function reportFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "research-report"}.md`;
}
