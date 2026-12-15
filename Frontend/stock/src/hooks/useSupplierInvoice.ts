/*
  useSupplierInvoice  (UI-ONLY STUB)

  Put this file at:  src/hooks/useSupplierInvoice.ts
  (the page imports "../../hooks/useSupplierInvoice")

  It returns sample data and does not call any API.
  Later, replace the bodies of the functions below with real API calls;
  the types and function names can stay the same.

  The functions are defined outside the hook, so their identity is stable
  (the page uses them in useEffect dependency lists).
*/

/* ---------- types ---------- */

export type SupplierInvoiceHeader = {
  brId: string;
  docNo: string;
  date: string; // "DD-MM-YYYY"
  supplierId: string;
  miscSupplierId: string;
  supInvNo: string;
  supInvDate: string; // "DD-MM-YYYY" or ""
  glDescription: string;
  note: string;
};

export type SupplierInvoiceRow = {
  accountId: string;
  accountName: string;
  ccId: string;
  vatSlab: string;
  vatPercent: string;
  amountExclVat: string;
  vatAmt: string;
  amountInclVat: string;
};

export type BranchLookup = { id: string; name: string };
export type PartyLookup = { id: string; name: string };
export type AccountLookup = { id: string; name: string };
export type CostCenterLookup = { id: string; name: string };
export type VatSlabLookup = {
  id: string;
  description: string;
  vatPer: string;
};

export type LoadedInvoice = {
  header: SupplierInvoiceHeader;
  rows: SupplierInvoiceRow[];
  savedBy?: string;
  modifiedBy?: string;
};

export type SaveInvoiceArgs = {
  mode: "S" | "M";
  year: string;
  header: SupplierInvoiceHeader;
  rows: SupplierInvoiceRow[];
};

export type SaveInvoiceResult = { docNo: string; docNoChanged: boolean };

/* ---------- empty values ---------- */

const today = (): string => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
};

export const emptyHeader = (): SupplierInvoiceHeader => ({
  brId: "",
  docNo: "",
  date: today(),
  supplierId: "",
  miscSupplierId: "",
  supInvNo: "",
  supInvDate: "",
  glDescription: "",
  note: "",
});

export const emptyRow = (): SupplierInvoiceRow => ({
  accountId: "",
  accountName: "",
  ccId: "",
  vatSlab: "",
  vatPercent: "",
  amountExclVat: "",
  vatAmt: "",
  amountInclVat: "",
});

/* ---------- sample data (remove when the API is ready) ---------- */

const BRANCHES: BranchLookup[] = [
  { id: "JD", name: "JEDDAH" },
  { id: "RY", name: "RIYADH" },
  { id: "DM", name: "DAMMAM" },
];

const SUPPLIERS: PartyLookup[] = [
  { id: "S0001", name: "Al Noor Trading Co." },
  { id: "S0002", name: "Gulf Stationery Supplies" },
  { id: "S0003", name: "Red Sea Logistics" },
];

const MISC_SUPPLIERS: PartyLookup[] = [
  { id: "M0001", name: "Cash Supplier - Fuel" },
  { id: "M0002", name: "Cash Supplier - Maintenance" },
];

const ACCOUNTS: AccountLookup[] = [
  { id: "5001", name: "Purchases" },
  { id: "5101", name: "Freight Charges" },
  { id: "6001", name: "Office Expenses" },
  { id: "6101", name: "Repairs & Maintenance" },
];

const COST_CENTERS: CostCenterLookup[] = [
  { id: "CC1", name: "Head Office" },
  { id: "CC2", name: "Warehouse" },
];

const VAT_SLABS: VatSlabLookup[] = [
  { id: "S", description: "Standard Rate", vatPer: "15" },
  { id: "Z", description: "Zero Rated", vatPer: "0" },
  { id: "E", description: "Exempt", vatPer: "0" },
];

const wait = <T,>(value: T): Promise<T> => Promise.resolve(value);

/* ---------- stub API ---------- */

const fetchBranches = (): Promise<BranchLookup[]> => wait(BRANCHES);

const fetchDefaultBranch = (): Promise<string> => wait("JD");

const fetchNextDocNo = (year: string, brId: string): Promise<string> =>
  wait(`${brId}${year.slice(-2)}00001`);

const fetchSuppliers = (_coId: string): Promise<PartyLookup[]> =>
  wait(SUPPLIERS);

const fetchMiscSuppliers = (_coId: string): Promise<PartyLookup[]> =>
  wait(MISC_SUPPLIERS);

const fetchAccounts = (_coId: string): Promise<AccountLookup[]> =>
  wait(ACCOUNTS);

const fetchCostCenters = (_coId: string): Promise<CostCenterLookup[]> =>
  wait(COST_CENTERS);

const fetchVatSlabs = (): Promise<VatSlabLookup[]> => wait(VAT_SLABS);

/* no saved invoices in UI-only mode: every Entry No. is a new entry */
const fetchInvoice = (
  _year: string,
  _brId: string,
  _docNo: string,
): Promise<LoadedInvoice | null> => wait(null);

const saveInvoice = (args: SaveInvoiceArgs): Promise<SaveInvoiceResult> =>
  wait({ docNo: args.header.docNo, docNoChanged: false });

const deleteInvoice = (
  _year: string,
  _brId: string,
  _docNo: string,
): Promise<void> => wait(undefined);

/* ---------- hook ---------- */

const api = {
  fetchBranches,
  fetchDefaultBranch,
  fetchNextDocNo,
  fetchSuppliers,
  fetchMiscSuppliers,
  fetchAccounts,
  fetchCostCenters,
  fetchVatSlabs,
  fetchInvoice,
  saveInvoice,
  deleteInvoice,
  loading: false,
};

export const useSupplierInvoice = () => api;