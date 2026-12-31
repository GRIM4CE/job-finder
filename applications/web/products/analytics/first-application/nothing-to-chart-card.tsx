import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import styles from "./nothing-to-chart-card.module.scss";

export function NothingToChartCard() {
  return (
    <Card aria-labelledby="nothing-to-chart-heading">
      <Text
        as="h2"
        variant="item-title"
        id="nothing-to-chart-heading"
        className={styles.heading}
      >
        Nothing to chart yet
      </Text>
      <Text as="p" variant="muted" className={styles.text}>
        The graph and the rates start with your first application. Move a job to
        Applied and it counts here.
      </Text>
    </Card>
  );
}
