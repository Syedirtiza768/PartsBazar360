// Lets `node --test` run the app's TypeScript as written: "@/x" and imports
// without a file extension resolve the way the Next.js build resolves them.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { dirname, resolve as join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith("@/") ? join(root, specifier.slice(2))
      : specifier.startsWith(".") && context.parentURL?.startsWith("file:") ? join(dirname(fileURLToPath(context.parentURL)), specifier)
      : null;
    const file = base && [".ts", ".tsx", "/index.ts"].map((end) => base + end).find(existsSync);
    return file ? next(pathToFileURL(file).href, context) : next(specifier, context);
  },
});
