// routes/Finance/Report/FinalAccounts/RptBSRouter.ts
import express from "express";
import {
  getLookups,
  getPrintData,
  getExcel,
} from "../../../../controller/Finance/Report/FinalAccounts/RptBSController.js";

const router = express.Router();
router.get("/lookups", getLookups); // the user's branches
router.post("/print", getPrintData); // lines for the printed report
router.post("/excel", getExcel); // the same report as an .xlsx file

export default router;
