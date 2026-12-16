import { useCallback, useState } from "react";

export type Lookup = { id: string; name: string };

export type BalanceRow = {
  brId: string;
  docNo: string;
  date: string; // "DD-MM-YYYY"
  debit: string;
  credit: string;
  description: string;
};

export const emptyRow = (): BalanceRow => ({
  brId: "",
  docNo: "",
  date: "",
  debit: "",
  credit: "",
  description: "",
});

/* TODO: replace each body below with your API call */
export function useCSBeginningBalance() {
  const [loading] = useState(false);

  const fetchBranches = useCallback(async (): Promise<Lookup[]> => [], []);

  const fetchParties = useCallback(
    async (_coId: string): Promise<Lookup[]> => [],
    [],
  );

  const fetchBalances = useCallback(
    async (_coId: string, _partyId: string): Promise<BalanceRow[]> => [],
    [],
  );

  const saveBalances = useCallback(
    async (_coId: string, _partyId: string, _rows: BalanceRow[]) => {
      throw new Error("Save is not connected yet");
    },
    [],
  );

  const deleteBalances = useCallback(
    async (_coId: string, _partyId: string) => {
      throw new Error("Delete is not connected yet");
    },
    [],
  );

  const postBalances = useCallback(
    async (_coId: string, _partyId: string) => {
      throw new Error("Post is not connected yet");
    },
    [],
  );

  return {
    fetchBranches,
    fetchParties,
    fetchBalances,
    saveBalances,
    deleteBalances,
    postBalances,
    loading,
  };
}