// In the structure of the live pages.
export type LinkedinPageParts = {
  readonly title?: string;
  readonly topCard?: string;
  readonly payBlock?: string;
  readonly description?: string;
  readonly criteria?: string;
  readonly similarJobs?: string;
};

const DEFAULT_TOP_CARD = `<span class="topcard__flavor topcard__flavor--bullet">United States</span>
  <span class="topcard__flavor--bullet num-applicants__caption">Over 200 applicants</span>`;
const SIMILAR_JOBS_SALARY = `<div class="main-job-card__salary-info">$90K/yr - $120K/yr</div>`;

export function payBlockOf(salary: string): string {
  return `<section class="compensation"><div class="compensation__salary-range"><div class="compensation__salary">${salary}</div></div></section>`;
}

export function criteriaItemOf(subheader: string, value: string): string {
  return `<li class="description__job-criteria-item"><h3 class="description__job-criteria-subheader">${subheader}</h3><span class="description__job-criteria-text">${value}</span></li>`;
}

export function linkedinPageWith(parts: LinkedinPageParts = {}): string {
  const title = parts.title ?? "Design Engineer";
  const description = parts.description ?? "<p>An invented job.</p>";
  return `<!doctype html><html><body>
    <section class="top-card-layout">
      <h1 class="top-card-layout__title">${title}</h1>
      ${parts.topCard ?? DEFAULT_TOP_CARD}
    </section>
    ${parts.payBlock ?? ""}
    <div class="description__text"><section class="show-more-less-html"><div class="show-more-less-html__markup">${description}</div></section></div>
    <ul class="description__job-criteria-list">${parts.criteria ?? ""}</ul>
    <ul class="similar-jobs">${parts.similarJobs ?? SIMILAR_JOBS_SALARY}</ul>
  </body></html>`;
}
