import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  getBranchList,
  getAccountList,
  getDivisionList,
  getBeginningBalance,
  saveBeginningBalance,
  deleteBeginningBalance,
  postBeginningBalance,
  printBeginningBalance,
  downloadBeginningBalanceExcel,
  deleteBeginningBalanceLine,
} from "../../../../controller/Finance/Transaction/CustSuppBeginningBalance/CustSuppBeginningBalanceController.js";

const router = express.Router();

// behind the session check: the branches shown, and the rights, depend on WHO is logged in
router.get("/getBranchList", authenticate, getBranchList);
router.get("/getAccountList", authenticate, getAccountList);
router.get("/getDivisionList", authenticate, getDivisionList);
router.get("/getBeginningBalance", authenticate, getBeginningBalance);
// POSTs: the lines travel in the body
router.post("/saveBeginningBalance", authenticate, saveBeginningBalance);
router.post("/deleteBeginningBalance", authenticate, deleteBeginningBalance);
router.post("/deleteBeginningBalanceLine", authenticate, deleteBeginningBalanceLine);
router.post("/postBeginningBalance", authenticate, postBeginningBalance);
router.post("/printBeginningBalance", authenticate, printBeginningBalance);
router.post("/downloadBeginningBalanceExcel", authenticate, downloadBeginningBalanceExcel);

export default router;
