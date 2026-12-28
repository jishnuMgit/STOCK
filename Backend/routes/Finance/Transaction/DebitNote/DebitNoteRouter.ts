import express from "express";

import { authenticate } from "../../../../middleware/authMiddleware.js";
import {
  deleteDebitNote,
  getDebitNote,
  getDebitNoteCostCenters,
  getDebitNoteCustomers,
  getDebitNoteNextDocNo,
  getDebitNotePrint,
  getDebitNoteRevenueAccounts,
  postDebitNote,
  saveDebitNote,
} from "../../../../controller/Finance/Transaction/DebitNote/DebitNoteController.js";

const router = express.Router();

router.use(authenticate);

router.get("/customers", getDebitNoteCustomers);
router.get("/revenue-accounts", getDebitNoteRevenueAccounts);
router.get("/cost-centers", getDebitNoteCostCenters);
router.get("/next-doc-no", getDebitNoteNextDocNo);
router.post("/post", postDebitNote);
router.get("/print", getDebitNotePrint);

// debit note CRUD
router.get("/", getDebitNote);
router.post("/", saveDebitNote);
router.delete("/", deleteDebitNote);

export default router;
