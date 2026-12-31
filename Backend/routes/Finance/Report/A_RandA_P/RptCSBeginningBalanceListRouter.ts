import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  printBeginningBalanceList,
  downloadBeginningBalanceListExcel,
} from "../../../../controller/Finance/Report/A_RandA_P/RptCSBeginningBalanceListController.js";

const router = express.Router();

router.post("/printBeginningBalanceList", authenticate, printBeginningBalanceList);
router.post("/downloadBeginningBalanceListExcel", authenticate, downloadBeginningBalanceListExcel);

export default router;
