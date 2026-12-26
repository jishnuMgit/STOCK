// routes/Tools/RptVerifyDocAccuracyRouter.ts
// Mounted as /RptVerifyDocAccuracy in routes/index.ts. Every route is behind the session check: the company, the user and the
// branches the user may use come from WHO is logged in.
import { Router } from "express";

import { authenticate } from "../../middleware/authMiddleware.js";
import { getLookups, getPrintData } from "../../controller/Tools/RptVerifyDocAccuracyController.js";

const router = Router();

router.get("/lookups", authenticate, getLookups); // the user's branches and the default branch
router.post("/print", authenticate, getPrintData); // data for the preview, the printer and the PDF

export default router;
