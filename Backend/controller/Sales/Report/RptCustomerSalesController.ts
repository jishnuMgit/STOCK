import { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { getCompanyName } from "../../../utils/companyName.js";
import {
  getBranches,
  getCustomers,
  getDefaultBranch,
  getDetailed,
  getItems,
  getSummary1,
  getSummary2,
  type CustomerSalesGroup,
  type CustomerSalesParams,
} from "../../../services/Sales/Report/RptCustomerSalesService.js";
import {
  buildCustomerSalesWorkbook,
  type CustomerSalesReport,
} from "../../../services/Sales/Report/RptCustomerSalesExcel.js";

// The Customer Sales report (Sales > Reports > Customer Sales). The logged-in company and user come from the
// SESSION (authenticate), never from the request.
//
// The body keys are the element ids of the page (the old rptCustomerSales form):
//   rdgBranch         0 One Branch, 1 All Branch
//   lkpBranch         the branch (One Branch)
//   chkOrderByAmount  Summary2: the customers with the biggest total first
//   rdgCustomer       0 One Customer, 1 All Customer
//   lkpCustomerID     the customer (One Customer), with Cash too
//   chkCash           only the cash bills (of the one customer / of all customers)
//   rdgItem           0 One Item, 1 Range Item, 2 All Item
//   lkpItemID         the item (One Item)
//   lkpFromItem       Range Item: from
//   lkpToItem         Range Item: to
//   dtpFromDate       yyyy-mm-dd
//   dtpToDate         yyyy-mm-dd
//   lkpPostStatus     0 Not Posted, 1 Posted, 2 All
//   rdgDetOrSum       0 Detailed, 1 Summary1, 2 Summary2
//   rdgCash           Summary1: 0 Cash, 1 Credit

class ApiError extends Error {
  status: number;
  field?: string;

  constructor(status: number, message: string, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// dd-MMM-yyyy of a yyyy-mm-dd text
const ddmmmyyyy = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}-${MONTHS[Number(month) - 1]}-${year}`;
};

// yyyy-mm-dd that is a real date
const isRealDate = (value: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;

  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

  return (
    d.getFullYear() === Number(m[1]) &&
    d.getMonth() === Number(m[2]) - 1 &&
    d.getDate() === Number(m[3])
  );
};

// the old objCommon.ReportInfo: "<user>  dd/mm/yyyy hh:mm"
const reportInfo = (PstrUserID: string) => {
  const d = new Date();

  return `${PstrUserID}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const sendError = (res: Response, error: unknown, what: string) => {
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
      field: error.field,
    });
  }

  console.error(`rptCustomerSales ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptCustomerSales/lookups  -> what the screen needs to open
   branches            the branches the logged-in user has a right to
   lkpDefaultBranch    the user's default branch ("" when none is set)
   customers           the credit customers (Customer ID and Customer Name boxes)
   items               the items of every branch, one row per branch and item: the screen shows the
                       items of the branch that is chosen
========================================================= */

export const getLookups = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;

    const [branches, defaultBranch, customers, items] = await Promise.all([
      getBranches(PstrCoID, PstrUserID),
      getDefaultBranch(PstrCoID, PstrUserID),
      getCustomers(PstrCoID),
      getItems(PstrCoID),
    ]);

    return res.status(200).json({
      success: true,
      branches: branches.map((b) => ({ lkpBranch: b.brId, txtBranchName: b.brName })),
      lkpDefaultBranch: defaultBranch,
      customers: customers.map((c) => ({ lkpCustomerID: c.customerId, txtCustomerName: c.customerName })),
      items: items.map((i) => ({ lkpBranch: i.brId, lkpItemID: i.itemId, txtItemName: i.itemName })),
    });
  } catch (error: unknown) {
    console.error("rptCustomerSales getLookups error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load the lookups",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   THE REPORT: the old ValidateMe, then the data. Print and Excel share it.
========================================================= */

type Prepared = { report: CustomerSalesReport; fileBase: string };

const prepareReport = async (req: AuthenticatedRequest): Promise<Prepared> => {
  if (!req.user) throw new ApiError(401, "Authentication required");

  const { CoID: PstrCoID, userId: PstrUserID } = req.user;
  const body = req.body ?? {};

  const rdgBranch = Number(body.rdgBranch);
  const rdgCustomer = Number(body.rdgCustomer);
  const rdgItem = Number(body.rdgItem);
  const rdgDetOrSum = Number(body.rdgDetOrSum);
  const rdgCash = Number(body.rdgCash ?? 0);
  const lkpPostStatus = Number(body.lkpPostStatus ?? 2);
  const chkCash = body.chkCash === true;
  const chkOrderByAmount = body.chkOrderByAmount === true;

  if (![0, 1].includes(rdgBranch)) throw new ApiError(400, "Please select 'Branch'", "rdgBranch");
  if (![0, 1].includes(rdgCustomer)) throw new ApiError(400, "Please select 'Customer'", "rdgCustomer");
  if (![0, 1, 2].includes(rdgItem)) throw new ApiError(400, "Please select 'Item'", "rdgItem");
  if (![0, 1, 2].includes(rdgDetOrSum)) {
    throw new ApiError(400, "Please select 'Detailed', 'Summary1' or 'Summary2'", "rdgDetOrSum");
  }
  if (![0, 1].includes(rdgCash)) throw new ApiError(400, "Please select 'Cash' or 'Credit'", "rdgCash");
  if (![0, 1, 2].includes(lkpPostStatus)) {
    throw new ApiError(400, "Please select 'Post Status'", "lkpPostStatus");
  }

  const lkpBranch = String(body.lkpBranch ?? "").trim();
  const lkpCustomerID = String(body.lkpCustomerID ?? "").trim();
  const lkpItemID = String(body.lkpItemID ?? "").trim();
  const lkpFromItem = String(body.lkpFromItem ?? "").trim();
  const lkpToItem = String(body.lkpToItem ?? "").trim();
  const dtpFromDate = String(body.dtpFromDate ?? "").trim();
  const dtpToDate = String(body.dtpToDate ?? "").trim();

  // ---- the old ValidateMe, in its order ----
  if (rdgBranch === 0 && lkpBranch === "") {
    throw new ApiError(400, "Please select 'Branch'", "lkpBranch");
  }

  if (rdgCustomer === 0 && lkpCustomerID === "") {
    throw new ApiError(400, "Please select 'Customer ID'", "lkpCustomerID");
  }

  if (rdgItem === 0 && lkpItemID === "") {
    throw new ApiError(400, "Please select 'Item ID'", "lkpItemID");
  }
  if (rdgItem === 1) {
    if (lkpFromItem === "") throw new ApiError(400, "Please select 'Item ID From'", "lkpFromItem");
    if (lkpToItem === "") throw new ApiError(400, "Please select 'Item ID To'", "lkpToItem");
  }

  if (dtpFromDate === "") throw new ApiError(400, "Please enter 'From Date'", "dtpFromDate");
  if (!isRealDate(dtpFromDate)) {
    throw new ApiError(400, "'From Date' is not a valid date", "dtpFromDate");
  }

  if (dtpToDate === "") throw new ApiError(400, "Please enter 'To Date'", "dtpToDate");
  if (!isRealDate(dtpToDate)) {
    throw new ApiError(400, "'To Date' is not a valid date", "dtpToDate");
  }

  // yyyy-mm-dd texts compare as dates
  if (dtpFromDate > dtpToDate) {
    throw new ApiError(400, "'To Date' should be greater than 'From Date'", "dtpToDate");
  }

  // a branch may only be one the user has a right to
  const allowed = await getBranches(PstrCoID, PstrUserID);

  if (rdgBranch === 0 && !allowed.some((b) => b.brId === lkpBranch)) {
    throw new ApiError(403, "This branch is not allowed", "lkpBranch");
  }

  // the customer must be one of the company
  if (rdgCustomer === 0) {
    const customers = await getCustomers(PstrCoID);

    if (!customers.some((c) => c.customerId === lkpCustomerID)) {
      throw new ApiError(400, "Please select 'Customer ID'", "lkpCustomerID");
    }
  }

  const params: CustomerSalesParams = {
    PstrCoID,
    rdgDetOrSum: rdgDetOrSum === 0 ? "D" : rdgDetOrSum === 1 ? "S1" : "S2",
    rdgBranch: rdgBranch as 0 | 1,
    lkpBranch,
    lkpPostStatus: lkpPostStatus as 0 | 1 | 2,
    rdgCustomer: rdgCustomer as 0 | 1,
    lkpCustomerID,
    chkCash,
    rdgItem: rdgItem as 0 | 1 | 2,
    lkpItemID,
    lkpFromItem,
    lkpToItem,
    dtpFromDate,
    dtpToDate,
    rdgCash: rdgCash as 0 | 1,
  };

  const period = `For The Period ${ddmmmyyyy(dtpFromDate)} To ${ddmmmyyyy(dtpToDate)}`;
  const nameOf = (id: string) => allowed.find((b) => b.brId === id)?.brName || id;

  let groups: CustomerSalesGroup[];

  if (params.rdgDetOrSum === "D") groups = await getDetailed(params);
  else if (params.rdgDetOrSum === "S1") groups = await getSummary1(params);
  else groups = await getSummary2(params, chkOrderByAmount);

  if (groups.length === 0) throw new ApiError(404, "No records found");

  const txtReportTotal =
    Math.round(groups.reduce((s, g) => s + g.totals.txtAmount, 0) * 10000) / 10000;

  // the old headings: "Customer Sales(Detail) For The Period ..." / "Customer Sales Summary For The Period ..."
  const detailed = params.rdgDetOrSum === "D";
  const txtHeading = `${detailed ? "Customer Sales(Detail)" : "Customer Sales Summary"} ${period}`;

  return {
    report: {
      rdgDetOrSum: params.rdgDetOrSum,
      rdgCash: params.rdgCash,
      chkOrderByAmount,
      txtCoName: await getCompanyName(PstrCoID),
      txtHeading,
      // the old reports show the branch on Summary2 only
      txtBranch: params.rdgDetOrSum === "S2" && rdgBranch === 0 ? `Branch : ${nameOf(lkpBranch)}` : "",
      txtReportInfo: reportInfo(PstrUserID),
      groups,
      txtReportTotal,
    },
    fileBase: `${detailed ? "Customer Sales Detail" : "Customer Sales Summary"} ${ddmmmyyyy(dtpFromDate)} To ${ddmmmyyyy(dtpToDate)}`,
  };
};

/* =========================================================
   POST /RptCustomerSales/print  -> everything the preview, the printer and the PDF need
========================================================= */

export const getPrintData = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);

    return res.status(200).json({ success: true, report, fileBase });
  } catch (error: unknown) {
    return sendError(res, error, "getPrintData");
  }
};

/* =========================================================
   POST /RptCustomerSales/excel  -> the .xlsx file
========================================================= */

export const getExcel = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);
    const buffer = await buildCustomerSalesWorkbook(report);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.xlsx"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return sendError(res, error, "getExcel");
  }
};
