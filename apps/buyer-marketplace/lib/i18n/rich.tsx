import { Fragment, type ReactNode } from "react";

/**
 * Puts a piece of the page where a message has `{name}`: an amount kept
 * left-to-right, a link, a bold word. The sentence stays one message, so each
 * language orders its own words.
 */
export function withNodes(text: string, nodes: Record<string, ReactNode>): ReactNode {
  return text.split(/\{(\w+)\}/).map((piece, index) => (index % 2 ? <Fragment key={index}>{nodes[piece]}</Fragment> : piece));
}

/** A price, phone number or part number inside a sentence: it reads left-to-right in Arabic too. */
export const ltr = (value: ReactNode) => <span className="ltr-isolate">{value}</span>;
