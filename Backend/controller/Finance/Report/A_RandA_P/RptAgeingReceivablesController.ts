// controllers/Finance/Report/RptAgeingReceivablesController.ts
import type { Request, Response } from "express";
import dayjs from "dayjs";
import * as service from "../../../../services/Finance/Report/RptAgeingReceivablesService.js";
import { buildAgeingWorkbook, type AgeingReport, type AgeingSection } from "../../../../services/Finance/Report/RptAgeingReceivablesExcel.js";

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
  const [coName, periods, branches, glAccounts] = await Promise.all([
    service.getCompanyName(p.coId),
    service.getAgeingPeriods(p.coId, p.ageingMode),
    service.getUserBranches(p.coId, p.userId),
    service.getGAccountsById(p.coId), // the GL accounts, for their names (and, for All accounts, the sections)
  ]);

  const unit = p.ageingMode === "Days" ? "Days" : "Months";
  const six = Array.from({ length: 6 }, (_, i) => periods[i]);
  const last = periods[periods.length - 1];
  const [day, month, year] = p.asOnDate.split("/").map(Number);
  const asOn = dayjs(new Date(year, month - 1, day));

  const branchName = p.allBranches
    ? "All Branches"
    : (branches.find((b) => b.brId === p.branchId)?.brName ?? p.branchId);

  // one section per GL account when "All accounts" is chosen
  const glIds = p.allAccounts
    ? [...new Set(glAccounts.map((a) => a.accountId).filter(Boolean))]
    : [p.gAccountId];

  // All Branches: the report is run for one branch at a time (each branch starts on a new page), the GL account sections inside it
  const branchList = p.allBranches ? branches : [{ brId: p.branchId, brName: branchName }];

  // "GL Account  :  <id>         <name>", spaced as the Account line of the General Ledger
  const accountNames = new Map(glAccounts.map((a) => [a.accountId, a.accountName]));
  const accountLine = (id: string) => `GL Account  :  ${id}         ${accountNames.get(id) ?? ""}`.trimEnd();

  const sections: AgeingSection[] = [];
  for (const b of branchList) {
    for (const id of glIds) {
      const data = await service.getAgeing({ ...p, allBranches: false, branchId: b.brId, allAccounts: false, gAccountId: id });
      const totals = data.totals.length ? data.totals : Array(9).fill(0);
      sections.push({
        // a block for each GL account: the branch is a line of its own (the heading, or the top of the branch's page)
        title: accountLine(id),
        branch: p.allBranches ? b.brName : undefined,
        rows: data.rows,
        totals,
      });
    }
  }

  const grand = Array.from({ length: 9 }, (_, i) =>
    Number(sections.reduce((t, s) => t + (s.totals[i] ?? 0), 0).toFixed(2)),
  );

  const two = (top: string, bottom: string) => [top, bottom].filter(Boolean).join("\n");

  return {
    coName,
    heading: `Ageing of Receivables as on ${p.asOnDate}`,
    // single account: shown above the header as before; all accounts / all branches: each section has its own title
    // "Branch : X" under the heading and, for one account, "GL Account : Y" on the next line; all accounts: "GL Account : Y" is the
    // first line of each block; all branches: the branch is the first line of each branch's page
    branch: p.allBranches ? "" : `Branch : ${branchName}`,
    // one account: "GL Account : Y" on the line under the branch
    account: p.allBranches || p.allAccounts ? undefined : accountLine(p.gAccountId),
    grouped: p.allAccounts || p.allBranches,
    reportInfo: `${p.userId}  ${dayjs().format("DD/MM/YYYY HH:mm")}`,
    head: [
      "Customer ID", "Customer Name", "Balance",
      ...six.map((r) => (r ? two(unit, `${r.from} - ${r.to}`) : "")),
      // older than the last period: "180+ Days" / "24 Months +"
      !last ? "Before" : p.ageingMode === "Days" ? `${last.to}+ Days` : `${last.to} Months +`,
      two("Collection", asOn.format("MMM-YYYY")),
    ],
    byBranch: p.allBranches,
    sections,
    totals: grand,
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
