import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  deleteInvoice,
  getInvoice,
  getInvoiceCustomers,
  getInvoiceNextDocNo,
  getInvoiceVatSlabs,
  getRptTaxInvPrint,
  saveInvoice,
} from "../../../../controller/Finance/Transaction/Invoice/InvoiceController.js";

const router = express.Router();

router.use(authenticate);

router.get("/customers", getInvoiceCustomers);
router.get("/vat-slabs", getInvoiceVatSlabs);
router.get("/next-doc-no", getInvoiceNextDocNo);

// invoice CRUD
router.get("/", getInvoice);
router.post("/", saveInvoice);
router.delete("/", deleteInvoice);
router.get('/print',getRptTaxInvPrint)

export default router;
