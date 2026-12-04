import React from "react";
import type { ReceiptRow, TableField } from "./types";

interface MatchTableProps {
  rows: ReceiptRow[];

  handleRowChange: (
    rowIndex: number,
    field: keyof ReceiptRow,
    value: string | number | boolean,
  ) => void;

  tableRefs: React.MutableRefObject<Record<string, HTMLElement | null>>;

  handleTableKeyDown: (
    event: React.KeyboardEvent,
    rowIndex: number,
    field: TableField,
  ) => void;
}

const MatchTable: React.FC<MatchTableProps> = ({
  rows,
  handleRowChange,
  tableRefs,
  handleTableKeyDown,
}) => {
  const tableInputClass = `
    h-[27px]
    w-full
    border-0
    bg-transparent
    px-2
    text-[13px]
    text-slate-700
    outline-none
    focus:bg-white
    focus:ring-0
  `;

  // Read-only cells: filled from the selected document, not editable
  const readOnlyClass = `${tableInputClass} cursor-default bg-slate-50 focus:bg-slate-50`;

  return (
    <div
      className="
        mx-6.75
        border
        border-[#bce8d2]
        max-[900px]:mx-2
      "
    >
      <table id="tblMatch" className="w-full table-fixed border-collapse">
        <thead className="bg-[#e8f8ef]">
          <tr>
            <th
              id="txtBrID"
              className="w-[5%] text-left border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Br. ID
            </th>

            <th
              id="dtpDate"
              className="w-[10%] text-left border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Date
            </th>

            <th
              id="txtDocumentNo"
              className="w-[12%] text-left border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Document No.
            </th>

            <th
              id="txtDescription"
              className="w-auto text-left border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Description
            </th>

            <th
              id="txtDocumenAmount"
              className="text-right w-[10%] border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Document Amt.
            </th>

            <th
              id="txtDebit"
              className="w-[10%] text-right border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Debit Amt.
            </th>

            <th
              id="txtCredit"
              className="w-[10%] text-right border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Credit Amt.
            </th>

            <th
              id="chkMatch"
              className="w-[6%] text-center border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Match
            </th>

            <th
              id="txtMatchAmt"
              className="w-[10%] text-right border border-[#bce8d2] font-semibold px-1 py-1.25"
            >
              Match Amt
            </th>
          </tr>
        </thead>

        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row.id} className="h-6.75">
              {/* BR ID (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtBrID" : undefined}
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-brId`] = element;
                  }}
                  className={readOnlyClass}
                  value={row.brId}
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* DATE (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "dtpDate" : undefined}
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-date`] = element;
                  }}
                  className={readOnlyClass}
                  value={row.date}
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* DOCUMENT NO (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtDocNo." : undefined}
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-docNo`] = element;
                  }}
                  className={readOnlyClass}
                  value={row.docNo}
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* DESCRIPTION (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtDescription" : undefined}
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-description`] = element;
                  }}
                  className={readOnlyClass}
                  value={row.description}
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* DOCUMENT AMOUNT (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtDocumenAmount" : undefined}
                  type="number"
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-docAmt`] = element;
                  }}
                  className={`${readOnlyClass} text-right`}
                  value={row.docAmount === 0 ? "" : row.docAmount}
                  placeholder="0.00"
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* DEBIT (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtDebit" : undefined}
                  type="number"
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-debit`] = element;
                  }}
                  className={`${readOnlyClass} text-right`}
                  value={row.debit === 0 ? "" : row.debit}
                  placeholder="0.00"
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* CREDIT (read-only) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtCredit" : undefined}
                  type="number"
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-credit`] = element;
                  }}
                  className={`${readOnlyClass} text-right`}
                  value={row.credit === 0 ? "" : row.credit}
                  placeholder="0.00"
                  readOnly
                  tabIndex={-1}
                />
              </td>

              {/* MATCH (editable) */}
              <td className="border border-[#bce8d2] p-0 text-center">
                <input
                  id={rowIndex === 0 ? "chkMatch" : undefined}
                  type="checkbox"
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-match`] = element;
                  }}
                  checked={row.match}
                  onChange={(event) =>
                    handleRowChange(rowIndex, "match", event.target.checked)
                  }
                  onKeyDown={(event) =>
                    handleTableKeyDown(event, rowIndex, "match")
                  }
                  className="
                    h-3.75
                    w-3.75
                    accent-[#72c99a]
                  "
                />
              </td>

              {/* MATCH AMOUNT (editable only when the row is ticked) */}
              <td className="border border-[#bce8d2] p-0">
                <input
                  id={rowIndex === 0 ? "txtMatchAmt" : undefined}
                  type="number"
                  ref={(element) => {
                    tableRefs.current[`${rowIndex}-matchAmount`] = element;
                  }}
                  className={`${tableInputClass} text-right`}
                  value={row.matchAmount === 0 ? "" : row.matchAmount}
                  placeholder="0.00"
                  step="0.01"
                  disabled={!row.match}
                  onChange={(event) =>
                    handleRowChange(
                      rowIndex,
                      "matchAmount",
                      event.target.value === ""
                        ? 0
                        : Number(event.target.value),
                    )
                  }
                  onKeyDown={(event) =>
                    handleTableKeyDown(event, rowIndex, "matchAmount")
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default MatchTable;
