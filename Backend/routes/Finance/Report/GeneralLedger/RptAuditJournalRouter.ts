// routes/Finance/Report/GeneralLedger/RptAuditJournalRouter.ts
// Mounted as /RptAuditJournal in routes/index.ts. Every route is behind the session check: the company, the user and the
// branches the user may use come from WHO is logged in.
import { Router } from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import { getLookups, getPrefix, getPrintData, getExcel } from "../../../../controller/Finance/Report/GeneralLedger/RptAuditJournalController.js";

const router = Router();

router.get("/lookups", authenticate, getLookups); // the user's branches, the default branch, the documents
router.get("/prefix", authenticate, getPrefix); // the prefix of the Document Nos.
router.post("/print", authenticate, getPrintData); // data for the preview, the printer and the PDF
router.post("/excel", authenticate, getExcel); // the .xlsx file

export default router;
