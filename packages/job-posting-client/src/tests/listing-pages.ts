const BREADCRUMBS = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [],
};

// In the shape of Built In's pages: the JobPosting inside @graph, then a second
// script that holds a BreadcrumbList.
export function pageWith(
  jobPosting: Readonly<Record<string, unknown>>,
): string {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [{ "@type": "JobPosting", ...jobPosting }],
  };
  return `<!DOCTYPE html><html><head>
    <script type="application/ld&#x2B;json">${JSON.stringify(graph)}</script>
    <script type="application/ld&#x2B;json">${JSON.stringify(BREADCRUMBS)}</script>
  </head><body><h1>A job</h1></body></html>`;
}

export function topLevelPageWith(
  jobPosting: Readonly<Record<string, unknown>>,
): string {
  return `<html><head><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "JobPosting",
    ...jobPosting,
  })}</script></head><body></body></html>`;
}

export function salaryOf(
  currency: string,
  value: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  return {
    "@type": "MonetaryAmount",
    currency,
    value: { "@type": "QuantitativeValue", ...value },
  };
}
