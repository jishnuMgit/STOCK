import { Request, Response } from 'express';
import * as yearCloseService from "../../services/Tools/YearCloseService.js"
import { UserAudit } from "../../utils/UserAudit.js";

// User Audit screen name: the menu caption
const SCREEN_NAME = "Finance Year Close";

const ctx = (req: Request) => {
    const u = (req as any).user ?? {};
    const src = { ...(req.query as any), ...(req.body ?? {}) };
    return {
        coId: src.PstrCoID ?? u.coId ?? u.pstrCOID,
        userId: src.PstrUserID ?? u.userId ?? u.txtUserID,
        year: Number(src.PstrYear ?? u.year ?? u.PstrYear),
        ycMethod: src.ycMethod ?? u.ycMethod,
    };
};

// why the company's Year Closing Method or its Head Office stops the year close ("" = nothing does)
const methodProblem = (
    settings: Awaited<ReturnType<typeof yearCloseService.getClosingSettings>>,
    brId: string,
): string => {
    if (!['B', 'C'].includes(settings.lkpYearClosingMethod))
        return "Please set the 'Year Closing Method' through 'Administration->Company'";
    if (settings.lkpYearClosingMethod === 'B') return '';
    if (!settings.lkpHeadOfficeBranch)
        return "Please set the Head Office for a branch in 'Set Branch Info'";
    return brId === settings.lkpHeadOfficeBranch ? '' : "'Companywise' year close is done on the Head Office branch";
};

// GET /year-close/settings  -> the company's Year Closing Method and Head Office branch
export const getSettings = async (req: Request, res: Response) => {
    try {
        const coId = (req as any).user?.CoID ?? ctx(req).coId;
        res.json({ success: true, ...(await yearCloseService.getClosingSettings(coId)) });
    } catch (e: any) {
        res.status(500).json({ success: false, message: e.message });
    }
};

// GET /year-close/branches  (replaces FillCombos branch part)
export const getBranches = async (req: Request, res: Response) => {
    try {
        const { coId, userId } = ctx(req);
        const data = await yearCloseService.getBranches(coId, userId);
        res.json({ success: true, data });
    } catch (e: any) {
        res.status(500).json({ success: false, message: e.message });
    }
};

// GET /year-close/years?brId=01
export const getYears = async (req: Request, res: Response) => {
    try {
        const { coId } = ctx(req);
        const brId = String(req.query.brId || '');
        if (!brId) return res.status(400).json({ success: false, message: "Please select a 'Branch'" });
        const data = await yearCloseService.getYears(coId, brId);
        res.json({ success: true, data });
    } catch (e: any) {
        res.status(500).json({ success: false, message: e.message });
    }
};

// GET /year-close/validate?brId=01&year=2026
// errors  -> hard stop; warnings -> frontend asks "Continue?"
export const validate = async (req: Request, res: Response) => {
    try {
        const { coId, year: loginYear } = ctx(req);
        const brId = String(req.query.brId || '');
        const year = Number(req.query.year);

        const settings = await yearCloseService.getClosingSettings(coId);
        const ycMethod = settings.lkpYearClosingMethod;
        const problem = methodProblem(settings, brId);
        if (problem) return res.json({ success: false, message: problem });

        if (!brId) return res.json({ success: false, message: "Please select a 'Branch'" });
        if (!year) return res.json({ success: false, message: "Please select an 'Year'" });

        const status = await yearCloseService.getYearCloseStatusId(coId, brId, ycMethod);
        if (status === 'P')
            return res.json({
                success: false,
                message: "'Login Year' has permanently closed. So, you can't Save/Modify any document with this 'Year'",
            });

        if (year !== loginYear)
            return res.json({ success: false, message: 'You can close only current year' });

        if (!(await yearCloseService.isRPLAccountExist(coId)))
            return res.json({
                success: false,
                message: "Please Set the Retained Profit/(Loss) Account through 'Setting->Finance Setting'",
            });

        const warnings: string[] = [];

        if (await yearCloseService.isBGRecordExist(coId, loginYear)) {
            if (!(await yearCloseService.isBGTally(coId, brId)))
                warnings.push('GL. Beginning Balances are not tallying. Continue ?');
        }

        const nonPosted = await yearCloseService.getNonPostedDocCount(coId, brId, loginYear, ycMethod);
        if (nonPosted !== 0)
            warnings.push(`There are ${nonPosted} non posted document(s) , Continue ?.`);

        // original VB ignores the result (empty If block); kept for parity
        await yearCloseService.checkDocAccuracy(coId, year, brId);

        res.json({ success: true, warnings });
    } catch (e: any) {
        res.status(500).json({ success: false, message: e.message });
    }
};

// POST /year-close/apply   body: { brId, year, closingMethod: 'Temporary' | 'Final' }
export const apply = async (req: Request, res: Response) => {
    try {
        const { coId, userId, year: loginYear } = ctx(req);
        const { brId, year, closingMethod } = req.body;

        if (!brId || !year || !['Temporary', 'Final'].includes(closingMethod))
            return res.status(400).json({ success: false, message: 'Invalid request' });
        if (Number(year) !== loginYear)
            return res.status(400).json({ success: false, message: 'You can close only current year' });

        const settings = await yearCloseService.getClosingSettings(coId);
        const problem = methodProblem(settings, String(brId));
        if (problem) return res.status(400).json({ success: false, message: problem });

        const isFinal = closingMethod === 'Final';
        const statusText = isFinal ? 'Permanently Closed' : 'Temporarily Closed';
        const statusId = isFinal ? 'P' : 'T';

        const ok = await yearCloseService.applyYearClose({
            coId, userId, year: loginYear, brId, statusText, statusId,
        });

        if (!ok)
            return res.status(500).json({ success: false, message: 'Year not closed,try again' });

        // the Year Closing Method as the screen shows it, for the audit note
        const methodName = settings.methods.find((m) => m.lkpYearClosingMethod === settings.lkpYearClosingMethod)?.txtYearClosingMethod ?? '';

        // User Audit: only after the year is closed. There is no document, so no type; the year is the
        // Document No./Key ID. The user is the logged-in one. The year is already closed - an audit problem is only logged.
        try {
            await UserAudit(
                coId,
                String(loginYear),
                String(brId),
                null,
                String(loginYear),
                SCREEN_NAME,
                'S',
                (req as any).user.userId,
                `Year ${loginYear} of branch '${brId}' : ${statusText}; Year Closing Method : ${methodName}`
            );
        } catch (auditError: unknown) {
            console.error('UserAudit error (year close):', auditError);
        }

        // refresh ycMethod / status id (VB: GetYCMethod + GetYearCloseStatusID)
        const newYcMethod = await yearCloseService.getYCMethod(coId);
        const newStatusId =
            newYcMethod === 'C'
                ? await yearCloseService.getYearCloseStatusId(coId, brId, newYcMethod)
                : null;

        res.json({ success: true, message: 'Year closed', ycMethod: newYcMethod, yearCloseStatusId: newStatusId });
    } catch (e: any) {
        res.status(500).json({ success: false, message: e.message });
    }
};