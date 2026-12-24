import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  printBeginningBalanceList,
  downloadBeginningBalanceListExcel,
} from "../../../../controller/Finance/Transaction/CSBeginningBalanceList/CSBeginningBalanceListController.js";

const router = express.Router();

router.post("/printBeginningBalanceList", authenticate, printBeginningBalanceList);
router.post("/downloadBeginningBalanceListExcel", authenticate, downloadBeginningBalanceListExcel);

export default router;
