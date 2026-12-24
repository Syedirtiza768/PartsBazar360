/**
 * Seller descriptions, as plain paragraphs.
 *
 * Imported descriptions are eBay page templates: style sheets, banners, and
 * payment, postage and returns terms that belong to another shop. They are
 * reduced to text (never printed as HTML, so nothing in them can run) and the
 * lines that are about eBay rather than the part are dropped.
 */
const ENTITIES: Record<string, string> = {
  lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&", ndash: "–", mdash: "–", bull: "•", deg: "°", reg: "®", trade: "™",
};

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => safeChar(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeChar(parseInt(hex, 16)))
    .replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole);
}
const safeChar = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");

/** Terms of the other shop. Each runs up to the next label or line end. */
const LABEL = "payments?|shipping|postage|delivery|returns?|handling|international|feedback|contact us|about us|customer service|import duties|taxes|condition|category|brand|part number|manufacturer part number|upc";
const FOREIGN_TERMS = new RegExp(`(?:^|(?<=[.\\s]))(?:${LABEL})\\s*(?:policy|information|terms)?\\s*:\\s*[\\s\\S]*?(?=(?:\\b(?:${LABEL})\\s*(?:policy|information|terms)?\\s*:)|\\n|$)`, "gi");
const FOREIGN_LINE =
  /ebay|paypal|feedback|best offer|buy it now|our store|visit (our|my)|add (us|me) to|message us|positive rating|\b(dhl|fedex|aramex|ups|usps)\b|days? returns?|return shipping|import dut|place (your )?bid|checkout|supplied by|salvaged oem part|please (verify|confirm|check) |professional installation|ships (as|within|same)|100% tested|quality team|inspected and approved|easy installation|handling time|packages are shipped|trusted by professionals|bulk orders?|feel free|compatibility (notice|is provided|checks?)|get in touch|if you are unsure|may not fit your car|compare part numbers|customers? (service|support)|money[- ]back|satisfaction|payment, shipping|^part (no|number)\b|blackline|superior auto|salvage auto|^product information$|^(product )?description:?$|^official product details$|^napa official product details$|^specifications?$/i;

export function descriptionParagraphs(html: string | null | undefined, title = ""): string[] {
  if (!html) return [];
  // Decode first: "&lt;script&gt;" must be a tag before tags are removed.
  const text = decode(decode(html))
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(style|script|noscript|template|title|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?(p|div|br|li|ul|ol|h[1-6]|tr|td|th|table|section|blockquote)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, " ");

  const seen = new Set<string>([title.toLowerCase().trim()]);
  const out: string[] = [];
  for (const line of text.replace(FOREIGN_TERMS, "\n").split(/\n+/)) {
    const kept = line
      .replace(/\s+/g, " ")
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .filter((sentence) => !FOREIGN_LINE.test(sentence.trim()))
      .join(" ")
      .replace(/^[\s•*·–-]+/, "")
      .trim();
    const key = kept.toLowerCase();
    // Leftover CSS, single words and repeats say nothing about the part.
    if (kept.length < 12 || /[{};]\s*[a-z-]+\s*:/.test(kept) || seen.has(key)) continue;
    seen.add(key);
    out.push(kept);
  }
  return out;
}

export const descriptionText = (html: string | null | undefined, title?: string) =>
  descriptionParagraphs(html, title).join(" ");
