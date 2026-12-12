// routes/Finance/Report/RptAgeingReceivablesRouter.ts
import { Router } from "express";
import {
  excelReport,
  getLookups,
  printReport,
} from "../../../controller/Finance/Report/A_RandA_P/RptAgeingReceivablesController.js";

const router = Router();

router.get("/lookups", getLookups);
router.post("/print", printReport);
router.post("/excel", excelReport);

export default router;

// mount it the same way as RptReceivables:  app.use(".../RptAgeingReceivables", router);
