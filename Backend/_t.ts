import pool from "./DB/db.js";
import * as cu from "./controller/CustomerController.js";
import * as su from "./controller/Finance/Setup/Supplier/SupplierController.js";
import { getUserAuditListService } from "./services/SecurityServices/userAuditService.js";

// every query goes through one client; the code's own BEGIN/COMMIT become savepoints; all rolled back at the end
const real = await pool.connect();
const q = real.query.bind(real);
await q("BEGIN");
const map: Record<string, string> = { BEGIN: "SAVEPOINT s", COMMIT: "RELEASE SAVEPOINT s", ROLLBACK: "ROLLBACK TO SAVEPOINT s" };
(pool as any).query = (s: string, v?: unknown[]) => q(s, v as any);
(pool as any).connect = async () => ({ query: (s: string, v?: unknown[]) => q(map[s] ?? s, v as any), release() {} });

const call = async (fn: any, body: any, id?: string) => {
  let out = "";
  const res: any = { status(c: number) { this.c = c; return this; }, json(j: any) { out = `${this.c} ${j.message}`; return this; } };
  await fn({ user: { CoID: "01", userId: "ADMIN" }, headers: { "x-year": "2026" }, body, params: { csAccountId: id } }, res);
  return out;
};
const count = async () => Number((await q("select count(*) n from dbo.tbluseraudit")).rows[0].n);
try {
  for (const [label, c, cs, sfx, create, update, del] of [
    ["Customer", cu, "C", "60", cu.createCustomer, cu.updateCustomer, cu.deleteCustomer],
    ["Supplier", su, "S", "40", su.createSupplier, su.updateSupplier, su.deleteSupplier],
  ] as any[]) {
    const s = (await q("select * from dbo.tblaccountcs where fcoid='01' and fcs=$1 order by fcsaccountid limit 1", [cs])).rows[0];
    const id = String(s.fcsaccountid).slice(0, 2) + "998";
    const body = { csAccountId: id, gAccountId: s.fgaccountid, csAccountType: cs, csAccountTypeDet: s.fcsdet, accountName: `AUDIT TEST ${label}`, brId: s.fbrid ?? "JD", countryId: s.fcountryid };
    console.log(label, "S:", await call(create, body));
    console.log(label, "M:", await call(update, { ...body, accountName: `AUDIT TEST ${label} 2` }, id));
    console.log(label, "D:", await call(del, {}, id));
    const n = await count();
    console.log(label, "failed save:", await call(create, { ...body, csAccountId: s.fcsaccountid }), "| delete missing:", await call(del, {}, id), "| new audit rows:", (await count()) - n);
  }
  const today = new Date().toISOString().slice(0, 10);
  const rows = await getUserAuditListService({ PstrCoID: "01", lkpUserID: "*", lkpAction: "*", dtpFromDate: "2026-01-01", dtpToDate: today, PstrUserID: "ADMIN" });
  for (const r of rows.filter((r) => /AUDIT TEST/.test(r.fnote ?? "")))
    console.log([r.fyear, r.fbrid, r.fdocno, r.fscreenname, r.faction, r.fuserid, r.fuserdate, r.fnote].join(" | "));
} finally {
  await q("ROLLBACK"); real.release();
  console.log("left behind:", (await q("select count(*) n from dbo.tblaccountcs where fcsaccountname like 'AUDIT TEST%'").catch(() => ({ rows: [{ n: "n/a" }] }))).rows[0].n);
  await pool.end();
}
