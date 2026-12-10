import { Router } from "express";
import { getMiscAccountList, deleteMiscAccount } from "../controller/MiscAccountController.js";
import { authenticate } from "../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate);
router.get("/", getMiscAccountList);
router.delete("/:type/:id", deleteMiscAccount);

export default router;
