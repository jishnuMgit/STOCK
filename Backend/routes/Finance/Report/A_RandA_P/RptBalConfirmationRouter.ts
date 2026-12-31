// routes/Finance/Report/A_RandA_P/RptBalConfirmationRouter.ts
// Mount it as:  router.use("/RptBalConfirmation", RptBalConfirmationRouter);
// The Customer lookup of the page is /RptSOA/accounts?type=C, the GL Account lookup /RptAgeingReceivables/lookups
// (the same ones Statement of Account / Receivables use).
import { Router } from "express";
import { getPrintData } from "../../../../controller/Finance/Report/A_RandA_P/RptBalConfirmationController.js";

const router = Router();

router.post("/print", getPrintData); // data for the preview, the printer and the PDF

export default router;
