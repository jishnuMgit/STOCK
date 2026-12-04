import express from "express";

import { authenticate } from "../../../middleware/authMiddleware.js";
import {
  getVATSlabList,
  getItemGroupTypeList,
  getItemGroup,
  saveItemGroup,
  deleteItemGroup,
  getItemGroupSearchList,
} from "../../../controller/Purchase/Setup/ItemGroupController.js";

const router = express.Router();

router.get("/getVATSlabList", getVATSlabList);
router.get("/getItemGroupTypeList", getItemGroupTypeList);
router.get("/getItemGroup", getItemGroup);
router.get("/getItemGroupSearchList", authenticate, getItemGroupSearchList);
router.post("/saveItemGroup", authenticate, saveItemGroup);
router.delete("/deleteItemGroup", authenticate, deleteItemGroup);

export default router;
