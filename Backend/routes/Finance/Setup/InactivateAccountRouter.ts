import { Router } from "express";
import { getAccounts, modifyStatus } from "../../../controller/Finance/Setup/InactivateAccountController.js";
import { authenticate } from "../../../middleware/authMiddleware.js";
const router = Router();
// router.use(authenticate);
router.get("/", getAccounts);
// the change needs a login: the company and the user come from the session (the user audit says who did it)
router.post("/", authenticate, modifyStatus);

export default router;