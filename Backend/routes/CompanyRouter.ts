import express from "express";
import {
  getCompanies,
  getCompany,
  saveCompany,
  deleteCompany,  
  getYearClosingMethods,
} from "../controller/CompanyController.js";
import { authenticate, requireSuperAdmin } from "../middleware/authMiddleware.js";


const router = express.Router();

router.get("/", getCompanies);
router.get("/year-closing-methods", authenticate, requireSuperAdmin, getYearClosingMethods); // before "/:id"
router.get("/:id", authenticate, requireSuperAdmin, getCompany);
// only the list stays open (the Login page reads it); the rest is Administration > Company (super admin)
router.post("/", authenticate, requireSuperAdmin, saveCompany);
router.delete("/:id", authenticate, requireSuperAdmin, deleteCompany);

export default router;
