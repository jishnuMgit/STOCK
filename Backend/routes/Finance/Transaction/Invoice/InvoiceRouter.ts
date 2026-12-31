import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  deleteInvoice,
  deleteInvoiceLine,
  getInvoice,
  getInvoiceCustomers,
  getInvoiceDivisions,
  getInvoiceNextDocNo,
  getInvoiceVatSlabs,
  getRptTaxInvPrint,
  saveInvoice,
} from "../../../../controller/Finance/Transaction/Invoice/InvoiceController.js";

const router = express.Router();

router.use(authenticate);

router.get("/customers", getInvoiceCustomers);
router.get("/divisions", getInvoiceDivisions);
router.get("/vat-slabs", getInvoiceVatSlabs);
router.get("/next-doc-no", getInvoiceNextDocNo);

// invoice CRUD
router.get("/", getInvoice);
router.post("/", saveInvoice);
router.delete("/", deleteInvoice);
router.delete("/line", deleteInvoiceLine);
router.get('/print',getRptTaxInvPrint)

export default router;
