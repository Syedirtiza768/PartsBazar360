/**
 * Writes every message of the storefront, English beside Arabic, as a sheet a
 * native reader can go through before Arabic is switched on:
 *
 *   npm run i18n:sheet                 writes tmp/arabic-review.csv (git-ignored)
 *   npm run i18n:sheet -- some/file.csv
 *
 * The reader fills the fourth column where the Arabic should change.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import process from "node:process";
import { allMessages } from "@/lib/i18n";

const cell = (text: string) => `"${text.replace(/"/g, '""')}"`;
const rows = [
  ["Key", "English", "Arabic", "Corrected Arabic", "Note"],
  ...allMessages().map(({ key, en, ar }) => [key, en, ar, "", ""]),
];
const file = process.argv[2] ?? "tmp/arabic-review.csv";
mkdirSync(dirname(file), { recursive: true });
// The byte-order mark makes Excel open the Arabic as Arabic.
writeFileSync(file, "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n", "utf8");
console.log(`${rows.length - 1} messages written to ${file}`);
