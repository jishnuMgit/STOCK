import express from "express";
import { getYears } from "../../controller/SettingController/ChangeLoginYearController.js";
import { authenticate } from "../../middleware/authMiddleware.js";

const router = express.Router();

router.get("/years/:companyId", authenticate, getYears);

export default router;
