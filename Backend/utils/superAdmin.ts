import crypto from "crypto";

export const strSuperAdminPwd = "OKAZ@WEB";
export const SUPER_USER_ID = "ADMIN"; // same id as the ADMIN user, so it does NOT identify a super admin session
export const SUPER_DEFAULT_BRANCH_ID = "JD"; // Jeddah

/* What marks a super admin session: the version digit of its session token. uuidv4() always
   writes 4 there, a super admin token has 8. Check the token as stored in the database */
const MARK_AT = 14;
const SUPER_MARK = "8";

export const toSuperSessionToken = (uuid: string): string =>
    uuid.slice(0, MARK_AT) + SUPER_MARK + uuid.slice(MARK_AT + 1);

export const isSuperSessionToken = (storedToken: string): boolean =>
    storedToken[MARK_AT] === SUPER_MARK;

export const isSuperPwd = (pwd: unknown): boolean => {
    if (typeof pwd !== "string") return false;
    // case is ignored
    const a = Buffer.from(pwd.toUpperCase());
    const b = Buffer.from(strSuperAdminPwd.toUpperCase());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};