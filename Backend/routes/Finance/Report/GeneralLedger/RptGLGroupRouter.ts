// routes/Finance/Report/GeneralLedger/RptGLGroupRouter.ts
// Mount it as:  router.use("/RptGLGroup", RptGLGroupRouter);
import { Router } from "express";
import {
  getLookups,
  getPrintData,
  getExcel,
} from "../../../../controller/Finance/Report/GeneralLedger/RptGLGroupController.js";

const router = Router();

// same as the other report routers (the login is read from the cookie / the values the page sends)
router.get("/lookups", getLookups); // the user's branches + the account groups
router.post("/print", getPrintData); // data for the preview, the printer and the PDF
router.post("/excel", getExcel); // the .xlsx file

export default router;
