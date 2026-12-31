// routes/Finance/Report/DocumentExport/RptDocumentExportRouter.ts
// Mounted as /RptDocumentExport in routes/index.ts. Every route is behind the session check.
import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  getDocumentExportList,
  getDocumentExportPath,
  saveDocumentExportPath,
} from "../../../../controller/Finance/Report/DocumentExport/RptDocumentExportController.js";

const router = express.Router();

router.post("/list", authenticate, getDocumentExportList); // the documents of the period
router.get("/exportPath", authenticate, getDocumentExportPath);
router.post("/exportPath", authenticate, saveDocumentExportPath);

export default router;
