import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  getBranchList,
  getAccountList,
  getGLBeginningBalance,
  saveGLBeginningBalance,
  deleteGLBeginningBalance,
  postGLBeginningBalance,
  printGLBeginningBalance,
  downloadGLBeginningBalanceExcel,
} from "../../../../controller/Finance/Transaction/GLBeginningBalance/GLBeginningBalanceController.js";

const router = express.Router();

// behind the session check: the branches shown, and the rights, depend on WHO is
// logged in
router.get("/getBranchList", authenticate, getBranchList);
router.get("/getAccountList", authenticate, getAccountList);
router.get("/getGLBeginningBalance", authenticate, getGLBeginningBalance);
// POSTs: the lines travel in the body
router.post("/saveGLBeginningBalance", authenticate, saveGLBeginningBalance);
router.post("/deleteGLBeginningBalance", authenticate, deleteGLBeginningBalance);
router.post("/postGLBeginningBalance", authenticate, postGLBeginningBalance);
// a POST: the page asks for the data itself
router.post("/printGLBeginningBalance", authenticate, printGLBeginningBalance);
// the same body: the Excel file of the Print Preview
router.post("/downloadGLBeginningBalanceExcel", authenticate, downloadGLBeginningBalanceExcel);

export default router;
