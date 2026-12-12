// controllers/Finance/Report/RptAgeingReceivablesController.ts
import type { Request, Response } from "express";
import dayjs from "dayjs";
import * as service from "../../../../services/Finance/Report/RptAgeingReceivablesService.js";
import { buildAgeingWorkbook, type AgeingReport } from "../../../../services/Finance/Report/RptAgeingReceivablesExcel.js";

// session first, the values sent by the page only as a fallback
const getUser = (req: Request) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const session = (req as any).session ?? {};
  return {
    coId: String(session.coId ?? req.query.coId ?? "").trim(),
    userId: String(session.userId ?? req.query.userId ?? "").trim(),
  };
};

class ValidationError extends Error {}

const fail = (res: Response, error: unknown, message: string) => {
  if (error instanceof ValidationError) return res.status(400).json({ success: false, message: error.message });
  console.error(message, error);
  return res.status(500).json({ success: false, message });
};

const readParams = (req: Request): service.AgeingParams => {
  const b = req.body ?? {};
  const { coId, userId } = getUser(req);

  if (!coId) throw new ValidationError("Company is missing. Please sign in again.");
  if (!b.allBranches && !b.branchId) throw new ValidationError("Please select a 'Branch'");
  if (!b.allAccounts && !b.gAccountId) throw new ValidationError("Please select a 'GL Account'");
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(b.asOnDate ?? "")) throw new ValidationError("Please select 'As On Date'");
  if (b.ageingMode !== "Days" && b.ageingMode !== "Month") throw new ValidationError("Invalid 'Ageing Mode'");
  if (![0, 1, 2].includes(b.postStatus)) throw new ValidationError("Invalid 'Post Status'");
  if (![0, 1, 2].includes(b.balanceType)) throw new ValidationError("Invalid balance type");

  return {
    coId,
    userId,
    allBranches: !!b.allBranches,
    branchId: String(b.branchId ?? ""),
    allAccounts: !!b.allAccounts,
    gAccountId: String(b.gAccountId ?? ""),
    asOnDate: b.asOnDate,
    ageingMode: b.ageingMode,
    postStatus: b.postStatus,
    print0Bal: b.print0Bal === true,
    balanceType: b.balanceType,
  };
};

const buildReport = async (p: service.AgeingParams): Promise<AgeingReport> => {
  const [coName, periods, data, branches] = await Promise.all([
    service.getCompanyName(p.coId),
    service.getAgeingPeriods(p.coId, p.ageingMode),
    service.getAgeing(p),
    service.getUserBranches(p.coId, p.userId),
  ]);

  const unit = p.ageingMode === "Days" ? "Days" : "Months";
  const six = Array.from({ length: 6 }, (_, i) => periods[i]);
  const last = periods[periods.length - 1];
  const [day, month, year] = p.asOnDate.split("/").map(Number);
  const asOn = dayjs(new Date(year, month - 1, day));

  const branchName = p.allBranches
    ? "All Branches"
    : (branches.find((b) => b.brId === p.branchId)?.brName ?? p.branchId);

  return {
    coName,
    heading: `Ageing of Receivables as on ${p.asOnDate}`,
    branch: `${branchName}   |   GL Account : ${p.allAccounts ? "All" : p.gAccountId}`,
    reportInfo: `${p.userId}  ${dayjs().format("DD/MM/YYYY HH:mm")}`,
    headTop: [
      "Customer ID", "Customer Name", "Balance",
      ...six.map((r) => (r ? `${r.from} - ${r.to}` : "")),
      "Before", asOn.format("MMM-YYYY"),
    ],
    headBottom: [
      "", "", "",
      ...six.map(() => unit),
      last ? `${last.to} ${unit}` : "", "Collection",
    ],
    rows: data.rows,
    totals: data.totals,
  };
};

const fileBase = (p: service.AgeingParams) => `AgeingOfReceivables_${p.asOnDate.replace(/\//g, "-")}`;

export const getLookups = async (req: Request, res: Response) => {
  try {
    const { coId, userId } = getUser(req);
    if (!coId) throw new ValidationError("Company is missing. Please sign in again.");

    const [branches, accountIds, accountNames] = await Promise.all([
      service.getUserBranches(coId, userId),
      service.getGAccountsById(coId),
      service.getGAccountsByName(coId),
    ]);
    return res.json({ success: true, branches, accountIds, accountNames });
  } catch (error) {
    return fail(res, error, "Failed to load the lookups");
  }
};

export const printReport = async (req: Request, res: Response) => {
  try {
    const params = readParams(req);
    const report = await buildReport(params);
    console.log("report==",report)
    return res.json({ success: true, report, fileBase: fileBase(params) });
  } catch (error) {
    return fail(res, error, "Could not prepare the report");
  }
};

export const excelReport = async (req: Request, res: Response) => {
  try {
    const params = readParams(req);
    const file = await buildAgeingWorkbook(await buildReport(params));
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase(params)}.xlsx"`);
    return res.send(file);
  } catch (error) {
    return fail(res, error, "Could not create the Excel file");
  }
};
