import express from "express";

import {
  getAuditorInfo,
  saveAuditorInfo,
} from "../../controller/SettingController/SetAuditorInfoController.js";

const router = express.Router();

router.post("/getAuditorInfo", getAuditorInfo);
router.post("/saveAuditorInfo", saveAuditorInfo);

export default router;
