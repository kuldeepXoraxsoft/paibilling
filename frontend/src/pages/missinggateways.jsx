import React, { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Center,
  Flex,
  HStack,
  Icon,
  SimpleGrid,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  FiServer,
  FiHash,
  FiClock,
  FiDatabase,
  FiWifiOff,
} from "react-icons/fi";
import useNotify from "../utils/notify";
import { fetchMissingGateways } from "../utils/api";
import DataTable from "../components/DataTable";

// ─── Visual tokens (kept consistent with the rest of the dashboard) ─────────
const T = {
  card:     "#FFFFFF",
  border:   "#E6E8F0",
  headerBg: "#F3F5F9",
  headerBd: "#E9ECF3",
  field:    "#F9FAFC",
  ink:      "#0F172A",
  muted:    "#64748B",
  accent:   "#2B6CB0",
  accentSoft: "#EAF2FC",
  shadow:   "0 1px 2px rgba(15,23,42,0.04), 0 10px 28px -16px rgba(15,23,42,0.14)",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatDuration = (seconds) => {
  const n = Number(seconds) || 0;
  const m = Math.floor(n / 60);
  const s = n % 60;
  return `${m}m ${String(s).padStart(2, "0")}sec`;
};

const formatTimestamp = (value) => {
  if (!value) return "—";
  return new Date(Number(value)).toLocaleString("en-US", {
    year:   "numeric",
    month:  "short",
    day:    "2-digit",
    hour:   "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

// ─── Column definitions ───────────────────────────────────────────────────────
//
// Customer view (vendorReport=false):
//   Unknown gateway is the caller — show callerip + customer-side identifiers.
//
// Vendor view (vendorReport=true):
//   Unknown gateway is the callee  — show calleeip + vendor-side identifiers.
//
// Both views share occurrences, duration, firstSeen, lastSeen.

const IpCell = ({ value }) => (
  <Text fontSize="sm" fontFamily="mono" color={value ? T.ink : "gray.400"}>
    {value || "—"}
  </Text>
);

const NameCell = ({ value }) => (
  <Text fontSize="sm" color={value ? T.ink : "gray.400"} noOfLines={1}>
    {value || "—"}
  </Text>
);

const SHARED_TAIL_COLUMNS = [
  {
    key:       "occurrences",
    header:    "Occurrences",
    isNumeric: true,
    minWidth:  "120px",
    render:    (value) => (
      <Badge bg={T.accentSoft} color={T.accent} borderRadius="full" px={2} py="2px"
        fontWeight={600} fontSize="11px" textTransform="none">
        {Number(value || 0).toLocaleString()}
      </Badge>
    ),
  },
  {
    key:       "duration",
    header:    "Duration",
    isNumeric: true,
    minWidth:  "110px",
    render:    (value) => (
      <Text fontSize="sm" color={T.ink} sx={{ fontVariantNumeric: "tabular-nums" }}>
        {formatDuration(value)}
      </Text>
    ),
  },
  {
    key:      "firstSeen",
    header:   "First Seen",
    minWidth: "180px",
    render:   (value) => <Text fontSize="xs" color={T.muted}>{formatTimestamp(value)}</Text>,
  },
  {
    key:      "lastSeen",
    header:   "Last Seen",
    minWidth: "180px",
    render:   (value) => <Text fontSize="xs" color={T.muted}>{formatTimestamp(value)}</Text>,
  },
];

const CUSTOMER_COLUMNS = [
  { key: "callerip",     header: "Caller IP",     minWidth: "150px", render: (value) => <IpCell value={value} /> },
  { key: "customername", header: "Customer Name", minWidth: "160px", render: (value) => <NameCell value={value} /> },
  ...SHARED_TAIL_COLUMNS,
];

const VENDOR_COLUMNS = [
  { key: "calleeip",  header: "Callee IP",  minWidth: "150px", render: (value) => <IpCell value={value} /> },
  { key: "agentname", header: "Vendor Name", minWidth: "160px", render: (value) => <NameCell value={value} /> },
  ...SHARED_TAIL_COLUMNS,
];

// ─── Summary card ─────────────────────────────────────────────────────────────
// One quiet accent for every card — colour is reserved for the data itself
// (the occurrence badges, not the KPI tiles).

const SummaryStatCard = React.memo(({ label, value, icon }) => (
  <Box
    bg={T.card}
    border="1px solid"
    borderColor={T.border}
    borderRadius="16px"
    boxShadow={T.shadow}
    px={5}
    py={4}
  >
    <HStack justify="space-between" align="start">
      <VStack align="start" spacing={1}>
        <Text fontSize="xs" fontWeight={600} color={T.muted}>{label}</Text>
        <Text fontSize="2xl" fontWeight={500} color={T.ink} letterSpacing="-0.02em"
          sx={{ fontVariantNumeric: "tabular-nums" }}>
          {value}
        </Text>
      </VStack>
      <Center boxSize="34px" borderRadius="10px" bg={T.accentSoft} flexShrink={0}>
        <Icon as={icon} color={T.accent} boxSize="15px" />
      </Center>
    </HStack>
  </Box>
));
SummaryStatCard.displayName = "SummaryStatCard";

const STAT_CARDS = [
  { label: "Unique Missing IPs", icon: FiWifiOff,  getValue: (s) => (s.uniqueGateways   ?? 0).toLocaleString() },
  { label: "Total Missing CDRs", icon: FiHash,     getValue: (s) => (s.totalOccurrences ?? 0).toLocaleString() },
  { label: "Total Duration",     icon: FiClock,    getValue: (s) => `${Math.round((s.totalDuration ?? 0) / 60).toLocaleString()} min` },
  { label: "Total Records",      icon: FiDatabase, getValue: (s) => (s.total            ?? 0).toLocaleString() },
];

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_SUMMARY    = { total: 0, uniqueGateways: 0, totalDuration: 0, totalOccurrences: 0 };
const DEFAULT_PAGINATION = { total: 0, page: 1, limit: 25, totalPages: 1 };

// ─── Main component ───────────────────────────────────────────────────────────

const MissingGateways = ({
  startDate,
  endDate,
  startHour    = 0,
  startMinute  = 0,
  endHour      = 23,
  endMinute    = 59,
  vendorReport = false,
  searchTerm   = "",
  triggerLoad  = 0,
  onDataReady,
}) => {
  const toast = useNotify();

  const [rows,              setRows]             = useState([]);
  const [summary,           setSummary]          = useState(DEFAULT_SUMMARY);
  const [loading,           setLoading]          = useState(false);
  const [page,              setPage]             = useState(1);
  const [pageSize,          setPageSize]         = useState(25);
  const [pagination,        setPagination]       = useState(DEFAULT_PAGINATION);
  const [hasAppliedFilters, setHasAppliedFilters]= useState(false);

  // Pick column set based on which side is being inspected
  const tableColumns = useMemo(
    () => (vendorReport ? VENDOR_COLUMNS : CUSTOMER_COLUMNS),
    [vendorReport],
  );

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const loadData = async (pageNum = 1) => {
    if (!startDate || !endDate) {
      toast({
        title:       "Date range required",
        description: "Please select start and end dates before generating the report.",
        status:      "warning",
        duration:    3000,
        isClosable:  true,
      });
      return;
    }

    setLoading(true);
    setPage(pageNum);
    try {
      const result = await fetchMissingGateways({
        startDate,
        endDate,
        startHour,
        startMinute,
        endHour,
        endMinute,
        vendorReport,
        search: searchTerm,
        page:   pageNum,
        limit:  pageSize,
      });

      const data = result?.data ?? [];
      setRows(data);
      setSummary(result?.summary   ?? DEFAULT_SUMMARY);
      setPagination(result?.pagination ?? { total: 0, page: pageNum, limit: pageSize, totalPages: 1 });
      setHasAppliedFilters(true);

      // Bubble rows up so Reports can export them
      onDataReady?.(data);
    } catch (error) {
      toast({
        title:       "Failed to load missing gateways",
        description: error.message,
        status:      "error",
        duration:    4000,
        isClosable:  true,
      });
    } finally {
      setLoading(false);
    }
  };

  // Triggered by parent Generate button
  useEffect(() => {
    if (triggerLoad > 0) {
      setPage(1);
      loadData(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerLoad]);

  // Reset data when vendorReport toggles so stale rows from the other side
  // don't show under the wrong column headers before the next load fires.
  useEffect(() => {
    setRows([]);
    setSummary(DEFAULT_SUMMARY);
    setPagination(DEFAULT_PAGINATION);
    setHasAppliedFilters(false);
  }, [vendorReport]);

  // Reload when page / pageSize changes after first load
  useEffect(() => {
    if (hasAppliedFilters) loadData(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize]);

  // ── Render ─────────────────────────────────────────────────────────────────

  const emptyMessage = !hasAppliedFilters
    ? "Set a date range above and click Generate Report to find missing gateways."
    : vendorReport
      ? "No missing vendor gateways found. All CDRs in the date range have a recognised callee (vendor) IP."
      : "No missing customer gateways found. All CDRs in the date range have a recognised caller (customer) IP.";

  return (
    <VStack spacing={4} align="stretch">

      {hasAppliedFilters && (
        <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} spacing={4}>
          {STAT_CARDS.map(({ label, getValue, icon }) => (
            <SummaryStatCard key={label} label={label} value={getValue(summary)} icon={icon} />
          ))}
        </SimpleGrid>
      )}

      {/* <Box bg={T.card} border="1px solid" borderColor={T.border} borderRadius="16px"
        boxShadow={T.shadow} overflow="hidden">
        <Flex
          px={5} py={4}
          justify="space-between"
          align={{ base: "flex-start", md: "center" }}
          direction={{ base: "column", md: "row" }}
          gap={2}
          borderBottom="1px solid"
          borderColor={T.headerBd}
          bg={T.headerBg}
        >
          <HStack spacing={3}>
            <Center boxSize="30px" borderRadius="9px" bg={T.accentSoft}>
              <Icon as={FiServer} boxSize="14px" color={T.accent} />
            </Center>
            <Box>
              <Text fontSize="sm" fontWeight={700} color={T.ink}>Missing Gateways</Text>
              <Text fontSize="xs" color={T.muted}>
                {vendorReport ? "Vendor side · unrecognised callee IPs" : "Customer side · unrecognised caller IPs"}
              </Text>
            </Box>
          </HStack>
          {hasAppliedFilters && (
            <Badge bg={T.field} color={T.muted} border="1px solid" borderColor={T.border}
              borderRadius="full" px="10px" py="3px" fontWeight={600} fontSize="11px" textTransform="none">
              {formatNumberSafe(pagination.total)} records
            </Badge>
          )}
        </Flex> */}

        <Box p={{ base: 2, md: 3 }}>
          <DataTable
            columns={tableColumns}
            data={rows}
            actions={false}
            isLoading={loading}
            emptyMessage={emptyMessage}
            striped
            height="calc(100vh - 430px)"
            serverPagination
            page={pagination.page    ?? page}
            pageSize={pagination.limit ?? pageSize}
            total={pagination.total  ?? 0}
            onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        </Box>
      {/* </Box> */}

    </VStack>
  );
};

// const formatNumberSafe = (value) => (Number(value) || 0).toLocaleString();

export default MissingGateways;