import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  Box,
  Grid,
  GridItem,
  Heading,
  Card,
  CardHeader,
  CardBody,
  Text,
  Spinner,
  Flex,
  Button,
  Badge,
  Divider,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  TableContainer,
  SimpleGrid,
  HStack,
  VStack,
  Spacer,
  Stat,
  StatLabel,
  StatNumber,
  StatHelpText,
  Icon,
  FormControl,
  FormLabel,
} from "@chakra-ui/react";
import useNotify from "../utils/notify";
import { SearchIcon } from "@chakra-ui/icons";
import {
  FiDownload,
  FiMail,
  FiArrowDownLeft,
  FiArrowUpRight,
  FiCheckCircle,
  FiAlertCircle,
  FiPrinter,
} from "react-icons/fi";
import {
  fetchReportAccounts,
  fetchLiteInvoices,
  fetchVendorInvoices,
  fetchPayments,
  exportSOA,
  sendSOAEmail,
} from "../utils/api";
import { MemoizedSelect as Select } from "../components/memoizedinput/memoizedinput";
import DateRangePicker from "../components/formats/DateRangepicker";
import PageNavBar from "../components/PageNavBar";
import DataTable from "../components/DataTable";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatDate = (date) => {
  if (!date) return "N/A";
  const parsedDate = isNaN(date) ? new Date(date) : new Date(Number(date));
  if (parsedDate.toString() === "Invalid Date") return "N/A";
  return new Date(
    Date.UTC(
      parsedDate.getUTCFullYear(),
      parsedDate.getUTCMonth(),
      parsedDate.getUTCDate(),
    ),
  ).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
};

const formatAmount = (amount) =>
  parseFloat(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });

const parseDateString = (value) => {
  if (!value) return null;
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDateToYMD = (date) => {
  if (!date) return "";
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
};


const isCustomerRole = (role) =>
  ["customer", "both"].includes(String(role || "").toLowerCase());
const isVendorRole = (role) =>
  ["vendor", "both"].includes(String(role || "").toLowerCase());

const getRoleLabel = (role) => {
  const c = isCustomerRole(role),
    v = isVendorRole(role);
  if (c && v) return "Bilateral";
  if (c) return "Customer";
  if (v) return "Vendor";
  return "Account";
};

const getAccountOptionValue = (account) =>
  String(
    account?.id ??
      account?.accountId ??
      `${account?.accountName || ""}:${account?.accountRole || ""}`,
  );

const invoiceColumns = [
  {
    key: "invoiceNumber",
    header: "Invoice No.",
  },
  {
    key: "invoiceDate",
    header: "Date",
    render: (value) => formatDate(value),
  },
  {
    key: "billingPeriod",
    header: "Period",
    render: (_, row) =>
      `${formatDate(row.billingPeriodStart)} - ${formatDate(
        row.billingPeriodEnd,
      )}`,
  },
  {
    key: "totalAmount",
    header: "Amount",
    isNumeric: true,
    render: (value) => `$${formatAmount(value)}`,
  },
];

const paymentColumns = [
  {
    key: "paymentNumber",
    header: "Payment No.",
  },
  {
    key: "paymentDate",
    header: "Date",
    render: (value) => formatDate(value),
  },
  {
    key: "paymentMethod",
    header: "Method",
  },
  
  {
    key: "amount",
    header: "Amount",
    isNumeric: true,
    render: (value) => `$${formatAmount(value)}`,
  },
  {
    key: "paymentDirection",
    header: "Direction",
    render: (value) => (
      <Badge
        colorScheme={value === "inbound" ? "green" : "orange"}
        borderRadius="full"
        px={2}
      >
        {value === "inbound" ? "↓ In" : "↑ Out"}
      </Badge>
    ),
  },
];

// ─── Section Card ──────────────────────────────────────────────────────────────
const SectionCard = ({
  title,
  badge,
  badgeScheme = "blue",
  subtitle,
  icon,
  children,
  borderColor = "blue.400",
}) => (
  <Card
    borderWidth="1px"
    borderColor="gray.200"
    borderRadius="8px"
    display="flex"
    flexDirection="column"
  >
    <CardHeader
      pb={2}
      borderBottom="1px"
      borderColor="gray.100"
      flexShrink={0}
      py={3}
      px={4}
    >
      <Flex align="center" justify="space-between">
        <Flex align="center" gap={2}>
          {icon && (
            <Icon
              as={icon}
              color={borderColor.replace(".400", ".500")}
              boxSize={4}
            />
          )}
          <Box>
            <Flex align="center" gap={2}>
              <Heading size="sm" fontSize="13px">
                {title}
              </Heading>
              {badge > 0 && (
                <Badge
                  colorScheme={badgeScheme}
                  borderRadius={"full"}
                  fontSize="11px"
                >
                  {badge}
                </Badge>
              )}
            </Flex>
            {subtitle && (
              <Text fontSize="11px" color="gray.500" mt={0.5}>
                {subtitle}
              </Text>
            )}
          </Box>
        </Flex>
      </Flex>
    </CardHeader>
    <CardBody pt={3} flex={1} overflow="hidden" px={4}>
      {children}
    </CardBody>
  </Card>
);

// ─── SOA Summary ───────────────────────────────────────────────────────────────
const SOASummary = ({
  soa,
  accountRole,
  onExport,
  onEmail,
  isLoading,
  sendingEmail,
}) => {
  if (!soa) return null;

  const {
    totalCustomerInvoices,
    totalInboundPayments,
    totalVendorInvoices,
    totalOutboundPayments,
    customerBalance,
    vendorBalance,
    netPosition,
    netAmount,
  } = soa;

  const showCustomer = isCustomerRole(accountRole);
  const showVendor = isVendorRole(accountRole);

  const isReceivable = netPosition === "receivable";
  const isPayable = netPosition === "payable";
  const isBalanced = netPosition === "balanced";

  return (
    <Card
      mb={3}
      bg="white"
      borderWidth="1px"
      borderColor="gray.200"
      borderRadius="8px"
    >
      <CardBody py={3} px={5}>
        <Flex align="center" gap={6} flexWrap="wrap">
          {/* Customer side */}
          {showCustomer && (
            <VStack align="flex-start" spacing={0} minW="160px">
              <Text
                fontSize="10px"
                color="gray.500"
                textTransform="uppercase"
                letterSpacing="wide"
                fontWeight="600"
              >
                Customer Invoices
              </Text>
              <Text fontSize="lg" fontWeight="bold" color="blue.600">
                ${formatAmount(totalCustomerInvoices)}
              </Text>
              <Text fontSize="12px" color="gray.500">
                Inbound Payments:{" "}
                <Text as="span" fontWeight="600" color="green.600">
                  ${formatAmount(totalInboundPayments)}
                </Text>
              </Text>
              <Text
                fontSize="12px"
                color={customerBalance > 0 ? "red.500" : "green.600"}
                fontWeight="600"
              >
                Balance: ${formatAmount(customerBalance)}
              </Text>
            </VStack>
          )}

          {showCustomer && showVendor && (
            <Box
              color="gray.300"
              fontSize="24px"
              fontWeight="100"
              userSelect="none"
            >
              —
            </Box>
          )}

          {/* Vendor side */}
          {showVendor && (
            <VStack align="flex-start" spacing={0} minW="160px">
              <Text
                fontSize="10px"
                color="gray.500"
                textTransform="uppercase"
                letterSpacing="wide"
                fontWeight="600"
              >
                Vendor Invoices
              </Text>
              <Text fontSize="lg" fontWeight="bold" color="purple.600">
                ${formatAmount(totalVendorInvoices)}
              </Text>
              <Text fontSize="11px" color="gray.500">
                Outbound Payments:{" "}
                <Text as="span" fontWeight="600" color="orange.600">
                  ${formatAmount(totalOutboundPayments)}
                </Text>
              </Text>
              <Text
                fontSize="11px"
                color={vendorBalance > 0 ? "red.500" : "green.600"}
                fontWeight="600"
              >
                Balance: ${formatAmount(vendorBalance)}
              </Text>
            </VStack>
          )}

          <Spacer />

          {/* Net Position */}
          <VStack
            align="center"
            spacing={1}
            px={4}
            py={2}
            bg={isReceivable ? "green.50" : isPayable ? "orange.50" : "gray.50"}
            borderRadius="8px"
            borderWidth="1px"
            borderColor={
              isReceivable ? "green.200" : isPayable ? "orange.200" : "gray.200"
            }
            minW="180px"
          >
            <Text
              fontSize="10px"
              textTransform="uppercase"
              letterSpacing="wide"
              fontWeight="700"
              color={
                isReceivable
                  ? "green.600"
                  : isPayable
                    ? "orange.600"
                    : "gray.500"
              }
            >
              Net Position
            </Text>
            <HStack spacing={2}>
              <Icon
                as={
                  isReceivable
                    ? FiArrowDownLeft
                    : isPayable
                      ? FiArrowUpRight
                      : FiCheckCircle
                }
                color={
                  isReceivable
                    ? "green.500"
                    : isPayable
                      ? "orange.500"
                      : "gray.400"
                }
                boxSize={5}
              />
              <Text
                fontSize="xl"
                fontWeight="bold"
                color={
                  isReceivable
                    ? "green.600"
                    : isPayable
                      ? "orange.600"
                      : "gray.500"
                }
              >
                ${formatAmount(netAmount)}
              </Text>
            </HStack>
            <Badge
              colorScheme={
                isReceivable ? "green" : isPayable ? "orange" : "gray"
              }
              fontSize="11px"
              px={3}
              py={0.5}
              borderRadius="full"
              textTransform="uppercase"
            >
              {isBalanced
                ? "Balanced"
                : isReceivable
                  ? "Receivable"
                  : "Payable"}
            </Badge>
          </VStack>

          {/* Actions */}
          <VStack spacing={2}>
            <Button
              size="sm"
              leftIcon={<FiMail />}
              borderRadius="6px"
              bg="green.600"
              color="white"
              _hover={{ bg: "green.700" }}
              onClick={onEmail}
              isDisabled={isLoading || sendingEmail}
              isLoading={sendingEmail}
              loadingText="Sending…"
              w="100px"
              minW={"120px"}
            >
              Send Email
            </Button>
            <Button
             minW={"150px"} w={"150px"} size="sm" border="1px solid" borderColor="purple.500" bg="purple.100"
                                   _hover={{ bg: "purple.200" }} borderRadius="8px" color="purple.700" fontWeight={600}
                                   leftIcon={<Icon as={FiPrinter} color="purple.500" />}
              onClick={onExport}
              isDisabled={isLoading}
            >
              Download sheet
            </Button>
          </VStack>
        </Flex>
      </CardBody>
    </Card>
  );
};

// ─── Main Page ─────────────────────────────────────────────────────────────────
const SOAPage = () => {
  const toast = useNotify();

  const [allAccounts, setAllAccounts] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState(null);

  // invoices
  const [customerInvoices, setCustomerInvoices] = useState([]);
  const [uploadedVendorInvoices, setUploadedVendorInvoices] = useState([]);

  // payments
  const [inboundPayments, setInboundPayments] = useState([]);
  const [outboundPayments, setOutboundPayments] = useState([]);

  // loading
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingCustomer, setLoadingCustomer] = useState(false);
  const [loadingVendor, setLoadingVendor] = useState(false);
  const [loadingPayments, setLoadingPayments] = useState(false);

  const today = useMemo(() => formatDateToYMD(new Date()), []);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [sendingEmail, setSendingEmail] = useState(false);

  // ── Load accounts ──────────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        setLoadingAccounts(true);
        const res = await fetchReportAccounts();
        if (!res.success) return;

        const customers = res.customers || [];
        const vendors = res.vendors || [];
        const map = new Map();

        customers.forEach((c) => {
          const key = c.id || c.accountId || c.accountName;
          map.set(key, {
            id: c.id,
            accountId: c.accountId,
            accountName: c.accountName,
            accountRole: "customer",
            customerCode: c.customerCode || null,
            vendorCode: c.vendorCode || null,
            vendorId: c.id || c.accountId,
          });
        });

        vendors.forEach((v) => {
          const key = v.id || v.accountId || v.accountName;
          const existing = map.get(key);
          map.set(key, {
            ...(existing || {}),
            id: v.id || existing?.id,
            accountId: v.accountId || existing?.accountId,
            accountName: v.accountName || existing?.accountName,
            accountRole: existing ? "both" : "vendor",
            customerCode: existing?.customerCode || v.customerCode || null,
            vendorCode: v.vendorCode || existing?.vendorCode || null,
            vendorId: v.id || v.vendorid || v.accountId || existing?.vendorId,
          });
        });

        setAllAccounts(
          Array.from(map.values()).sort((a, b) =>
            String(a.accountName || "").localeCompare(
              String(b.accountName || ""),
            ),
          ),
        );
      } catch {
        toast({
          title: "Error loading accounts",
          status: "error",
          duration: 3000,
        });
      } finally {
        setLoadingAccounts(false);
      }
    };
    load();
  }, [toast]);

 const isFilterApplied =
  selectedAccount !== null ||
  startDate !== today ||
  endDate !== today;

const clearFilter = useCallback(() => {
  setSelectedAccount(null);
  setStartDate(today);
  setEndDate(today);

  setCustomerInvoices([]);
  setUploadedVendorInvoices([]);
  setInboundPayments([]);
  setOutboundPayments([]);
}, [today]);

  // ── Compute SOA metrics ────────────────────────────────────────────────────
  const computeSOA = useCallback(() => {
    if (!selectedAccount) return null;

    const role = selectedAccount.accountRole;
    const showCustomer = isCustomerRole(role);
    const showVendor = isVendorRole(role);

    // Customer side
    const totalCustomerInvoices = customerInvoices.reduce(
      (s, i) => s + parseFloat(i.totalAmount || 0),
      0,
    );
    const totalInboundPayments = inboundPayments.reduce(
      (s, p) => s + parseFloat(p.amount || 0),
      0,
    );
    const customerBalance = totalCustomerInvoices - totalInboundPayments;

    // Vendor side: grandTotal - creditNoteAmount = net payable
    const totalVendorInvoices = uploadedVendorInvoices.reduce((s, i) => {
      const grand = parseFloat(i.grandTotal || i.totalAmount || 0);
      const credit = parseFloat(i.creditNoteAmount || 0);
      return s + (grand - credit);
    }, 0);
    const totalOutboundPayments = outboundPayments.reduce(
      (s, p) => s + parseFloat(p.amount || 0),
      0,
    );
    const vendorBalance = totalVendorInvoices - totalOutboundPayments;

    // Net: what we are owed (customer) minus what we owe (vendor)
    const effectiveCustomer = showCustomer ? customerBalance : 0;
    const effectiveVendor = showVendor ? vendorBalance : 0;
    const netAmount = effectiveCustomer - effectiveVendor;

    return {
      totalCustomerInvoices,
      totalInboundPayments,
      customerBalance,
      totalVendorInvoices,
      totalOutboundPayments,
      vendorBalance,
      rawNetAmount: netAmount,
      netAmount: Math.abs(netAmount),
      netPosition:
        netAmount > 0.001
          ? "receivable"
          : netAmount < -0.001
            ? "payable"
            : "balanced",
    };
  }, [
    selectedAccount,
    customerInvoices,
    inboundPayments,
    uploadedVendorInvoices,
    outboundPayments,
  ]);

  const soa = useMemo(() => computeSOA(), [computeSOA]);

  // ── Search ─────────────────────────────────────────────────────────────────
  const handleSearch = useCallback(async () => {
    if (!selectedAccount) return;
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      toast({
        title: "Start date cannot be after end date",
        status: "warning",
        duration: 3000,
      });
      return;
    }

    const role = selectedAccount.accountRole;
    const includeCustomer = isCustomerRole(role);
    const includeVendor = isVendorRole(role);

    // reset
    setCustomerInvoices([]);
    setUploadedVendorInvoices([]);
    setInboundPayments([]);
    setOutboundPayments([]);

    setLoadingCustomer(includeCustomer);
    setLoadingVendor(includeVendor);
    setLoadingPayments(true);

    // ── Customer invoices ──────────────────────────────────────────────────
    const customerInvPromise =
      includeCustomer && selectedAccount.customerCode
        ? fetchLiteInvoices({
            customerId: selectedAccount.customerCode,
            includePaid: true,
            startDate: startDate || null,
            endDate: endDate || null,
          })
        : Promise.resolve(null);

    // ── Vendor invoices (uploaded) ─────────────────────────────────────────
    const vendorInvPromise =
      includeVendor && (selectedAccount.vendorCode || selectedAccount.vendorId)
        ? fetchVendorInvoices({
            vendorCode: selectedAccount.vendorCode,
            vendorId: selectedAccount.vendorId,
            startDate: startDate || null,
            endDate: endDate || null,
          })
        : Promise.resolve(null);

    // ── Payments ───────────────────────────────────────────────────────────
    const paymentPromise = selectedAccount?.accountId
      ? fetchPayments({
          accountId: selectedAccount.accountId,
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
          limit: 500,
        })
      : Promise.resolve(null);

    const [custInvResult, vendInvResult, paymentResult] =
      await Promise.allSettled([
        customerInvPromise,
        vendorInvPromise,
        paymentPromise,
      ]);

    // ── Handle customer invoices ───────────────────────────────────────────
    setLoadingCustomer(false);
    if (custInvResult.status === "fulfilled" && custInvResult.value) {
      const res = custInvResult.value;
      if (res?.success && res.data?.length) {
        setCustomerInvoices(res.data);
      } else if (includeCustomer && selectedAccount.customerCode) {
        toast({
          title: "No customer invoices found.",
          status: "info",
          duration: 2500,
        });
      }
    } else if (custInvResult.status === "rejected") {
      toast({
        title: "Error fetching customer invoices",
        status: "error",
        duration: 3000,
      });
    }

    // ── Handle vendor invoices ─────────────────────────────────────────────
    setLoadingVendor(false);
    if (vendInvResult.status === "fulfilled" && vendInvResult.value) {
      const rows = Array.isArray(vendInvResult.value)
        ? vendInvResult.value
        : Array.isArray(vendInvResult.value?.data)
          ? vendInvResult.value.data
          : [];

      const mapped = rows
        .filter((inv) => {
          const matchCode =
            (inv.vendorCode || inv.vendor?.vendorCode) ==
              selectedAccount.vendorCode ||
            (inv.vendorId || inv.vendorid || inv.vendor?.id) ==
              selectedAccount.vendorId;
          if (!matchCode) return false;
          if (startDate && new Date(inv.startDate) < new Date(startDate))
            return false;
          if (endDate && new Date(inv.endDate) > new Date(endDate))
            return false;
          return true;
        })
        .map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.issueDate,
          billingPeriodStart: inv.startDate,
          billingPeriodEnd: inv.endDate,
          dueDate: inv.dueDate || inv.issueDate,
          totalAmount:
            parseFloat(inv.grandTotal || 0) - parseFloat(inv.creditNoteAmount || 0),
          grandTotal: parseFloat(inv.grandTotal || 0),
          creditNoteAmount: parseFloat(inv.creditNoteAmount || 0),
          balanceAmount:
            parseFloat(inv.grandTotal || 0) - parseFloat(inv.paidAmount || 0),
          status: inv.status,
        }));

      setUploadedVendorInvoices(mapped);
      if (includeVendor && mapped.length === 0) {
        toast({
          title: "No vendor invoices found.",
          status: "info",
          duration: 2500,
        });
      }
    } else if (vendInvResult.status === "rejected") {
      toast({
        title: "Error fetching vendor invoices",
        status: "error",
        duration: 3000,
      });
    }

    // ── Handle payments ────────────────────────────────────────────────────
    setLoadingPayments(false);

    if (paymentResult.status === "fulfilled" && paymentResult.value) {
      const payments = paymentResult.value?.data || [];

      setInboundPayments(
        payments.filter((p) => p.paymentDirection?.toLowerCase() === "inbound"),
      );

      setOutboundPayments(
        payments.filter(
          (p) => p.paymentDirection?.toLowerCase() === "outbound",
        ),
      );
    } else if (paymentResult.status === "rejected") {
      toast({
        title: "Error fetching payments",
        status: "error",
        duration: 3000,
      });
    }
  }, [selectedAccount, startDate, endDate, toast]);

  // ── Export ─────────────────────────────────────────────────────────────────
  const handleExport = useCallback(async () => {
    if (!selectedAccount) return;
    try {
      await exportSOA({
        account: selectedAccount,
        startDate,
        endDate,
        customerInvoices,
        vendorInvoices: uploadedVendorInvoices,
        inboundPayments,
        outboundPayments,
        soa,
      });
      toast({ title: "SOA exported successfully", status: "success" });
    } catch {
      toast({ title: "Failed to export SOA", status: "error" });
    }
  }, [
    selectedAccount,
    startDate,
    endDate,
    customerInvoices,
    uploadedVendorInvoices,
    inboundPayments,
    outboundPayments,
    soa,
    toast,
  ]);

  // ── Email ──────────────────────────────────────────────────────────────────
  const handleEmail = useCallback(async () => {
    if (!selectedAccount) return;
    setSendingEmail(true);
    try {
      await sendSOAEmail({
        account: selectedAccount,
        startDate,
        endDate,
      });
      toast({ title: "SOA sent via email successfully", status: "success" });
    } catch {
      toast({ title: "Failed to send SOA via email", status: "error" });
    } finally {
      setSendingEmail(false);
    }
  }, [selectedAccount, startDate, endDate, toast]);

  const isLoading = loadingCustomer || loadingVendor || loadingPayments;
  const role = selectedAccount?.accountRole;
  const showCustomer = !selectedAccount || isCustomerRole(role);
  const showVendor = !selectedAccount || isVendorRole(role);
  const hasSearched =
    customerInvoices.length > 0 ||
    uploadedVendorInvoices.length > 0 ||
    inboundPayments.length > 0 ||
    outboundPayments.length > 0;

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <Box bg="gray.50" minH="100vh">
      <PageNavBar
        title="Statement of Account"
        description="Invoices and payments by account role — compare receivable vs payable position"
        mb={5}
      />
 
            {/* ── Filter bar ──────────────────────────────────────────────────── */}
            <Card
              mb={3}
              bg="white"
              borderWidth="1px"
              borderColor="gray.200"
              borderRadius="12px"
              borderLeft="3px solid"
              borderLeftColor="blue.400"
              overflow="visible"
            >
              <CardBody display="flex" flexDirection={{ base: "column", md: "row" }} alignItems={{ base: "stretch", md: "end" }} gap={4} py={2} px={3}>
                <FormControl isRequired flex="1" minW="250px">
                  <FormLabel
                    fontWeight="600"
                    color="gray.500"
                    fontSize="12px"
                    whiteSpace="nowrap"
                  >
                    Account
                  </FormLabel>

                  <Select
                    size="sm"
                    placeholder={loadingAccounts ?"Loading accounts...":"Select an account..."}
                    minW="220px"
                    maxW="300px"
                    flex="1"
                  
                    value={
                      selectedAccount
                        ? getAccountOptionValue(selectedAccount)
                        : ""
                    }
                    onChange={(e) => {
                      const found = allAccounts.find(
                        (a) => getAccountOptionValue(a) === e.target.value,
                      );
                      setSelectedAccount(found || null);
                      setCustomerInvoices([]);
                      setUploadedVendorInvoices([]);
                      setInboundPayments([]);
                      setOutboundPayments([]);
                    }}
                  >
                    {allAccounts.map((acc) => (
                      <option
                        key={getAccountOptionValue(acc)}
                        value={getAccountOptionValue(acc)}
                      >
                        {acc.accountName} ({getRoleLabel(acc.accountRole)})
                      </option>
                    ))}
                  </Select>
                  </FormControl>
                  <FormControl isRequired w={{ base: "100%", md: "300px" }}>
                    <FormLabel fontWeight="600"
                    color="gray.500"
                    fontSize="12px"
                    whiteSpace="nowrap">Date Range</FormLabel>
                  <DateRangePicker
                    value={{
                      startDate: parseDateString(startDate),
                      endDate: parseDateString(endDate),
                    }}
                    onChange={(range) => {
                      setStartDate(formatDateToYMD(range?.startDate));
                      setEndDate(formatDateToYMD(range?.endDate));
                    }}
                    placeholder="Select date range"
                    inputProps={{ minW: {base: "stretch",md:"250px"}, maxW: {base:"stretch",md:"320px"} }}
                  />
                  </FormControl>

                  <Button minW={"90px"} color={"red.600"} fontWeight={600} border={"1px solid"} borderColor={"red.600"} size="sm" bg={"red.50"} _hover={{bg: "red.100"}} borderRadius={"8px"}          
                        isDisabled={!isFilterApplied || isLoading} onClick={clearFilter}>Clear filters</Button>

                  <Button
                    size="sm"
                    alignSelf={{ base: "stretch", md: "flex-end" }}
                    colorScheme="blue"
                    leftIcon={<SearchIcon boxSize={3} />}
                    onClick={handleSearch}
                    isDisabled={
                      !selectedAccount || isLoading || !startDate || !endDate
                    }
                    isLoading={isLoading}
                    loadingText="Loading..."
                    minW="100px"
                    height="36px"
                    borderRadius="8px"
                    fontWeight="600"
                    fontSize="13px"
                    _hover={{
                      bg: "blue.600"
                    }}
                    transition="all 0.2s"
                  >
                    Search
                  </Button>
                  <Spacer />

                  {/* Role badge */}
                  {selectedAccount && (
                    <Badge
                      maxW={"70px"}
                      borderRadius="full"
                      fontWeight="600"
                      colorScheme={
                        role === "both"
                          ? "purple"
                          : isCustomerRole(role)
                            ? "blue"
                            : "orange"
                      }
                      fontSize="11px"
                      px={2}
                      py={0.5}
                    >
                      {getRoleLabel(role)}
                    </Badge>
                  )}
              </CardBody>
            </Card>
  
          {/* ── SOA Summary ──────────────────────────────────────────────────── */}
          {hasSearched && soa && (
            <SOASummary
              soa={soa}
              accountRole={role}
              onExport={handleExport}
              onEmail={handleEmail}
              isLoading={isLoading}
              sendingEmail={sendingEmail}
            />
          )}

          {/* ── Content grid ─────────────────────────────────────────────────── */}
          {hasSearched && (
            <Grid
              templateColumns={
                showCustomer && showVendor
                  ? {
                      base: "1fr",
                      lg: "repeat(2, minmax(0, 1fr))",
                    }
                  : "1fr"
              }
              gap={4}
              w="100%"
              minW={0}
            >
              {/* ── Customer side ── */}
              {showCustomer && (
                <GridItem minW={0}>
                  <VStack w="100%" minW={0} spacing={3} align="stretch">
                    {/* Customer Invoices */}
                    <SectionCard
                      title="Customer Invoices"
                      badge={customerInvoices.length}
                      badgeScheme="blue"
                      icon={FiArrowDownLeft}
                      borderColor="blue.400"
                      subtitle={
                        selectedAccount?.customerCode
                          ? `${selectedAccount.accountName} · ${selectedAccount.customerCode}`
                          : "Not configured as a customer"
                      }
                    >
                      <DataTable
                        columns={invoiceColumns}
                        data={customerInvoices}
                        isLoading={loadingCustomer}
                        striped
                        height="220px"
                        emptyMessage="No customer invoices in this period."
                      />
                    </SectionCard>

                    {/* Inbound Payments */}
                    <SectionCard
                      title="Inbound Payments"
                      badge={inboundPayments.length}
                      badgeScheme="green"
                      icon={FiArrowDownLeft}
                      borderColor="green.400"
                      subtitle="Payments received from this customer"
                    >
                      <DataTable
                        columns={paymentColumns}
                        data={inboundPayments}
                        isLoading={loadingPayments}
                        striped
                        height="220px"
                        emptyMessage="No inbound payments."
                      />
                    </SectionCard>

                    {/* Customer mini-summary */}
                    {!loadingCustomer && !loadingPayments && (
                      <Card
                        borderWidth="1px"
                        borderColor="blue.100"
                        borderRadius="8px"
                        bg="blue.50"
                      >
                        <CardBody py={2} px={4}>
                          <Flex
                            justify="space-between"
                            align="center"
                            flexWrap="wrap"
                            gap={3}
                          >
                            <Box>
                              <Text
                                fontSize="11px"
                                color="blue.600"
                                fontWeight="600"
                                textTransform="uppercase"
                              >
                                Total Invoiced
                              </Text>
                              <Text
                                fontSize="md"
                                fontWeight="bold"
                                color="blue.700"
                              >
                                $
                                {formatAmount(
                                  customerInvoices.reduce(
                                    (s, i) =>
                                      s + parseFloat(i.totalAmount || 0),
                                    0,
                                  ),
                                )}
                              </Text>
                            </Box>
                            <Box
                              textAlign="center"
                              color="gray.400"
                              fontSize="18px"
                            >
                              −
                            </Box>
                            <Box>
                              <Text
                                fontSize="11px"
                                color="green.600"
                                fontWeight="600"
                                textTransform="uppercase"
                              >
                                Total Received
                              </Text>
                              <Text
                                fontSize="md"
                                fontWeight="bold"
                                color="green.700"
                              >
                                $
                                {formatAmount(
                                  inboundPayments.reduce(
                                    (s, p) => s + parseFloat(p.amount || 0),
                                    0,
                                  ),
                                )}
                              </Text>
                            </Box>
                            <Box
                              textAlign="center"
                              color="gray.400"
                              fontSize="18px"
                            >
                              =
                            </Box>
                            <Box>
                              <Text
                                fontSize="11px"
                                fontWeight="600"
                                textTransform="uppercase"
                                color={
                                  soa?.customerBalance > 0
                                    ? "red.500"
                                    : "green.600"
                                }
                              >
                                Outstanding
                              </Text>
                              <Text
                                fontSize="md"
                                fontWeight="bold"
                                color={
                                  soa?.customerBalance > 0
                                    ? "red.600"
                                    : "green.700"
                                }
                              >
                                ${formatAmount(soa?.customerBalance || 0)}
                              </Text>
                            </Box>
                          </Flex>
                        </CardBody>
                      </Card>
                    )}
                  </VStack>
                </GridItem>
              )}

              {/* ── Vendor side ── */}
              {showVendor && (
                <GridItem minW={0}>
                  <VStack spacing={3} w="100%" minW={0} align="stretch">
                    {/* Vendor Invoices */}
                    <SectionCard
                      title="Vendor Invoices"
                      badge={uploadedVendorInvoices.length}
                      badgeScheme="orange"
                      icon={FiArrowUpRight}
                      borderColor="orange.400"
                      subtitle={
                        selectedAccount
                          ? `${selectedAccount.accountName} · ${selectedAccount.vendorCode || selectedAccount.vendorId || "—"}`
                          : undefined
                      }
                    >
                      <DataTable
                        columns={invoiceColumns}
                        data={uploadedVendorInvoices}
                        isLoading={loadingVendor}
                        striped
                        height="220px"
                        emptyMessage="No vendor invoices in this period."
                      />
                    </SectionCard>

                    {/* Outbound Payments */}
                    <SectionCard
                      title="Outbound Payments"
                      badge={outboundPayments.length}
                      badgeScheme="orange"
                      icon={FiArrowUpRight}
                      borderColor="orange.400"
                      subtitle="Payments sent to this vendor"
                    >
                      <DataTable
                        columns={paymentColumns}
                        data={outboundPayments}
                        isLoading={loadingPayments}
                        striped
                        height="220px"
                        emptyMessage="No outbound payments."
                      />
                    </SectionCard>

                    {/* Vendor mini-summary */}
                    {!loadingVendor && !loadingPayments && (
                      <Card
                        borderWidth="1px"
                        borderColor="orange.100"
                        borderRadius="8px"
                        bg="orange.50"
                      >
                        <CardBody py={2} px={4}>
                          <Flex
                            justify="space-between"
                            align="center"
                            flexWrap="wrap"
                            gap={3}
                          >
                            <Box>
                              <Text
                                fontSize="11px"
                                color="orange.600"
                                fontWeight="600"
                                textTransform="uppercase"
                              >
                                Total Invoiced
                              </Text>
                              <Text
                                fontSize="md"
                                fontWeight="bold"
                                color="orange.700"
                              >
                                ${formatAmount(soa?.totalVendorInvoices || 0)}
                              </Text>
                              <Text fontSize="10px" color="gray.500">
                                (Grand Total − Credit Notes)
                              </Text>
                            </Box>
                            <Box
                              textAlign="center"
                              color="gray.400"
                              fontSize="18px"
                            >
                              −
                            </Box>
                            <Box>
                              <Text
                                fontSize="11px"
                                color="orange.600"
                                fontWeight="600"
                                textTransform="uppercase"
                              >
                                Total Paid Out
                              </Text>
                              <Text
                                fontSize="md"
                                fontWeight="bold"
                                color="orange.700"
                              >
                                $
                                {formatAmount(
                                  outboundPayments.reduce(
                                    (s, p) => s + parseFloat(p.amount || 0),
                                    0,
                                  ),
                                )}
                              </Text>
                            </Box>
                            <Box
                              textAlign="center"
                              color="gray.400"
                              fontSize="18px"
                            >
                              =
                            </Box>
                            <Box>
                              <Text
                                fontSize="11px"
                                fontWeight="600"
                                textTransform="uppercase"
                                color={
                                  soa?.vendorBalance > 0
                                    ? "red.500"
                                    : "green.600"
                                }
                              >
                                Balance Owed
                              </Text>
                              <Text
                                fontSize="md"
                                fontWeight="bold"
                                color={
                                  soa?.vendorBalance > 0
                                    ? "red.600"
                                    : "green.700"
                                }
                              >
                                ${formatAmount(soa?.vendorBalance || 0)}
                              </Text>
                            </Box>
                          </Flex>
                        </CardBody>
                      </Card>
                    )}
                  </VStack>
                </GridItem>
              )}
            </Grid>
          )}

          {/* Empty state */}
          {!hasSearched && !isLoading && selectedAccount && (
            <Flex
              direction="column"
              align="center"
              justify="center"
              py={16}
              gap={3}
            >
              <Icon as={SearchIcon} boxSize={6} color="gray.300" />
              <Text color="gray.400" fontSize="xs">
                Select a date range and click <strong>Search</strong> to load
                the statement.
              </Text>
            </Flex>
          )}
    </Box>
  );
};

export default SOAPage;
