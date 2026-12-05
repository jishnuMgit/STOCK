import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../utils/buttonRights.js";
import {
  AGEING_MODES,
  validateSetReceivableAgeingPeriod,
} from "../../validators/SetReceivableAgeingPeriodValidator.js";

import pool from "../../DB/db.js";
import {
  getAgeingPeriodListService,
  saveAgeingPeriodListService,
  type AgeingPeriodRowPayload,
} from "../../services/SettingServices/setReceivableAgeingPeriodService.js";
import { mapRows, moduleListKeys, ageingPeriodGridKeys } from "../../utils/responseKeys.js";

// dbo.tblmenu fmenuid of the Set Receivable Ageing Period screen
const MENU_ID = "9104";

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/* =========================================================
   GET MODULE LIST (lkpModule dropdown)
========================================================= */

export const getModuleList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    const result = await pool.query(`SELECT * FROM dbo.fillmodule($1)`, [PstrCoID]);

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, moduleListKeys),
    });
  } catch (error: unknown) {
    console.error("getModuleList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load module list",
      error: errorText(error),
    });
  }
};

/* =========================================================
   GET AGEING PERIOD LIST (grid data, mode 'G')
========================================================= */

export const getAgeingPeriodList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID, lkpModule, lkpAgeingMode } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    if (!lkpModule || !AGEING_MODES.includes(String(lkpAgeingMode))) {
      return res.status(400).json({
        success: false,
        message: "Module and Ageing Mode are required",
      });
    }

    const data = await getAgeingPeriodListService(
      String(PstrCoID),
      String(lkpModule),
      String(lkpAgeingMode)
    );

    return res.status(200).json({
      success: true,
      data: mapRows(data, ageingPeriodGridKeys),
    });
  } catch (error: unknown) {
    console.error("getAgeingPeriodList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load ageing periods",
      error: errorText(error),
    });
  }
};

/* =========================================================
   SAVE AGEING PERIOD LIST (S / M / D per row)
========================================================= */

export const saveAgeingPeriodList = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      lkpModule,
      lkpAgeingMode,
      PstrUserID,
      dtpServerDate,
      rows,
    }: {
      PstrCoID: string;
      lkpModule: string;
      lkpAgeingMode: string;
      PstrUserID: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
      rows: AgeingPeriodRowPayload[];
    } = req.body;

    if (!PstrCoID) {
      return res.status(400).json({ success: false, message: "Company ID is required" });
    }

    if (!PstrUserID) {
      return res.status(400).json({ success: false, message: "User ID is required" });
    }

    const check = await validateSetReceivableAgeingPeriod({
      PstrUserID,
      lkpModule,
      lkpAgeingMode,
      rows,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    // Save (S) when this Module + Ageing Mode has no rows yet, Modify (M) when it
    // has; taking saved rows away also needs the Delete (D) right
    const saved = await getAgeingPeriodListService(PstrCoID, lkpModule, lkpAgeingMode);
    const wantedMode = saved.length > 0 ? "M" : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, wantedMode))) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${wantedMode === "M" ? "Modify" : "Save"}.`,
      });
    }

    const removesRows = saved.some(
      (s) => !rows.some((r) => r.txtRptColumnID === Number(s.frptcolumnid))
    );

    if (removesRows && !(await hasButtonRight(req.user, MENU_ID, "D"))) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to Delete.",
      });
    }

    await saveAgeingPeriodListService(
      PstrCoID,
      lkpModule,
      lkpAgeingMode,
      PstrUserID,
      rows,
      dtpServerDate
    );

    return res.status(200).json({
      success: true,
      // this screen always says "Saved", also when saved rows are changed
      message: "Saved Successfully",
      mode: wantedMode,
    });
  } catch (error: unknown) {
    console.error("saveAgeingPeriodList error:", error);

    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Ageing periods could not be saved",
    });
  }
};
