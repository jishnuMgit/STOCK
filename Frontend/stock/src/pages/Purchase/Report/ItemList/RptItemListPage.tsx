import React, { useEffect, useMemo, useState } from "react";
import ReportPreview from "../../../../components/common/ReportPreview";
import { buildItemListPdf } from "../../../../components/Purchase/Report/RptItemList/RptItemListPdf";
import {
  buildHtml,
  printItemListReport,
  type PrintReport,
} from "../../../../components/Purchase/Report/RptItemList/RptItemListRpt";
import type { PairSelectOption } from "../../../../components/common/CustomLinkedPairSelect";
import { CustomRadio, RadioPanel } from "../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FilterRow,
  PairFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useWindowActiveRef } from "../../../../components/Mdi/WindowContext";

type Option = { value: string; label: string };

type Branch = { brId: string; brName: string };
type Group = { groupId: string; groupName: string };
type Item = { itemId: string; itemName: string; groupId?: string };

type ItemListRequest = {
  allBranches: boolean;
  branchId: string;
  allGroups: boolean;
  groupId: string;
  itemMode: number;
  itemId: string;
  fromItemId: string;
  toItemId: string;
  status: number;
  salesBelowCost: boolean;
};

const API = `${import.meta.env.VITE_API_URL}/RptItemList`;

// Sends the login cookie, and the company / user kept at sign-in as a stopgap
// (the server uses its session first and only falls back to these).
const apiFetch = (url: string, init: RequestInit = {}) => {
  const coId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const sep = url.includes("?") ? "&" : "?";

  return fetch(
    `${url}${sep}coId=${encodeURIComponent(coId)}&userId=${encodeURIComponent(userId)}`,
    { credentials: "include", ...init },
  );
};

// ---- two-column lookup list (Item ID | Item Name, like the grid lookups) ----
type ItemOption = Option & { id: string; name: string };

// one record as the two boxes of the pair filter: "ID | Name" in the ID box, "Name | ID" in the Name box
const toPairOptions = (list: ItemOption[]): PairSelectOption[] =>
  list.map((o) => ({ value: o.value, firstLabel: o.id, secondLabel: o.name }));
// the Name box's list, in name order (the ID box's list keeps the ID order of the server)
const byName = (options: PairSelectOption[]) => [...options].sort((a, b) => a.secondLabel.localeCompare(b.secondLabel));

type RptItemListPageProps = {
  onClose?: () => void;
};

const RptItemListPage: React.FC<RptItemListPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [groupsById, setGroupsById] = useState<Group[]>([]);
  const [itemsById, setItemsById] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);

  // rdgReportFile (inside the Print Preview): what Download saves

  // print preview: shown after Print. Print there sends it to the printer,
  // Download saves the "Report File" choice
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    request: ItemListRequest;
  } | null>(null);

  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<ItemOption | null>(null); // lkpBranch

  const [statusMode, setStatusMode] = useState("Active items"); // rdgItemStatus

  // VB Activated: All Category, All Item
  const [groupMode, setGroupMode] = useState("All Item Groups"); // rdgCategory
  const [groupId, setGroupId] = useState<string | null>(null); // lkpItemGroupID / Name
  const [salesBelowCost, setSalesBelowCost] = useState(false); // chkSalesBelowCost

  const [itemMode, setItemMode] = useState("All Items"); // rdgItem
  const [itemId, setItemId] = useState<string | null>(null); // lkpItemID / Name
  const [fromItem, setFromItem] = useState<ItemOption | null>(null); // lkpItemIDFrom
  const [toItem, setToItem] = useState<ItemOption | null>(null); // lkpItemIDTo

  // Enter moves on like Tab; after a pick from a list the cursor goes on (the common template's boxes do it)
  const handleEnterAsTab = useEnterAsTab();

  // ------------------------------------------------------------
  // OPTIONS FROM THE SERVER
  // ------------------------------------------------------------
  const collator = useMemo(
    () => new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }),
    [],
  );

  const uniqueBy = <T,>(list: T[], key: (t: T) => string): T[] => {
    const seen = new Set<string>();
    return list.filter((x) => {
      const k = key(x);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  const branchOptions: ItemOption[] = useMemo(
    () =>
      branches.map((b) => ({
        value: b.brId,
        label: b.brName,
        id: b.brId,
        name: b.brName,
      })),
    [branches],
  );

  // lkpItemGroupID: by id / lkpItemGroupName: by name
  const groupIdOptions: ItemOption[] = useMemo(
    () =>
      uniqueBy(groupsById, (g) => g.groupId)
        .sort((a, b) => collator.compare(a.groupId, b.groupId))
        .map((g) => ({
          value: g.groupId,
          label: g.groupId,
          id: g.groupId,
          name: g.groupName,
        })),
    [groupsById, collator],
  );

  // the item lookups only list the items of the selected Item Group
  const groupFilter = groupMode === "One Item Group" && groupId ? groupId : null;

  const scopedItemsById = useMemo(
    () =>
      groupFilter ? itemsById.filter((i) => i.groupId === groupFilter) : itemsById,
    [itemsById, groupFilter],
  );
  // lkpItemID: by id / lkpItemName: by name (each item once)
  const itemIdOptions: ItemOption[] = useMemo(
    () =>
      uniqueBy(scopedItemsById, (i) => i.itemId)
        .sort((a, b) => collator.compare(a.itemId, b.itemId))
        .map((i) => ({
          value: i.itemId,
          label: i.itemId,
          id: i.itemId,
          name: i.itemName,
        })),
    [scopedItemsById, collator],
  );

  const handleGroupChange = (nextGroupId: string | null) => {
    setGroupId(nextGroupId);

    if (groupMode !== "One Item Group" || !nextGroupId) return;

    const nextGroupItems = itemsById.filter(  
      (item) => item.groupId === nextGroupId,
    );
    const hasItem = (id: string | null | undefined) =>
      !id || nextGroupItems.some((item) => item.itemId === id);

    setItemId((id) => (hasItem(id) ? id : null));
    setFromItem((item) => (hasItem(item?.value) ? item : null));
    setToItem((item) => (hasItem(item?.value) ? item : null));
  };

  // the pair boxes' lists
  const groupPairOptions = useMemo(() => toPairOptions(groupIdOptions), [groupIdOptions]);
  const groupNamePairOptions = useMemo(() => byName(groupPairOptions), [groupPairOptions]);
  const itemPairOptions = useMemo(() => toPairOptions(itemIdOptions), [itemIdOptions]);
  const itemNamePairOptions = useMemo(() => byName(itemPairOptions), [itemPairOptions]);

  const canUseAllBranches = branches.length > 1;

  // ------------------------------------------------------------
  // LOAD THE LOOKUPS (VB FillCombos)
  // ------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await apiFetch(`${API}/lookups`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          notify.error(data.message || "Failed to load the lookups");
          return;
        }
        if (cancelled) return;

        const list = data.branches as Branch[];
        setBranches(list);
        setGroupsById(data.groupsById as Group[]);
        setItemsById(data.itemsById as Item[]);
        // the first branch is the default
        setBranch(
          list[0]
            ? {
              value: list[0].brId,
              label: list[0].brName,
              id: list[0].brId,
              name: list[0].brName,
            }
            : null,
        );
      } catch {
        if (!cancelled) notify.error("Failed to load the lookups");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // ------------------------------------------------------------
  // VB ValidateMe: returns the request, or null after showing the message
  // ------------------------------------------------------------
  const buildRequest = (): ItemListRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const oneGroup = groupMode === "One Item Group";

    if (oneBranch && !branch) {
      notify.warning("Please select 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return null;
    }
    if (oneGroup && !groupId) {
      notify.warning("Please select 'Item Group'");
      document.getElementById("lkpItemGroupID")?.focus();
      return null;
    }
    if (itemMode === "One Item" && !itemId) {
      notify.warning("Please select 'Item ID'");
      document.getElementById("lkpItemID")?.focus();
      return null;
    }
    if (itemMode === "Range Item") {
      if (!fromItem) {
        notify.warning("Please select 'Item ID From'");
        document.getElementById("lkpFromItem")?.focus();
        return null;
      }
      if (!toItem) {
        notify.warning("Please select 'Item ID To'");
        document.getElementById("lkpToItem")?.focus();
        return null;
      }
    }

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      allGroups: !oneGroup,
      groupId: oneGroup ? (groupId ?? "") : "",
      itemMode: { "One Item": 0, "Range Item": 1, "All Items": 2 }[itemMode] ?? 2,
      itemId: itemMode === "One Item" ? (itemId ?? "") : "",
      fromItemId: itemMode === "Range Item" ? (fromItem?.value ?? "") : "",
      toItemId: itemMode === "Range Item" ? (toItem?.value ?? "") : "",
      status: { "Active items": 0, "Inactive items": 1 }[statusMode] ?? 0,
      salesBelowCost,
    };
  };

  // the cursor starts in the Branch box on loading (green outline)
  useEffect(() => {
    document.getElementById("lkpBranch")?.focus();
  }, []);

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (request: ItemListRequest): Promise<Blob | null> => {
    const res = await apiFetch(`${API}/excel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    // an error comes back as JSON, the file as a blob
    if (!res.ok) {
      let message = "Could not create the Excel file";
      try {
        const data = await res.json();
        message = data.message || message;
      } catch {
        // not JSON: the server has no /excel route (404) or crashed (500)
        message =
          res.status === 404
            ? "Excel is not available: the /excel route was not found (404)"
            : `Could not create the Excel file (error ${res.status})`;
      }
      notify.error(message);
      return null;
    }

    return res.blob();
  };

  // ------------------------------------------------------------
  // PRINT (VB cmdPrint_Click): validates, gets the report and shows the
  // Print Preview (Print = printer, Download = Excel / PDF file)
  // ------------------------------------------------------------
  const handlePrint = async () => {
    if (printing || preview) return;

    const request = buildRequest();
    if (!request) return;

    setPrinting(true);
    try {
      const res = await apiFetch(`${API}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        notify.error(data.message || "Could not prepare the report");
        return;
      }

      setPreview({ report: data.report, fileBase: data.fileBase, request });
    } catch {
      notify.error("Could not prepare the report");
    } finally {
      setPrinting(false);
    }
  };

  const handleClose = () => {
    setBranchMode("One Branch");
    setBranch(branchOptions[0] ?? null);
    setStatusMode("Active items");
    setGroupMode("All Item Groups");
    setGroupId(null);
    setSalesBelowCost(false);
    setItemMode("All Items");
    setItemId(null);
    setFromItem(null);
    setToItem(null);
    setPreview(null);
    if (onClose) onClose();
    else window.history.back();
  };

  // Alt+P prints, Alt+C closes (Ctrl+P / Ctrl+L of the old form clash with the
  // browser). Re-attached every render so it always sees the latest state.
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (preview) {
        if (event.key === "Escape") setPreview(null);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === "KeyP") {
        event.preventDefault();
        handlePrint();
      } else if (event.code === "KeyC") {
        event.preventDefault();
        handleClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // VB rdgItem_SelectedIndexChanged: the item boxes are cleared
  const chooseItemMode = (mode: string) => {
    setItemMode(mode);
    setItemId(null);
    setFromItem(null);
    setToItem(null);
  };

  return (
        <div className="w-full h-full bg-white flex justify-center items-start">
<div className="w-240">
    <ReportForm wide
      title="Item List"
      onKeyDown={handleEnterAsTab}
      cellFocus
      overlay={
        // the Print Preview (after Print)
        preview && (
          <ReportPreview
            showClose={false}
            html={buildHtml(preview.report)}
            fileBase={preview.fileBase}
            onPrint={() => printItemListReport(preview.report)}
            buildPdf={() => buildItemListPdf(preview.report)}
            fetchExcel={() => fetchExcel(preview.request)}
            onClose={() => setPreview(null)}
          />
        )
      }
    >
      {messageDialog}
      <BranchFilter
        mode={branchMode}
        onModeChange={setBranchMode}
        options={branchOptions}
        value={branch}
        onChange={(option) =>
          setBranch(option ? (branchOptions.find((b) => b.value === option.value) ?? null) : null)
        }
        allDisabled={!canUseAllBranches}
      />

      {/* Status */}
    <div className="absolute -right-3">
        <FilterRow
        panel={
          <RadioPanel id="rdgItemStatus" className="h-17.5 w-35">
            {["Active items", "Inactive items"].map((label) => (
              <CustomRadio
                key={label}
                name="rdgItemStatus"
                value={label}
                label={label}
                checked={statusMode === label}
                onChange={() => setStatusMode(label)}
              />
            ))}
          </RadioPanel>
        }
      />
    </div>

      {/* Item Group (rdgCategory) */}
      <PairFilter
        name="Item Group"
        mode={groupMode}
        onModeChange={(mode) => {
          setGroupMode(mode);
          if (mode === "All Item Groups") setGroupId(null);
        }}
        options={groupPairOptions}
        nameOptions={groupNamePairOptions}
        value={groupId ?? ""}
        onChange={(id) => handleGroupChange(id || null)}
        ids={{ radio: "rdgCategory", first: "lkpItemGroupID", second: "lkpItemGroupName" }}
        // the same box widths as the Item row below: the two ID boxes and the two Name boxes start and end together,
        // and the Name boxes end where Active / Inactive and Sales Below Cost end (200 + 5 + 440)
        firstWidth={142}
        secondWidth={602}
        aside={
          <label
            htmlFor="chkSalesBelowCost"
            className="flex h-7.5 cursor-pointer items-center absolute right-3 top-60 gap-2 rounded-sm border border-gray-300 bg-white px-2 text-[14px] whitespace-nowrap text-[#172b43] select-none focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-green-600"
          >
            <input
              id="chkSalesBelowCost"
              type="checkbox"
              checked={salesBelowCost}
              onChange={(event) => setSalesBelowCost(event.target.checked)}
              className="h-4 w-4 accent-[#4ade80]"
            />
            Sales Below Cost
          </label>
        }
      />

      {/* Item */}
      <PairFilter
        name="Item"
        mode={itemMode}
        onModeChange={chooseItemMode}
        options={itemPairOptions}
        nameOptions={itemNamePairOptions}
        value={itemId ?? ""}
        onChange={(id) => setItemId(id || null)}
        // an Item ID can be long (ACCSS-1.5MM-CABLE)
        // the Item lookup: the same box widths as the Item Enquiry (ID 228 px, Name 516 px); the form is widened to fit
        firstWidth={228}
        secondWidth={516}
        range={{
          from: fromItem?.value ?? "",
          to: toItem?.value ?? "",
          onFromChange: (id) => setFromItem(id ? (itemIdOptions.find((o) => o.value === id) ?? null) : null),
          onToChange: (id) => setToItem(id ? (itemIdOptions.find((o) => o.value === id) ?? null) : null),
        }}
      />

      <ReportPrintRow onPrint={handlePrint} disabled={loading || printing} />
    </ReportForm></div></div>
  );
};

export default RptItemListPage;
