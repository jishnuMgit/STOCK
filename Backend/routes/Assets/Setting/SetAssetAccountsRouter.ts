import express from "express";

import { authenticate } from "../../../middleware/authMiddleware.js";

import {
  getParameterList,
  getAccountList,
  getAssetAccounts,
  saveAssetAccounts,
  deleteAssetAccountRow,
} from "../../../controller/Assets/Setting/SetAssetAccountsController.js";

const router = express.Router();

router.get("/getParameterList", getParameterList);
router.get("/getAccountList", getAccountList);
router.get("/getAssetAccounts", getAssetAccounts);
// behind the session check: save / delete need to know WHO is acting (rights)
router.post("/saveAssetAccounts", authenticate, saveAssetAccounts);
router.delete("/deleteAssetAccountRow", authenticate, deleteAssetAccountRow);

export default router;
