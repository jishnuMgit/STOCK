// routes/Finance/Transaction/DocumentPrintRouter.ts
// Mounted as /DocumentPrint in routes/index.ts. Every route is behind the session check: the company, the user and
// the branches the user may use come from WHO is logged in.
import express from "express";

import { authenticate } from "../../../middleware/authMiddleware.js";
import {
  getLookups,
  getPrefix,
  printDocuments,
} from "../../../controller/Finance/Transaction/DocumentPrintController.js";

const router = express.Router();

router.get("/lookups", authenticate, getLookups); // branches, default branch, documents
router.get("/prefix", authenticate, getPrefix); // the prefix of the Document Nos.
router.post("/print", authenticate, printDocuments); // the Print button

export default router;
