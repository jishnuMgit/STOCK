import express from "express";

import { authenticate, requireSuperAdmin } from "../../middleware/authMiddleware.js";
import {
  getDocument,
  saveDocument,
} from "../../controller/Administration/DocumentController.js";

const router = express.Router();

router.use(authenticate, requireSuperAdmin);

// behind the session check: the user (and so "is this the administrator?")
// comes from the session
router.get("/getDocument", getDocument);
router.post("/saveDocument", saveDocument);

export default router;
