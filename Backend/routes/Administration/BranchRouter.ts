import express from "express";

import { authenticate, requireSuperAdmin } from "../../middleware/authMiddleware.js";
import {
  getBranch,
  saveBranch,
} from "../../controller/Administration/BranchController.js";

const router = express.Router();

router.use(authenticate, requireSuperAdmin);

// behind the session check: the user (and so "is this the administrator?")
// comes from the session
router.get("/getBranch", getBranch);
router.post("/saveBranch", saveBranch);

export default router;
