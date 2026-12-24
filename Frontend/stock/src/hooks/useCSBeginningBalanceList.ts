import { useCallback, useState } from "react";

import { ApiError } from "./useCSBeginningBalance";
import type { PrintReport } from "../components/Transaction/CSBeginningBalanceList/RptCSBeginningBalanceList";

/* =========================================================
   C/S BEGINNING BALANCE LIST: the print and the Excel file (/CSBeginningBalanceList)
========================================================= */

const api = import.meta.env.VITE_API_URL;

// lkpCSAccountID "" = all the customers / suppliers
const post = (path: string, rdgCS: "C" | "S", lkpCSAccountID: string) =>
  fetch(`${api}/CSBeginningBalanceList/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ PstrCoID: localStorage.getItem("PstrCoID") ?? "", rdgCS, lkpCSAccountID }),
  });

export const useCSBeginningBalanceList = () => {
  const [loading, setLoading] = useState(false);

  const fetchPrint = useCallback(async (rdgCS: "C" | "S", lkpCSAccountID: string): Promise<PrintReport> => {
    setLoading(true);
    try {
      const response = await post("printBeginningBalanceList", rdgCS, lkpCSAccountID);
      const result = await response.json();
      if (!response.ok || !result.success) throw new ApiError(result.message, result.field);
      return { ...result.header, rows: result.data } as PrintReport;
    } finally {
      setLoading(false);
    }
  }, []);

  // the Excel file of the Print Preview, made by the server
  const fetchExcelFile = useCallback(async (rdgCS: "C" | "S", lkpCSAccountID: string): Promise<Blob> => {
    const response = await post("downloadBeginningBalanceListExcel", rdgCS, lkpCSAccountID);

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new ApiError(result?.message || "Could not create the Excel file");
    }

    return response.blob();
  }, []);

  return { loading, fetchPrint, fetchExcelFile };
};
