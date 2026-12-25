import { strFromU8, unzipSync } from "fflate";

/** The one sheet of an exported workbook, as its XML. */
export async function sheetOf(workbook: Blob) {
  const files = unzipSync(new Uint8Array(await workbook.arrayBuffer()));
  const sheet = files["xl/worksheets/sheet1.xml"];
  if (!sheet) throw new Error("No sheet in the workbook");
  return strFromU8(sheet);
}
