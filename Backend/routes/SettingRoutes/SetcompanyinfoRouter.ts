import express from "express";
import { authenticate } from "../../middleware/authMiddleware.js";

import {
  getCompanyList,
  getCompanyDetails,
  saveCompanyDetails,
} from "../../controller/SettingController/SetcompanyinfoController.js";

const router = express.Router();

router.get("/getCompanyList", getCompanyList);
router.post("/getCompanyDetails", getCompanyDetails);
// save needs a login: the user audit says who did it
router.post("/saveCompanyDetails", authenticate, saveCompanyDetails);

export default router;
