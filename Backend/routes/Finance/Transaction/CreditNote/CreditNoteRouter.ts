import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  deleteCreditNote,
  getCreditNote,
  getCreditNoteCustomers,
  getCreditNoteNextDocNo,
  getCreditNoteVatSlabs,
  getSourceInvoice,
  saveCreditNote,
  getCreditNotePrint,
} from "../../../../controller/Finance/Transaction/CreditNote/CreditNoteController.js";

const router = express.Router();

router.use(authenticate);

router.get("/customers", getCreditNoteCustomers);
router.get("/vat-slabs", getCreditNoteVatSlabs);
router.get("/next-doc-no", getCreditNoteNextDocNo);
router.get("/source-invoice", getSourceInvoice);
router.get("/print", getCreditNotePrint);

// credit note CRUD
router.get("/", getCreditNote);
router.post("/", saveCreditNote);
router.delete("/", deleteCreditNote);

export default router;
