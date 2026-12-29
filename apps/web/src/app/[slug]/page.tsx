import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { TOOL_CATEGORIES, getAllToolSlugs, getRelatedTools, getToolBySlug } from '@crownprism/tool-registry';
import { CategoryIcon, ToolIcon } from '@crownprism/ui';
import { ToolRouter } from '@/components/ToolRouter';

export function generateStaticParams() {
  return getAllToolSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) return { title: 'Tool Not Found' };
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return {
    title: tool.title.en,
    description: tool.description.en,
    alternates: { canonical: `${baseUrl}/${tool.slug}` },
    openGraph: {
      title: `${tool.title.en} | CrownPrism`,
      description: tool.description.en,
      url: `${baseUrl}/${tool.slug}`,
      type: 'website'
    }
  };
}

export default async function ToolPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) notFound();

  const related = getRelatedTools(tool.id);
  const categoryMeta = TOOL_CATEGORIES.find((c) => c.id === tool.category);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: `CrownPrism ${tool.title.en}`,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    description: tool.description.en
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <nav aria-label="Breadcrumb" className="mx-auto flex max-w-[1360px] items-center gap-1.5 px-4 pt-4 text-xs text-[var(--cf-text-muted)] lg:px-6">
        <Link href="/" className="transition hover:text-[var(--cf-text)]">All Tools</Link>
        <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        {categoryMeta ? (
          <>
            <Link href="/#directory" className="inline-flex items-center gap-1 transition hover:text-[var(--cf-text)]">
              <CategoryIcon category={categoryMeta.id} size={12} />
              <span>{categoryMeta.label.en}</span>
            </Link>
            <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </>
        ) : null}
        <span className="truncate font-medium text-[var(--cf-text)]">{tool.shortTitle.en}</span>
      </nav>
      <ToolRouter tool={tool} />

      <section className="mx-auto max-w-[1360px] space-y-6 border-t border-[var(--cf-border)] px-4 py-8 lg:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="cf-surface rounded-[16px] p-5 space-y-2">
            <h2 className="text-sm font-semibold text-[var(--cf-text)]">How {tool.title.en} works</h2>
            <p className="text-xs leading-relaxed text-[var(--cf-text-secondary)]">
              {tool.instructions.en}
            </p>
            <p className="text-xs text-[var(--cf-text-muted)]">
              Known limitations: {tool.limitations.en}
            </p>
          </div>
          {related.length > 0 ? (
            <div className="cf-surface rounded-[16px] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--cf-text)]">Related Tools</h2>
              <div className="flex flex-wrap gap-2">
                {related.map((r) => (
                  <Link
                    key={r.id}
                    href={`/${r.slug}`}
                    className="cf-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs"
                  >
                    <ToolIcon toolId={r.id} category={r.category} variant="inline" size="sm" />
                    {r.title.en}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        {tool.faqs.length > 0 ? (
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--cf-text)]">Frequently Asked Questions</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {tool.faqs.map((faq, idx) => (
                <div key={idx} className="cf-surface rounded-[14px] p-4 text-xs">
                  <h3 className="font-semibold text-[var(--cf-text)]">{faq.question.en}</h3>
                  <p className="mt-1 text-[var(--cf-text-secondary)]">{faq.answer.en}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
}
