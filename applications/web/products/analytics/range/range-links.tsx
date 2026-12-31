import { Link } from "@job-finder/design-system/link";
import { ScrollingRow } from "@job-finder/design-system/scrolling-row-links";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import {
  ANALYTICS_RANGES,
  type AnalyticsRange,
  rangeAddress,
} from "./analytics-range";
import styles from "./range-links.module.scss";

const RANGE_NAMES: Readonly<Record<AnalyticsRange, string>> = {
  "two-weeks": "2 weeks",
  month: "Month",
  "three-months": "3 months",
  "six-months": "6 months",
  year: "Year",
};

type RangeLinksProps = {
  readonly range: AnalyticsRange;
  // The dates the range covers, such as "Jun 15 to Dec 9".
  readonly datesText: string;
};

// The links keep the page where it is, as the tabs of a job do.
export function RangeLinks({ range, datesText }: RangeLinksProps) {
  return (
    <div className={styles.rangeLinks}>
      <ScrollingRow label="Range" className={styles.links}>
        {ANALYTICS_RANGES.map((name) => (
          <Link
            key={name}
            as={RouteLink}
            variant="chip"
            href={rangeAddress(name)}
            isCurrent={name === range}
            shouldScroll={false}
          >
            {RANGE_NAMES[name]}
          </Link>
        ))}
      </ScrollingRow>
      <Text as="p" variant="small-muted" className={styles.dates}>
        {datesText}
      </Text>
    </div>
  );
}
