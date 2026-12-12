// routes/Finance/Transaction/DocumentUnPostRouter.ts
// Mounted as /UnPostDocuments in routes/index.ts. Every route is behind the session check. The lookups are the Document Post ones.
import express from "express";

import { authenticate } from "../../../middleware/authMiddleware.js";
import { getLookups, getPrefix } from "../../../controller/Finance/Transaction/DocumentPostController.js";
import { unPostDocuments } from "../../../controller/Finance/Transaction/DocumentUnPostController.js";

const router = express.Router();

router.get("/lookups", authenticate, getLookups); // branches, default branch, documents
router.get("/prefix", authenticate, getPrefix); // the prefix of the Document Nos.
router.post("/unpost", authenticate, unPostDocuments); // the Un-Post button

export default router;
