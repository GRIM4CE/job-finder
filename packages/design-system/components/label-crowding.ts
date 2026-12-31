// At Year the graph scrolls: each week keeps the share it has at 6 months.
export const SIX_MONTH_WEEK_COUNT = 26;
// A phone's graph is about 310px wide, and a label about 26px: a label needs
// this many weeks to itself at a share of 310px over the week count.
const PHONE_WEEKS_PER_LABEL_WIDTH = 12;

// True for each label a phone leaves out because the next label it shows
// starts too soon after it. The last label has none after it, so it stays.
export function labelsHiddenOnPhone(labels: readonly string[]): boolean[] {
  const minimumGap = Math.ceil(
    Math.min(labels.length, SIX_MONTH_WEEK_COUNT) / PHONE_WEEKS_PER_LABEL_WIDTH,
  );
  const isHidden = labels.map(() => false);
  let nextShown = Infinity;
  for (let index = labels.length - 1; index >= 0; index -= 1) {
    if (labels[index] === "") {
      continue;
    }
    isHidden[index] = nextShown - index < minimumGap;
    nextShown = isHidden[index] ? nextShown : index;
  }
  return isHidden;
}
