import { readFileSync } from "node:fs";

import { parse } from "csv-parse/sync";

export const readJsonFromCsvFile = (fileInputName: string, delimiter = ";"): Record<string, string>[] =>
  parse(readFileSync(fileInputName, "utf8"), {
    delimiter,
    bom: true,
    quote: false,
    columns: (entetes: string[]) => entetes.map((entete) => entete.replace(/\s/g, "")),
    relax_column_count: true,
    skip_empty_lines: true,
    skip_records_with_empty_values: true,
  });
