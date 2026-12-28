import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  deleteSupplierCreditNote,
  deleteSupplierCreditNoteLine,
  getSupplierCreditNote,
  getSupplierCreditNoteNextDocNo,
  getSupplierCreditNotePrint,
  postSupplierCreditNote,
  saveSupplierCreditNote,
} from "../../../../controller/Finance/Transaction/SupplierCreditNote/SupplierCreditNoteController.js";
/* the lookups are the same as Supplier Invoice */
import {
  getSupplierInvoiceAccounts,
  getSupplierInvoiceCostCenters,
  getSupplierInvoiceMiscSuppliers,
  getSupplierInvoiceSuppliers,
  getSupplierInvoiceVatSlabs,
} from "../../../../controller/Finance/Transaction/SupplierInvoice/SupplierInvoiceController.js";

const router = express.Router();

router.use(authenticate);

// lookups
router.get("/suppliers", getSupplierInvoiceSuppliers);
router.get("/misc-suppliers", getSupplierInvoiceMiscSuppliers);
router.get("/accounts", getSupplierInvoiceAccounts);
router.get("/cost-centers", getSupplierInvoiceCostCenters);
router.get("/vat-slabs", getSupplierInvoiceVatSlabs);
router.get("/next-doc-no", getSupplierCreditNoteNextDocNo);

// supplier credit note CRUD (+ post)
router.get("/", getSupplierCreditNote);
router.get("/print", getSupplierCreditNotePrint);
router.post("/", saveSupplierCreditNote);
router.delete("/", deleteSupplierCreditNote);
router.delete("/line", deleteSupplierCreditNoteLine);
router.post("/post", postSupplierCreditNote);

export default router;
