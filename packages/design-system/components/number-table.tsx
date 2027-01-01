import { joinClassNames } from "./class-names.ts";
import styles from "./number-table.module.scss";
import { Text } from "./text.tsx";

type NumberTableProps = {
  // The table's name, drawn above it.
  readonly name: string;
  // The column headings. The first is over the rows' names.
  readonly columns: readonly string[];
  readonly rows: readonly {
    readonly name: string;
    // One for each column after the first.
    readonly values: readonly string[];
  }[];
  // For the screen's layout only.
  readonly className?: string;
};

function BodyRow({
  row,
  columns,
}: {
  readonly row: NumberTableProps["rows"][number];
  readonly columns: NumberTableProps["columns"];
}) {
  return (
    <tr>
      <th scope="row" className={styles.rowName}>
        <Text as="span" variant="small-body">
          {row.name}
        </Text>
      </th>
      {row.values.map((value, index) => (
        <td key={columns[index + 1]} className={styles.value}>
          <Text as="span" variant="small-body">
            {value}
          </Text>
        </td>
      ))}
    </tr>
  );
}

// Rows of numbers to be read exactly: each row's name at the left, and the
// numbers at the right of their columns.
export function NumberTable({
  name,
  columns,
  rows,
  className,
}: NumberTableProps) {
  return (
    <table className={joinClassNames(styles.table, className)}>
      <caption className={styles.name}>
        <Text as="span" variant="strong-small-body">
          {name}
        </Text>
      </caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col" className={styles.heading}>
              <Text as="span" variant="strong-hint">
                {column}
              </Text>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <BodyRow key={row.name} row={row} columns={columns} />
        ))}
      </tbody>
    </table>
  );
}
