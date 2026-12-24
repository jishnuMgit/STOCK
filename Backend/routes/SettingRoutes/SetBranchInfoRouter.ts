import express from "express";
import { authenticate } from "../../middleware/authMiddleware.js";

import {
  getBranchList,
  getDefaultBranch,
  getBranchInfo,
  saveBranchInfo,
} from "../../controller/SettingController/SetBranchInfoController.js";

const router = express.Router();

router.get("/getBranchList", getBranchList);
router.get("/getDefaultBranch", getDefaultBranch);
router.get("/getBranchInfo", getBranchInfo);
// save needs a login: the user audit says who did it
router.post("/saveBranchInfo", authenticate, saveBranchInfo);

export default router;
