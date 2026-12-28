import { Router } from 'express';
import * as yearCloseController from '../../controller/Tools/YearCloseController.js';
import { authenticate } from '../../middleware/authMiddleware.js';

const router = Router();

router.use(authenticate);

router.get('/settings', yearCloseController.getSettings);
router.get('/branches', yearCloseController.getBranches);
router.get('/years', yearCloseController.getYears);
router.get('/validate', yearCloseController.validate);
router.post('/apply', yearCloseController.apply);

export default router;