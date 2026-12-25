import type { ReactNode } from "react";
import Link from "next/link";
import { blogLinks } from "@repo/ui/blog-links";
import { storefrontPath } from "@/lib/guides";

function renderInline(line: string) {
  const content: ReactNode[] = [];
  let offset = 0;

  for (const link of blogLinks(line)) {
    content.push(
      line.slice(offset, link.start),
      <Link key={link.start} href={storefrontPath(link.href)} className="text-link">
        {link.label}
      </Link>,
    );
    offset = link.end;
  }

  content.push(line.slice(offset));
  return content;
}

function renderLine(line: string, index: number) {
  if (!line.trim())
    return <div key={index} className="h-3" aria-hidden="true" />;
  if (line.startsWith("### "))
    return (
      <h3 key={index} className="mt-6 text-lg font-semibold text-slate-950">
        {renderInline(line.slice(4))}
      </h3>
    );
  if (line.startsWith("## "))
    return (
      <h2 key={index} className="mt-8 text-xl font-semibold text-slate-950">
        {renderInline(line.slice(3))}
      </h2>
    );
  if (/^[-*] /.test(line))
    return (
      <li key={index} className="ms-5 list-disc ps-1">
        {renderInline(line.slice(2))}
      </li>
    );
  return (
    <p key={index} className="text-graphite-800">
      {renderInline(line)}
    </p>
  );
}
export function BlogBody({ content }: { content: string }) {
  return (
    <div className="space-y-2 text-base">
      {content.split(/\r?\n/).map(renderLine)}
    </div>
  );
}
