import type { MetadataRoute } from 'next';
import { getAllToolSlugs } from '@crownprism/tool-registry';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const now = new Date();
  return [
    { url: baseUrl, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    ...getAllToolSlugs().map((slug) => ({
      url: `${baseUrl}/${slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.85
    }))
  ];
}
