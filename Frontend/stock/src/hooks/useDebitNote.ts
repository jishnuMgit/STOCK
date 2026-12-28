/* Place in src/hooks/. Replace each TODO with your API call. */

export type Lookup = { id: string; name: string };

export type DebitNoteHeader = {
  brId: string;
  docNo: string;
  date: string; // DD-MM-YYYY
  debitAccountId: string;
  creditAccountId: string;
  type: string;
  ccId: string;
  invoiceType: string;
  invoiceNo: string;
  invoiceDate: string; // DD-MM-YYYY
  note: string;
};

export type DebitNoteRow = {
  documentNo: string;
  description: string;
  taxableAmt: string;
  vatPercent: string;
};

const notConnected = async (): Promise<never> => {
  throw new Error("Debit Note API is not connected yet");
};

/* module-level object, so the functions stay stable between renders */
const api = {
  loading: false,
  fetchBranches: async (): Promise<Lookup[]> => [], // TODO
  fetchDefaultBranch: async (): Promise<string> => "", // TODO
  fetchNextDocNo: async (_year: string, _brId: string): Promise<string> => "", // TODO
  fetchAccounts: async (_coId: string): Promise<Lookup[]> => [], // TODO
  fetchCostCenters: async (_coId: string): Promise<Lookup[]> => [], // TODO
  fetchDebitNote: async (
    _year: string,
    _brId: string,
    _docNo: string,
  ): Promise<{ header: DebitNoteHeader; rows: DebitNoteRow[] } | null> => null, // TODO
  saveDebitNote: async (_payload: {
    mode: "S" | "M";
    year: string;
    header: DebitNoteHeader;
    rows: DebitNoteRow[];
  }): Promise<void> => notConnected(), // TODO
  deleteDebitNote: async (_year: string, _brId: string, _docNo: string): Promise<void> =>
    notConnected(), // TODO
  postDebitNote: async (_year: string, _brId: string, _docNo: string): Promise<void> =>
    notConnected(), // TODO
};

export const useDebitNote = () => api;