// The single source of truth for tblfintrans / tblarap / tblstocktrans.fdoctypeno:
// the document type and the document number joined with "/", no spaces.
//   getDocTypeNo("BR", "JD-26000003")  ->  "BR/JD-26000003"
// Every page that saves a document builds the value here and sends it to the backend,
// which passes it unchanged to the stored procedure. Do not build it anywhere else.
export const getDocTypeNo = (docType: unknown, docNo: unknown): string => {
  const type = String(docType ?? "").trim();
  const no = String(docNo ?? "").trim();
  return type && no ? `${type}/${no}` : "";
};
