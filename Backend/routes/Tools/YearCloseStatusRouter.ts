import { Router } from "express";
import {
    getYearCloseStatus,
    saveYearCloseStatus,
} from "../../controller/Tools/YearCloseStatusController.js"
import { authenticate } from "../../middleware/authMiddleware.js";

const router = Router();

router.use(authenticate);

router.get("/", getYearCloseStatus);
router.put("/", saveYearCloseStatus);

export default router;