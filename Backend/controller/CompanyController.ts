// controller/CompanyController.ts
import { Request, Response } from "express";
import {
  ApiError,
  getCompanies as loadCompanies,
  getCompany as loadCompany,
  getYearClosingMethods as loadYearClosingMethods,
  saveCompany as saveCompanyData,
  deleteCompany as deleteCompanyData,
} from "../services/CompanyService.js";
import type { AuthenticatedRequest } from "../middleware/authMiddleware.js";
import { UserAudit } from "../utils/UserAudit.js";

const SCREEN_NAME = "Company";

// User Audit: one row for a company that was saved, changed or deleted, kept under the login company (the note names
// the company; there is no document, so no number). The company is already saved - an audit problem is only logged.
const audit = async (req: AuthenticatedRequest, mode: "S" | "M" | "D", note: string) => {
  const year = String(req.headers["x-year"] ?? "");

  try {
    await UserAudit(req.user!.CoID, /^\d{4}$/.test(year) ? year : null, null, null, null, SCREEN_NAME, mode, req.user!.userId, note.slice(0, 2000));
  } catch (auditError: unknown) {
    console.error("UserAudit error (company):", auditError);
  }
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

// GET /api/company  -> the list of companies
export const getCompanies = async (
  _req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const companies = await loadCompanies();
    return res.status(200).json({ success: true, companies });
  } catch (error: unknown) {
    console.error("Get companies error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load companies",
      error: errMsg(error),
    });
  }
};

// GET /api/company/:id  -> Search button
export const getCompany = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const company = await loadCompany(String(req.params.id ?? ""));

    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    return res.status(200).json({ success: true, company });
  } catch (error: unknown) {
    console.error("Get company error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load company",
      error: errMsg(error),
    });
  }
};

// POST /api/company  -> Save button (insert when originalCoID is empty, else update)
export const saveCompany = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  const userId = req.user!.userId;

  try {
    console.log("Saving company with payload:", req.body);
    const mode = await saveCompanyData({ ...(req.body ?? {}), userId });

    const { coID, coName, coNameShort, coVatNo, originalCoID } = req.body ?? {};
    const id = String(coID ?? "").trim();
    const original = String(originalCoID ?? "").trim();
    await audit(
      req,
      mode,
      `Company ${id} ${mode === "S" ? "added" : "modified"} : Name ${coName ?? ""}, Short Name ${coNameShort ?? ""}, VAT No. ${coVatNo ?? ""}` +
        (original && original !== id ? `; Company ID changed from ${original}` : ""),
    );

    return res.status(200).json({
      success: true,
      message: "Company saved successfully",
    });
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      return res
        .status(error.status)
        .json({ success: false, message: error.message });
    }

    console.error("Save company error:", error);

    const code = (error as { code?: string }).code;
    return res.status(500).json({
      success: false,
      message: code === "23505" ? "Company ID already exists" : errMsg(error),
    });
  }
};

// DELETE /api/company/:id  -> Delete button
export const deleteCompany = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  try {
    const id = String(req.params.id ?? "");
    // the name is read first, for the audit note
    const before = await loadCompany(id).catch(() => null);
    await deleteCompanyData(id);
    await audit(req, "D", `Company ${id} (${before?.fCoName ?? ""}) deleted`);
    return res.status(200).json({ success: true, message: "Deleted" });
  } catch (error: unknown) {
    console.error("Delete company error:", error);
    return res.status(500).json({
      success: false,
      message: errMsg(error),
    });
  }
};

// GET /api/companies/year-closing-methods?PstrCoID=...
export const getYearClosingMethods = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  const PstrCoID = String(req.query.PstrCoID ?? "").trim();
  if (!PstrCoID) {
    return res.status(400).json({
      success: false,
      message: "Company ID is required",
    });
  }

  try {
    const methods = await loadYearClosingMethods(PstrCoID);
    return res.status(200).json({ success: true, methods });
  } catch (error: unknown) {
    console.error("Get year closing methods error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load year closing methods",
      error: errMsg(error),
    });
  }
};
