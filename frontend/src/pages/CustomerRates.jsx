import React, {
  useState,
  useRef,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  useColorModeValue,
  SimpleGrid,
  HStack,
  Text,
  Checkbox,
  Heading,
  Icon,
  IconButton,
  Radio,
  RadioGroup,
  Input,
  useDisclosure,
  InputGroup,
  InputLeftElement,
  Select as ChakraSelect,
  VStack,
  Tooltip,
  Progress,
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverArrow,
  PopoverBody,
  Badge,
  InputRightElement,
} from "@chakra-ui/react";
import {
  FiRefreshCw,
  FiTrash2,
  FiEdit2,
  FiSearch,
  FiClock,
  FiPrinter,
  FiList,
  FiSend,
  FiUploadCloud,
  FiLoader,
  FiTrendingDown,
  FiTrendingUp,
  FiX,
  FiPlus,
} from "react-icons/fi";
// import PageNavBar from "../components/PageNavBar";
import ConfirmDialog from "../components/modals/ConfirmDialog";
import {
  MemoizedSelect as Select,
  MemoizedSearchSelect,
} from "../components/memoizedinput/memoizedinput";
import HistoryModal from "../components/modals/customerRates/HistoryModal";
import EditRateModal from "../components/modals/customerRates/EditRateModal";
import EmailRecipientsModal from "../components/modals/customerRates/EmailrecipientsModal";
import RowErrorsModal from "../components/modals/customerRates/Rowerrorsmodal";
import BulkUploadModal from "../components/modals/customerRates/BulkUploadModal";
import AddRateModal from "../components/modals/customerRates/AddRateModal";
import DataTable from "../components/DataTable";
import useNotify from "../utils/notify";
import {
  fetchReportAccounts,
  uploadCustomerRates,
  createCustomerRate,
  fetchCustomerRates,
  sendCustomerRatesEmail,
  patchCustomerRate,
  deleteCustomerRateRow,
  bulkPatchCustomerRates,
  bulkDeleteCustomerRateRows,
  bulkCommonUpdateCustomerRates, // ★ new — explicit-ids common update (existing endpoint, kept)
  bulkCommonUpdateCustomerRatesBySelector, // ★ new — selector-based common update
  bulkDeleteCustomerRatesBySelector, // ★ new — selector-based delete
  fetchUsers,
  fetchRateHistory,
  exportCustomerRates,
  bulkPatchCustomerRatesCommon,
  downloadSampleFile,
} from "../utils/api";
import { formatDate } from "../utils/formatDate";

const normalizeHistoryEntry = (entry = {}) => ({
  id: entry.id,
  destination: entry.destination ?? "",
  areaName: entry.areaName ?? "",
  areaPrefix: entry.areaPrefix ?? "",
  rate: typeof entry.rate === "number" ? entry.rate : parseFloat(entry.rate) || 0,
  initialIncrement: Number(entry.initialIncrement ?? 60),
  subsequentIncrement: Number(entry.subsequentIncrement ?? 60),
  effectiveDate: entry.effectiveDate ?? null,
  cutoffDate: entry.cutoffDate ?? null,
  createdBy: entry.createdBy ?? null,
  updatedBy: entry.updatedBy ?? null,
  createdAt: entry.createdAt ?? null,
  updatedAt: entry.updatedAt ?? null,
});

const normalizeRateRow = (row = {}) => {
  const rawRate = row.rate ?? 0;
  return {
    id: row.id,
    destination: row.destination ?? "",
    areaName: row.areaName ?? "",
    areaPrefix: row.areaPrefix ?? "",
    rate: typeof rawRate === "number" ? rawRate : parseFloat(rawRate) || 0,
    initialIncrement: Number(row.initialIncrement ?? 60),
    subsequentIncrement: Number(row.subsequentIncrement ?? 60),
    effectiveDate: row.effectiveDate ?? null,
    createdBy: row.createdBy ?? null,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
    pastRates: Array.isArray(row.pastRates)
      ? row.pastRates.map(normalizeHistoryEntry)
      : [],
    futureRates: Array.isArray(row.futureRates)
      ? row.futureRates.map(normalizeHistoryEntry)
      : [],
  };
};

const SORT_OPTIONS = [
  { value: "areaPrefix", label: "Area Prefix" },
  { value: "initialIncrement", label: "Initial Increment" },
  { value: "subsequentIncrement", label: "Subsequent Increment" },
  { value: "rate", label: "Rate" },
];
const buildFailureMessage = (
  failedIds,
  fallbackMessage = "Some rate(s) could not be processed.",
) => {
  if (!Array.isArray(failedIds) || failedIds.length === 0)
    return fallbackMessage;

  const grouped = new Map();
  failedIds.forEach((f) => {
    const msg = f?.message || "Unknown error";
    grouped.set(msg, (grouped.get(msg) || 0) + 1);
  });

  return Array.from(grouped.entries())
    .map(([msg, count]) => (count > 1 ? `${msg} (${count})` : msg))
    .join(" — ");
};

const CHECKBOX_SX = {
  "& .chakra-checkbox__control": {
    borderRadius: "6px",
    border: "2px solid",
    borderColor: "blue.500",
    _checked: { bg: "blue.500", borderColor: "blue.500" },
  },
};

// ★ "scope" (This Rate / All Rates) is no longer a manual choice — it's
// derived from the active table view (current => row, past/future/all =>
// full-destination). So the field list only needs the delete-timing choice.
const DELETE_MODE_FIELDS = [
  {
    name: "deleteMode",
    type: "radio",
    default: "now",
    options: [
      { value: "now", label: "Delete Now" },
      { value: "later", label: "Delete Later" },
    ],
  },
  {
    name: "cutoffDate",
    type: "date",
    label: "Cutoff Date",
    required: true,
    showWhen: (values) => values.deleteMode === "later",
  },
];

// Debounce delay for search-as-you-type before it triggers a server call.
const SEARCH_DEBOUNCE_MS = 400;

// Maps the current table view to what a delete/bulk-update on it actually
// touches — shown in confirm dialogs so the user knows what "all selected"
// really means in past/future/all views.
const scopeLabelForView = (view) => (view === "current" ? "this rate" : "the full rate timeline (past & upcoming included)");

// ─── Main Component ───────────────────────────────────────────────────────────
const CustomerRates = () => {
  const notify = useNotify();
  const cardBg = useColorModeValue("white", "gray.800");
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const headerBg = useColorModeValue("gray.50", "gray.750");

  // ── State ──────────────────────────────────────────────────────────────────
  const [customers, setCustomers] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [rateType, setRateType] = useState("customer");
  const [selectedTrunk, setSelectedTrunk] = useState(null);
  const [customerTrunks, setCustomerTrunks] = useState([]);
  const [rates, setRates] = useState([]);
  const [rateHistory, setRateHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyAreaPrefix, setHistoryAreaPrefix] = useState(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [sortConfig, setSortConfig] = useState({
    key: "destination",
    dir: "asc",
  });
  const [editingRows, setEditingRows] = useState([]);
  const [editApplyMode, setEditApplyMode] = useState("individual"); 
  const [sendingEmail, setSendingEmail] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [customerSearchText, setCustomerSearchText] = useState("");
  const [ downloadingSample, setDownloadingSample] = useState(false);

  // ── Row-selection state ────────────────────────────────────────────────
  // selectionMode:
  //   'none' — nothing selected
  //   'page' — explicit row ids selected (selectedRateIds), all from the
  //            current page — this is the pre-existing behaviour
  //   'all'  — every row matching the current filters (account/trunk/
  //            search/view) is considered selected EXCEPT whatever is in
  //            excludedRateIds. No row ids for the full set ever travel to
  //            the client — only the (small) exclusion list does.
  const [selectionMode, setSelectionMode] = useState("none");
  const [selectedRateIds, setSelectedRateIds] = useState([]);
  const [excludedRateIds, setExcludedRateIds] = useState([]);
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [totalRates, setTotalRates] = useState(0);
  const [viewMode, setViewMode] = useState("current");
  const [activeView, setActiveView] = useState("current");
  const [hasPastBillingCycleChanges, setHasPastBillingCycleChanges] =
    useState(false);
  const [hasFutureBillingCycleChanges, setHasFutureBillingCycleChanges] =
    useState(false);

  const [showUploadErrorsModal, setShowUploadErrorsModal] = useState(false);
  const [uploadErrorRecord, setUploadErrorRecord] = useState(null);
  const [addingRate, setAddingRate] = useState(false);
  const { isOpen: isAddRateOpen, onOpen: onAddRateOpen, onClose: onAddRateClose } = useDisclosure();

  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: "",
    message: "",
    confirmText: "Delete",
    type: "danger",
    onConfirm: null,
    isLoading: false,
    fields: null,
  });
  const {
    isOpen: isEditOpen,
    onOpen: onEditOpen,
    onClose: onEditClose,
  } = useDisclosure();

  const { isOpen: isUploadOpen, onOpen: onUploadOpen, onClose: onUploadModalClose } = useDisclosure();

  // ── Load customers on mount ───────────────────────────────────────────────
  useEffect(() => {
    loadCustomers();
    accountOwners();

  }, []);

  useEffect(() => {
    if (selectedCustomer) {
      loadCustomerTrunks();
    } else {
      setCustomerTrunks([]);
      setSelectedTrunk(null);
      setRates([]);
      setTotalRates(0);
      resetSelection();
    }
  }, [selectedCustomer, customers, rateType]);

  const loadCustomers = async () => {
    try {
      setLoading(true);
      const data = await fetchReportAccounts();
      setCustomers(data.customers || []);
    } catch (error) {
      notify("error", `Failed to load customers: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };


  const accountOwners = async () => {
    try {
      const data = await fetchUsers();
      setUsers(data);
    } catch (error) {
      notify("error", `failed to load users: ${error.message}`);
    }
  };

  const userMap = useMemo(() => {
  const map = new Map();
  users.forEach((u) => {
    map.set(u.id, `${u.first_name || ""} ${u.last_name || ""}`.trim());
  });
  return map;
}, [users]);

  // ── Selection helpers ────────────────────────────────────────────────────
  const resetSelection = useCallback(() => {
    setSelectionMode("none");
    setSelectedRateIds([]);
    setExcludedRateIds([]);
  }, []);

  // How many rows are considered selected right now, regardless of mode.
  const selectedCount =
    selectionMode === "all" ? Math.max(totalRates - excludedRateIds.length, 0) : selectedRateIds.length;

  const buildSelector = useCallback(
    () => ({
      accountId: selectedCustomer,
      trunk: selectedTrunk,
      rateType,
      search: searchFilter || undefined,
      view: activeView,
      excludeIds: excludedRateIds,
    }),
    [selectedCustomer, selectedTrunk, rateType, searchFilter, activeView, excludedRateIds],
  );

 

  const availableCustomers = React.useMemo(() => {
    return customers.filter((account) => {
      const role = String(account.accountRole || "").toLowerCase();
      if (rateType === "vendor") return role === "vendor" || role === "both";
      return role === "customer" || role === "both";
    });
  }, [customers, rateType]);

  const customerSearchOptions = React.useMemo(
    () =>
      availableCustomers.map(
        (c) =>
          `${c.accountName} (${c.accountRole === "both" ? "Bilateral" : c.accountRole})`,
      ),
    [availableCustomers, rateType],
  );

  const loadCustomerTrunks = () => {
    if (!selectedCustomer) return;
    const customer = availableCustomers.find((c) => c.id === selectedCustomer);
    const trunksField =
      rateType === "vendor" ? "vendorTrunks" : "customerTrunks";
    const trunks = Array.isArray(customer?.[trunksField])
      ? customer[trunksField]
      : [];

    setCustomerTrunks(trunks);
    setSelectedTrunk(null);
    setRates([]);
    setTotalRates(0);
    resetSelection();
  };

  const loadCustomerRates = useCallback(
    async (targetPage = 1, searchOverride, viewOverride) => {
      if (!selectedCustomer || !selectedTrunk) {
        notify("warning", "Please select both a customer and a trunk.");
        return;
      }
      const effectiveSearch =
        searchOverride !== undefined ? searchOverride : searchFilter;
      const effectiveView =
        viewOverride !== undefined ? viewOverride : activeView;
      try {
        setLoading(true);
        const data = await fetchCustomerRates({
          accountId: selectedCustomer,
          trunk: selectedTrunk,
          search: effectiveSearch || undefined,
          page: targetPage,
          limit: rowsPerPage,
          view: effectiveView,
          rateType: rateType,
        });
        setRates(
          Array.isArray(data.data) ? data.data.map(normalizeRateRow) : [],
        );
        setTotalRates(
          data.pagination?.total ??
            (Array.isArray(data.data) ? data.data.length : 0),
        );
        setActiveView(data.view || effectiveView);
        setHasPastBillingCycleChanges(!!data.hasPastBillingCycleChanges);
        setHasFutureBillingCycleChanges(!!data.hasFutureBillingCycleChanges);
        setPage(targetPage);
        resetSelection();
      } catch (error) {
        notify("error", `Failed to load rates: ${error.message}`);
        setRates([]);
        setTotalRates(0);
        resetSelection();
      } finally {
        setLoading(false);
      }
    },
    [
      selectedCustomer,
      selectedTrunk,
      searchFilter,
      activeView,
      rowsPerPage,
      rateType,
      notify,
      resetSelection,
    ],
  );

  const canFetchRates = !!(selectedCustomer && selectedTrunk);
  const hasFetchedOnceRef = useRef(false);
  useEffect(() => {
    if (!canFetchRates || !hasFetchedOnceRef.current) return;
    const timer = setTimeout(() => {
      loadCustomerRates(1, searchFilter);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchFilter]);

  const handleFetchClick = async () => {
    hasFetchedOnceRef.current = true;
    await loadCustomerRates(1, searchFilter, viewMode);
  };

const handleSendRatesEmail = async ({ recipients, cc, billingExceptions, customMessage } = {}) => {
  if (!selectedCustomer || !selectedTrunk) return;
  try {
    setSendingEmail(true);
    const result = await sendCustomerRatesEmail(
      selectedCustomer,
      selectedTrunk,
      { recipients, cc, billingExceptions, customMessage },
    );
      if (result.success) notify("success", "Rates update email sent.");
      setShowEmailModal(false);
    } catch (error) {
      notify("error", `Failed to send email: ${error.message}`);
    } finally {
      setSendingEmail(false);
    }
  };

  // Builds the record shape RowErrorsModal expects, from whatever context
  // we have at upload time (the file, the selected account/trunk).
  const buildUploadErrorRecord = (
    file,
    rowErrors,
    createdCount = 0,
    unchangedCount = 0,
  ) => {
    const customer = availableCustomers.find((c) => c.id === selectedCustomer);
    return {
      originalFileName: file?.name || "",
      accountName: customer?.accountName || "",
      trunk: selectedTrunk,
      createdCount,
      unchangedCount,
      rowErrors,
    };
  };

  const handleFileUpload = async (file, { mode = "update", cutoffDate } = {}) => {
  if (!file) return;
  if (!selectedCustomer || !selectedTrunk) {
    notify("error", "Please select a customer and trunk first");
    return;
  }
  if (mode === "replace" && !cutoffDate) {
    notify("error", "Cutoff date is required for replace mode");
    return;
  }

  try {
    setUploading(true);
    const result = await uploadCustomerRates(selectedCustomer, selectedTrunk, file, rateType, { mode, cutoffDate });
    const rowErrors = result?.rowErrors || [];

    if (rowErrors.length > 0) {
      setUploadErrorRecord(buildUploadErrorRecord(file, rowErrors, result?.createdCount, result?.unchangedCount));
      setShowUploadErrorsModal(true);
    } else {
      notify(
        "success",
        mode === "replace"
          ? `Rates replaced. ${result?.createdCount ?? 0} rate(s) created.`
          : `${result?.createdCount ?? 0} rate(s) applied, ${result?.unchangedCount ?? 0} unchanged.`,
      );
    }

    hasFetchedOnceRef.current = true;
    await loadCustomerRates(1, searchFilter);
    onUploadModalClose();
  } catch (error) {
    const rowErrors = error?.rowErrors || [];
    if (rowErrors.length > 0) {
      setUploadErrorRecord(buildUploadErrorRecord(file, rowErrors, 0, 0));
      setShowUploadErrorsModal(true);
      onUploadModalClose();
    } else {
      notify("error", `Upload failed: ${error.message}`);
    }
  } finally {
    setUploading(false);
  }
};

const handleAddRate = async (formValues, confirmOverride = false) => {
  if (!selectedCustomer || !selectedTrunk) {
    notify("error", "Please select a customer and trunk first");
    return;
  }
  try {
    setAddingRate(true);
    const payload = {
      accountId: selectedCustomer,
      trunk: selectedTrunk,
      rateType,
      ...formValues,
      confirmOverride,
    };
    const result = await createCustomerRate(payload);

    if (result.created) {
      notify("success", "Rate created.");
    } else {
      notify("info", result.message || "Rate matches an existing entry — no changes made.");
    }
    onAddRateClose();
    hasFetchedOnceRef.current = true;
    await loadCustomerRates(1, searchFilter);
  } catch (error) {
    if (error.conflict) {
      onAddRateClose();
      setConfirmDialog({
        isOpen: true,
        title: "Rate Already Exists",
        message: error.message || "A rate already exists for this destination.",
        confirmText: "Add Anyway",
        type: "warning",
        isLoading: false,
        fields: null,
        onConfirm: async () => {
          try {
            setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
            await handleAddRate(formValues, true); // ← same payload, override ke saath
          } finally {
            setConfirmDialog((prev) => ({ ...prev, isOpen: false, onConfirm: null, isLoading: false }));
          }
        },
      });
    } else {
      notify("error", `Failed to add rate: ${error.message}`);
      throw error; // AddRateModal ko inline error dikhane do
    }
  } finally {
    setAddingRate(false);
  }
};

 const handleEditRow = useCallback(
    (row) => {
      setEditApplyMode("individual");   // ← add karo
      setEditingRows([row]);
      onEditOpen();
    },
    [onEditOpen],
  );
 
  const handleSaveEdit = async (finalizedRows) => {
    if (!finalizedRows?.length) return;
    try {
      setLoading(true);

      let result;
      if (finalizedRows.length === 1) {
        const row = finalizedRows[0];
        result = await patchCustomerRate(
          row.id,
          {
            areaName: row.areaName,
            rate: row.rate,
            initialIncrement: row.initialIncrement,
            subsequentIncrement: row.subsequentIncrement,
            effectiveDate: row.effectiveDate,
          },
          rateType,
        );
      } else {
        result = await bulkPatchCustomerRates(
          finalizedRows.map((row) => ({
            id: row.id,
            areaName: row.areaName,
            rate: row.rate,
            initialIncrement: row.initialIncrement,
            subsequentIncrement: row.subsequentIncrement,
            effectiveDate: row.effectiveDate,
          })),
          rateType,
        );
      }

      await loadCustomerRates(page, searchFilter);
      onEditClose();
      setEditingRows([]);
      resetSelection();

      const failedCount = result?.failedIds?.length || 0;
      if (failedCount > 0) {
        const detail = buildFailureMessage(result.failures);
        notify(
          "warning",
          `${result.updatedCount ?? 0} rate(s) updated, ${failedCount} failed: ${detail}`,
        );
      } else {
        notify("success", result?.message || "Rate updated successfully.");
      }
    } catch (error) {
      notify("error", `Failed to save: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleShowHistory = useCallback(
  async (row) => {
    setHistoryAreaPrefix(row.areaPrefix);
    setShowHistoryModal(true);
    setHistoryLoading(true);
    try {
      const result = await fetchRateHistory(selectedCustomer, row.areaPrefix, {
        trunk: selectedTrunk,
        rateType,
      });
      setRateHistory(Array.isArray(result.data) ? result.data.map(normalizeHistoryEntry) : []);
    } catch (error) {
      notify("error", `Failed to load rate history: ${error.message}`);
      setRateHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  },
  [selectedCustomer, selectedTrunk, rateType, notify],
);

  // ── Single-row delete — Delete Now vs Delete Later + cutoff date.
  // Scope (this rate vs whole destination) is inferred from activeView,
  // not asked for. ─────────────────────────────────────────────────────
  const handleDeleteClick = useCallback(
    (row) => {
      const scope = activeView === "current" ? "row" : "all";
      setConfirmDialog({
        isOpen: true,
        title: "Delete Rate",
        message: `Are you sure you want to delete ${scopeLabelForView(activeView)} for ${row?.destination || "this destination"}?`,
        confirmText: "Delete",
        type: "danger",
        isLoading: false,
        fields: DELETE_MODE_FIELDS,
        onConfirm: async ({ deleteMode, cutoffDate } = {}) => {
          try {
            setLoading(true);
            const result = await deleteCustomerRateRow(
              row.id,
              {
                mode: deleteMode,
                cutoffDate: deleteMode === "later" ? cutoffDate : undefined,
                scope,
              },
              rateType,
            );
            if (result.success) {
              await loadCustomerRates(page, searchFilter);
              setSelectedRateIds((prev) => prev.filter((id) => id !== row.id));
              notify(
                "success",
                deleteMode === "later"
                  ? `Rate for "${row.destination}" set to delete on ${cutoffDate}.`
                  : `Rate for "${row.destination}" deleted.`,
              );
            }
          } catch (error) {
            const detail = error.failedIds?.length
              ? buildFailureMessage(error.failedIds)
              : error.message;
            notify("error", `Failed to delete: ${detail}`);
          } finally {
            setLoading(false);
            setConfirmDialog((prev) => ({
              ...prev,
              isOpen: false,
              onConfirm: null,
              isLoading: false,
            }));
          }
        },
      });
    },
    [page, searchFilter, rateType, activeView],
  );

  const handleHistoryDeleteRequest = useCallback(
    (entry) => {
      setConfirmDialog({
        isOpen: true,
        title: "Delete Rate Entry",
        message: `Delete the ${entry.status?.toLowerCase() || ""} rate entry effective ${entry.effectiveDate} for ${entry.destination || entry.areaName}? This cannot be undone.`,
        confirmText: "Delete",
        type: "danger",
        isLoading: false,
        fields: null,
        onConfirm: async () => {
          try {
            setLoading(true);
            const result = await deleteCustomerRateRow(entry.id, {}, rateType);
            if (result.success) {
              notify("success", "Rate entry deleted.");
              await loadCustomerRates(page, searchFilter);
              // re-fetch history for same areaPrefix
              setHistoryLoading(true);
              const historyResult = await fetchRateHistory(selectedCustomer, historyAreaPrefix, {
                trunk: selectedTrunk,
                rateType,
              });
              setRateHistory(Array.isArray(historyResult.data) ? historyResult.data.map(normalizeHistoryEntry) : []);
            }
          } catch (error) {
            notify("error", `Failed to delete: ${error.message}`);
          } finally {
            setLoading(false);
            setHistoryLoading(false);
            setConfirmDialog((prev) => ({ ...prev, isOpen: false, onConfirm: null, isLoading: false }));
          }
        },
      });
    },
    [selectedCustomer, selectedTrunk, historyAreaPrefix, page, searchFilter, rateType],
  );

  // ── Bulk delete — works for BOTH selection modes.
  //   'page' mode → explicit rateIds, same as before.
  //   'all'  mode → selector (account/trunk/search/view + excludeIds) —
  //                 no ids travel from the client, backend resolves them.
  // Scope is derived from activeView in both cases. ───────────────────────
 const handleDeleteSelectedRates = useCallback(() => {
  if (selectedCount === 0) {
    notify("warning", "No rates selected.");
    return;
  }
  const isAllMode = selectionMode === "all";
  setConfirmDialog({
    isOpen: true,
    title: "Delete Selected Rates",
    message: isAllMode
      ? `Are you sure you want to delete ${selectedCount} matching rate(s) — ${scopeLabelForView(activeView)}?`
      : `Are you sure you want to delete ${selectedCount} selected rate${selectedCount !== 1 ? "s" : ""}?`,
    confirmText: `Delete ${selectedCount} Rate${selectedCount !== 1 ? "s" : ""}`,
    type: "danger",
    isLoading: false,
    fields: DELETE_MODE_FIELDS,
    onConfirm: async ({ deleteMode, cutoffDate } = {}) => {
      try {
        setLoading(true);
        const result = isAllMode
          ? await bulkDeleteCustomerRatesBySelector(
              {
                selector: buildSelector(),
                mode: deleteMode,
                cutoffDate: deleteMode === "later" ? cutoffDate : undefined,
                rateType,
              },
            )
          : await bulkDeleteCustomerRateRows(
              selectedRateIds,
              {
                mode: deleteMode,
                cutoffDate: deleteMode === "later" ? cutoffDate : undefined,
                scope: activeView === "current" ? "row" : "all",
              },
              rateType,
            );

        await loadCustomerRates(page, searchFilter);
        resetSelection();

        const successNote = deleteMode === "later" ? ` (scheduled for ${cutoffDate})` : "";
        const failedCount = result?.failedIds?.length || 0;
        if (failedCount > 0) {
          const detail = buildFailureMessage(result.failedIds);
          const deletedCount = result?.deletedCount ?? result?.scheduledCount ?? 0;
          notify(
            "warning",
            `Processed ${deletedCount} rate(s)${successNote}. ${failedCount} failed: ${detail}`,
          );
        } else {
          notify(
            "success",
            `${result?.message || `Deleted ${result?.deletedCount ?? result?.scheduledCount ?? selectedCount} rate(s)`}${successNote}.`,
          );
        }
      } catch (error) {
        const detail = error.failedIds?.length
          ? buildFailureMessage(error.failedIds)
          : error.message;
        notify("error", `Failed to delete selected rates: ${detail}`);
      } finally {
        setLoading(false);
        setConfirmDialog((prev) => ({
          ...prev,
          isOpen: false,
          onConfirm: null,
          isLoading: false,
        }));
      }
    },
  });
}, [selectionMode, selectedCount, selectedRateIds, buildSelector, page, searchFilter, rateType, activeView, resetSelection]);

  const handleExportRates = async () => {
    if (!selectedCustomer || !selectedTrunk) {
      notify("warning", "Please select a customer and a trunk.");
      return;
    }
    try {
      setExporting(true);
      await exportCustomerRates(selectedCustomer, selectedTrunk, searchFilter, rateType);
      notify("success", "Rates exported.");
    } catch (error) {
      notify("error", `Failed to export rates: ${error.message}`);
    } finally {
      setExporting(false);
    }
  };

  const sortedRates = useMemo(() => {
    return [...rates].sort((a, b) => {
      const { key, dir } = sortConfig;
      const aVal = a[key] ?? "";
      const bVal = b[key] ?? "";
      const cmp =
        typeof aVal === "number"
          ? aVal - bVal
          : String(aVal).localeCompare(String(bVal));
      return dir === "asc" ? cmp : -cmp;
    });
  }, [rates, sortConfig]);



  // ── Individual "Edit (n)" bulk-edit — only meaningful for an explicit,
  // client-visible id list (it opens EditRateModal with each row's own
  // current values). Not available when selectionMode === 'all', since
  // that could mean thousands of rows never fetched to the client — the
  // caller is responsible for not rendering this button in that mode. ──
  const handleBulkEditClick = useCallback(() => {
  if (selectionMode !== "page" || selectedRateIds.length === 0) {
    notify("warning", "No rates selected.");
    return;
  }
  const rowsToEdit = sortedRates.filter((r) => selectedRateIds.includes(r.id));
  setEditApplyMode("individual");
  setEditingRows(rowsToEdit);
  onEditOpen();
}, [selectionMode, selectedRateIds, sortedRates, onEditOpen]);

// Bulk Update — same rate/increments/date onto every selected destination.
// Works for both selection modes:
//   'page' → explicit rateIds (same as before, existing endpoint)
//   'all'  → selector, resolved server-side, prefix-deduped there too
const handleBulkCommonEditClick = useCallback(() => {
  if (selectedCount === 0) {
    notify("warning", "No rates selected.");
    return;
  }
  if (selectionMode === "page") {
    const rowsToEdit = sortedRates.filter((r) => selectedRateIds.includes(r.id));
    setEditApplyMode("common");
    setEditingRows(rowsToEdit);
  } else {
    // 'all' mode — EditRateModal just needs to know it's a common-value
    // form (no individual row values available/needed); pass an empty
    // rows array plus a count so the modal can still render its fields
    // and show how many destinations will be touched.
    setEditApplyMode("common");
    setEditingRows([]);
  }
  onEditOpen();
}, [selectionMode, selectedCount, selectedRateIds, sortedRates, onEditOpen]);

// Common bulk save handler — branches on selectionMode for the payload,
// everything else (notify/refresh) stays identical.
const handleBulkCommonSave = async ({ rateIds, fields, effectiveDate }) => {
  try {
    setLoading(true);
    const result =
      selectionMode === "all"
        ? await bulkCommonUpdateCustomerRatesBySelector({
            selector: buildSelector(),
            fields,
            effectiveDate,
            rateType,
          })
        : await bulkPatchCustomerRatesCommon(rateIds, fields, effectiveDate, rateType);

    await loadCustomerRates(page, searchFilter);
    onEditClose();
    setEditingRows([]);
    resetSelection();

    const failedCount = result?.failedIds?.length || 0;
    if (failedCount > 0) {
      const detail = buildFailureMessage(result.failures);
      notify(
        "warning",
        `${result.updatedCount ?? 0} destination(s) updated, ${failedCount} failed: ${detail}`,
      );
    } else {
      notify("success", result?.message || "Rates updated successfully.");
    }
  } catch (error) {
    notify("error", `Failed to bulk update: ${error.message}`);
  } finally {
    setLoading(false);
  }
};

const handleDownloadSample = async () => {
  try {
    setDownloadingSample(true);
    await downloadSampleFile(rateType);
  } catch (error) {
    notify("error", `Failed to download sample sheet: ${error.message}`);
  } finally {
    setDownloadingSample(false);
  }
};

  // Header checkbox — toggles page-level selection on, or clears entirely.
  // Selecting "all matching" beyond the current page happens via the
  // banner button below, once the page is fully selected.
  const handleSelectAllRates = useCallback(
    (e) => {
      if (e.target.checked) {
        setSelectionMode("page");
        setSelectedRateIds(sortedRates.map((r) => r.id));
        setExcludedRateIds([]);
      } else {
        resetSelection();
      }
    },
    [sortedRates, resetSelection],
  );

  // Row checkbox — behaviour depends on selectionMode:
  //   'page' (or 'none') → toggle membership in selectedRateIds, as before
  //   'all'               → toggle membership in excludedRateIds (a check
  //                         removes the exclusion, an uncheck adds it)
  const handleRowSelectRate = useCallback(
    (id, checked) => {
      if (selectionMode === "all") {
        setExcludedRateIds((prev) =>
          checked ? prev.filter((x) => x !== id) : [...prev, id],
        );
      } else {
        setSelectedRateIds((prev) => {
          const next = checked ? [...prev, id] : prev.filter((x) => x !== id);
          setSelectionMode(next.length > 0 ? "page" : "none");
          return next;
        });
      }
    },
    [selectionMode],
  );

  const handleSelectAllMatching = useCallback(() => {
    setSelectionMode("all");
    setExcludedRateIds([]);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchFilter("");
    setSortConfig({ key: "destination", dir: "asc" });
    if (canFetchRates) loadCustomerRates(1, "");
  }, [canFetchRates, loadCustomerRates]);

  const isFiltersActive = useMemo(() => {
    return (
      searchFilter.trim() !== "" ||
      sortConfig.key !== "destination" ||
      sortConfig.dir !== "asc" ||
      page !== 1
    );
  }, [searchFilter, sortConfig, page]);

  const COLUMNS = React.useMemo(() => {
    const isAllSelected =
      selectionMode === "all"
        ? excludedRateIds.length === 0
        : sortedRates.length > 0 && selectedRateIds.length === sortedRates.length;
    const isIndeterminate =
      selectionMode === "all"
        ? excludedRateIds.length > 0
        : selectedRateIds.length > 0 && selectedRateIds.length < sortedRates.length;

    const columns = [
      {
        key: "select",
        header: (
          <Checkbox
            sx={CHECKBOX_SX}
            isChecked={isAllSelected}
            isIndeterminate={isIndeterminate}
            onChange={handleSelectAllRates}
          />
        ),
        minWidth: "40px",
        render: (_, row) => (
          <Checkbox
            sx={CHECKBOX_SX}
            isChecked={
              selectionMode === "all"
                ? !excludedRateIds.includes(row.id)
                : selectedRateIds.includes(row.id)
            }
            onChange={(e) => handleRowSelectRate(row.id, e.target.checked)}
          />
        ),
      },
      {
        key: "areaPrefix",
        header: "Area Prefix",
        render: (value) => <Text fontSize="sm">{value || "—"}</Text>,
      },
      {
        key: "areaName",
        header: "Area Name",
        render: (_, row) => <Text fontSize="sm">{row.areaName || "—"}</Text>,
      },
      {
        key: "rate",
        header: "Rate (Minute)",
        isNumeric: true,
        render: (_, row) => (
          <Text textAlign="right" fontVariantNumeric="tabular-nums">
            {Number(row.rate ?? 0).toFixed(5)}
          </Text>
        ),
      },
      {
        key: "billingCycle",
        header: "Billing Cycle",
        maxW: "80px",
        render: (_, row) => (
          <Text textAlign="right" fontVariantNumeric="tabular-nums">
            {row.initialIncrement}/{row.subsequentIncrement}
          </Text>
        ),
      },
      {
        key: "effectiveDate",
        header: "Effective Date",
        render: (v) => <Text color="gray.600">{formatDate(v)}</Text>,
      },
    ];

    if (activeView === "past" || activeView === "all") {
      columns.push({
        key: "pastRates",
        header: `Rate History${hasPastBillingCycleChanges ? " ⚠" : ""}`,
        render: (_, row) => {
          const items = row.pastRates || [];
          if (items.length === 0) {
            return (
              <Text fontSize="sm" color="gray.400">
                --
              </Text>
            );
          }
          return (
            <VStack align="stretch" spacing={2}>
              {items.map((p, idx) => (
                <Box
                  key={p.id}
                  pb={1}
                  borderBottom={idx < items.length - 1 ? "1px solid" : "none"}
                  borderColor="gray.100"
                >
                  <HStack justify="space-between">
                    <Text
                      fontSize="sm"
                      fontWeight={600}
                      fontVariantNumeric="tabular-nums"
                    >
                      {p.rate.toFixed(5)}
                    </Text>
                    <Text fontSize="xs" color="gray.600">
                      {formatDate(p.effectiveDate)}
                    </Text>
                  </HStack>
                  <HStack justify={"space-between"}>
                  <Text fontSize="xs" color="gray.600">
                    {p.initialIncrement}/{p.subsequentIncrement}
                  </Text>
                    <IconButton
                      icon={<FiTrash2 />}
                      size="xs"
                      variant="ghost"
                      colorScheme="red"
                      aria-label="Delete"
                      onClick={() => handleDeleteClick(p)}
                    />
                  </HStack>
                </Box>
              ))}
            </VStack>
          );
        },
      });
    }

    if (activeView === "future" || activeView === "all") {
      columns.push({
        key: "futureRates",
        header: `Upcoming Rates${hasFutureBillingCycleChanges ? " ⚠" : ""}`,
        render: (_, row) => {
          const items = row.futureRates || [];

          if (items.length === 0) {
            return (
              <Text fontSize="sm" color="gray.400">
                --
              </Text>
            );
          }

          return (
            <VStack align="stretch" spacing={2}>
              {items.map((f, idx) => {
                const prevRate = idx === 0 ? row.rate : items[idx - 1].rate;
                const up = f.rate > prevRate;
                return (
                  <Box
                    key={f.id}
                    pb={1}
                    borderBottom={idx < items.length - 1 ? "1px solid" : "none"}
                    borderColor="gray.100"
                  >
                    <HStack justify="space-between">
                      <HStack spacing={1}>
                        {up ? (
                          <FiTrendingUp color="green" />
                        ) : (
                          <FiTrendingDown color="red" />
                        )}
                        <Text
                          fontSize="sm"
                          fontWeight={600}
                          color={up ? "green.500" : "red.500"}
                          fontVariantNumeric="tabular-nums"
                        >
                          {f.rate.toFixed(5)}
                        </Text>
                      </HStack>
                      <Text fontSize="xs" color="gray.600">
                        {formatDate(f.effectiveDate)}
                      </Text>
                    </HStack>
                    <HStack justify="space-between">
                    <HStack spacing={2}>
                    <Text fontSize="xs" color="gray.600">
                      {f.initialIncrement}/{f.subsequentIncrement}
                    </Text>
                    <Badge colorScheme={up?"green":"red"} fontSize={"9px"} px={2} borderRadius={"full"}> {up?"increase":"decrease"}</Badge>
                    </HStack>
                    <HStack spacing={1}>
                     <IconButton
                        icon={<FiEdit2 />}
                        size="sm"
                        variant="ghost"
                        colorScheme="blue"
                        aria-label="Edit"
                        onClick={() => handleEditRow(f)}
                      />
                    <IconButton
                      icon={<FiTrash2 />}
                      size="xs"
                      variant="ghost"
                      colorScheme="red"
                      aria-label="Delete"
                      onClick={() => handleDeleteClick(f)}
                    />
                    </HStack>
                    </HStack>
                  </Box>
                );
              })}
            </VStack>
          );
        },
      });
    }

    columns.push({
      key: "actions",
      header: "Actions",
      render: (_, row) => (
        <HStack spacing={1} justify="center">
          <IconButton
            icon={<FiEdit2 />}
            size="sm"
            variant="ghost"
            colorScheme="blue"
            aria-label="Edit"
            onClick={() => handleEditRow(row)}
          />
         <IconButton
            icon={<FiClock/>}
            size="sm"
            variant="ghost"
            colorScheme="green"
            aria-label="history"
            onClick={() => handleShowHistory(row)}  
          />
          <IconButton
            icon={<FiTrash2 />}
            size="sm"
            variant="ghost"
            colorScheme="red"
            aria-label="Delete"
            onClick={() => handleDeleteClick(row)}
          />
        </HStack>
      ),
    });

    return columns;
  }, [
    sortedRates,
    selectedRateIds,
    selectionMode,
    excludedRateIds,
    handleSelectAllRates,
    handleRowSelectRate,
    handleEditRow,
    handleDeleteClick,
    handleShowHistory,
    activeView,
    hasPastBillingCycleChanges,
    hasFutureBillingCycleChanges,
  ]);

  // Banner: shown once the whole current page is selected in 'page' mode
  // and more rows exist beyond it — lets the user extend selection to
  // every row matching the current filters/view without fetching them.
  const showSelectAllMatchingBanner =
    selectionMode === "page" &&
    sortedRates.length > 0 &&
    selectedRateIds.length === sortedRates.length &&
    totalRates > sortedRates.length;

  return (
    <Box>
      {/* <PageNavBar
        title={rateType === "vendor" ? "Vendor Rates" : "Customer Rates"}
        description="Manage and upload account-specific rates per trunk."
      /> */}

      <Box py={6} pb={2}>
        {/* ── Selection Panel ── */}
        <Box
          bg={cardBg}
          border="1px solid"
          borderColor={borderColor}
          borderRadius="xl"
          p={{ base: 4, md: 4 }}
          mb={2}
          boxShadow="sm"
        >
          <SimpleGrid
            columns={{ base: 1, sm: 2, lg: 3, xl: 4 }}
            spacing={{ base: 4, md: 5 }}
            alignItems="end"
          >
            <FormControl isRequired>
              <FormLabel fontSize="12px" fontWeight="600" color="gray.500">
                Rate Type
              </FormLabel>

              <RadioGroup
                value={rateType}
                onChange={(value) => {
                  setRateType(value);
                  setSelectedCustomer(null);
                  setSelectedTrunk(null);
                  setCustomerTrunks([]);
                  setRates([]);
                  setTotalRates(0);
                  resetSelection();
                  setCustomerSearchText("");
                }}
              >
                <HStack
                  spacing={4}
                  wrap="wrap"
                  align="center"
                >
                  <Radio value="customer">Customer</Radio>
                  <Radio value="vendor">Vendor</Radio>
                </HStack>
              </RadioGroup>
            </FormControl>

            <FormControl isRequired>
              <FormLabel fontSize="12px" fontWeight="600" color="gray.500">
                {rateType === "vendor" ? "Vendor Account" : "Customer Account"}
              </FormLabel>

              <MemoizedSearchSelect
                name="customerSearch"
                placeholder="Search by account name..."
                bg="gray.100"
                data={customerSearchText}
                options={customerSearchOptions}
                onChange={(e) => setCustomerSearchText(e.target.value)}
                onSelect={(e) => {
                  const label = e.target.value;
                  const match = availableCustomers.find(
                    (c) =>
                      `${c.accountName} (${c.accountRole === "both" ? "Bilateral" : c.accountRole})` ===
                      label,
                  );

                  if (match) {
                    setSelectedCustomer(match.id);
                    setCustomerSearchText(label);
                    setRates([]);
                    setTotalRates(0);
                    hasFetchedOnceRef.current = false;
                  }
                }}
              />
            </FormControl>

            <FormControl isRequired isDisabled={!selectedCustomer}>
              <FormLabel fontSize="12px" fontWeight="600" color="gray.500">
                Trunk
              </FormLabel>

              <Select
                size="sm"
                value={selectedTrunk || ""}
                onChange={(e) => {
                  setSelectedTrunk(e.target.value || null);
                  setRates([]);
                  setTotalRates(0);
                  resetSelection();
                  hasFetchedOnceRef.current = false;
                }}
                placeholder="— Select trunk —"
              >
                {customerTrunks.map((trunk) => (
                  <option key={trunk.prefix} value={trunk.prefix}>
                    {`${trunk.name} (${trunk.prefix})`}
                  </option>
                ))}
              </Select>
            </FormControl>

            <FormControl>
              <FormLabel fontSize="12px" fontWeight="600" color="gray.500">
                Rate View
              </FormLabel>

              <Select
                size="sm"
                value={viewMode}
                onChange={(e) => setViewMode(e.target.value)}
              >
                <option value="current">Current Only</option>
                <option value="past">Current + Past</option>
                <option value="future">Current + Upcoming</option>
                <option value="all">Full Timeline</option>
              </Select>
            </FormControl>
             <Flex
                           gridColumn="1 / -1"
                           justify={{ base: "flex-end", sm: "flex-end" }}
                           wrap="wrap"
                           gap={3}
                           mt={{ base: 1, sm: 0 }}
                         >

            <Button
              minW={"120px"}
              w={"150px"}
              size="sm"
              border="1px solid"
              borderColor="purple.500"
              bg="purple.100"
              _hover={{ bg: "purple.200" }}
              borderRadius="8px"
              color="purple.700"
              fontWeight={600}
              leftIcon={<Icon as={FiPrinter} color="purple.500" />}
              onClick={handleDownloadSample}
              isLoading={downloadingSample}
              loadingText="Downloading..."
            >
              Sample sheet
            </Button>
            <Button
              leftIcon={<FiRefreshCw />}
              w={ "140px" }
              minW={{ md: "100px" }}
              size="sm"
              border="1px solid"
              borderColor="green.500"
              bg="green.100"
              color="green.600"
              _hover={{ bg: "green.200" }}
              borderRadius="md"
              isDisabled={!canFetchRates}
              isLoading={loading}
              loadingText="Fetching..."
              onClick={handleFetchClick}
              fontWeight="600"
              alignSelf="end"
            >
              Fetch Rates
            </Button>
            </Flex>
          </SimpleGrid>
        </Box>

        {/* ── Upload + Actions Panel ── */}
        {canFetchRates && (
          <Flex
            mb={2}
            flex={1}
            justify={{base:"center",md:"flex-end"}}
            align="center"
            gap={3}
            wrap="wrap"
            gridColumn={{ base: 2, md: 6 }}
          >
           <Button leftIcon={<FiPlus/>} minW="90px" size="sm" fontWeight={600}
              border="1px solid" borderColor="gray.400" bg="gray.100"
              _hover={{ bg: "blue.50", borderColor: "blue.400", color: "blue.700" }}
              borderRadius="8px" color="gray.700"
              onClick={onAddRateOpen}
              isDisabled={!canFetchRates}
            >
              Add Rate
            </Button>
           
            <Button
              leftIcon={<FiUploadCloud />}
              minW="150px" size="sm" fontWeight={600}
              border="1px solid" borderColor="gray.400" bg="gray.100"
              _hover={{ bg: "blue.50", borderColor: "blue.400", color: "blue.700" }}
              borderRadius="8px" color="gray.700"
              onClick={onUploadOpen}
            >
              Upload New Rates
            </Button>

            <Button
              minW={"150px"}
              w={"150px"}
              size="sm"
              border="1px solid"
              borderColor="purple.500"
              bg="purple.100"
              _hover={{ bg: "purple.200" }}
              borderRadius="8px"
              color="purple.700"
              fontWeight={600}
              leftIcon={<Icon as={FiPrinter} color="purple.500" />}
              onClick={handleExportRates}
              isLoading={exporting}
              loadingText="Exporting..."
              isDisabled={totalRates === 0}
            >
              Download sheet
            </Button>

            {rateType === "customer" && (
              <Button
                minW={"100px"}
                w={"120px"}
                size="sm"
                fontWeight={600}
                border="1px solid"
                borderColor="blue.500"
                bg="blue.100"
                _hover={{ bg: "blue.200" }}
                borderRadius="8px"
                color="blue.600"
                leftIcon={<FiSend />}
                onClick={() => setShowEmailModal(true)}
                isDisabled={totalRates === 0}
              >
                Send Rates
              </Button>
            )}

          </Flex>
        )}

        {/* ── Rates Table ── */}
        {canFetchRates && (
          <Box
            bg={cardBg}
            border="1px solid"
            borderColor={borderColor}
            borderRadius="xl"
            boxShadow="sm"
            overflow="hidden"
          >
            <Box
              px={{ base: 2 , md: 4 }}
              py={3}
              borderBottom="1px solid"
              borderColor={borderColor}
              bg={headerBg}
            >
              <Flex
                py={0}
                justify="space-between"
                align={{ base: "stretch", lg: "center" }}
                gap={3}
                flexDirection={{ base: "column", lg: "row" }}
              >
                {/* Title + bulk edit/delete — always one row */}
                <HStack
                  spacing={2}
                  w={{ base: "100%", lg: "auto" }}
                  justify={{ base: "space-between", lg: "flex-start" }}
                >
                  <Checkbox
                    sx={CHECKBOX_SX}
                    isChecked={selectionMode === "all"}
                    onChange={(e) => {
                      if (e.target.checked) {
                        handleSelectAllMatching();
                      } else {
                        resetSelection();
                      }
                    }}
                  />
                  <Text
                    pr={{ base: 2, lg: 5 }}
                    fontSize="md"
                    fontWeight={600}
                    color="gray.600"
                    whiteSpace="nowrap"
                  >
                     All Active Rates
                  </Text>
                  {selectedCount > 0 && (
                    <HStack spacing={2} flexShrink={0}>
                      {/* ★ Individual "Edit (n)" is hidden entirely once the
                          user has selected every matching row — editing
                          per-row values needs each row's own data, which we
                          deliberately never fetch to the client in that
                          mode. Only visible for explicit page-selection. */}
                      {selectionMode === "page" && (
                        <Button
                          minW={{ base: "auto", lg: "100px" }}
                          px={2}
                          size="sm"
                          border="1px solid"
                          borderColor="blue.500"
                          bg="blue.100"
                          fontWeight={600}
                          _hover={{ bg: "blue.200" }}
                          borderRadius="8px"
                          color="blue.600"
                          leftIcon={<FiEdit2 />}
                          onClick={handleBulkEditClick}
                        >
                          Edit ( {selectedCount} )
                        </Button>
                      )}

                       <Button
                        minW={{ base: "auto", lg: "140px" }}
                        px={2}
                        size="sm"
                        border="1px solid"
                        borderColor="teal.500"
                        bg="teal.100"
                        fontWeight={600}
                        _hover={{ bg: "teal.200" }}
                        borderRadius="8px"
                        color="teal.700"
                        leftIcon={<FiEdit2 />}
                        onClick={handleBulkCommonEditClick}
                      >
                        Bulk Update ( {selectedCount} )
                      </Button>
                      <Button
                        minW={{ base: "auto", lg: "120px" }}
                        px={{ base: 2, lg: 2 }}
                        size="sm"
                        fontWeight={600}
                        border="1px solid"
                        borderColor="red.500"
                        bg="red.100"
                        _hover={{ bg: "red.200" }}
                        borderRadius="8px"
                        color="red.500"
                        leftIcon={<FiTrash2 />}
                        onClick={handleDeleteSelectedRates}
                      >
                        Delete ( {selectedCount} )
                      </Button>
                    </HStack>
                  )}
                </HStack>

                {(rates.length > 0 || searchFilter) && (
                  <Flex
                    gap={2}
                    flexDirection={{ base: "column", lg: "row" }}
                    align={{ base: "stretch", lg: "center" }}
                    w={{ base: "100%", lg: "auto" }}
                  >
                    {/* Sort key + Asc/Desc — always one row */}
                    <HStack spacing={2} flexShrink={0}>
                      <Text fontSize="sm" color="gray.700" whiteSpace="nowrap">
                        Sort :
                      </Text>
                      <ChakraSelect
                        size="sm"
                        borderRadius="lg"
                        bg="white"
                        flex={{ base: "1 1 auto", lg: "unset" }}
                        w={{ base: "auto", lg: "100px" }}
                        value={sortConfig.key}
                        placeholder="Select sort key"
                        onChange={(e) =>
                          setSortConfig((prev) => ({
                            ...prev,
                            key: e.target.value,
                          }))
                        }
                      >
                        {SORT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </ChakraSelect>
                      <ChakraSelect
                        size="sm"
                        borderRadius="lg"
                        bg="white"
                        flex={{ base: "0 0 80px", lg: "unset" }}
                        w={{ base: "80px", lg: "90px" }}
                        value={sortConfig.dir}
                        onChange={(e) =>
                          setSortConfig((prev) => ({
                            ...prev,
                            dir: e.target.value,
                          }))
                        }
                      >
                        <option value="asc">Asc</option>
                        <option value="desc">Desc</option>
                      </ChakraSelect>
                    </HStack>

                    <InputGroup size="sm" maxW={{ base: "100%", lg: "300px" }}>
                      <InputLeftElement pointerEvents="none">
                        <Icon as={FiSearch} color="gray.400" />
                      </InputLeftElement>
                      <Input
                        placeholder="Country/AreaPrefix . . . ."
                        value={searchFilter}
                        onChange={(e) => {
                          hasFetchedOnceRef.current = true;
                          setSearchFilter(e.target.value);
                        }}
                        borderRadius="md"
                        bg="white"
                      />
                      {searchFilter && (
                                        <InputRightElement>
                                          <IconButton aria-label="Clear search" icon={<FiX />} size="xs" variant="ghost"
                                            color="gray.500" _hover={{ color: "red.500", bg: "red.50" }}
                                            onClick={() => setSearchFilter("")} />
                                        </InputRightElement>
                                      )}
                    </InputGroup>

                    {/* Clear Filters — own row, right-aligned on mobile */}
                    <Flex
                      justify={{ base: "flex-end", lg: "flex-start" }}
                      w={{ base: "100%", lg: "auto" }}
                    >
                      <Button
                        color="red.600"
                        minW="100px"
                        fontWeight={600}
                        border="1px solid"
                        borderColor="red.600"
                        size="sm"
                        bg="red.50"
                        _hover={{ bg: "red.100" }}
                        borderRadius="8px"
                        onClick={handleClearFilters}
                        isDisabled={!isFiltersActive}
                      >
                        Clear Filters
                      </Button>
                    </Flex>
                  </Flex>
                )}
              </Flex>

              {/* ★ Select-all-matching banner / all-mode summary */}
              {showSelectAllMatchingBanner && (
                <HStack
                  mt={3}
                  fontSize="sm"
                  bg="blue.50"
                  color="blue.700"
                  px={3}
                  py={2}
                  borderRadius="md"
                  justify="space-between"
                  wrap="wrap"
                >
                  <Text>
                    All {sortedRates.length} rows on this page are selected.
                  </Text>
                  <Button size="xs" variant="link" colorScheme="blue" onClick={handleSelectAllMatching}>
                    Select all {totalRates} rows matching this filter
                  </Button>
                </HStack>
              )}
              {selectionMode === "all" && (
                <HStack
                  mt={3}
                  fontSize="sm"
                  bg="blue.50"
                  color="blue.700"
                  px={3}
                  py={2}
                  borderRadius="md"
                  justify="space-between"
                  wrap="wrap"
                >
                  <Text>
                    {selectedCount} row(s) selected — every row matching the current filters
                    {excludedRateIds.length > 0 ? ` (${excludedRateIds.length} deselected)` : ""}.
                  </Text>
                  <Button size="xs" variant="link" colorScheme="blue" onClick={resetSelection}>
                    Clear selection
                  </Button>
                </HStack>
              )}
            </Box>

            <DataTable
              isLoading={loading}
              emptyMessage={
                totalRates === 0 && !searchFilter
                  ? "No rates loaded. Select a customer and trunk, then click Fetch Rates."
                  : searchFilter
                    ? `No results match "${searchFilter}"`
                    : "No rates found."
              }
              columns={COLUMNS}
              data={sortedRates}
              striped
              rowactions={false}
              height="400px"
              serverPagination
              page={page}
              pageSize={rowsPerPage}
              total={totalRates}
              onPageChange={(p) => loadCustomerRates(p, searchFilter)}
              onPageSizeChange={(size) => {
                setRowsPerPage(size);
                loadCustomerRates(1, searchFilter);
              }}
            />
          </Box>
        )}
      </Box>

      <HistoryModal
        isOpen={showHistoryModal}
        onClose={() => {
          setShowHistoryModal(false);
          setRateHistory([]);
          setHistoryAreaPrefix(null);
        }}
        loading={historyLoading}
        rateHistory={rateHistory}
        userMap={userMap}              
        onRequestDelete={handleHistoryDeleteRequest}
      />
      
      <EditRateModal
        isOpen={isEditOpen}
        onClose={onEditClose}
        loading={loading}
        rows={editingRows}
        applyMode={editApplyMode}
        // In 'all' selection mode there are no concrete rows to pass —
        // give the modal the count instead so it can still show
        // "Applying to 812 destinations" without needing row data.
        bulkTargetCount={selectionMode === "all" ? selectedCount : editingRows.length}
        onSave={handleSaveEdit}
        onBulkSave={handleBulkCommonSave}
      />
      <EmailRecipientsModal
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        onSend={handleSendRatesEmail}
        loading={sendingEmail}
      />
      <RowErrorsModal
        isOpen={showUploadErrorsModal}
        onClose={() => {
          setShowUploadErrorsModal(false);
          setUploadErrorRecord(null);
        }}
        record={uploadErrorRecord}
      />
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() =>
          setConfirmDialog((prev) => ({
            ...prev,
            isOpen: false,
            onConfirm: null,
            isLoading: false,
          }))
        }
        onConfirm={async (values) => {
          if (!confirmDialog.onConfirm || confirmDialog.isLoading) return;
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          try {
            await confirmDialog.onConfirm(values);
          } finally {
            setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
          }
        }}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        type={confirmDialog.type}
        fields={confirmDialog.fields}
        isLoading={confirmDialog.isLoading || loading}
      />
      <BulkUploadModal
  isOpen={isUploadOpen}
  onClose={onUploadModalClose}
  uploading={uploading}
  accountLabel={customerSearchText}
  trunkLabel={selectedTrunk}
  onUpload={handleFileUpload}
/>
<AddRateModal
  isOpen={isAddRateOpen}
  onClose={onAddRateClose}
  submitting={addingRate}
  accountLabel={customerSearchText}
  trunkLabel={selectedTrunk}
  onSubmit={handleAddRate}
/>
    </Box>
  );
};

export default CustomerRates;