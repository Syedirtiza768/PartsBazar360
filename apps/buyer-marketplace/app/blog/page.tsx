import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl } from "@repo/catalog-contracts";
import { getPublishedPosts } from "@/lib/content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  alternates: { canonical: absoluteUrl("/blog/") },
  title: "PartsBazar360 Blog",
  description:
    "Guides and updates about buying automotive parts with confidence.",
};

function dateLabel(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
        new Date(value),
      )
    : null;
}

export default async function BlogIndexPage() {
  const posts = await getPublishedPosts();
  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-6 lg:pt-10">
      <h1 className="page-title">Guides</h1>
      <p className="mt-2 max-w-[60ch] text-graphite-700">How to check that a part fits, compare new with used, and order with fewer surprises.</p>
      {posts.length === 0 ? (
        <p className="mt-6">No guides to show right now. <Link href="/support" className="text-link">Ask us a question</Link></p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {posts.map((post) => (
            <li key={post.id} className="panel group relative overflow-hidden hover:border-slate-400">
              {post.coverImageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={post.coverImageUrl} alt="" loading="lazy" decoding="async" className="aspect-[16/9] w-full object-cover" />
              )}
              <div className="p-4 sm:p-5">
                <h2 className="text-lg font-semibold leading-snug">
                  <Link href={"/blog/" + post.slug} className="after:absolute after:inset-0 group-hover:text-brand-700">{post.title}</Link>
                </h2>
                {post.excerpt && <p className="mt-1.5 line-clamp-3 text-graphite-700">{post.excerpt}</p>}
                {dateLabel(post.publishedAt) && <p className="mt-2 text-sm text-graphite-600">{dateLabel(post.publishedAt)}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
