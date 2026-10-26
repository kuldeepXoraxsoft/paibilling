import React, { useState, useCallback, useEffect, useMemo } from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  useColorModeValue,
  SimpleGrid,
  HStack,
  VStack,
  Text,
  Icon,
  IconButton,
  Radio,
  RadioGroup,
  Input,
  InputGroup,
  InputLeftElement,
  Select as ChakraSelect,
  Badge,
  Tooltip,
} from "@chakra-ui/react";
import {
  FiSearch,
  FiDownload,
  FiFileText,
  FiRefreshCw,
  FiAlertCircle,
  FiUser,
} from "react-icons/fi";
// import PageNavBar from "../components/PageNavBar";
import DataTable from "../components/DataTable";
import RowErrorsModal from "../components/modals/customerRates/Rowerrorsmodal";
import DateRangePicker from "../components/formats/DateRangepicker";
import {
  MemoizedSelect as Select,
  MemoizedSearchSelect,
} from "../components/memoizedinput/memoizedinput";
import useNotify from "../utils/notify";
import {
  fetchReportAccounts,
  fetchUsers,
  fetchRateUploadHistory,
  downloadRateUploadFile,
} from "../utils/api";
import { formatInTimeZone } from "date-fns-tz";


const STATUS_META = {
  success: { label: "Success", colorScheme: "green" },
  partial: { label: "Partial", colorScheme: "orange" },
  failed: { label: "Failed", colorScheme: "red" },
};

const STATUS_OPTIONS = [
  { value: "all", label: "All Statuses" },
  { value: "success", label: "Success" },
  { value: "partial", label: "Partial" },
  { value: "failed", label: "Failed" },
];
const toDateObj = (isoStr) => (isoStr ? new Date(`${isoStr}T00:00:00`) : null);

// NOTE: don't use date.toISOString() here — it converts to UTC first, which
// shifts the date backward by one day for any positive UTC-offset timezone
// (e.g. IST, UTC+5:30). Build the "YYYY-MM-DD" string from local
// getFullYear/getMonth/getDate instead so the selected calendar day is
// preserved exactly instead of rolling back to the previous day.
const toISODateString = (date) => {
  if (!date) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const RateUploadHistory = () => {
  const notify = useNotify();
  const cardBg = useColorModeValue("white", "gray.800");
  const borderColor = useColorModeValue("gray.200", "gray.700");

  // ── Reference data ─────────────────────────────────────────────────────
  const [accounts, setAccounts] = useState({ customers: [], vendors: [] });
  const [users, setUsers] = useState([]);
  const [accountSearchText, setAccountSearchText] = useState("");
  const [rateType, setRateType] = useState("customer"); 
  const [selectedAccount, setSelectedAccount] = useState("all");
  const [selectedTrunk, setSelectedTrunk] = useState("all");
  const [selectedUploader, setSelectedUploader] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
   useEffect(() => {
    const today = new Date();
    setStartDate(toISODateString(today));
    setEndDate(toISODateString(today));
  }, []);

  // ── Result data ─────────────────────────────────────────────────────────
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [downloadingId, setDownloadingId] = useState(null);
  const [showErrorsModal, setShowErrorsModal] = useState(false);
  const [selectedErrorRecord, setSelectedErrorRecord] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchReportAccounts();
        setAccounts({
          customers: data.customers || [],
          vendors: data.vendors || [],
        });
      } catch (error) {
        notify("error", `Failed to load accounts: ${error.message}`);
      }
    })();
    (async () => {
      try {
        const data = await fetchUsers();
        setUsers(Array.isArray(data) ? data : []);
      } catch (error) {
        notify("error", `Failed to load users: ${error.message}`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allAccounts = useMemo(
    () => [...accounts.customers, ...accounts.vendors],
    [accounts],
  );

   const availableAccounts = useMemo(() => {
    const merged = [...accounts.customers, ...accounts.vendors];
    const seen = new Map();
    merged.forEach((a) => seen.set(a.id, a)); // de-dupe bilateral accounts appearing in both lists
    return Array.from(seen.values()).filter((account) => {
      const role = String(account.accountRole || "").toLowerCase();
      if (rateType === "vendor") return role === "vendor" || role === "both";
      return role === "customer" || role === "both";
    });
  }, [accounts, rateType]);

  const accountSearchOptions = useMemo(
    () =>
      availableAccounts.map(
        (a) =>
          `${a.accountName} (${a.accountRole === "both" ? "Bilateral" : a.accountRole})`,
      ),
    [availableAccounts],
  );

  const selectedAccountObject = useMemo(() => {
    if (selectedAccount === "all") return null;
    return (
      availableAccounts.find((a) => String(a.id) === String(selectedAccount)) || null
    );
  }, [availableAccounts, selectedAccount]);

  const trunkOptions = useMemo(() => {
    if (!selectedAccountObject) return [{ value: "all", label: "All Trunks" }];
    const trunksField = rateType === "vendor" ? "vendorTrunks" : "customerTrunks";
    const merged = Array.isArray(selectedAccountObject[trunksField])
      ? selectedAccountObject[trunksField]
      : [];
    const seen = new Map();
    merged.forEach((t) => {
      if (t?.prefix && !seen.has(t.prefix)) seen.set(t.prefix, t);
    });
    return [
      { value: "all", label: "All Trunks" },
      ...Array.from(seen.values()).map((t) => ({
        value: t.prefix,
        label: `${t.name} (${t.prefix})`,
      })),
    ];
  }, [selectedAccountObject, rateType]);

  const uploaderOptions = useMemo(
    () => [
      { value: "all", label: "All Users" },
      ...users.map((u) => ({
        value: String(u.id),
        label:
          `${String(u.first_name || "").trim()} ${String(u.last_name || "").trim()}`.trim() ||
          u.email,
      })),
    ],
    [users],
  );

  const hasActiveFilters =
    selectedAccount !== "all" ||
    selectedTrunk !== "all" ||
    selectedUploader !== "all" ||
    selectedStatus !== "all" ||
    startDate !== "" ||
    endDate !== "" 

  const handleClearFilters = useCallback(() => {
    setAccountSearchText("");
    setSelectedAccount("all");
    setSelectedTrunk("all");
    setSelectedUploader("all");
    setSelectedStatus("all");
    const now = new Date();
    setStartDate(toISODateString(now));
    setEndDate(toISODateString(now));
    setPage(1);
  }, []);

  const loadHistory = useCallback(
    async (targetPage = 1) => {
       if (startDate && endDate) {
       const daysDiff = Math.ceil((new Date(endDate) - new Date(startDate)) / (1000 * 60 * 60 * 24));
        if (daysDiff > 180) {
          notify("warning", "Large date range selected — narrower ranges load faster.");
        }
      }
      try {
        setLoading(true);
        const data = await fetchRateUploadHistory({
          accountId: selectedAccount !== "all" ? selectedAccount : undefined,
          trunk: selectedTrunk !== "all" ? selectedTrunk : undefined,
          rateType,
          uploadedBy: selectedUploader !== "all" ? selectedUploader : undefined,
          status: selectedStatus !== "all" ? selectedStatus : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          page: targetPage,
          limit: rowsPerPage,
        });
        setRows(Array.isArray(data.data) ? data.data : []);
        setTotal(data.pagination?.total ?? data.data?.length ?? 0);
        setPage(targetPage);
        setHasSearched(true);
      } catch (error) {
        notify("error", `Failed to load upload history: ${error.message}`);
        setRows([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    },
    [
      selectedAccount,
      selectedTrunk,
      selectedUploader,
      selectedStatus,
      startDate,
      endDate,
      rowsPerPage,
      rateType,
    ],
  );

  const handleDownload = useCallback(
    async (row) => {
      try {
        setDownloadingId(row.id);
        // row itself already tells us which rate type it belongs to
        // (rateType is stored per-row in rate_upload_history) — prefer
        // that over the current filter state, since a stale filter
        // shouldn't change which file gets fetched for an already-loaded row.
        await downloadRateUploadFile(row.id, row.fileName, row.rateType || rateType);
      } catch (error) {
        notify("error", `Failed to download file: ${error.message}`);
      } finally {
        setDownloadingId(null);
      }
    },
    [notify, rateType],
  );
  const handleViewErrors = useCallback((row) => {
    setSelectedErrorRecord(row);
    setShowErrorsModal(true);
  }, []);

  const COLUMNS = useMemo(
    () => [
      {
        key: "createdAt",
        header: "Uploaded",
        minWidth: "80px",
        render: (v) => {
          const date = new Date(v);

          return (
            <VStack align="start" spacing={0}>
              <Text fontSize="sm" fontWeight="500">
                {formatInTimeZone(date, "UTC", "dd/MM/yyyy")}
              </Text>
              <Text fontSize="xs" color="gray.500">
                {formatInTimeZone(date, "UTC", "HH:mm:ss")}
              </Text>
            </VStack>
          );
        },
      },
       {
        key: "uploadedByName",
        header: "Uploaded By",
        minWidth: "110px",
        render: (_v, row) => (
          <HStack spacing={2}>
            <Icon as={FiUser} color="blue.600" boxSize={3} />
            <Text fontSize="sm">{row.uploadedByName || "—"}</Text>
          </HStack>
        ),
      },
      {
        key: "account",
        header: "Account",
        minWidth: "140px",
        render: (_v, row) => (
          <Box>
            <Text fontSize="sm" fontWeight="500">
              {row.accountName || "—"}
            </Text>
            <Text fontSize="xs" color="gray.500">
              {row.accountRole || ""}
            </Text>
          </Box>
        ),
      },
      {
        key: "trunk",
        header: "Trunk",
        minWidth: "70px",
        render: (v) => <Text fontSize="sm">{v || "—"}</Text>,
      },
      {
        key: "originalFileName",
        header: "File",
        minWidth: "160px",
        render: (v) => (
          <HStack spacing={2}>
            <Text fontSize="sm" noOfLines={2} title={v}>
              {v || "—"}
            </Text>
          </HStack>
        ),
      },
      {
        key: "createdCount",
        header: "Applied",
        isNumeric: true,
        minWidth: "70px",
        render: (v) => (
          <Text textAlign="right" color="green.600" fontWeight="600">
            {v ?? 0}
          </Text>
        ),
      },
      {
        key: "unchangedCount",
        header: "Unchanged",
        isNumeric: true,
        minWidth: "70px",
        render: (v) => (
          <Text textAlign="right" color="gray.500">
            {v ?? 0}
          </Text>
        ),
      },
      {
        key: "status",
        header: "Status",
        minWidth: "60px",
        render: (v,) => {
          const meta = STATUS_META[v] || STATUS_META.success;
          return (
            <HStack spacing={1}>
              <Badge
                borderRadius="full"
                px="8px"
                py="2px"
                fontWeight="500"
                fontSize="11px"
                colorScheme={meta.colorScheme}
              >
                {meta.label}
              </Badge>
              
            </HStack>
          );
        },
      },
      {
        key: "actions",
        header: "Actions",
        minWidth: "60px",
        render: (_v, row) => (
         <HStack spacing={1} justify="center">
            {row.status !== "failed" && (<Tooltip fontColor="gray.400" borderRadius="8px"
                bg={"blue.300"} placement="top" hasArrow label="Download original file" >
              <IconButton
                icon={<FiDownload />}
                size="sm"
                variant="ghost"
                colorScheme="blue"
                aria-label="Download file"
                isLoading={downloadingId === row.id}
                onClick={() => handleDownload(row)}
              />
           </Tooltip>)}
            {row.rowErrors.length > 0  && (
              <Tooltip borderRadius="8px" bg="blue.300" placement="top" hasArrow label="View failed rows">
                <IconButton
                  icon={<FiAlertCircle />}
                  size="sm"
                  variant="ghost"
                 colorScheme="red"
                  aria-label="View errors"
                  onClick={() => handleViewErrors(row)}
                />
              </Tooltip>
            )}
          </HStack>
        ),
      },
    ],
    [downloadingId, handleDownload,handleViewErrors],
  );

  return (
    <Box>
      {/* <PageNavBar
        title="Rate Upload History"
        description="Audit trail of every rate sheet uploaded — who, when, which file, and the outcome."
      /> */}

      <Box py={6} pb={2}>
        {/* ── Filters ── */}
        <Box
          bg={cardBg}
          border="1px solid"
          borderColor={borderColor}
          borderRadius="xl"
          p={4}
          mb={4}
          boxShadow="sm"
        >
          <SimpleGrid
            columns={{ base: 1, sm: 2, lg: 4 }}
            spacing={5}
            alignItems="flex-end"
          >
            <FormControl isRequired>
              <FormLabel fontSize="sm" fontWeight="600" color="gray.600">
                Rate Type
              </FormLabel>
              <Flex align="center" h="32px">
                <RadioGroup
                  value={rateType}
                  onChange={(value) => {
                    setRateType(value);
                    setSelectedAccount("all");
                    setSelectedTrunk("all");
                    setAccountSearchText("");
                    setRows([]);
                    setTotal(0);
                    setHasSearched(false);
                  }}
                >
                  <HStack spacing={4}>
                    <Radio value="customer">Customer</Radio>
                    <Radio value="vendor">Vendor</Radio>
                  </HStack>
                </RadioGroup>
              </Flex>
            </FormControl>
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                {rateType === "vendor" ? "Vendor Accounts" : "Customer Accounts"}
              </FormLabel>
              <MemoizedSearchSelect
                name="historyAccountSearch"
                placeholder="Search by account name..."
                bg="gray.100"
                data={accountSearchText}
                options={["All accounts", ...accountSearchOptions]}
                onChange={(e) => setAccountSearchText(e.target.value)}
                onSelect={(e) => {
                  const label = e.target.value;
                  if (label === "All accounts" || label === "") {
                    setSelectedAccount("all");
                    setSelectedTrunk("all");
                    setAccountSearchText("");
                    return;
                  }
                  const match = allAccounts.find(
                    (a) =>
                      `${a.accountName} (${a.accountRole === "both" ? "Bilateral" : a.accountRole})` ===
                      label,
                  );
                  if (match) {
                    setSelectedAccount(match.id);
                    setSelectedTrunk("all");
                    setAccountSearchText(label);
                  }
                }}
              />
            </FormControl>

            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Trunk
              </FormLabel>
              <Select
                size="sm"
                value={selectedTrunk}
                onChange={(e) => setSelectedTrunk(e.target.value)}
                isDisabled={trunkOptions.length <= 1}
              >
                {trunkOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Uploaded By
              </FormLabel>
              <Select
                size="sm"
                value={selectedUploader}
                onChange={(e) => setSelectedUploader(e.target.value)}
              >
                {uploaderOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Status
              </FormLabel>
              <Select
                size="sm"
                  value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FormControl>

           <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Date Range
              </FormLabel>
              <DateRangePicker
                value={{ startDate: toDateObj(startDate), endDate: toDateObj(endDate) }}
                onChange={({ startDate: s, endDate: e }) => {
                  setStartDate(toISODateString(s));
                 setEndDate(toISODateString(e));
                }}
                placeholder="Select date range"
                inputProps={{ minW:{base:"stretch", md:"250px"} }}
              />
            </FormControl>
            <Flex
              gridColumn="1 / -1"
              justify={{ base: "stretch", sm: "flex-end" }}
              wrap="wrap"
              gap={3}
              mt={{ base: 1, sm: 0 }}
            >
              <Button
                size="sm"
                fontWeight={600}
                border="1px solid"
                borderColor="red.500"
                bg="red.50"
                flex={{ base: "1 1 auto", sm: "0 0 auto" }}
                minW={"90px"}
                color="red.600"
                _hover={{ bg: "red.100" }}
                borderRadius="8px"
                onClick={handleClearFilters}
                isDisabled={!hasActiveFilters}
              >
                Clear Filters
              </Button>
              <Button
                leftIcon={<FiRefreshCw />}
                size="sm"
                fontWeight={600}
                border="1px solid"
                borderColor="green.500"
                bg="green.100"
                flex={{ base: "1 1 auto", sm: "0 0 auto" }}
                minW={"90px"}
                color="green.600"
                _hover={{ bg: "green.200" }}
                borderRadius="8px"
                isLoading={loading}
                loadingText="Searching..."
                onClick={() => loadHistory(1)}
                isDisabled={!startDate || !endDate}
              >
                Search
              </Button>
            </Flex>
          </SimpleGrid>
        </Box>

        {/* ── Results ── */}
        <DataTable
          isLoading={loading}
          emptyMessage={
            hasSearched
              ? "No uploads match these filters."
              : "Set your filters and click Search to view upload history."
          }
          columns={COLUMNS}
          data={rows}
          striped
          rowactions={false}
          height="480px"
          serverPagination
          page={page}
          pageSize={rowsPerPage}
          total={total}
          onPageChange={(p) => loadHistory(p)}
          onPageSizeChange={(size) => {
            setRowsPerPage(size);
            loadHistory(1);
          }}
        />
         <RowErrorsModal
        isOpen={showErrorsModal}
        onClose={() => {
          setShowErrorsModal(false);
          setSelectedErrorRecord(null);
        }}
        record={selectedErrorRecord}
      />
      </Box>
    </Box>
  );
};

export default RateUploadHistory;