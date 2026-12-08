import pool from "../../../DB/db.js";

// The Customer Sales report (Sales > Reports > Customer Sales) - the old rptCustomerSales form and its five
// reports. The data comes from dbo.sp_rptcustomersales (sreerenjini-sql/rptcustomersales/sp_rptcustomersales.sql).

const text = (value: unknown): string => String(value ?? "");

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// the numbers are kept to 4 decimals so the additions do not drag float noise along
const round4 = (v: number) => Math.round(v * 10000) / 10000;

/* =========================================================
   THE LOOKUPS
========================================================= */

export type Branch = { brId: string; brName: string };

// the branches the logged-in user has a right to
export const getBranches = async (PstrCoID: string, PstrUserID: string): Promise<Branch[]> => {
  const { rows } = await pool.query(
    `
    SELECT fbrid, fbrname
      FROM dbo.tblbranch
     WHERE fcoid = $1
       AND dbo.userbranches($1, $2, fbrid)
     ORDER BY fpositionno, fbrid
    `,
    [PstrCoID, PstrUserID]
  );

  return rows.map((r) => ({ brId: text(r.fbrid).trim(), brName: text(r.fbrname).trim() }));
};

// the user's default branch (Set Default Branch); "" when none is set
export const getDefaultBranch = async (PstrCoID: string, PstrUserID: string): Promise<string> => {
  const { rows } = await pool.query(`SELECT dbo.getuserdefbranch($1, $2) AS "defaultBranch"`, [
    PstrCoID,
    PstrUserID,
  ]);

  return text(rows[0]?.defaultBranch).trim();
};

export type Customer = { customerId: string; customerName: string };

// the credit customers of the company (the Customer ID / Customer Name boxes), by Customer ID:
// dbo.filllookupcustomerid (the accounts of tblaccountcs that are customers) - the old fIsAR accounts
export const getCustomers = async (PstrCoID: string): Promise<Customer[]> => {
  const { rows } = await pool.query(`SELECT * FROM dbo.filllookupcustomerid($1)`, [PstrCoID]);

  return rows.map((r) => ({
    customerId: text(r.fcsaccountid).trim(),
    customerName: text(r.fcsaccountname).trim(),
  }));
};

export type Item = { itemId: string; itemName: string; brId: string };

// the items of every branch, one row per branch and item (the old FillItemCombos: tblItemTL of the branch), by
// Item ID: dbo.filllookupitemid. The screen shows the items of the branch that is chosen.
export const getItems = async (PstrCoID: string): Promise<Item[]> => {
  const { rows } = await pool.query(`SELECT * FROM dbo.filllookupitemid($1)`, [PstrCoID]);

  return rows.map((r) => ({
    itemId: text(r.fitemid).trim(),
    itemName: text(r.fitemname).trim(),
    brId: text(r.fbrid).trim(),
  }));
};

/* =========================================================
   THE REPORT - dbo.sp_rptcustomersales (PROCEDURE with an INOUT refcursor)
========================================================= */

// 'D' Detailed, 'S1' Summary1, 'S2' Summary2 (the old @rdgDetOrSum)
export type DetOrSum = "D" | "S1" | "S2";

// what the screen asks for, as the procedure takes it (the codes of the old form)
export type CustomerSalesParams = {
  PstrCoID: string;
  rdgDetOrSum: DetOrSum;
  rdgBranch: 0 | 1; // 0 One Branch, 1 All Branch
  lkpBranch: string;
  lkpPostStatus: 0 | 1 | 2; // 0 Not Posted, 1 Posted, 2 All
  rdgCustomer: 0 | 1; // 0 One Customer, 1 All Customer
  lkpCustomerID: string; // One Customer, Cash not ticked
  chkCash: boolean; // only the cash bills (of the one customer / of all customers)
  rdgItem: 0 | 1 | 2; // 0 One Item, 1 Range Item, 2 All Item
  lkpItemID: string;
  lkpFromItem: string;
  lkpToItem: string;
  dtpFromDate: string; // yyyy-mm-dd
  dtpToDate: string; // yyyy-mm-dd
  rdgCash: 0 | 1; // Summary1: 0 Cash, 1 Credit
};

// one line of a report: each layout prints the columns it has
export type CustomerSalesLine = {
  txtDate: string; // dd-MMM-yyyy
  txtDocNo: string; // the Document No.: fdoctypeno ('SI JD-2600001'), else the type + the number
  lkpItemID: string;
  txtItemName: string;
  txtUnit: string;
  txtQty: number;
  txtUnitPrice: number;
  txtDiscAmt: number;
  txtAmount: number; // Detailed: the Total Price of the line; the summaries: the amount of the document / customer
  txtPhone: string;
  lkpCustomerID: string;
  txtCustomerName: string;
};

// a block of the report: a customer (Detailed, Summary2), an account (Summary1 Cash), or the whole list (Summary1 Credit)
export type CustomerSalesGroup = {
  blnCash: boolean; // a cash customer: the block heading is "Customer :  <name>"
  lkpCustomerID: string;
  txtCustomerName: string;
  txtPhone: string; // Summary2 Order By Amount prints it on the block heading
  lines: CustomerSalesLine[];
  totals: { txtQty: number; txtAmount: number };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// a date column comes as a JS Date (the day at midnight, server time): dd-MMM-yy (08-Dec-26), as the other reports' lines
const dmy = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "";

  const d = value instanceof Date ? value : new Date(String(value));

  if (Number.isNaN(d.getTime())) return "";

  return `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
};

// CALL and FETCH must run in ONE transaction
let cursorSeq = 0;

const callReport = async (p: CustomerSalesParams): Promise<DbRow[]> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = `cur_rptcustomersales_${process.pid}_${++cursorSeq}`;

    await client.query(
      `CALL dbo.sp_rptcustomersales($1::varchar, $2::varchar, $3::boolean, $4::varchar, $5::smallint, $6::boolean,
                                    $7::varchar, $8::boolean, $9::varchar, $10::smallint, $11::varchar, $12::varchar,
                                    $13::varchar, $14::date, $15::date, $16::smallint, $17::refcursor)`,
      [
        p.rdgDetOrSum, // p_rdgdetorsum
        p.PstrCoID, // p_pstrcoid
        p.rdgBranch === 1, // p_rdgbranch: true All Branch
        p.rdgBranch === 0 ? p.lkpBranch : null, // p_strbrid
        p.lkpPostStatus, // p_cbopoststatus
        p.rdgCustomer === 1, // p_rdgcustomer: true All Customer
        p.rdgCustomer === 0 ? p.lkpCustomerID : null, // p_strcustomerid (with Cash too)
        p.chkCash, // p_blncash: only the cash bills
        null, // p_strcustomername: not used any more
        p.rdgItem, // p_rdgitem
        p.rdgItem === 0 ? p.lkpItemID : null, // p_stritemid
        p.rdgItem === 1 ? p.lkpFromItem : null, // p_strfromitemid
        p.rdgItem === 1 ? p.lkpToItem : null, // p_strtoitemid
        p.dtpFromDate, // p_dtpfromdate
        p.dtpToDate, // p_dtptodate
        p.rdgCash, // p_rdgcash
        cursor,
      ]
    );

    const { rows } = await client.query(`FETCH ALL FROM "${cursor}"`);

    await client.query("COMMIT");

    return rows;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }

    throw error;
  } finally {
    client.release();
  }
};

const lineOf = (r: DbRow, amount: unknown): CustomerSalesLine => ({
  txtDate: dmy(r.fdate),
  txtDocNo: text(r.fdoctypeno).trim(),
  lkpItemID: text(r.fitemid).trim(),
  txtItemName: text(r.fitemname).trim(),
  txtUnit: text(r.funit).trim(),
  txtQty: num(r.fqty),
  txtUnitPrice: num(r.funitprice),
  txtDiscAmt: num(r.fdiscamt),
  txtAmount: num(amount),
  txtPhone: text(r.fphone).trim(),
  lkpCustomerID: text(r.faccountid).trim(),
  txtCustomerName: text(r.fcashcustomername).trim(),
});

// the rows come ordered by the block they belong to; a new key starts a new block
const cut = (
  rows: DbRow[],
  keyOf: (r: DbRow) => string,
  groupOf: (r: DbRow) => Omit<CustomerSalesGroup, "lines" | "totals">,
  amountOf: (r: DbRow) => unknown
): CustomerSalesGroup[] => {
  const groups: (CustomerSalesGroup & { key: string })[] = [];

  for (const r of rows) {
    const key = keyOf(r);
    let group = groups[groups.length - 1];

    if (!group || group.key !== key) {
      group = { key, ...groupOf(r), lines: [], totals: { txtQty: 0, txtAmount: 0 } };
      groups.push(group);
    }

    group.lines.push(lineOf(r, amountOf(r)));
  }

  return groups.map(({ key: _key, ...group }) => ({
    ...group,
    totals: {
      txtQty: round4(group.lines.reduce((s, l) => s + l.txtQty, 0)),
      txtAmount: round4(group.lines.reduce((s, l) => s + l.txtAmount, 0)),
    },
  }));
};

// a customer of the Detailed and the Summary2 reports: a cash customer is its name, a credit customer its account
// (the old group fields fOrderBy, fAccountID, fCashCustomerName)
const isCash = (r: DbRow) => text(r.finvoicetype).trim() === "C";
const customerKey = (r: DbRow) =>
  isCash(r) ? `C|${text(r.fcashcustomername).trim()}` : `R|${text(r.faccountid).trim()}`;
const customerOf = (r: DbRow) => ({
  blnCash: isCash(r),
  lkpCustomerID: isCash(r) ? "" : text(r.faccountid).trim(),
  txtCustomerName: text(r.fcashcustomername).trim(),
  txtPhone: text(r.fphone).trim(),
});

// Detailed (the old rptCustomerSalesDetRpt): a block per customer, every line, the Total of Qty and Total Price
export const getDetailed = async (p: CustomerSalesParams): Promise<CustomerSalesGroup[]> =>
  cut(await callReport({ ...p, rdgDetOrSum: "D" }), customerKey, customerOf, (r) => r.ftotalprice);

// Summary1 Cash (the old rptCustomerSalesCashSumRpt): a block per account, a line per cash customer (Phone / Name /
// Amount), the Total of the account; Summary1 Credit (rptCustomerSalesCreditSumRpt): a line per customer
// (ID / Name / Amount) in one block. Both end with the Report Total.
export const getSummary1 = async (p: CustomerSalesParams): Promise<CustomerSalesGroup[]> => {
  const rows = await callReport({ ...p, rdgDetOrSum: "S1" });

  if (p.rdgCash === 1) {
    return cut(rows, () => "", () => ({ blnCash: false, lkpCustomerID: "", txtCustomerName: "", txtPhone: "" }), (r) => r.fnetdocamt);
  }

  return cut(
    rows,
    (r) => text(r.faccountid).trim(),
    (r) => ({
      blnCash: false,
      lkpCustomerID: text(r.faccountid).trim(),
      txtCustomerName: text(r.faccountname).trim(),
      txtPhone: "",
    }),
    (r) => r.fnetdocamt
  );
};

// Summary2 (the old rptCustomerSalesRpt): a block per customer, a line per document, the Total of the customer.
// Order By Amount (rptCustomerSalesOrderByAmtRpt): the customers with the biggest total first.
export const getSummary2 = async (
  p: CustomerSalesParams,
  orderByAmount: boolean
): Promise<CustomerSalesGroup[]> => {
  const groups = cut(await callReport({ ...p, rdgDetOrSum: "S2" }), customerKey, customerOf, (r) => r.fnetdocamt);

  // a stable sort: customers with the same total keep their order (cash first, then by account)
  return orderByAmount ? [...groups].sort((a, b) => b.totals.txtAmount - a.totals.txtAmount) : groups;
};
