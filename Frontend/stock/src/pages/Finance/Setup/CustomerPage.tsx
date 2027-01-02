import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import CustomerHeader from "../../../components/Setup/CustomerPage/CustomerHeader";
import CustomerMiddle from "../../../components/Setup/CustomerPage/CustomerMiddle";
import CustomerFooter from "../../../components/Setup/CustomerPage/CustomerFooter";
import { useCustomer, type CustomerDetail } from "../../../hooks/useCustomer";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import MasterCopyPopup, {
  type MasterCopyValues,
} from "../../../components/common/MasterCopyPopup";
interface CustomerPageProps {
  /** When set, the page opens for this existing customer. */
  customerId?: string;
  /** "delete": record is loaded read-only and only Delete is allowed. */
  mode?: "modify" | "delete";
  onClose?: () => void;
  /** Called after a successful save / update / delete (e.g. refresh the list). */
  onSaved?: () => void;
  /** Misc. Customer/Supplier screen: the Misc box is on and locked, so the record stays Misc. */
  miscOnly?: boolean;
}

// TODO: confirm these two values
const CUSTOMER_ACCOUNT_TYPE_ID = "60";
const PARENT_ACCOUNT_LEVEL = 3;

// Fields that exist in the DB but have no input on this screen.
// sp_pagecustomer's Modify mode overwrites EVERY column, so on edit we load
// these and send them back unchanged; otherwise they'd be wiped.
const PRESERVED_KEYS = [
  "csAccountType",
  "csAccountTypeDet",
  "transType",
  "invMethod",
  "rcnMethod",
  "ctaCardType",
  "ctaCardNo",
  "ctaExpiry",
  "calcVatOnDomCanXchg",
  "serviceChargePolicy",
  "doNotRound",
  "csAccountCategoryId",
] as const;

const errMsg = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

const CustomerPage: React.FC<CustomerPageProps> = ({
  customerId,
  mode,
  onClose,
  onSaved,
  miscOnly = false,
}) => {
  const { notify, dialog: messageDialog } = useMessageModal("Customer");
  // set when an existing record is opened by typing its ID (Manual + Enter)
  const [foundId, setFoundId] = useState("");
  const recordId = foundId || customerId || "";
  const isEdit = !!recordId;
  const isDelete = !!customerId && mode === "delete";
  const pendingId = useRef(""); // ID being looked up
  const { confirm, dialog } = useConfirmModal();

  const formRef = useRef<HTMLDivElement>(null);

  const [saving, setSaving] = useState(false);
  const [showCopy, setShowCopy] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(!!customerId);
  const [preserved, setPreserved] = useState<CustomerDetail>({});

  // ============================================================
  // HEADER
  // ============================================================

  const [txtCustomerID, setTxtCustomerID] = useState("");
  const [optNewCustomerID, setOptNewCustomerID] = useState("Auto");
  const [lkpGAccountID, setLkpGAccountID] = useState("");
  const [lkpGAccountName, setLkpGAccountName] = useState("");
  const [lkpHaveDivision, setLkpHaveDivision] = useState("No");
  const [lkpBusinessType, setLkpBusinessType] = useState("B2B");

  // ============================================================
  // MIDDLE - ENGLISH
  // ============================================================

  const [txtCustomerName, setTxtCustomerName] = useState("");
  const [txtLegalName, setTxtLegalName] = useState("");
  const [txtBuildingNo, setTxtBuildingNo] = useState("");
  const [txtStreetName, setTxtStreetName] = useState("");
  const [txtDistrict, setTxtDistrict] = useState("");
  const [txtCity, setTxtCity] = useState("");
  const [lkpCountry, setLkpCountry] = useState("UAE");
  const [txtPostalCode, setTxtPostalCode] = useState("");
  const [txtAdditionalNo, setTxtAdditionalNo] = useState("");
  const [txtCRNo, setTxtCRNo] = useState("");
  const [txtVATNo, setTxtVATNo] = useState("");

  // ============================================================
  // MIDDLE - ARABIC
  // ============================================================

  const [txtCustomerName_AR, setTxtCustomerName_AR] = useState("");
  const [txtLegalName_AR, setTxtLegalName_AR] = useState("");
  const [txtBuildingNo_AR, setTxtBuildingNo_AR] = useState("");
  const [txtStreetName_AR, setTxtStreetName_AR] = useState("");
  const [txtDistrict_AR, setTxtDistrict_AR] = useState("");
  const [txtCity_AR, setTxtCity_AR] = useState("");
  const [lkpCountry_AR, setLkpCountry_AR] = useState("UAE");
  const [txtPostalCode_AR, setTxtPostalCode_AR] = useState("");
  const [txtAdditionalNo_AR, setTxtAdditionalNo_AR] = useState("");
  const [txtCRNo_AR, setTxtCRNo_AR] = useState("");
  const [txtVATNo_AR, setTxtVATNo_AR] = useState("");

  // ============================================================
  // MIDDLE - OTHER
  // ============================================================

  const [txtCreditLimit, setTxtCreditLimit] = useState("");
  const [txtCreditDays, setTxtCreditDays] = useState("");
  const [txtShortName, setTxtShortName] = useState("");
  const [lkpStaff, setLkpStaff] = useState("");
  const [txtContact, setTxtContact] = useState("");
  const [lkpBranch, setLkpBranch] = useState("");
  const [txtEMail, setTxtEMail] = useState("");
  const [txtPhone, setTxtPhone] = useState("");
  const [chkMisc, setChkMisc] = useState(miscOnly);

  // ============================================================
  // FOOTER
  // ============================================================

  const [chkCustomer, setChkCustomer] = useState(true);
  const [chkSupplier, setChkSupplier] = useState(false);
  const [chkInterCompany, setChkInterCompany] = useState(false);
  const [chkInactiveCustomer, setChkInactiveCustomer] = useState(false);
  const [chkExcludeFromAgeing, setChkExcludeFromAgeing] = useState(false);

  const {
    fetchNextCustomerId,
    parentAccounts,
    fetchParentAccounts,
    countries,
    fetchCountries,
    staffs,
    fetchStaffs,
    branches,
    fetchBranches,
    fetchCustomer,
    saveCustomer,
    updateCustomer,
    deleteCustomer,
  } = useCustomer();

  const branchOptions = branches.map((b) => ({
    value: b.brId,
    label: b.brName,
  }));

  // ============================================================
  // LOAD (add mode: defaults / edit mode: existing record)
  // ============================================================

  const loadDefaults = useCallback(() => {
    Promise.all([
      fetchNextCustomerId(CUSTOMER_ACCOUNT_TYPE_ID, PARENT_ACCOUNT_LEVEL),
      fetchParentAccounts(),
      fetchCountries(),
      fetchStaffs(),
      fetchBranches(),
    ]).then(([nextId, accounts, countryList]) => {

      if (nextId) setTxtCustomerID(nextId);

      if (accounts && accounts.length > 0) {
        setLkpGAccountID(accounts[0].accountId);
        setLkpGAccountName(accounts[0].accountName);
      }

      // default country: UAE if it exists in the list, otherwise the first one
      const defaultCountry =
        countryList?.find((c) => c.countryId === "UAE") ?? countryList?.[0];
      if (defaultCountry) {
        setLkpCountry(defaultCountry.countryId);
        setLkpCountry_AR(defaultCountry.countryId);
      }
    });
  }, [
    fetchNextCustomerId,
    fetchParentAccounts,
    fetchCountries,
    fetchStaffs,
    fetchBranches,
  ]);

  // DB record -> form state
  const populate = useCallback((d: CustomerDetail) => {
    setTxtCustomerID(d.csAccountId ?? "");
    setLkpGAccountID(d.gAccountId ?? "");
    setLkpHaveDivision(d.haveDivision ? "Yes" : "No");
    setLkpBusinessType(d.businessTypeId || "B2B");

    setTxtCustomerName(d.accountName ?? "");
    setTxtLegalName(d.legalName ?? "");
    setTxtBuildingNo(d.buildingNo ?? "");
    setTxtStreetName(d.streetName ?? "");
    setTxtDistrict(d.district ?? "");
    setTxtCity(d.city ?? "");
    setLkpCountry(d.countryId || "UAE");
    setTxtPostalCode(d.postalCode ?? "");
    setTxtAdditionalNo(d.additionalNo ?? "");
    setTxtCRNo(d.crNo ?? "");
    setTxtVATNo(d.vatNo ?? "");

    setTxtCustomerName_AR(d.accountNameA ?? "");
    setTxtLegalName_AR(d.legalNameA ?? "");
    setTxtBuildingNo_AR(d.buildingNoA ?? "");
    setTxtStreetName_AR(d.streetNameA ?? "");
    setTxtDistrict_AR(d.districtA ?? "");
    setTxtCity_AR(d.cityA ?? "");
    setLkpCountry_AR(d.countryIdA || "UAE");
    setTxtPostalCode_AR(d.postalCodeA ?? "");
    setTxtAdditionalNo_AR(d.additionalNoA ?? "");
    setTxtCRNo_AR(d.crNoA ?? "");
    setTxtVATNo_AR(d.vatNoA ?? "");

    setTxtCreditLimit(d.creditLimit == null ? "" : String(d.creditLimit));
    setTxtCreditDays(d.creditDays == null ? "" : String(d.creditDays));
    setTxtShortName(d.shortName ?? "");
    setLkpStaff(d.staffId ?? "");
    setTxtContact(d.contact ?? "");
    setLkpBranch(d.brId ?? "");
    setTxtEMail(d.email ?? "");
    setTxtPhone(d.phone ?? "");
    setChkMisc(!!d.misc || miscOnly);

    // fcsdet: 100 = customer, 110 = customer + supplier, 010 = supplier
    // char 1 = customer, char 2 = supplier, char 3 = untouched here
    const det = d.csAccountTypeDet ?? "000";
    setChkCustomer(det[0] === "1");
    setChkSupplier(det[1] === "1");
    setChkInterCompany(!!d.interCompany);
    setChkInactiveCustomer(!!d.status);
    setChkExcludeFromAgeing(!!d.exclFromAgeing);

    // keep the columns this screen doesn't edit
    const keep: Record<string, unknown> = {};
    for (const key of PRESERVED_KEYS) keep[key] = d[key];
    setPreserved(keep as CustomerDetail);
  }, []);

  const loadRecord = useCallback(() => {
    if (!customerId) return;
    // state is set in the callbacks only, so the effect below stays synchronous-free
    Promise.all([
      fetchCustomer(customerId),
      fetchParentAccounts(),
      fetchCountries(),
      fetchStaffs(),
      fetchBranches(),
    ])
      .then(([detail, accounts]) => {
        populate(detail);
        const match = accounts?.find((a) => a.accountId === detail.gAccountId);
        setLkpGAccountName(match?.accountName ?? "");
      })
      .catch((err) => {
        notify.error(errMsg(err, "Failed to load customer"));
        onClose?.();
      })
      .finally(() => setLoadingRecord(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    customerId,
    fetchCustomer,
    fetchParentAccounts,
    fetchCountries,
    fetchStaffs,
    fetchBranches,
    populate,
  ]);

  useEffect(() => {
    if (customerId) loadRecord();
    else loadDefaults();
  }, [customerId, loadRecord, loadDefaults]);

  // nothing with this ID: a record opened by an earlier ID must not stay on
  // screen under the new one (Modify would rename it). A form still being
  // typed in is left as it is.
  const dropFoundRecord = () => {
    // Edit popup: keep the record on screen and put its ID back
    if (customerId) {
      setTxtCustomerID(recordId);
      return;
    }
    if (!foundId) return;
    setFoundId("");
    setPreserved({});
    resetFields();
    setLkpGAccountID(parentAccounts[0]?.accountId ?? "");
    setLkpGAccountName(parentAccounts[0]?.accountName ?? "");
    const country =
      countries.find((c) => c.countryId === "UAE") ?? countries[0];
    if (country) {
      setLkpCountry(country.countryId);
      setLkpCountry_AR(country.countryId);
    }
  };

  // Add / Edit popup + Manual ID: Enter opens the existing record for Modify, any number of times
  const lookupRecord = async (id: string) => {
    if (pendingId.current === id) return;
    pendingId.current = id;

    const idField = () =>
      formRef.current?.querySelector<HTMLInputElement>("#txtCustomerID");
    const notFound = () => {
      dropFoundRecord();
      notify.warning("Record not found", () => {
        idField()?.focus();
        if (customerId) idField()?.select();
      });
    };
    // another ID was entered, or the field changed, while this one loaded
    const outdated = () =>
      pendingId.current !== id || idField()?.value.trim() !== id;

    try {
      const detail = await fetchCustomer(id);
      if (outdated()) return;
      if (!detail?.csAccountId) {
        notFound();
        return;
      }

      populate(detail);
      const match = parentAccounts.find((a) => a.accountId === detail.gAccountId);
      setLkpGAccountName(match?.accountName ?? "");
      setFoundId(detail.csAccountId);
    } catch (err) {
      if (outdated()) return;
      const message = errMsg(err, "Failed to load customer");
      if (message === "Customer not found") notFound();
      else {
        dropFoundRecord();
        notify.error(message);
      }
    } finally {
      if (pendingId.current === id) pendingId.current = "";
    }
  };

  // ============================================================
  // SAVE (POST for new, PUT for existing)
  // ============================================================

  // fcsdet: 1st char = customer, 2nd = supplier, 3rd kept as stored.
  const deriveCsAccountTypeDet = () => {
    const third = (preserved.csAccountTypeDet ?? "000")[2] ?? "0";
    return `${chkCustomer ? "1" : "0"}${chkSupplier ? "1" : "0"}${third}`;
  };

  // ASSUMPTION: fcs on a NEW record is 'C' (customer) or 'S' (supplier-only).
  // Confirm with: SELECT DISTINCT fcs FROM dbo.tblaccountcs;
  const deriveCsAccountType = () => (chkCustomer ? "C" : "S");

  // Auto = generated ID (locked). Manual = user types the ID.
  // In edit mode, Manual means "rename this customer's ID".
  const handleIdModeChange = async (value: string) => {
    setOptNewCustomerID(value);

    const focusIdField = (caretAtEnd = false) =>
      setTimeout(() => {
        const el =
          formRef.current?.querySelector<HTMLInputElement>("#txtCustomerID");
        el?.focus();
        if (caretAtEnd) el?.setSelectionRange(el.value.length, el.value.length);
      }, 0);

    // EDIT: Auto = back to the current ID, Manual = edit the current ID
    if (isEdit) {
      if (value === "Auto") setTxtCustomerID(recordId);
      else focusIdField(true);
      return;
    }

    // ADD: Manual = empty field
    if (value === "Manual") {
      focusIdField();
      return;
    }

    // ADD: Auto = fetch the next generated ID
    const nextId = await fetchNextCustomerId(
      CUSTOMER_ACCOUNT_TYPE_ID,
      PARENT_ACCOUNT_LEVEL,
    );
    if (nextId) setTxtCustomerID(nextId);
    else notify.error("Failed to get next customer ID");
  };

  const handleSave = async () => {
    if (saving || isDelete || showCopy) return;

    if (!txtCustomerID.trim()) {
      notify.warning("Customer ID is required");
      return;
    }
    if (!txtCustomerName.trim()) {
      notify.warning("Customer Name is required");
      return;
    }
    if (!lkpGAccountID) {
      notify.warning("GL Account is required");
      return;
    }
    if (!chkCustomer && !chkSupplier) {
      notify.warning("Select Customer, Supplier or both");
      return;
    }

    if (txtCustomerID.trim().length > 12) {
      notify.warning("Customer ID cannot be longer than 12 characters");
      return;
    }

    // numbers only + max length (also catches old records with bad data)
    const isB2B = lkpBusinessType === "B2B";

    if (isB2B) {
      const requiredFields: [string, string][] = [
        ["Legal Name", txtLegalName],
        ["Building No", txtBuildingNo],
        ["Street Name", txtStreetName],
        ["District", txtDistrict],
        ["City", txtCity],
        ["Country", lkpCountry],
        ["Postal Code", txtPostalCode],
        ["VAT No", txtVATNo],
      ];

      const missing = requiredFields.find(([, value]) => !value.trim());
      if (missing) {
        notify.warning(`${missing[0]} is required`);
        return;
      }

      // numbers only + max length (B2B only)
      const numericChecks: [string, string, number][] = [
        ["Building No", txtBuildingNo, 4],
        ["Postal Code", txtPostalCode, 5],
        ["Additional No", txtAdditionalNo, 4],
        ["CR No", txtCRNo, 20],
        ["VAT No", txtVATNo, 15],
        ["Building No (AR)", txtBuildingNo_AR, 4],
        ["Postal Code (AR)", txtPostalCode_AR, 5],
        ["Additional No (AR)", txtAdditionalNo_AR, 4],
        ["CR No (AR)", txtCRNo_AR, 20],
        ["VAT No (AR)", txtVATNo_AR, 15],
      ];

      for (const [label, value, max] of numericChecks) {
        if (value && !/^\d+$/.test(value)) {
          notify.warning(`${label} must contain numbers only`);
          return;
        }
        if (value.length > max) {
          notify.warning(`${label} cannot be longer than ${max} digits`);
          return;
        }
      }

      if (txtEMail && !/^\S+@\S+\.\S+$/.test(txtEMail)) {
        notify.warning("Invalid e-mail");
        return;
      }
    }

    const payload: CustomerDetail = {
      // untouched DB columns first (edit mode only), form values override
      ...(isEdit ? preserved : { csAccountType: deriveCsAccountType() }),

      csAccountId: txtCustomerID.trim(),
      csAccountTypeDet: deriveCsAccountTypeDet(),
      gAccountId: lkpGAccountID,
      haveDivision: lkpHaveDivision === "Yes",
      businessTypeId: lkpBusinessType,

      accountName: txtCustomerName,
      legalName: txtLegalName,
      buildingNo: txtBuildingNo,
      streetName: txtStreetName,
      district: txtDistrict,
      city: txtCity,
      countryId: lkpCountry,
      postalCode: txtPostalCode,
      additionalNo: txtAdditionalNo,
      crNo: txtCRNo,
      vatNo: txtVATNo,

      accountNameA: txtCustomerName_AR,
      legalNameA: txtLegalName_AR,
      buildingNoA: txtBuildingNo_AR,
      streetNameA: txtStreetName_AR,
      districtA: txtDistrict_AR,
      cityA: txtCity_AR,
      countryIdA: lkpCountry_AR,
      postalCodeA: txtPostalCode_AR,
      additionalNoA: txtAdditionalNo_AR,
      crNoA: txtCRNo_AR,
      vatNoA: txtVATNo_AR,

      creditLimit: parseInt(txtCreditLimit, 10) || 0,
      creditDays: parseInt(txtCreditDays, 10) || 0,
      shortName: txtShortName,
      staffId: lkpStaff || undefined,
      contact: txtContact,
      brId: lkpBranch,
      email: txtEMail,
      phone: txtPhone,

      interCompany: chkInterCompany,
      status: chkInactiveCustomer, // ASSUMPTION: fstatus true = inactive
      exclFromAgeing: chkExcludeFromAgeing,
      misc: chkMisc || miscOnly,
    };

    try {
      setSaving(true);

      if (isEdit) await updateCustomer(recordId, payload);
      else await saveCustomer(payload);

      // the ID may have been renamed
      if (foundId) setFoundId(payload.csAccountId!);

      // the form closes only after the user clicks OK
      notify.success(
        isEdit
          ? "Customer updated successfully"
          : "Customer saved successfully",
        () => {
          onSaved?.();
          onClose?.();
        },
      );
    } catch (err) {
      notify.error(errMsg(err, "Failed to save customer"));
    } finally {
      setSaving(false);
    }
  };

  // ============================================================
  // DELETE
  // ============================================================

  const handleDelete = async () => {
    if (saving) return;

    if (!customerId) {
      notify.warning("Open an existing customer to delete it");
      return;
    }
    const shouldDelete = await confirm({
      title: "Customer",
      message: `Delete customer "${txtCustomerName}"?`,
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });
    if (!shouldDelete) return;

    try {
      setSaving(true);
      await deleteCustomer(customerId!);
      // the form closes only after the user clicks OK
      notify.success("Customer deleted successfully", () => {
        onSaved?.();
        onClose?.();
      });
    } catch (err) {
      notify.error(errMsg(err, "Failed to delete customer"));
    } finally {
      setSaving(false);
    }
  };

  // ============================================================
  // COPY: saves the loaded record under a new ID and name, then opens the copy.
  // Copies what is saved in the database, not unsaved changes on screen.
  // ============================================================

  const handleCopy = async ({
    branchId,
    id,
    name,
  }: MasterCopyValues): Promise<"exists" | void> => {
    try {
      const source = await fetchCustomer(recordId);
      const payload = {
        ...source,
        csAccountId: id,
        accountName: name,
        brId: branchId,
        creditLimit: parseInt(String(source.creditLimit ?? ""), 10) || 0,
        creditDays: parseInt(String(source.creditDays ?? ""), 10) || 0,
        allowDuplicateName: true,
      };

      try {
        await saveCustomer(payload);
      } catch (err) {
        // the copy has the same VAT No. as its source: the server asks first
        const message = errMsg(err, "");
        if (!message.startsWith("VAT No. already exists")) throw err;
        if (!(await confirm({ title: "Customer Copy", message, zIndex: 10010 })))
          return;
        const confirmed = { ...payload, confirmDuplicateVat: true };
        await saveCustomer(confirmed);
      }
    } catch (err) {
      const message = errMsg(err, "Failed to copy customer");
      // the popup shows its own warning under the ID
      if (/Customer (ID' |account )already exists/.test(message)) return "exists";
      notify.error(message);
      return;
    }

    setShowCopy(false);
    onSaved?.();

    try {
      const copy = await fetchCustomer(id);
      populate(copy);
      const match = parentAccounts.find((a) => a.accountId === copy.gAccountId);
      setLkpGAccountName(match?.accountName ?? "");
      setFoundId(id);
      notify.success(`Customer copied to ${id}`);
    } catch {
      notify.error(`Customer copied to ${id}, but it could not be loaded`);
    }
  };

  // ============================================================
  // CLEAR (edit mode: revert to the saved record)
  // ============================================================

  // every field except the ID, ID mode and GL account
  const resetFields = () => {
    setLkpHaveDivision("No");
    setLkpBusinessType("B2B");

    setTxtCustomerName("");
    setTxtLegalName("");
    setTxtBuildingNo("");
    setTxtStreetName("");
    setTxtDistrict("");
    setTxtCity("");
    setLkpCountry("UAE");
    setTxtPostalCode("");
    setTxtAdditionalNo("");
    setTxtCRNo("");
    setTxtVATNo("");

    setTxtCustomerName_AR("");
    setTxtLegalName_AR("");
    setTxtBuildingNo_AR("");
    setTxtStreetName_AR("");
    setTxtDistrict_AR("");
    setTxtCity_AR("");
    setLkpCountry_AR("UAE");
    setTxtPostalCode_AR("");
    setTxtAdditionalNo_AR("");
    setTxtCRNo_AR("");
    setTxtVATNo_AR("");

    setTxtCreditLimit("");
    setTxtCreditDays("");
    setTxtShortName("");
    setLkpStaff("");
    setTxtContact("");
    setLkpBranch("");
    setTxtEMail("");
    setTxtPhone("");
    setChkMisc(miscOnly);

    setChkCustomer(true);
    setChkSupplier(false);
    setChkInterCompany(false);
    setChkInactiveCustomer(false);
    setChkExcludeFromAgeing(false);
  };

  const handleClear = () => {
    if (customerId) {
      setOptNewCustomerID("Auto");
      setFoundId("");
      setLoadingRecord(true);
      loadRecord();
      return;
    }

    // also leaves a record that was opened by its ID
    setFoundId("");
    setPreserved({});
    loadDefaults();
    setOptNewCustomerID("Auto");
    resetFields();
  };

  // ============================================================
  // KEYBOARD: focus Customer ID on open, Enter = Tab
  // ============================================================

  const cancelRef = useRef<HTMLButtonElement>(null);

  // Runs on open, and again when an edit record finishes loading
  // (the form is unmounted while loading, which drops focus).
  useEffect(() => {
    if (loadingRecord) return;

    // Delete mode: the fields are locked, so focus Cancel (safe default)
    if (isDelete) {
      cancelRef.current?.focus();
      return;
    }

    const el =
      formRef.current?.querySelector<HTMLInputElement>("#txtCustomerID");
    el?.focus();
    // Edit popup: cursor after the ID, nothing highlighted
    if (customerId) el?.setSelectionRange(el.value.length, el.value.length);
    else el?.select();
  }, [loadingRecord, isDelete, customerId]);

  const handleEnterAsTab = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || e.defaultPrevented) return; // react-select handles Enter itself when its menu is open

    const target = e.target as HTMLElement;
    if (target.tagName !== "INPUT") return; // leave buttons / textareas alone

    if (
      target.id === "txtCustomerID" &&
      optNewCustomerID === "Manual" &&
      !isDelete &&
      !e.shiftKey
    ) {
      const id = (target as HTMLInputElement).value.trim();
      if (id && id !== recordId) {
        e.preventDefault();
        if (!e.repeat) lookupRecord(id);
        return;
      }
    }

    const root = formRef.current;
    if (!root) return;

    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>("input, select, textarea, button"),
    ).filter(
      (el) =>
        !el.hasAttribute("disabled") &&
        (el as HTMLInputElement).type !== "hidden" &&
        el.tabIndex >= 0 &&
        el.offsetParent !== null, // skip anything not visible
    );

    const index = focusables.indexOf(target);
    const next = focusables[index + (e.shiftKey ? -1 : 1)];

    if (next) {
      e.preventDefault();
      next.focus();
      if (next instanceof HTMLInputElement && next.type === "text")
        next.select();
    }
  };

  // ============================================================
  // JSX
  // ============================================================

  if (loadingRecord) {
    return (
      <div className="w-full bg-white p-6 text-center text-[12px] text-slate-500">
        {messageDialog}
        Loading customer...
      </div>
    );
  }

  return (
    <>
      {messageDialog}
      <div ref={formRef} onKeyDown={handleEnterAsTab} className="w-full bg-white">
        <CustomerHeader
          txtCustomerID={txtCustomerID}
          setTxtCustomerID={setTxtCustomerID}
          optNewCustomerID={optNewCustomerID}
          onIdModeChange={handleIdModeChange}
          idLocked={isDelete}
          lkpGAccountID={lkpGAccountID}
          setlkpGAccountID={setLkpGAccountID}
          lkpGAccountName={lkpGAccountName}
          setlkpGAccountName={setLkpGAccountName}
          lkpHaveDivision={lkpHaveDivision}
          setLkpHaveDivision={setLkpHaveDivision}
          lkpBusinessType={lkpBusinessType}
          setLkpBusinessType={setLkpBusinessType}
          onClose={onClose}
          parentAccounts={parentAccounts}
        />
        {/* Header + middle are locked in delete mode */}
        <fieldset disabled={isDelete} className="m-0 min-w-0 border-0 p-0">
          {/* MIDDLE */}
          <CustomerMiddle
            isB2B={lkpBusinessType === "B2B"}
            countries={countries}
            staffs={staffs}
            branchOptions={branchOptions}
            txtCustomerName={txtCustomerName}
            setTxtCustomerName={setTxtCustomerName}
            txtLegalName={txtLegalName}
            setTxtLegalName={setTxtLegalName}
            txtBuildingNo={txtBuildingNo}
            setTxtBuildingNo={setTxtBuildingNo}
            txtStreetName={txtStreetName}
            setTxtStreetName={setTxtStreetName}
            txtDistrict={txtDistrict}
            setTxtDistrict={setTxtDistrict}
            txtCity={txtCity}
            setTxtCity={setTxtCity}
            lkpCountry={lkpCountry}
            setLkpCountry={setLkpCountry}
            txtPostalCode={txtPostalCode}
            setTxtPostalCode={setTxtPostalCode}
            txtAdditionalNo={txtAdditionalNo}
            setTxtAdditionalNo={setTxtAdditionalNo}
            txtCRNo={txtCRNo}
            setTxtCRNo={setTxtCRNo}
            txtVATNo={txtVATNo}
            setTxtVATNo={setTxtVATNo}
            txtCustomerName_AR={txtCustomerName_AR}
            setTxtCustomerName_AR={setTxtCustomerName_AR}
            txtLegalName_AR={txtLegalName_AR}
            setTxtLegalName_AR={setTxtLegalName_AR}
            txtBuildingNo_AR={txtBuildingNo_AR}
            setTxtBuildingNo_AR={setTxtBuildingNo_AR}
            txtStreetName_AR={txtStreetName_AR}
            setTxtStreetName_AR={setTxtStreetName_AR}
            txtDistrict_AR={txtDistrict_AR}
            setTxtDistrict_AR={setTxtDistrict_AR}
            txtCity_AR={txtCity_AR}
            setTxtCity_AR={setTxtCity_AR}
            lkpCountry_AR={lkpCountry_AR}
            setLkpCountry_AR={setLkpCountry_AR}
            txtPostalCode_AR={txtPostalCode_AR}
            setTxtPostalCode_AR={setTxtPostalCode_AR}
            txtAdditionalNo_AR={txtAdditionalNo_AR}
            setTxtAdditionalNo_AR={setTxtAdditionalNo_AR}
            txtCRNo_AR={txtCRNo_AR}
            setTxtCRNo_AR={setTxtCRNo_AR}
            txtVATNo_AR={txtVATNo_AR}
            setTxtVATNo_AR={setTxtVATNo_AR}
            txtCreditLimit={txtCreditLimit}
            setTxtCreditLimit={setTxtCreditLimit}
            txtCreditDays={txtCreditDays}
            setTxtCreditDays={setTxtCreditDays}
            txtShortName={txtShortName}
            setTxtShortName={setTxtShortName}
            lkpStaff={lkpStaff}
            setLkpStaff={setLkpStaff}
            txtContact={txtContact}
            setTxtContact={setTxtContact}
            lkpBranch={lkpBranch}
            setLkpBranch={setLkpBranch}
            txtEMail={txtEMail}
            setTxtEMail={setTxtEMail}
            txtPhone={txtPhone}
            setTxtPhone={setTxtPhone}
            chkMisc={chkMisc}
            setChkMisc={setChkMisc}
            miscLocked={miscOnly}
          />
        </fieldset>

        {/* FOOTER */}
        <CustomerFooter
          chkCustomer={chkCustomer}
          setChkCustomer={setChkCustomer}
          chkSupplier={chkSupplier}
          setChkSupplier={setChkSupplier}
          chkInterCompany={chkInterCompany}
          setChkInterCompany={setChkInterCompany}
          chkInactiveCustomer={chkInactiveCustomer}
          setChkInactiveCustomer={setChkInactiveCustomer}
          chkExcludeFromAgeing={chkExcludeFromAgeing}
          setChkExcludeFromAgeing={setChkExcludeFromAgeing}
          saveLabel={isEdit ? "Modify" : "Save"}
          saveDisabled={isDelete}
          deleteDisabled={!isDelete}
          clearDisabled={isDelete}
          copyDisabled={!isEdit || isDelete}
          onCopy={() => setShowCopy(true)}
          onSave={handleSave}
          onDelete={handleDelete}
          onClear={handleClear}
        />
      </div>
      {showCopy && (
        <MasterCopyPopup
          entity="Customer"
          branchOptions={branchOptions}
          defaultBranchId={lkpBranch}
          sourceName={txtCustomerName}
          fetchNextId={() =>
            fetchNextCustomerId(CUSTOMER_ACCOUNT_TYPE_ID, PARENT_ACCOUNT_LEVEL)
          }
          onClose={() => setShowCopy(false)}
          onCopy={handleCopy}
        />
      )}
      {/* on <body>: inside the list popup it would open behind the Copy dialog */}
      {createPortal(dialog, document.body)}
    </>
  );
};

export default CustomerPage;