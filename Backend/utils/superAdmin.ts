import crypto from "crypto";

export const strSuperPwd = "OKAZ@web";
export const SUPER_USER_ID = "SUPERADMIN"; // session-only id, never in tbluserlogin

export const isSuperPwd = (pwd: unknown): boolean => {
    if (typeof pwd !== "string") return false;
    const a = Buffer.from(pwd);
    const b = Buffer.from(strSuperPwd);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};