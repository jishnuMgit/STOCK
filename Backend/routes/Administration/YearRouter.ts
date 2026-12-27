import express from "express";

import { authenticate, requireSuperAdmin } from "../../middleware/authMiddleware.js";
import {
  getYear,
  saveYear,
  deleteYear,
} from "../../controller/Administration/YearController.js";

const router = express.Router();

router.use(authenticate, requireSuperAdmin);

// behind the session check: the user (and so "is this the administrator?")
// comes from the session
router.get("/getYear", getYear);
router.post("/saveYear", saveYear);
router.post("/deleteYear", deleteYear);

export default router;
