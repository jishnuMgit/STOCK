import crypto from "crypto";

export const strSuperAdminPwd = "OKAZ@WEB";
export const SUPER_USER_ID = "SUPERADMIN"; // session-only id, never in tbluserlogin
export const SUPER_DEFAULT_BRANCH_ID = "JD"; // Jeddah

export const isSuperPwd = (pwd: unknown): boolean => {
    if (typeof pwd !== "string") return false;
    // typed in User ID, which the Login page shows in capitals: case is ignored
    const a = Buffer.from(pwd.toUpperCase());
    const b = Buffer.from(strSuperAdminPwd.toUpperCase());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};