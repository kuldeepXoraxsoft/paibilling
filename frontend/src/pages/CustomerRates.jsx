import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  useColorModeValue,
  SimpleGrid,
  VStack,
  HStack,
  Text,
  Heading,
  Badge,
  Icon,
  IconButton,
  Radio,
  Spinner,
  Center,
  Input,
  useDisclosure,
  InputGroup,
  InputLeftElement,
  Select as ChakraSelect,
} from "@chakra-ui/react";
import {
  FiDownload,
  FiRefreshCw,
  FiTrash2,
  FiEdit2,
  FiSearch,
  FiClock,
  FiArrowLeft,
  FiSave,
  FiInfo,
  FiList,
  FiMail,
  FiUploadCloud,
  FiLoader,
} from "react-icons/fi";
import PageNavBar from "../components/PageNavBar";
import ConfirmDialog from "../components/modals/ConfirmDialog";
import { MemoizedSelect as Select } from "../components/memoizedinput/memoizedinput";
import ChangePreviewModal from "../components/modals/customerRates/ChangePreviewModal";
import HistoryModal from "../components/modals/customerRates/HistoryModal";
import ChangesModal from "../components/modals/customerRates/ChangesModal";
import EditRateModal from "../components/modals/customerRates/EditRateModal";
import { pickComparableFields } from "../utils/Ratecomparison";
import DataTable from "../components/DataTable";
import useNotify from "../utils/notify";
import {
  fetchReportAccounts,
  uploadCustomerRates,  
  fetchCustomerRates,
  updateCustomerRates,
  deleteCustomerRate,
  revertCustomerRate,
  fetchCustomerRatesHistory,
  fetchCustomerRatesChanges,
  sendCustomerRatesEmail,
  patchCustomerRate,
  deleteCustomerRateRow,
} from "../utils/api";
import * as XLSX from "xlsx";

const normalizeRateRow = (row = {}) => {
  const rawRate =
    row.rate ??
    row.Rate ??
    row["Rate(Minute)"] ??
    row["Rate (Minute)"] ??
    0;

  return {
  id: row.id,
  versionId: row.versionId,

  destination: row.destination ?? row.Destination ?? "",

  areaName:
    row.areaName ??
    row["Area Name"] ??
    row["Area name"] ??
    "",

  areaPrefix:
    row.areaPrefix ??
    row["Area Prefix"] ??
    row["Area prefix"] ??
    "",

  rate:
    typeof rawRate === "number"
      ? rawRate
      : parseFloat(rawRate) || 0,

  initialIncrement:
    Number(row.initialIncrement ?? row["Initial Increment"] ?? 60),

  subsequentIncrement:
    Number(row.subsequentIncrement ?? row["Subsequent Increment"] ?? 60),
};
};

const SORT_OPTIONS = [
  { value: "areaPrefix", label: "Area Prefix" },
  {value: "initialIncrement", label: "Initial Increment"},
  {value: "subsequentIncrement", label: "Subsequent Increment"},
  { value: "rate", label: "Rate" },
];

const buildColumns = (onEdit, onDelete) => [
  {
    key: "destination",
    header: "Destination",
    render: (value) => (
      <Text   fontSize="sm">
        {value || "—"}
      </Text>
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
    render: (_value, row) => (
      <Text fontSize="sm">
        {row.areaName || row["Area name"] || row["Area Name"] || "—"}
      </Text>
    ),
  },
  {
    key: "rate",
    header: "Rate (Minute) USD",
    isNumeric: true,
    render: (_value, row) => (
      <Text textAlign="right" fontVariantNumeric="tabular-nums">
        {Number(row.rate ?? 0).toFixed(5)}
      </Text>
    ),
  },
  {
      key:"initialIncrement",
      header:"Initial Increment",
      render:(v)=>v
  },
  {
      key:"subsequentIncrement",
      header:"Subsequent Increment",
      render:(v)=>v
  },
  {
    key: "actions",
    header: "Actions",
    render: (_value, row) => (
      <HStack spacing={1} justify="center">
        <IconButton
          icon={<FiEdit2 />}
          size="sm"
          variant="ghost"
          colorScheme="blue"
          aria-label="Edit"
          onClick={() => onEdit(row)}
        />
        <IconButton
          icon={<FiTrash2 />}
          size="sm"
          variant="ghost"
          colorScheme="red"
          aria-label="Delete"
          onClick={() => onDelete(row)}
        />
      </HStack>
    ),
  },
];

// ─── Main Component ───────────────────────────────────────────────────────────
const CustomerRates = () => {
  const notify = useNotify();
  const fileInputRef = useRef(null);
  const cardBg = useColorModeValue("white", "gray.800");
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const headerBg = useColorModeValue("gray.50", "gray.750");

  // ── State ──────────────────────────────────────────────────────────────────
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [rateType, setRateType] = useState("customer");
  const [selectedTrunk, setSelectedTrunk] = useState(null);
  const [customerTrunks, setCustomerTrunks] = useState([]);
  const [rates, setRates] = useState([]);
  const [currentRateId, setCurrentRateId] = useState(null);
  const [uploadedRates, setUploadedRates] = useState([]);
  const [changeTracking, setChangeTracking] = useState(null);
  const [rateHistory, setRateHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showChangePreview, setShowChangePreview] = useState(false);
  const [changeAction, setChangeAction] = useState("replace-all");
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [searchFilter, setSearchFilter] = useState("");
  const [sortConfig, setSortConfig] = useState({
    key: "destination",
    dir: "asc",
  });
  const [pendingUploadFile, setPendingUploadFile] = useState(null);
  const [editingOriginalRow, setEditingOriginalRow] = useState(null);
  const [editingRateData, setEditingRateData] = useState({});
  const [changesData, setChangesData] = useState(null);
  const [showChangesModal, setShowChangesModal] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [notifyOnUpload, setNotifyOnUpload] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(Date.now());
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: "",
    message: "",
    confirmText: "Delete",
    type: "danger",
    onConfirm: null,
    isLoading: false,
  });
  const {
    isOpen: isEditOpen,
    onOpen: onEditOpen,
    onClose: onEditClose,
  } = useDisclosure();

  // ── Load customers on mount ───────────────────────────────────────────────
  useEffect(() => {
    loadCustomers();
  }, []);

  useEffect(() => {
    if (selectedCustomer) {
      loadCustomerTrunks();
    } else {
      setCustomerTrunks([]);
      setSelectedTrunk(null);
      setRates([]);
      setCurrentRateId(null);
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
const availableCustomers = React.useMemo(() => {
  return customers.filter((account) => {
    const role = String(account.accountRole || "").toLowerCase();
    if (rateType === "vendor") {
      return role === "vendor" || role === "both";
    }
    return role === "customer" || role === "both";
  });
}, [customers, rateType]);

  const loadCustomerTrunks = () => {
  if (!selectedCustomer) return;
  const customer = availableCustomers.find((c) => c.id === selectedCustomer);

  const trunksField = rateType === "vendor" ? "vendorTrunks" : "customerTrunks";
  const trunks = Array.isArray(customer?.[trunksField])
        ? customer[trunksField]
        : [];

      setCustomerTrunks(trunks);
      setSelectedTrunk(null);
      setRates([]);
      setCurrentRateId(null);
    };

  const loadCustomerRates = async () => {
    if (!selectedCustomer || !selectedTrunk) {
      notify("warning", "Please select both a customer and a trunk.");
      return;
    }
    try {
      setLoading(true);
      const data = await fetchCustomerRates({
        accountId: selectedCustomer,
        trunk: selectedTrunk,
        isActive: true,
      });
      const activeRates = (data.data || []).filter((r) => r.isActive);

      if (activeRates.length > 0) {
        const latestRate = activeRates[0];

        setCurrentRateId(latestRate.id);

        setRates(
          Array.isArray(latestRate.rates)
            ? latestRate.rates.map(normalizeRateRow)
            : []
        );
      } else {
        setCurrentRateId(null);
        setRates([]);
      }
    } catch (error) {
      notify("error", `Failed to load rates: ${error.message}`);
      setRates([]);
    } finally {
      setLoading(false);
    }
  };

  const loadRateHistory = async () => {
    if (!selectedCustomer || !selectedTrunk) return;
    try {
      setLoading(true);
      const data = await fetchCustomerRatesHistory(
        selectedCustomer,
        selectedTrunk,
      );
      setRateHistory(data.data || []);
    } catch (error) {
      notify("error", `Failed to load history: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const loadRateChanges = async () => {
  if (!selectedCustomer || !selectedTrunk) return;
  try {
    setLoading(true);
    const data = await fetchCustomerRatesChanges(selectedCustomer, selectedTrunk);
    setChangesData(data);
  } catch (error) {
    notify("error", `Failed to load changes: ${error.message}`);
  } finally {
    setLoading(false);
  }
};

const handleSendRatesEmail = async () => {
  if (!selectedCustomer || !selectedTrunk) return;
  try {
    setSendingEmail(true);
    const result = await sendCustomerRatesEmail(selectedCustomer, selectedTrunk);
    if (result.success) {
      notify("success", "Rates update email sent.");
    }
  } catch (error) {
    notify("error", `Failed to send email: ${error.message}`);
  } finally {
    setSendingEmail(false);
  }
};

  const parseExcelFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const data = new Uint8Array(evt.target.result);
          const workbook = XLSX.read(data, { type: "array" });
          const sheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[sheetName];
          const parsed = XLSX.utils.sheet_to_json(sheet);
          resolve(parsed);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  
  const notifyIfNeeded = async () => {
    if (!notifyOnUpload) return;
    try {
      await sendCustomerRatesEmail(selectedCustomer, selectedTrunk);
      notify("success", "Rates update email sent.");
    } catch (error) {
      notify("error", `Rates saved, but email failed: ${error.message}`);
    }
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    if (!selectedCustomer || !selectedTrunk) {
      notify("error", "Please select a customer and trunk first");
      return;
    }

    const validTypes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "text/csv",
    ];
    if (
      !validTypes.includes(file.type) &&
      !file.name.match(/\.(xlsx|xls|csv)$/i)
    ) {
      notify("error", "Invalid file type. Please upload XLSX, XLS, or CSV.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      notify("error", "File size exceeds 10MB limit.");
      return;
    }

    try {
      setUploading(true);
      setPendingUploadFile(file);
      const parsedData = await parseExcelFile(file);

      const normalized = parsedData.map(normalizeRateRow);

      setUploadedRates(normalized);

      const previousRates = Array.isArray(rates) ? rates : [];
      const rowKey = (r) => `${r.areaPrefix}||${r.areaName}`;

      const changeTrackingPreview = {
        added: normalized.filter(
          (newRate) => !previousRates.some((prev) => rowKey(prev) === rowKey(newRate))
        ),
        updated: normalized.filter((newRate) =>
          previousRates.some(
            (prev) =>
              rowKey(prev) === rowKey(newRate) &&
              JSON.stringify(pickComparableFields(prev)) !== JSON.stringify(pickComparableFields(newRate)),
          ),
        ),
        removed: previousRates.filter(
          (prevRate) => !normalized.some((newRate) => rowKey(newRate) === rowKey(prevRate))
        ),
        timestamp: new Date(),
      };

      setChangeTracking(changeTrackingPreview);
      setEffectiveDate(Date.now());
      setShowChangePreview(true);
      notify(
        "success",
        `${normalized.length} rates parsed. Review and apply changes.`,
      );
    } catch (error) {
      notify("error", `Upload failed: ${error.message}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleInputChange = (e) => handleFileUpload(e.target.files?.[0]);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFileUpload(file);
    },
    [selectedCustomer, selectedTrunk],
  );

  const handleApplyChanges = async () => {
    if (!pendingUploadFile && !currentRateId) {
      notify("error", "No uploaded file to apply.");
      return;
    }
    try {
      setLoading(true);
      if (currentRateId) {
        const result = await updateCustomerRates(currentRateId, {
        rateData: uploadedRates,
        action: changeAction,
      });
        if (result.success) {
          notify("success", `Rates updated successfully (${changeAction}).`);
          setShowChangePreview(false);
          setUploadedRates([]);
          setChangeTracking(null);
          setPendingUploadFile(null);
          await loadCustomerRates();
          await notifyIfNeeded(); 
        }
      } else {
        const result = await uploadCustomerRates(
          selectedCustomer,
          selectedTrunk,
          pendingUploadFile,
          false,
          effectiveDate,
        );
        if (result.success) {
          notify("success", "Rates uploaded successfully.");
          setShowChangePreview(false);
          setUploadedRates([]);
          setChangeTracking(null);
          setPendingUploadFile(null);
          if (result.data && (result.data.id || result.data._id)) {
            setCurrentRateId(result.data.id ?? result.data._id ?? null);
          }
          await loadCustomerRates();
          await notifyIfNeeded(); 
        }
      }
    } catch (error) {
      notify("error", `Failed to apply changes: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleEditRow = (row) => {
  setEditingOriginalRow(row);
  setEditingRateData({ ...row });
  onEditOpen();
};

const handleSaveEdit = async (finalizedRow) => {
  if (!editingOriginalRow || !currentRateId) return;

  try {
    setLoading(true);

   const result = await patchCustomerRate(editingOriginalRow.id, {
      areaName: finalizedRow.areaName,
      areaPrefix: finalizedRow.areaPrefix,
      rate: finalizedRow.rate,
      initialIncrement: finalizedRow.initialIncrement,
      subsequentIncrement: finalizedRow.subsequentIncrement,
    });

    if (result.success) {
      await loadCustomerRates();

      onEditClose();
      setEditingOriginalRow(null);

      notify("success", "Rate updated successfully.");
    }
  } catch (error) {
    notify("error", `Failed to save: ${error.message}`);
  } finally {
    setLoading(false);
  }
};

const handleDeleteClick = (row) => {
  setConfirmDialog({
    isOpen: true,
    title: "Delete Rate",
    message: `Are you sure you want to delete the rate for ${row?.destination || "this destination"}? This action cannot be undone.`,
    confirmText: "Delete",
    type: "danger",
    isLoading: false,
    onConfirm: async () => {
      try {
        setLoading(true);

        const result = await deleteCustomerRateRow(row.id);

        if (result.success) {
          await loadCustomerRates();

          notify(
            "success",
            `Rate for "${row.destination}" deleted.`
          );
        }
      } catch (error) {
        notify("error", `Failed to delete: ${error.message}`);
      } finally {
        setLoading(false);

        setConfirmDialog((prev) => ({
          ...prev,
          isOpen: false,
          onConfirm: null,
          isLoading: false,
        }));
      }
    }
  });
};

  const handleRevertRate = async (id) => {
    try {
      setLoading(true);
      const result = await revertCustomerRate(id);
      if (result.success) {
        notify("success", "Rates reverted successfully.");
        setShowHistoryModal(false);
        await loadCustomerRates();
      }
    } catch (error) {
      notify("error", `Failed to revert: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const exportRatesToExcel = () => {
    if (rates.length === 0) {
      notify("warning", "No rates to export.");
      return;
    }
    const exportRows = rates.map(r=>({
        Destination:r.destination,
        "Area Prefix":r.areaPrefix,
        "Area Name":r.areaName,
        Rate:r.rate,
        InitialIncrement:r.initialIncrement,
        SubsequentIncrement:r.subsequentIncrement,
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rates");
    const customer = availableCustomers.find((c) => c.id === selectedCustomer);
    const filename = `${customer?.accountName || "customer"}_${selectedTrunk}_rates_${new Date().toISOString().split("T")[0]}.xlsx`;
    XLSX.writeFile(wb, filename);
    notify("success", "Rates exported.");
  };

  const filteredRates = rates
  .filter((r) => {
    const q = searchFilter.toLowerCase();
    return (
      String(r.destination || r["Area prefix"] || r.areaPrefix || "")
        .toLowerCase()
        .includes(q) ||
      String(r.areaName || r["Area name"] || r["Area Name"] || "")
        .toLowerCase()
        .includes(q)
    );
  })
  .sort((a, b) => {
    const { key, dir } = sortConfig;
    const aVal = a[key] ?? "";
    const bVal = b[key] ?? "";
    const cmp =
      typeof aVal === "number"
        ? aVal - bVal
        : String(aVal).localeCompare(String(bVal));
    return dir === "asc" ? cmp : -cmp;
  });

 const selectedCustomerName = availableCustomers.find(
  (c) => c.id === selectedCustomer,
)?.accountName;
  const canFetchRates = !!(selectedCustomer && selectedTrunk);

  const COLUMNS = React.useMemo(
    () => buildColumns(handleEditRow, handleDeleteClick),
    [filteredRates, rates, currentRateId],
  );

  return (
    <Box minH="100vh">
      <PageNavBar
        title="Customer Rates"
        description="Manage and upload customer-specific rates per trunk."
      />

      <Box px={{ base: 4, md: 4 }} py={6}>
        {/* ── Selection Panel ── */}
        <Box
          bg={cardBg}
          border="1px solid"
          borderColor={borderColor}
          borderRadius="xl"
          p={4}
          mb={5}
          boxShadow="sm"
        >
          <SimpleGrid
            columns={{ base: 1, md: 4 }}
            spacing={5}
            alignItems="flex-end"
          >
            <FormControl isRequired>
              <FormLabel fontSize="sm" fontWeight="600" color="gray.600">
                Rate Type
              </FormLabel>
              {/* <Select
                size="sm"
                value={rateType}
                onChange={(e) => {
                  setRateType(e.target.value);
                  setSelectedCustomer(null);
                  setSelectedTrunk(null);
                  setCustomerTrunks([]);
                  setRates([]);
                  setCurrentRateId(null);
                }}
              >
                <option value="customer">Customer</option>
                <option value="vendor">Vendor</option>
              </Select> */}
              <Radio.Group
                value={rateType}
                onChange={(value) => {
                  setRateType(value);
                  setSelectedCustomer(null);
                  setSelectedTrunk(null);
                  setCustomerTrunks([]);
                  setRates([]);
                  setCurrentRateId(null);
                }}
              >
                <HStack spacing={4}>
                  <Radio value="customer">Customer</Radio>
                  <Radio value="vendor">Vendor</Radio>
                </HStack>
              </Radio.Group>
            </FormControl>
            <FormControl isRequired>
              <FormLabel fontSize="sm" fontWeight="600" color="gray.600">
                {rateType === "vendor" ? "Vendor Account" : "Customer Account"}
              </FormLabel>
              <Select
                size="sm"
                value={selectedCustomer || ""}
                onChange={(e) => {
                  setSelectedCustomer(
                    e.target.value ? parseInt(e.target.value) : null,
                  );
                  setRates([]);
                  setCurrentRateId(null);
                }}
                placeholder="— Select customer —"
              >
                {availableCustomers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.accountName} ({rateType === "vendor" ? customer.vendorCode : customer.customerCode})
                  </option>
                ))}
              </Select>
            </FormControl>

            <FormControl isRequired isDisabled={!selectedCustomer}>
              <FormLabel fontSize="sm" fontWeight="600" color="gray.600">
                Trunk
              </FormLabel>
              <Select
                size="sm"
                value={selectedTrunk || ""}
                onChange={(e) => {
                  setSelectedTrunk(e.target.value || null);
                  setRates([]);
                  setCurrentRateId(null);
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

            <Button
              leftIcon={<FiRefreshCw />}
              colorScheme="blue"
              size="sm"
              isDisabled={!canFetchRates}
              isLoading={loading}
              loadingText="Fetching..."
              onClick={loadCustomerRates}
              w="full"
              fontWeight="600"
            >
              Fetch Rates
            </Button>
          </SimpleGrid>
        </Box>
        {/* ── Upload Panel ── */}
        {canFetchRates && (
          <Box
            bg={cardBg}
            border="1px solid"
            borderColor={borderColor}
            borderRadius="xl"
            mb={5}
            boxShadow="sm"
            overflow="hidden"
          >
            <Box
              px={6}
              py={4}
              borderBottom="1px solid"
              borderColor={borderColor}
              bg={headerBg}
            >
              <Flex
                direction={{ base: "column", lg: "row" }}
                justify="space-between"
                align={{ base: "stretch", lg: "center" }}
                gap={4}
              >
                {/* Left */}
                <Flex
                  align="center"
                  justify="space-between"
                  gap={3}
                  flex={{ lg: 1 }}
                >
                  <Heading
                    size="sm"
                    color="gray.600"
                    fontWeight="600"
                    letterSpacing="tight"
                    whiteSpace="nowrap"
                  >
                    Actions
                  </Heading>

                 <Box
                    as="button"
                    type="button"
                    onClick={() => !uploading && fileInputRef.current?.click()}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    display="flex"
                    alignItems="center"
                    gap={2}
                    px={4}
                    py={2}
                    borderRadius="lg"
                    border="1px solid"
                    borderColor={isDragOver ? "blue.400" : borderColor}
                    bg={
                      isDragOver
                        ? useColorModeValue("blue.50", "blue.900")
                        : useColorModeValue("white", "gray.700")
                    }
                    color={useColorModeValue("gray.700", "gray.200")}
                    fontSize="sm"
                    fontWeight="600"
                    cursor={uploading ? "not-allowed" : "pointer"}
                    transition="all .25s ease"
                    boxShadow={isDragOver ? "md" : "sm"}
                    transform={isDragOver ? "scale(1.02)" : "scale(1)"}
                    _hover={{
                      borderColor: "blue.400",
                      bg: useColorModeValue("blue.50", "blue.800"),
                      color: useColorModeValue("blue.700", "blue.100"),
                    }}
                    _active={{
                      transform: "scale(0.98)",
                    }}
                    opacity={uploading ? 0.7 : 1}
                    pointerEvents={uploading ? "none" : "auto"}
                    whiteSpace="nowrap"
                  >
                    <Icon
                      as={uploading ? FiLoader : FiUploadCloud}
                      boxSize={4}
                      className={uploading ? "spin" : ""}
                    />

                    <Text>
                      {uploading ? "Uploading..." : "Upload Rate Sheet"}
                    </Text>
                  </Box>
                </Flex>

                {/* Right */}
                <SimpleGrid
                  columns={{ base: 2, lg:4 }}
                  spacing={2}
                  w={{ base: "100%", lg: "auto" }}
                >
                  <Button
                    size="sm"
                    colorScheme="blue"
                    leftIcon={<FiDownload />}
                    variant="solid"
                    onClick={exportRatesToExcel}
                    isDisabled={rates.length === 0}
                  >
                    Export
                  </Button>

                  <Button
                    colorScheme="green"
                    size="sm"
                    leftIcon={<FiClock />}
                    variant="solid"
                    onClick={() => {
                      setShowHistoryModal(true);
                      loadRateHistory();
                    }}
                    isDisabled={rates.length === 0}
                  >
                    History
                  </Button>

                  <Button
                    size="sm"
                    leftIcon={<FiList />}
                    colorScheme="orange"
                    variant="solid"
                    onClick={() => {
                      setShowChangesModal(true);
                      loadRateChanges();
                    }}
                    isDisabled={rates.length === 0}
                  >
                    Changes
                  </Button>

                  {rateType === "customer" && (
                    <Button
                      size="sm"
                      leftIcon={<FiMail />}
                      colorScheme="blue"
                      variant="solid"
                      onClick={handleSendRatesEmail}
                      isLoading={sendingEmail}
                      loadingText="Sending..."
                      isDisabled={rates.length === 0}
                    >
                      Email Rates
                  </Button>)}
                </SimpleGrid>
              </Flex>
            </Box>

            <Input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleInputChange}
              display="none"
              disabled={uploading}
            />
          </Box>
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
            {/* Table Header */}
            <Box
              px={6}
              py={3}
              borderBottom="1px solid"
              borderColor={borderColor}
              bg={headerBg}
            >
              <Flex
                py={0}
                justify="space-between"
                align="center"
                gap={4}
                flexWrap="wrap"
              >
                

                <Flex gap={2} flexDirection={{base:"column", lg:"row"}}>
                  {rates.length > 0 && (
                    <>
                      <HStack spacing={2}>
                        <Text fontSize="sm" color="gray.700" whiteSpace="nowrap">
                          Sort:
                        </Text>
                        <ChakraSelect
                          size="sm"
                          borderRadius="lg"
                          bg={"white"}
                          w="200px"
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
                          bg={"white"}
                          w="90px"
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

                      <InputGroup size="sm" maxW="260px">
                        <InputLeftElement pointerEvents="none">
                          <Icon as={FiSearch} color="gray.400" />
                        </InputLeftElement>
                        <Input
                          placeholder="Search destination..."
                          value={searchFilter}
                          onChange={(e) => setSearchFilter(e.target.value)}
                          borderRadius="md"
                          bg={useColorModeValue("white", "gray.800")}
                        />
                      </InputGroup>
                    </>
                  )}
                </Flex>
              </Flex>
            </Box>

            {/* Table Body — DataTable component, consistent with other pages */}
            <DataTable
              isLoading={loading}
              emptyMessage={
                rates.length === 0
                  ? "No rates loaded. Select a customer and trunk, then click Fetch Rates."
                  : searchFilter
                    ? `No results match "${searchFilter}"`
                    : "No rates found."
              }
              columns={COLUMNS}
              data={filteredRates}
              striped
              rowactions={false}
              height="400px"
            />
          </Box>
        )}
      </Box>
      <ChangePreviewModal
        currentRateId={currentRateId}
        isOpen={showChangePreview}
        onClose={() => setShowChangePreview(false)}
        changeTracking={changeTracking}
        changeAction={changeAction}
        onChangeActionChange={setChangeAction}
        notifyOnUpload={notifyOnUpload}
        onNotifyToggle={setNotifyOnUpload}
        effectiveDate={effectiveDate}
        onEffectiveDateChange={setEffectiveDate}
        onApply={handleApplyChanges}
        loading={loading}
      />
      <HistoryModal
        isOpen={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        loading={loading}
        rateHistory={rateHistory}
        onRevert={handleRevertRate}
        onRequestDelete={(entry) =>
          setConfirmDialog({
            isOpen: true,
            title: "Delete Rate Version",
            message: "Delete this rate version? This cannot be undone.",
            confirmText: "Delete",
            type: "danger",
            isLoading: false,
            onConfirm: async () => {
              try {
                setLoading(true);
                const result = await deleteCustomerRate(entry.id);
                if (result.success) {
                  notify("success", "Rate version deleted successfully.");
                  await loadRateHistory();
                }
              } catch (error) {
                notify("error", `Failed to delete: ${error.message}`);
              } finally {
                setLoading(false);
              }
            },
          })
        }
      />
      <ChangesModal
        isOpen={showChangesModal}
        onClose={() => setShowChangesModal(false)}
        loading={loading}
        changesData={changesData}
      />
      <EditRateModal
        isOpen={isEditOpen}
        onClose={onEditClose}
        loading={loading}
        editingRateData={editingRateData}
        setEditingRateData={setEditingRateData}
        onSave={handleSaveEdit}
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
        onConfirm={async () => {
          if (!confirmDialog.onConfirm || confirmDialog.isLoading) return;
          setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
          try {
            await confirmDialog.onConfirm();
          } finally {
            setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
          }
        }}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        type={confirmDialog.type}
        isLoading={confirmDialog.isLoading || loading}
      />
    </Box>
  );
};

export default CustomerRates;