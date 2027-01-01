// routes/Finance/Report/VATReturn/RptVATReturnRouter.ts
// Mounted as /RptVATReturn in routes/index.ts. Every route is behind the session check: the company, the user and the
// branches the user may use come from WHO is logged in.
import { Router } from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  getLookups,
  getPrintData,
  getExcel,
  getSubmissionData,
  getSubmissionExcel,
} from "../../../../controller/Finance/Report/VATReturn/RptVATReturnController.js";

const router = Router();

router.get("/lookups", authenticate, getLookups); // the user's branches, the default branch, the documents
router.post("/print", authenticate, getPrintData); // data for the preview, the printer and the PDF
router.post("/excel", authenticate, getExcel); // the .xlsx file
router.post("/submission", authenticate, getSubmissionData); // the Submission button
router.post("/submissionExcel", authenticate, getSubmissionExcel); // its .xlsx file

export default router;
