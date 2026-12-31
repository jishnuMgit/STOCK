import express from "express";

import { authenticate } from "../../middleware/authMiddleware.js";
import {
  getUserTransactionAuditList,
  downloadUserTransactionAuditExcel,
} from "../../controller/SecurityController/UserTransactionAuditController.js";

const router = express.Router();

// behind the session check: an Admin User sees every user's rows, anyone else only their own
router.post("/getUserTransactionAuditList", authenticate, getUserTransactionAuditList);
router.post("/downloadUserTransactionAuditExcel", authenticate, downloadUserTransactionAuditExcel);

export default router;
