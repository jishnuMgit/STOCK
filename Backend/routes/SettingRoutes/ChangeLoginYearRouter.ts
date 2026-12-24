import express from "express";
import { getYears, saveLoginYearAudit } from "../../controller/SettingController/ChangeLoginYearController.js";
import { authenticate } from "../../middleware/authMiddleware.js";

const router = express.Router();

router.get("/years/:companyId", authenticate, getYears);
router.post("/audit", authenticate, saveLoginYearAudit);

export default router;
