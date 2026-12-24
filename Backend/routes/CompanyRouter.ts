import express from "express";
import {
  getCompanies,
  getCompany,
  saveCompany,
  deleteCompany,  
  getYearClosingMethods,
} from "../controller/CompanyController.js";
import { authenticate } from "../middleware/authMiddleware.js";


const router = express.Router();

router.get("/", getCompanies);
router.get("/year-closing-methods", getYearClosingMethods); // before "/:id"
router.get("/:id", getCompany);
// save and delete need a login (the audit says who did it); the lists stay open, the Login page reads them
router.post("/", authenticate, saveCompany);
router.delete("/:id", authenticate, deleteCompany);

export default router;
