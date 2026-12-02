import type { APIRoute } from 'astro';
import { DEFAULT_LOCALE, HTML_LANG, LOCALES, localizedPath, type Locale } from '../i18n/config';
import { getEssayRegistry } from '../lib/essays';
import { getManifesto, getManifestoLocales } from '../lib/manifesto';

interface SitemapAlternate {
  hreflang: string;
  href: string;
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  alternates: SitemapAlternate[];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toUrl(site: URL, path: string): string {
  return new URL(path, site).href;
}

function buildAlternates(
  site: URL,
  locales: readonly Locale[],
  pathOf: (locale: Locale) => string,
): SitemapAlternate[] {
  const xDefaultLocale = locales.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : locales[0];
  const links: SitemapAlternate[] = locales.map((locale) => ({
    hreflang: HTML_LANG[locale],
    href: toUrl(site, pathOf(locale)),
  }));

  if (xDefaultLocale) {
    links.push({
      hreflang: 'x-default',
      href: toUrl(site, pathOf(xDefaultLocale)),
    });
  }

  return links;
}

export const GET: APIRoute = async ({ site }) => {
  const origin = site ?? new URL('https://zhangtony239.github.io');
  const entries: SitemapEntry[] = [];

  // 1. 各语言首页与随笔归档页（三语均存在）
  for (const path of ['/', '/essays'] as const) {
    const alternates = buildAlternates(origin, LOCALES, (locale) => localizedPath(locale, path));
    for (const locale of LOCALES) {
      entries.push({
        loc: toUrl(origin, localizedPath(locale, path)),
        alternates,
      });
    }
  }

  // 2. 宣言页（按实际存在的译文语言生成）
  const manifestoLocales = getManifestoLocales();
  const manifestoAlternates = buildAlternates(origin, manifestoLocales, (locale) =>
    localizedPath(locale, '/what-is-p-acc'),
  );
  for (const locale of manifestoLocales) {
    const manifesto = getManifesto(locale);
    entries.push({
      loc: toUrl(origin, localizedPath(locale, '/what-is-p-acc')),
      lastmod: manifesto?.date.toISOString(),
      alternates: manifestoAlternates,
    });
  }

  // 3. 已发布的随笔详情页（按文章实际存在的译文语言生成）
  const essayRegistry = await getEssayRegistry();
  for (const [slug, versions] of essayRegistry) {
    const publishedLocales = LOCALES.filter((locale) => {
      const essay = versions[locale];
      return essay !== undefined && essay.data.draft !== true;
    });
    if (publishedLocales.length === 0) continue;

    const alternates = buildAlternates(origin, publishedLocales, (locale) =>
      localizedPath(locale, `/essays/${slug}`),
    );
    for (const locale of publishedLocales) {
      const essay = versions[locale]!;
      entries.push({
        loc: toUrl(origin, localizedPath(locale, `/essays/${slug}`)),
        lastmod: essay.data.date.toISOString(),
        alternates,
      });
    }
  }

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries.map((entry) => {
      const lines = [
        '  <url>',
        `    <loc>${escapeXml(entry.loc)}</loc>`,
        ...(entry.lastmod ? [`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`] : []),
        ...entry.alternates.map(
          (alt) =>
            `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(alt.href)}" />`,
        ),
        '  </url>',
      ];
      return lines.join('\n');
    }),
    '</urlset>',
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
