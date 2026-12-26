import React, { useEffect, useRef, useState } from "react";
import Select, {
  type StylesConfig,
  type SingleValue,
} from "react-select";
import Header from "../../components/common/Header";
import selectComponents from "../../components/common/selectComponents";
import { useCtrlShortcuts } from "../../hooks/useCtrlShortcuts";
import { useConfirmModal } from "../../hooks/useConfirmModal";
import { useMessageModal } from "../../hooks/useMessageModal";
import TransactionActions from "../../components/common/TransactionActions";
import SearchPopup from "../../components/common/SearchPopup";
import ImageUploadBox from "../../components/common/ImageUploadBox";
import { apiFetch } from "../../utils/session";
import { HiOutlineDotsHorizontal, HiOutlineFolder } from "react-icons/hi";
type Option = {
  value: string;
  label: string;
};

type CompanyData = {
  fCoID: string;
  fCoName?: string | null;
  fCoName_AR?: string | null;
  fCoName_Short?: string | null;
  fCoName_QR?: string | null;
  fCoVATNo?: string | null;
  fCoVATNo_AR?: string | null;
  fBG2ARAP?: string | null;
  fYCMethod?: string | null;
  fCoLogo?: string | null;
  fCoStamp?: string | null;
  fCoSignature?: string | null;
  fZATCAFilePath?: string | null;
};

const API = `${import.meta.env.VITE_API_URL}/companies`;
const ZATCA_FILE_PATH_API = `${import.meta.env.VITE_API_URL}/zatca-file-path`;
const DEFAULT_ZATCA_PATH = "C:\\";

type FolderListing = {
  current: string;
  parent: string | null;
  folders: { name: string; path: string }[];
};

const zatcaPathApi = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(`${ZATCA_FILE_PATH_API}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    throw new Error(`Unexpected response from ${ZATCA_FILE_PATH_API}${path} (${res.status})`);
  }
  const json = await res.json();
  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Request failed (${res.status})`);
  }
  return json as T;
};

// Enter key moves focus in this order
const FIELD_ORDER = [
  "txtCoID",
  "txtCoName",
  "txtCoName_AR",
  "txtCoName_Short",
  "txtCoName_QR",
  "txtCoVATNo",
  "txtCoVATNo_AR",
  "lkpYearClosingMethod",
  "txtZATCADocumentPath",
  "btnSave",
];

const CompanyPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal("Company");

  // ============================================================
  // STATE
  // ============================================================

  const [txtCoID, setCoID] = useState("");
  const [txtCoName, setCoName] = useState("");
  const [txtCoName_AR, setCoName_AR] = useState("");
  const [txtCoName_Short, setCoName_Short] = useState("");
  const [txtCoName_QR, setCoName_QR] = useState("");
  const [txtCoVATNo, setCoVATNo] = useState("");
  const [txtCoVATNo_AR, setCoVATNo_AR] = useState("");

  const [lkpBG2ARAP, setBG2ARAP] = useState<Option | null>(null);

  const [lkpYearClosingMethod, setYearClosingMethod] =
    useState<Option | null>(null);

  const [yearClosingMethodOptions, setYearClosingMethodOptions] =
    useState<Option[]>([]);
const [logoImg, setLogoImg] = useState<string | null>(null);
const [sealImg, setSealImg] = useState<string | null>(null);
const [signImg, setSignImg] = useState<string | null>(null);
  const [zatcaFilePath, setZatcaFilePath] = useState(DEFAULT_ZATCA_PATH);
  const [zatcaPathLoading, setZatcaPathLoading] = useState(false);
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [folderListing, setFolderListing] = useState<FolderListing | null>(null);
  const [folderPickerLoading, setFolderPickerLoading] = useState(false);
  // empty = new record, filled = editing an existing record
  const [originalCoID, setOriginalCoID] = useState("");
  const [saving, setSaving] = useState(false);

  // ============================================================
  // OPTIONS
  // ============================================================

  const bg2ARAPOptions: Option[] = [
    { value: "Yes", label: "Yes" },
    { value: "No", label: "No" },
  ];

  // ============================================================
  // INPUT STYLE
  // ============================================================

  const inputClass = "w-full input-style";

  const smallInputClass = "w-[50%] input-style";

  // ============================================================
  // REACT SELECT STYLE
  // ============================================================

  const selectStyles1: StylesConfig<Option, false> = {
    control: (base, state) => ({
      ...base,
      minHeight: "30px",
      height: "30px",
      width: "25%",
      border: "1px solid #d1d5db",
      borderRadius: "4px",
      boxShadow: "none",
      backgroundColor: state.isFocused ? "#eefbf4" : "#ffffff",
      fontSize: "14px",
      cursor: "pointer",

      "&:hover": {
        borderColor: "#9fdfbc",
      },
    }),

    valueContainer: (base) => ({
      ...base,
      height: "23px",
      minHeight: "23px",
      padding: "0 6px",
    }),

    singleValue: (base) => ({
      ...base,
      margin: 0,
      color: "#374151",
      fontSize: "14px",
    }),

    placeholder: (base) => ({
      ...base,
      margin: 0,
      color: "#808080",
      fontSize: "14px",
    }),

    input: (base) => ({
      ...base,
      margin: 0,
      padding: 0,
      fontSize: "14px",
      color: "#374151",
    }),

    indicatorsContainer: (base) => ({
      ...base,
      height: "23px",
    }),

    dropdownIndicator: (base) => ({
      ...base,
      padding: "2px 4px",
      color: "#aeb8c2",

      "&:hover": {
        color: "#808080",
      },
    }),

    indicatorSeparator: () => ({
      display: "none",
    }),

    menu: (base) => ({
      ...base,
      zIndex: 9999,
      marginTop: "2px",
      fontSize: "14px",
      borderRadius: "2px",
      overflow: "hidden",
    }),

    menuList: (base) => ({
      ...base,
      padding: 0,
      maxHeight: "266px",
    }),

    option: (base, state) => ({
      ...base,
      padding: "5px 8px",
      fontSize: "14px",
      color: "#374151",
      cursor: "pointer",

      backgroundColor: state.isSelected
        ? "#dff5e9"
        : state.isFocused
          ? "#eefbf4"
          : "#ffffff",

      "&:active": {
        backgroundColor: "#dff5e9",
      },
    }),
  };

  // ============================================================
  // LOAD OPTIONS
  // ============================================================

  useEffect(() => {
    let cancelled = false;
    const PstrCoID = localStorage.getItem("PstrCoID") ?? "";

    if (!PstrCoID) {
      return;
    }

    const loadYearClosingMethods = async () => {
      try {
        const res = await apiFetch(
          `${API}/year-closing-methods?PstrCoID=${encodeURIComponent(PstrCoID)}`,
        );
        const data = await res.json();
        if (!res.ok || !data.success) {
          notify.error(data.message || "Failed to load year closing methods");
          return;
        }
        if (cancelled) return;

        setYearClosingMethodOptions(
          data.methods.map((method: { value: string; label: string }) => ({
            value: method.value,
            label: method.label,
          })),
        );
      } catch {
        if (!cancelled) notify.error("Failed to load year closing methods");
      }
    };

    loadYearClosingMethods();
    return () => {
      cancelled = true;
    };
  }, []);

  // ============================================================
  // ENTER KEY NAVIGATION
  // ============================================================

  const menuOpenRef = useRef(false);

  const focusNext = (currentId: string) => {
    const i = FIELD_ORDER.indexOf(currentId);
    const nextId = FIELD_ORDER[i + 1];
    if (nextId) document.getElementById(nextId)?.focus();
  };

  // For text inputs
  const handleEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    focusNext(e.currentTarget.id);
  };

  // For react-select: Enter picks an option while the menu is open,
  // and moves to the next control when the menu is closed
  const handleSelectEnter =
    (id: string) => (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Enter" && !menuOpenRef.current) {
        e.preventDefault();
        focusNext(id);
      }
    };

  // ============================================================
  // CLEAR
  // ============================================================

  const handleClear = () => {
    setCoID("");
    setCoName("");
    setCoName_AR("");
    setCoName_Short("");
    setCoName_QR("");
    setCoVATNo("");
    setCoVATNo_AR("");

    setBG2ARAP(null);
    setYearClosingMethod(null);
    setLogoImg(null);
    setSealImg(null);
    setSignImg(null);
    setZatcaFilePath(DEFAULT_ZATCA_PATH);
    setFolderPickerOpen(false);
    setFolderListing(null);

    setOriginalCoID("");
  };

  // ============================================================
  // SAVE
  // ============================================================

  const handleSave = async () => {
    if (!txtCoID.trim()) {
      notify.warning("Company ID is required");
      document.getElementById("txtCoID")?.focus();
      return;
    }
    if (!txtCoName.trim()) {
      notify.warning("Company Name is required");
      document.getElementById("txtCoName")?.focus();
      return;
    }
    if (!txtCoName_Short.trim()) {
      notify.warning("Short Company Name is required");
      document.getElementById("txtCoName_Short")?.focus();
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalCoID,
          coID: txtCoID,
          coName: txtCoName,
          coNameAR: txtCoName_AR,
          coNameShort: txtCoName_Short,
          coNameQR: txtCoName_QR,
          coVatNo: txtCoVATNo,
          coVatNoAR: txtCoVATNo_AR,
          bg2ARAP: lkpBG2ARAP?.value ?? "",
          yearClosingMethod: lkpYearClosingMethod?.value ?? "",
          coLogo: logoImg,
          coStamp: sealImg,
          coSignature: signImg,
          zatcaFilePath: zatcaFilePath.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify.error(data.message || "Not saved, try again");
        return;
      }
      setOriginalCoID(txtCoID.trim());
      try {
        const { message } = await zatcaPathApi<{ message: string }>(
          `/saveZATCAFilePath?PstrCoID=${encodeURIComponent(txtCoID.trim())}`,
          {
            method: "POST",
            body: JSON.stringify({ filePath: zatcaFilePath.trim() }),
          },
        );
        notify.success(message || "Saved Successfully", () => {
          handleClear();
          document.getElementById("txtCoID")?.focus();
        });
      } catch (error) {
        notify.error(
          `Company saved, but the ZATCA path setting could not be synchronized: ${
            error instanceof Error ? error.message : "Not Saved, try again"
          }`,
        );
      }
    } catch {
      notify.error("Not saved, try again");
    } finally {
      setSaving(false);
    }
  };

  // ============================================================
  // SEARCH
  // ============================================================

  // Fills every field from the API response
  const fillForm = (c: CompanyData) => {
    setCoID(c.fCoID ?? "");
    setCoName(c.fCoName ?? "");
    setCoName_AR(c.fCoName_AR ?? "");
    setCoName_Short(c.fCoName_Short ?? "");
    setCoName_QR(c.fCoName_QR ?? "");
    setCoVATNo(c.fCoVATNo ?? "");
    setCoVATNo_AR(c.fCoVATNo_AR ?? "");

    setBG2ARAP(bg2ARAPOptions.find((o) => o.value === c.fBG2ARAP) ?? null);
    setYearClosingMethod(
      yearClosingMethodOptions.find((o) => o.value === c.fYCMethod) ?? null,
    );
    setLogoImg(c.fCoLogo ? `data:image/png;base64,${c.fCoLogo}` : null);
    setSealImg(c.fCoStamp ? `data:image/png;base64,${c.fCoStamp}` : null);
    setSignImg(c.fCoSignature ? `data:image/png;base64,${c.fCoSignature}` : null);
    setOriginalCoID(c.fCoID);
  };

  // Returns true when the company was found and loaded
  const loadCompany = async (
    id: string,
    showErrors: boolean,
  ): Promise<boolean> => {
    try {
      const res = await apiFetch(`${API}/${encodeURIComponent(id)}`);

      if (res.status === 404) return false;

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (showErrors) notify.error(data.message || "Search failed");
        return false;
      }

      fillForm(data.company);
      setZatcaFilePath(DEFAULT_ZATCA_PATH);
      setZatcaPathLoading(true);
      try {
        const companyPath = String(data.company.fZATCAFilePath ?? "").trim();
        if (companyPath) {
          setZatcaFilePath(companyPath);
        } else {
          const { data: pathData } = await zatcaPathApi<{
            data: { filePath: string; exists: boolean };
          }>(`/getZATCAFilePath?PstrCoID=${encodeURIComponent(id)}`);
          setZatcaFilePath(pathData.exists ? pathData.filePath : DEFAULT_ZATCA_PATH);
        }
      } catch (error) {
        notify.error(
          `Company loaded, but ZATCA document path could not be loaded: ${
            error instanceof Error ? error.message : "Failed to load ZATCA file path"
          }`,
        );
      } finally {
        setZatcaPathLoading(false);
      }
      return true;
    } catch {
      if (showErrors) notify.error("Search failed");
      return false;
    }
  };

  const openFolder = async (folder: string) => {
    setFolderPickerLoading(true);
    try {
      const { data } = await zatcaPathApi<{ data: FolderListing }>(
        `/browseFolders?path=${encodeURIComponent(folder)}`,
      );
      setFolderListing(data);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Cannot open this folder");
    } finally {
      setFolderPickerLoading(false);
    }
  };

  const handleBrowseZatcaPath = async () => {
    setFolderPickerOpen(true);
    await openFolder(zatcaFilePath.trim());
  };

  const handleSelectZatcaFolder = () => {
    if (!folderListing?.current) return;
    setZatcaFilePath(folderListing.current);
    setFolderPickerOpen(false);
  };

  // the common themed question window, and the messages as the common message window (as on the Payment screen - not a toast)
  const { confirm, dialog } = useConfirmModal();

  // Search button: the window "Company Search" with the companies (ID and name); the text typed in it filters the list,
  // the company picked is loaded into the form (as when its ID is typed in the Company ID box)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchRows, setSearchRows] = useState<{ id: string; name: string }[]>([]);

  const handleSearch = async () => {
    setSearchOpen(true);
    setSearchLoading(true);
    try {
      const res = await fetch(API);
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSearchOpen(false);
        notify.error(data.message || "Search failed");
        return;
      }
      setSearchRows(
        (data.companies as { fCoID: string; fCoName: string }[]).map((c) => ({
          id: String(c.fCoID ?? "").trim(),
          name: String(c.fCoName ?? "").trim(),
        })),
      );
    } catch {
      setSearchOpen(false);
      notify.error("Search failed");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSearchPick = async (row: { id: string; name: string }) => {
    setSearchOpen(false);
    const found = await loadCompany(row.id, true);
    if (!found) notify.info("Company not found");
    else document.getElementById("txtCoName")?.focus();
  };

  // Runs when the cursor leaves the Company ID box
  const handleCoIDBlur = async (e: React.FocusEvent<HTMLInputElement>) => {
    const next = (e.relatedTarget as HTMLElement | null)?.id;
    if (next === "btnClear" || next === "btnSearch") return;

    const id = txtCoID.trim();
    if (!id) return;
    if (id === originalCoID) return;

    const found = await loadCompany(id, false);

    if (!found && originalCoID) {
      const keepId = id;
      handleClear();
      setCoID(keepId);
    }
  };

  // ============================================================
  // DELETE
  // ============================================================

  const handleDelete = async () => {
    if (!originalCoID) {
      notify.warning("Search for a company first");
      return;
    }
    // the question and the buttons of the Payment screen
    const shouldDelete = await confirm({
      title: "Company",
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });
    if (!shouldDelete) return;

    try {
      const res = await apiFetch(`${API}/${encodeURIComponent(originalCoID)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify.error(data.message || "Not deleted");
        return;
      }
      // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen)
      notify.success("Deleted Successfully", () => {
        handleClear();
        document.getElementById("txtCoID")?.focus();
      });
    } catch {
      notify.error("Not deleted");
    }
  };

  // ============================================================
  // KEYS: the keys of the Payment screen - Ctrl+S Save / Modify, Ctrl+F Search, Ctrl+D Delete
  // ============================================================

  const actionsRef = useRef({
    save: () => { },
    modify: () => { },
    del: () => { },
    search: () => { },
  });

  useEffect(() => {
    actionsRef.current = {
      save: () => {
        if (!originalCoID && !saving) handleSave();
      },
      modify: () => {
        if (originalCoID && !saving) handleSave();
      },
      del: () => handleDelete(),
      search: () => handleSearch(),
    };
  });

  // Ctrl+S -> Save (a new company) or Modify (a saved one) - only one of the two runs -, Ctrl+F -> Search, Ctrl+D -> Delete
  useCtrlShortcuts({
    s: () => {
      actionsRef.current.save();
      actionsRef.current.modify();
    },
    f: () => actionsRef.current.search(),
    d: () => actionsRef.current.del(),
  });

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="pt-6 flex min-h-full w-full items-start justify-center bg-white ">
      {/* the scroll bar of the page is not shown on this screen (the page still scrolls with the mouse wheel and the keys) */}
      <style>{`
        .app-shell-main { scrollbar-width: none; }
        .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      {dialog}
      {messageDialog}
      {searchOpen && (
        <SearchPopup
          title="Company Search"
          label="Company Name"
          // room for the longer label
          labelWidth={120}
          // the window is as wide as the Company form behind it (870 px), so their edges line up. The box fills it, with the
          // same space (13 px) at the right of the box as at the left of the label. The open list is wider than the box by the
          // ID column (80px), so the ID column starts exactly where the box ends and hangs out past the window
          width="724px"
          menuWidth="804px"
          popupWidth="870px"
          // the window ends where the heading row of the open list ("Company Name | ID") ends
          bodyHeight="92px"
          columns={[
            { key: "name", label: "Company Name" },
            { key: "id", label: "ID", width: "80px" },
          ]}
          rows={searchRows}
          getKey={(row) => row.id}
          loading={searchLoading}
          onSelect={handleSearchPick}
          onClose={() => {
            setSearchOpen(false);
            document.getElementById("txtCoID")?.focus();
          }}
        />
      )}
      {folderPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-3">
          <div className="w-full max-w-120 border border-gray-400 bg-white">
            <header className="flex h-7.5 items-center bg-[#78d4a4]">
              <h2 className="ml-4 text-[17px] font-semibold text-[#374151]">
                Select Folder
              </h2>
            </header>
            <div className="px-4 pb-4 pt-3">
              <div
                className="mb-2 truncate rounded-[4px] border border-[#cfd7df] bg-[#f3f5f7] px-2 py-1 text-[14px] text-[#24364d]"
                title={folderListing?.current}
              >
                {folderListing?.current || "Drives"}
              </div>
              <ul className="h-64 overflow-y-auto rounded-[4px] border border-[#cfd7df] text-[14px] text-[#24364d]">
                {folderListing && folderListing.parent !== null && (
                  <li>
                    <button
                      type="button"
                      onClick={() => void openFolder(folderListing.parent!)}
                      className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-[#f3f7f5]"
                    >
                      <HiOutlineFolder /> ..
                    </button>
                  </li>
                )}
                {folderListing?.folders.map((folder) => (
                  <li key={folder.path}>
                    <button
                      type="button"
                      onClick={() => void openFolder(folder.path)}
                      className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-[#f3f7f5]"
                    >
                      <HiOutlineFolder /> {folder.name}
                    </button>
                  </li>
                ))}
                {folderListing && !folderPickerLoading && folderListing.folders.length === 0 && (
                  <li className="px-2 py-1 text-[#98a2b3]">No sub-folders</li>
                )}
              </ul>
              <TransactionActions
                className="mt-4 flex justify-center gap-3"
                actions={[
                  {
                    id: "btnSelectZatcaFolder",
                    label: "Select",
                    onClick: handleSelectZatcaFolder,
                    disabled: !folderListing?.current || folderPickerLoading,
                  },
                  {
                    id: "btnCloseZatcaFolder",
                    label: "Clear",
                    onClick: () => setFolderPickerOpen(false),
                  },
                ]}
              />
            </div>
          </div>
        </div>
      )}
      <div className="w-[870px] overflow-hidden border border-slate-400 bg-white shadow-sm relative">
        <Header Name="Company" />
                 <div className=" absolute">
  {/* image upload boxes, placed in the free space on the right */}
  <ImageUploadBox
    id="boxLogo"
    label="Logo"
    value={logoImg}
    onChange={setLogoImg}
    width={125}
    height={125}
    className="absolute z-10 top-31.5 left-135 "

  />
  <ImageUploadBox
    id="boxSeal"
    label="Stamp"
    value={sealImg}
    onChange={setSealImg}
    width={131}
    height={131}
     className="absolute z-10  left-170 "
   
  />
  <ImageUploadBox
    id="boxSign"
    label="Sign"
    value={signImg}
    onChange={setSignImg}
    width={145}
    height={32}
    className="absolute z-10 left-93 top-5"
   
  />
</div>

        <div className="m-3">
          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoID"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              Company ID<span className="inline-block w-[10px] text-center text-red-500">*</span>:
            </label>

            <input
              id="txtCoID"
              type="text"
              maxLength={3}
              autoFocus
              value={txtCoID}
              onChange={(e) => setCoID(e.target.value)}
              onBlur={handleCoIDBlur}
              onKeyDown={handleEnter}
              autoComplete="off"
              className="w-[10%] input-style"
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoName"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              Company Name<span className="inline-block w-[10px] text-center text-red-500">*</span>:
            </label>

            <input
              id="txtCoName"
              type="text"
              maxLength={100}
              value={txtCoName}
              onChange={(e) => setCoName(e.target.value)}
              onKeyDown={handleEnter}
              autoComplete="off"
              className={inputClass}
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoName_AR"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              Company Name (AR)<span className="inline-block w-[10px] text-center text-red-500"></span>:
            </label>

            <input
              id="txtCoName_AR"
              type="text"
              dir="rtl"
              maxLength={100}
              value={txtCoName_AR}
              onChange={(e) => setCoName_AR(e.target.value)}
              onKeyDown={handleEnter}
              autoComplete="off"
              className={inputClass}
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoName_Short"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              Short Company Name<span className="inline-block w-[10px] text-center text-red-500">*</span>:
            </label>

            <input
              id="txtCoName_Short"
              type="text"
              maxLength={30}
              value={txtCoName_Short}
              onChange={(e) => setCoName_Short(e.target.value)}
              onKeyDown={handleEnter}
              autoComplete="off"
              className={smallInputClass}
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoName_QR"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              Company Name (QR)<span className="inline-block w-[10px] text-center text-red-500"></span>:
            </label>

            <input
              id="txtCoName_QR"
              type="text"
              maxLength={30}
              value={txtCoName_QR}
              onChange={(e) => setCoName_QR(e.target.value)}
              onKeyDown={handleEnter}
              autoComplete="off"
              className={smallInputClass}
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoVATNo"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              VAT No.<span className="inline-block w-[10px] text-center text-red-500"></span>:
            </label>

            <input
              id="txtCoVATNo"
              type="text"
              maxLength={15}
              value={txtCoVATNo}
              onChange={(e) => setCoVATNo(e.target.value)}
              onKeyDown={handleEnter}
              autoComplete="off"
              className={smallInputClass}
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtCoVATNo_AR"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              VAT No. (AR)<span className="inline-block w-[10px] text-center text-red-500"></span>:
            </label>

            <input
              id="txtCoVATNo_AR"
              type="text"
              maxLength={15}
              value={txtCoVATNo_AR}
              onChange={(e) => setCoVATNo_AR(e.target.value)}
              onKeyDown={handleEnter}
              autoComplete="off"
              className={`${smallInputClass} text-right`}
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="lkpYearClosingMethod"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              Year Closing Method<span className="inline-block w-[10px] text-center text-red-500"></span>:
            </label>

            <Select<Option, false>
              inputId="lkpYearClosingMethod"
              instanceId="lkpYearClosingMethod"
              options={yearClosingMethodOptions}
              value={lkpYearClosingMethod}
              onChange={(option: SingleValue<Option>) =>
                setYearClosingMethod(option)
              }
              onKeyDown={handleSelectEnter("lkpYearClosingMethod")}
              onMenuOpen={() => (menuOpenRef.current = true)}
              onMenuClose={() => (menuOpenRef.current = false)}
              styles={selectStyles1}
              components={selectComponents}
              isClearable={false}
              isSearchable={false}
              placeholder=""
              menuPosition="fixed"
            />
          </div>

          <div className="mb-[8px] grid grid-cols-[168px_1fr] items-center">
            <label
              htmlFor="txtZATCADocumentPath"
              className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
            >
              ZATCA Document Path:
            </label>
            <div className="relative min-w-0">
              <input
                id="txtZATCADocumentPath"
                type="text"
                maxLength={50}
                value={zatcaFilePath}
                onChange={(event) => setZatcaFilePath(event.target.value)}
                onKeyDown={handleEnter}
                disabled={zatcaPathLoading || saving}
                placeholder="Select folder path..."
                title={zatcaFilePath}
                className="h-[30px] w-full rounded-[4px] border border-[#cfd7df] bg-white px-2 pr-[38px] text-[14px] text-[#24364d] outline-none focus:border-[#91a7b9] disabled:cursor-not-allowed disabled:bg-[#f3f5f7] disabled:text-[#98a2b3]"
              />
              <button
                type="button"
                onClick={() => void handleBrowseZatcaPath()}
                disabled={zatcaPathLoading || saving}
                aria-label="Browse ZATCA Document Path"
                title="Browse folder"
                className="absolute right-px top-px flex h-7 w-8.5 items-center justify-center rounded-r-[3px] bg-white text-[14px] text-[#657486] hover:bg-[#f3f7f5] disabled:cursor-not-allowed disabled:bg-[#f3f5f7]"
              >
                <HiOutlineDotsHorizontal />
              </button>
            </div>
          </div>

          <TransactionActions
            className="mt-[14px] flex justify-center gap-3"
            actions={[
              {
                id: "btnSave",
                // always "Save": there is no "Modify" wording on this screen (a saved company is updated by the same button)
                label: "Save",
                underlineIndex: 0,
                onClick: handleSave,
                disabled: saving,
              },
              { id: "btnSearch", label: "Search", underlineIndex: 0, onClick: handleSearch },
              { id: "btnDelete", label: "Delete", underlineIndex: 0, onClick: handleDelete },
              { id: "btnClear", label: "Clear", onClick: handleClear },
            ]}
          />
          
        </div>
    
      </div>
    </div>
  );
};

export default CompanyPage;
