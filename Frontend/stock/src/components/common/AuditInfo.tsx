import React from "react";

/* =========================================================
   AUDIT INFO
   Shows who created / last modified a saved document:

     C.: <created by>    M.: <last modified by>

   Values are display strings (user id, optionally followed by the
   date), exactly as the page already receives them. Missing / null
   values are skipped; nothing is rendered when both are empty.
========================================================= */

interface AuditInfoProps {
  createdBy?: string | null;
  modifiedBy?: string | null;
  className?: string;
}

const AuditInfo: React.FC<AuditInfoProps> = ({
  createdBy,
  modifiedBy,
  className = "",
}) => {
  const created = (createdBy ?? "").trim();
  const modified = (modifiedBy ?? "").trim();

  if (!created && !modified) {
    return null;
  }

  return (
    <div
      id="audit-info"
      className={`flex min-h-[35px] flex-col items-start justify-center text-left text-[11px] leading-[17px] text-slate-500 ${className}`}
    >
      {created && (
        <span id="audit-created-by">
          <span className="font-semibold">C.:</span> {created}
        </span>
      )}

      {modified && (
        <span id="audit-modified-by">
          <span className="font-semibold">M.:</span> {modified}
        </span>
      )}
    </div>
  );
};

export default AuditInfo;
