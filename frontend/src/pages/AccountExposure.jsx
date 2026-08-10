import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  CardBody,
  Flex,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  Text,
  VStack,
  Drawer,
  DrawerBody,
  DrawerHeader,
  DrawerOverlay,
  DrawerContent,
  DrawerCloseButton,
  Tabs,
  TabList,
  Icon,
  TabPanels,
  Tab,
  TabPanel,
} from "@chakra-ui/react";

import { ChevronDownIcon, DownloadIcon, SearchIcon } from "@chakra-ui/icons";
import { FaFileExcel, FaFileCsv } from "react-icons/fa";
import { MemoizedSelect as Select } from "../components/memoizedinput/memoizedinput";
import useNotify from "../utils/notify";
import PageNavBar from "../components/PageNavBar";
import DataTable from "../components/DataTable";
import { useAuth } from "../context/AuthContext";
import {
  fetchExposureAuditTrail,
  fetchExposureHistory,
  fetchAllAccountExposure,
  fetchUsers,
  exportAccountExposure,
} from "../utils/api";
import { FiClock, FiPrinter } from "react-icons/fi";
const formatAmount = (amount) =>
  Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });

const formatSnapshotDate = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString();
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
};

const accountRoleLabel = {
  customer: "Customer",
  vendor: "Vendor",
  both: "Bilateral",
};

const HISTORY_RANGE_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

// ── Drawer tables use DataTable too, but are small in-memory lists (≤500
// rows), so they're rendered client-side — no serverPagination prop.
const AUDIT_COLUMNS = [
  {
    key: "eventType",
    header: "Event",
    render: (value) => (
      <Text fontSize="12px" fontWeight="500" color="gray.700">
        {value}
      </Text>
    ),
  },
  {
    key: "deltaAr",
    header: "Δ Acc. Receivable ",
    isNumeric: true,
    render: (value) => (
      <Text fontSize="12px" textAlign="right" fontVariantNumeric="tabular-nums">
        {formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "deltaAp",
    header: "Δ Acc Payavble",
    isNumeric: true,
    render: (value) => (
      <Text fontSize="12px" textAlign="right" fontVariantNumeric="tabular-nums">
        {formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "createdAt",
    header: "Date",
    render: (value) => (
      <Text fontSize="12px" color="gray.500">
        {formatDateTime(value)}
      </Text>
    ),
  },
];

const HISTORY_COLUMNS = [
  {
    key: "snapshotDate",
    header: "Date",
    render: (value) => (
      <Text fontSize="12px" color="gray.700">
        {formatSnapshotDate(value)}
      </Text>
    ),
  },
  {
    key: "arExposure",
    header: "AR",
    isNumeric: true,
    render: (value) => (
      <Text fontSize="12px" textAlign="right" fontVariantNumeric="tabular-nums">
        {formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "apExposure",
    header: "AP",
    isNumeric: true,
    render: (value) => (
      <Text fontSize="12px" textAlign="right" fontVariantNumeric="tabular-nums">
        {formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "unbilledCustomerUsage",
    header: "Unbilled (Cust)",
    isNumeric: true,
    render: (value) => (
      <Text fontSize="12px" textAlign="right" color="gray.500" fontVariantNumeric="tabular-nums">
        {formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "unbilledVendorUsage",
    header: "Unbilled (Vend)",
    isNumeric: true,
    render: (value) => (
      <Text fontSize="12px" textAlign="right" color="gray.500" fontVariantNumeric="tabular-nums">
        {formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "netExposure",
    header: "Net",
    isNumeric: true,
    render: (value) => (
      <Text
        fontSize="12px"
        textAlign="right"
        fontWeight="600"
        fontVariantNumeric="tabular-nums"
        color={value > 0 ? "green.700" : value < 0 ? "red.600" : "gray.500"}
      >
        {formatAmount(value)}
      </Text>
    ),
  },
];

// Main list COLUMNS depends on openAuditTrail (component-scoped), so it's
// built via a factory and memoized inside the component.
const buildColumns = (openAuditTrail) => [
  {
    key: "accountName",
    header: "Account",
    minWidth: "250px",
    render: (value) => (
      <Text fontWeight="500" fontSize="14px" color="gray.800">
        {value}
      </Text>
    ),
  },
  {
    key: "accountRole",
    header: "Role",
    render: (value, row) => (
      <Badge
        borderRadius="full"
        px="8px"
        py="3px"
        fontWeight="500"
        fontSize="13px"
        bg={
          row.accountRole === "customer"
            ? "green"
            : row.accountRole === "vendor"
              ? "orange.500"
              : row.accountRole === "both"
                ? "blue.500"
                : "gray"
        }
        color={"white"}
        textTransform="none"
      >
        {accountRoleLabel[row.accountRole] || "-"}
      </Badge>
    ),
  },
  {
    key: "netAmount",
    header: "Net Exposure",
    isNumeric: true,
    render: (value, row) => (
      <Text
        fontWeight="500"
        textAlign="right"
        color={
          row.netPosition === "receivable"
            ? "green.700"
            : row.netPosition === "payable"
              ? "red.600"
              : "gray.500"
        }
        fontVariantNumeric="tabular-nums"
      >
        ${formatAmount(value)}
      </Text>
    ),
  },
  {
    key: "netPosition",
    header: "Position",
    render: (value) => {
      const map = {
        receivable: { label: "Receivable", color: "green.500" },
        payable: { label: "Payable", color: "orange.500" },
        balanced: { label: "Balanced", color: "gray " },
      };
      const badge = map[value] || map.balanced;
      return (
        <Badge
          bg={badge.color}
          fontSize="13px"
          fontWeight="500"
          px={3}
          py="3px"
          color="white"
          borderRadius="full"
          textTransform="none"
        >
          {badge.label}
        </Badge>
      );
    },
  },
  {
    key: "auditAction",
    header: "Details",
    render: (_value, row) => (
     <Button
  leftIcon={<FiClock />}
  size="xs"
  variant="ghost"
  colorScheme="blue"
  onClick={() => openAuditTrail(row)}
  isDisabled={!row.accountId}
  title={!row.accountId ? "History unavailable" : ""}
>
  View History
</Button>
    ),
  },
];

const PAGE_SIZE = 10;

const AccountExposure = () => {
  const { user } = useAuth();
  const toast = useNotify();

  const [loading, setLoading] = useState(false);
  const [accountOwners, setAccountOwners] = useState([]);
  const [ownersLoading, setOwnersLoading] = useState(false);
  const [selectedOwner, setSelectedOwner] = useState("");
  const [data, setData] = useState([]);
  const isAdmin = user?.role === "admin";
  const [exporting, setExporting] = useState(false);
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [hasCalculated, setHasCalculated] = useState(false);

  // ── Drawer state (Events + Daily History) 
  const [auditDrawerOpen, setAuditDrawerOpen] = useState(false);
  const [auditAccount, setAuditAccount] = useState(null);
  const [auditData, setAuditData] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [historyData, setHistoryData] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyDays, setHistoryDays] = useState("30");

  const handleExport = async (format) => {
    if (!hasCalculated || data.length === 0) {
      toast({
        title: "No data to export",
        description: "Please load account exposure first.",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    setExporting(true);
    try {
      const filename = `Account_Exposure_${new Date().toISOString().slice(0, 10)}`;

      const dataToExport = data.map((row) => ({
        accountName: row.accountName,
        accountRole: accountRoleLabel[row.accountRole] || "-",
        exposure:
          row.netPosition === "receivable"
            ? row.netAmount
            : row.netPosition === "payable"
              ? -row.netAmount
              : 0,
      }));

      await exportAccountExposure({ data: dataToExport, format, filename });

      toast({
        title: "Export Complete",
        description: `Exported as ${format.toUpperCase()}`,
        status: "success",
        duration: 3000,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error.message,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setExporting(false);
    }
  };

  // Non-admin: user identity comes straight from auth context — locked,
  // pre-selected, never editable.
  const loadAccountOwners = useCallback(async () => {
    if (!user) return;

    if (user.role !== "admin") {
      setAccountOwners([{ id: user.id, first_name: user.firstName, last_name: user.lastName }]);
      setSelectedOwner(String(user.id));
      return;
    }

    setOwnersLoading(true);
    try {
      const result = await fetchUsers();
      if (Array.isArray(result)) setAccountOwners(result);
    } catch (error) {
      toast({
        title: "Error loading account owners",
        description: error.message,
        status: "error",
        duration: 2000,
        isClosable: true,
      });
    } finally {
      setOwnersLoading(false);
    }
  }, [toast, user]);

  useEffect(() => {
    if (user) loadAccountOwners();
  }, [user, loadAccountOwners]);

  const ownerOptions = useMemo(() => {
    const options = accountOwners.map((u) => ({
      value: String(u.id),
      label: `${String(u.first_name).trim()} ${String(u.last_name).trim()}`,
    }));
    return isAdmin ? [{ value: "", label: "All Account Owners" }, ...options] : options;
  }, [accountOwners, isAdmin]);

  const fetchPage = async (pg = 1) => {
    try {
      setLoading(true);
      // Only accountOwner/page/limit go to the backend — it resolves which
      // accounts belong to that owner and merges live exposure itself.
      const result = await fetchAllAccountExposure({
        accountOwner: selectedOwner || undefined,
        page: pg,
        limit: PAGE_SIZE,
      });

      if (!result?.success) throw new Error(result?.error || "Failed to fetch exposure");

      setData(result.data || []);
      setPagination(result.pagination || { total: 0, page: pg, totalPages: 1 });
      setHasCalculated(true);
    } catch (err) {
      toast({
        title: "Failed to load exposure",
        description: err.message,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleLoad = () => fetchPage(1);
  const handlePageChange = (pg) => fetchPage(pg);

  const loadHistory = useCallback(
    async (accountId, days) => {
      setHistoryLoading(true);
      try {
        const result = await fetchExposureHistory(accountId, { days: Number(days) });
        const rows = Array.isArray(result) ? result : (result?.data ?? []);
        setHistoryData(rows);
      } catch (err) {
        toast({
          title: "Failed to load exposure history",
          description: err.message,
          status: "error",
          duration: 3000,
          isClosable: true,
        });
      } finally {
        setHistoryLoading(false);
      }
    },
    [toast],
  );

  const openAuditTrail = useCallback(
    async (row) => {
      if (!row?.accountId) return;
      setAuditAccount(row);
      setAuditDrawerOpen(true);
      setAuditData([]);
      setHistoryData([]);
      setAuditLoading(true);

      try {
        const result = await fetchExposureAuditTrail(row.accountId, { limit: 50 });
        const rows = Array.isArray(result) ? result : (result?.data ?? []);
        setAuditData(rows);
      } catch (err) {
        toast({
          title: "Failed to load audit trail",
          description: err.message,
          status: "error",
          duration: 3000,
          isClosable: true,
        });
      } finally {
        setAuditLoading(false);
      }

      loadHistory(row.accountId, historyDays);
    },
    [toast, loadHistory, historyDays],
  );

  const handleHistoryRangeChange = (e) => {
    const days = e.target.value;
    setHistoryDays(days);
    if (auditAccount?.accountId) {
      loadHistory(auditAccount.accountId, days);
    }
  };

  const COLUMNS = useMemo(() => buildColumns(openAuditTrail), [openAuditTrail]);

  return (
    <Box>
      <PageNavBar
        title="Account Exposure"
        description="Live AR/AP exposure per account"
        mb={5}
        rightContent={
          <Menu>
            <MenuButton
              as={Button}
              minW={"150px"} w={"150px"} size="sm" border="1px solid" borderColor="purple.500" bg="purple.100"
                                   _hover={{ bg: "purple.200" }} borderRadius="8px" color="purple.700" fontWeight={600}
                                   leftIcon={<Icon as={FiPrinter} color="purple.500" />}
              isLoading={exporting}
              isDisabled={!hasCalculated || data.length === 0}
            >
              Download sheet
            </MenuButton>
            <MenuList minW="160px">
              <MenuItem icon={<FaFileCsv color="purple" />} onClick={() => handleExport("csv")}>
                Export as CSV
              </MenuItem>
              <MenuItem icon={<FaFileExcel color="green" />} onClick={() => handleExport("excel")}>
               Export as Excel
              </MenuItem>
            </MenuList>
          </Menu>
        }
      />

      <Card mb={4} bg="white" borderWidth="0.5px" borderColor="gray.200" borderRadius="10px" boxShadow="none">
        <CardBody py={3} px={{ base: 2, md: 4 }}>
          <Flex align="flex-end" gap={{ base: 3, md: 6 }} flexWrap="wrap">
            <VStack align="start" spacing={1}>
              <Text
                display={{ base: "none", md: "block" }}
                fontSize="10px"
                fontWeight="600"
                color="gray.500"
                textTransform="uppercase"
                whiteSpace="nowrap"
              >
                Account Owners
              </Text>
              <Select
                size="sm"
                value={selectedOwner}
                onChange={(e) => setSelectedOwner(e.target.value)}
                isDisabled={ownersLoading || !isAdmin}
              >
                {ownerOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </VStack>

            <Button
              size="sm"
              bg="blue.500"
              color="white"
              _hover={{ bg: "blue.600" }}
              _active={{ bg: "blue.700" }}
              leftIcon={<SearchIcon boxSize="11px" />}
              onClick={handleLoad}
              isLoading={loading}
              loadingText="Loading..."
              height="34px"
              px={5}
              borderRadius="8px"
              fontWeight="500"
              fontSize="13px"
              boxShadow="none"
              isDisabled={loading || ownersLoading}
            >
              Load Exposure
            </Button>

            {hasCalculated && !loading && (
              <Text fontSize="13px" color="gray.500">
                {pagination.total} accounts · page {pagination.page} of {pagination.totalPages}
              </Text>
            )}
          </Flex>
        </CardBody>
      </Card>

      <DataTable
        isLoading={loading}
        emptyMessage={hasCalculated ? "No accounts found." : "Click Load Exposure to see results."}
        columns={COLUMNS}
        data={data}
        serverPagination
        page={pagination.page}
        pageSize={PAGE_SIZE}
        total={pagination.total}
        onPageChange={handlePageChange}
        isPaginationDisabled={loading}
        striped
        height={{ base: "calc(100vh - 400px)", md: "calc(100vh - 280px)" }}
        rowactions={false}
      />

      <Drawer isOpen={auditDrawerOpen} placement="right" onClose={() => setAuditDrawerOpen(false)} size="lg">
        <DrawerOverlay />
        <DrawerContent>
          <DrawerCloseButton />
          <DrawerHeader fontSize="16px">{auditAccount?.accountName} ({auditAccount?.accountId})</DrawerHeader>
          <DrawerBody p={0}>
            <Tabs colorScheme="blue" size="sm">
              <TabList px={4}>
                <Tab>Events</Tab>
                <Tab>Daily History</Tab>
              </TabList>
              <TabPanels>
                {/* ── EVENTS TAB — audit ledger (invoices/payments only) ── */}
                <TabPanel px={4}>
                  <DataTable
                    isLoading={auditLoading}
                    emptyMessage="No audit events found."
                    columns={AUDIT_COLUMNS}
                    data={auditData}
                    pageSize={25}
                    striped
                    rowactions={false}
                    height="calc(100vh - 260px)"
                  />
                </TabPanel>

                {/* ── DAILY HISTORY TAB — nightly snapshot trend ── */}
                <TabPanel px={4}>
                  <Flex justify="flex-end" mb={3}>
                    <Select size="xs" w="140px" value={historyDays} onChange={handleHistoryRangeChange}>
                      {HISTORY_RANGE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </Flex>

                  <DataTable
                    isLoading={historyLoading}
                    emptyMessage="No snapshot history found for this range."
                    columns={HISTORY_COLUMNS}
                    data={historyData}
                    striped
                    rowactions={false}
                    height="calc(100vh - 300px)"
                  />
                </TabPanel>
              </TabPanels>
            </Tabs>
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </Box>
  );
};

export default AccountExposure;
