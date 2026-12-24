export interface PartsListRow {
  id: string;
  /** A part number or a name, exactly as the buyer wrote it. */
  text: string;
  quantity: number;
}

export const MAX_ROWS = 50;
const MAX_QUANTITY = 999;

export function clampQuantity(value: unknown): number {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? Math.min(number, MAX_QUANTITY) : 1;
}

/**
 * Reads a pasted list, one part on each line. A quantity counts only when it
 * is written as one ("x2", "2 x", ", 2", a tab): a part number may end in a
 * separate group of digits, and guessing would change the order.
 */
export function parsePartsList(text: string): Array<Pick<PartsListRow, "text" | "quantity">> {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-•*]\s+/, ""))
    .filter(Boolean)
    .slice(0, MAX_ROWS)
    .map((line) => {
      const after = line.match(/^(.+?)(?:\s*[,;\t]\s*(?:qty:?\s*)?|\s+[x×*]\s*|\s+qty:?\s*)(\d{1,3})(?:\s*(?:pcs?|sets?|x))?$/i);
      if (after) return { text: after[1]!.trim(), quantity: clampQuantity(after[2]) };
      const before = line.match(/^(\d{1,3})\s*[x×*]\s+(.+)$/i);
      if (before) return { text: before[2]!.trim(), quantity: clampQuantity(before[1]) };
      return { text: line, quantity: 1 };
    });
}

export interface PartsListRequest {
  rows: Array<Pick<PartsListRow, "text" | "quantity"> & { found?: string | null }>;
  vehicle?: string;
  country?: string;
  when?: string;
  phone?: string;
  note?: string;
}

/** The message the team receives. Every row is sent, found or not. */
export function partsListMessage({ rows, vehicle, country, when, phone, note }: PartsListRequest): string {
  const lines = rows.map((row, index) => `${index + 1}. ${row.text} | quantity ${row.quantity} | ${row.found ? `listed: ${row.found}` : "not matched on the site"}`);
  const details = [
    vehicle?.trim() && `Vehicle: ${vehicle.trim()}`,
    country && `Deliver to: ${country}`,
    when && `Needed: ${when}`,
    phone?.trim() && `Phone: ${phone.trim()}`,
    note?.trim() && `Note: ${note.trim()}`,
  ].filter(Boolean);
  return ["Parts list", ...lines, "", ...details].join("\n").trim();
}
