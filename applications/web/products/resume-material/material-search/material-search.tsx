"use client";

import { Text } from "@job-finder/design-system/text";
import { TextField } from "@job-finder/design-system/text-field";
import { type ReactNode, useState } from "react";
import { PartColumns } from "../../../layout/part-links/part-links";
import { MaterialCards } from "../material-list/material-cards";
import type {
  MaterialContent,
  MaterialPartId,
} from "../material-list/material-parts";
import styles from "./material-search.module.scss";
import { matchCountText, searchMaterial } from "./search-material";

const LABEL = "Search";

export function MaterialSearch({
  partId,
  content,
  children,
}: {
  readonly partId: MaterialPartId;
  readonly content: MaterialContent;
  // The side list.
  readonly children: ReactNode;
}) {
  const [searchText, setSearchText] = useState("");
  return (
    <>
      {/* Without autoComplete off, a browser may put the text back. */}
      <TextField
        label={LABEL}
        isLabelHidden
        placeholder={LABEL}
        type="text"
        autoComplete="off"
        value={searchText}
        onChange={(event) => {
          setSearchText(event.target.value);
        }}
      />
      <Text as="p" variant="small-muted" role="status" className={styles.count}>
        {matchCountText(partId, content, searchText)}
      </Text>
      <PartColumns>
        {children}
        <MaterialCards
          content={searchMaterial(content, searchText)}
          searchText={searchText}
        />
      </PartColumns>
    </>
  );
}
