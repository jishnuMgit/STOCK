// routes/Finance/Report/FinalAccounts/RptPLRouter.ts
import express from "express";
import {
  getLookups,
  getPrintData,
  getExcel,
} from "../../../../controller/Finance/Report/FinalAccounts/RptPLController.js";

const router = express.Router();
router.get("/lookups", getLookups); // the user's branches and the cost centers
router.post("/print", getPrintData); // lines for the printed report
router.post("/excel", getExcel); // the same report as an .xlsx file

export default router;
