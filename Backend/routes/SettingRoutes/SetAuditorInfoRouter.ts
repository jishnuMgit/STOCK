import express from "express";

import {
  getAuditorInfo,
  saveAuditorInfo,
} from "../../controller/SettingController/SetAuditorInfoController.js";

import { requireReceiptContext } from "../../middleware/receiptContext.js";

const router = express.Router();

// company / year / user come from the login headers (x-co-id ...)
router.use(requireReceiptContext);

router.post("/getAuditorInfo", getAuditorInfo);
router.post("/saveAuditorInfo", saveAuditorInfo);

export default router;
