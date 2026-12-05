import express from "express";

import { authenticate } from "../../middleware/authMiddleware.js";

import {
  getModuleList,
  getAgeingPeriodList,
  saveAgeingPeriodList,
} from "../../controller/SettingController/SetReceivableAgeingPeriodController.js";

const router = express.Router();

router.get("/getModuleList", getModuleList);
router.get("/getAgeingPeriodList", getAgeingPeriodList);
// behind the session check: save needs to know WHO is acting (rights)
router.post("/saveAgeingPeriodList", authenticate, saveAgeingPeriodList);

export default router;
