import type { Metadata } from "next";
import { absoluteUrl } from "@repo/catalog-contracts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BlogBody } from "@/components/BlogBody";
import { getPublishedPost } from "@/lib/content";

type Props = { params: Promise<{ slug: string }> };
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) return { title: "Blog post | PartsBazar360" };
  return {
    alternates: { canonical: absoluteUrl(`/blog/${slug}/`) },
    title: post.seoTitle || post.title + " | PartsBazar360",
    description: post.seoDescription || post.excerpt || undefined,
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) notFound();
  const date = post.publishedAt
    ? new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(
        new Date(post.publishedAt),
      )
    : null;
  return (
    <article className="mx-auto max-w-3xl gutter pb-16 pt-4 lg:pt-8">
      <p><Link href="/blog" className="text-link inline-flex min-h-touch items-center">All guides</Link></p>
      <h1 className="text-display-lg mt-2">{post.title}</h1>
      {post.excerpt && <p className="mt-3 text-lg text-graphite-800">{post.excerpt}</p>}
      {date && <p className="mt-2 text-sm text-graphite-600">{date}</p>}
      {post.coverImageUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={post.coverImageUrl} alt="" className="mt-6 max-h-[26rem] w-full rounded-xl object-cover" />
      )}
      <div className="mt-6 max-w-[68ch] break-words"><BlogBody content={post.content} /></div>
    </article>
  );
}
