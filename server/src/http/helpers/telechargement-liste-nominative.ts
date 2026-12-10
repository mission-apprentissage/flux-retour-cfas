import { Response } from "express";
import { ObjectId } from "mongodb";

import { createTelechargementListeNomLog } from "@/common/actions/telechargementListeNomLogs.actions";
import { addSheetToXlscFile, XlsxColumn } from "@/common/utils/xlsxUtils";

export async function exporterListeNominativeXlsx(
  res: Response,
  {
    modele,
    fileName,
    worksheetsInfo,
    columns,
    userId,
    organisationId,
  }: {
    modele: string;
    fileName: string;
    worksheetsInfo: Array<{
      worksheetName: string;
      logsTag: Parameters<typeof createTelechargementListeNomLog>[0];
      data: Array<Record<string, { toString(): string }>>;
    }>;
    columns: XlsxColumn[];
    userId: ObjectId;
    organisationId: ObjectId;
  }
) {
  const templateFile = await addSheetToXlscFile(modele, worksheetsInfo, columns);
  res.attachment(fileName);
  res.contentType("xlsx");

  const date = new Date();
  await Promise.all(
    worksheetsInfo.map(async ({ logsTag, data }) => {
      return createTelechargementListeNomLog(
        logsTag,
        data.map(({ _id }) => _id.toString()),
        date,
        userId,
        undefined,
        organisationId
      );
    })
  );

  return templateFile?.xlsx.writeBuffer();
}
