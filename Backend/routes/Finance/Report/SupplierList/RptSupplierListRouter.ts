// routes/Finance/Report/SupplierList/RptSupplierListRouter.ts
import { Router } from "express";
import {
  getPrintData,
  getExcel,
} from "../../../../controller/Finance/Report/SupplierList/RptSupplierListController.js";

const router = Router();

router.post("/print", getPrintData);   // rows for the preview and the PDF   body: { format: 1 | 2 }
router.post("/excel", getExcel);       // the .xlsx file                     body: { format: 1 | 2 }

export default router;
