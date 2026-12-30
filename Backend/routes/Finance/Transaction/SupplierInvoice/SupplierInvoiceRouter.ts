import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  deleteSupplierInvoice,
  deleteSupplierInvoiceLine,
  getSupplierInvoice,
  getSupplierInvoiceAccounts,
  getSupplierInvoiceCostCenters,
  getSupplierInvoiceMiscSuppliers,
  getSupplierInvoiceNextDocNo,
  getSupplierInvoicePrint,
  getSupplierInvoiceSuppliers,
  getSupplierInvoiceVatSlabs,
  postSupplierInvoice,
  saveSupplierInvoice,
} from "../../../../controller/Finance/Transaction/SupplierInvoice/SupplierInvoiceController.js";

import { attachmentContext } from "../../../../middleware/attachmentContext.js";
import { getAttachmentFile, getAttachments, saveAttachments } from "../../../../controller/common/AttachementController.js";

const router = express.Router();

router.use(authenticate);

// lookups
router.get("/suppliers", getSupplierInvoiceSuppliers);
router.get("/misc-suppliers", getSupplierInvoiceMiscSuppliers);
router.get("/accounts", getSupplierInvoiceAccounts);
router.get("/cost-centers", getSupplierInvoiceCostCenters);
router.get("/vat-slabs", getSupplierInvoiceVatSlabs);
router.get("/next-doc-no", getSupplierInvoiceNextDocNo);

// supplier invoice CRUD (+ post)
router.get("/", getSupplierInvoice);
router.get("/print", getSupplierInvoicePrint);
router.post("/", saveSupplierInvoice);
router.delete("/", deleteSupplierInvoice);
router.delete("/line", deleteSupplierInvoiceLine);
router.post("/post", postSupplierInvoice);

// attachments (shared with Receipt / Payment / Journal), SINV only
router.get("/attachments", attachmentContext("SINV"), getAttachments);
router.get("/attachments/file", attachmentContext("SINV"), getAttachmentFile);
router.post("/attachments/save", attachmentContext("SINV"), saveAttachments);

export default router;
