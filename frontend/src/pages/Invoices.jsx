import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import {
  Box,
  VStack,
  Text,
  Button,
  HStack,
  Badge,
  IconButton,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  MenuDivider,
  Flex,
  Stat,
  StatLabel,
  StatNumber,
  Divider,
  Tooltip,
  useColorModeValue,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Checkbox,
  Progress,
  useToast,
} from "@chakra-ui/react";
import useNotify from "../utils/notify";
import { SearchIcon, CloseIcon } from "@chakra-ui/icons";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../components/memoizedinput/memoizedinput";
import PageNavBar from "../components/PageNavBar";
import DataTable from "../components/DataTable";
import { useAuth } from "../context/AuthContext";
import {
  FiFileText,
  FiDownload,
  FiEye,
  FiMail,
  FiPlus,
  FiSend,
  FiClock,
  FiCheckCircle,
  FiAlertTriangle,
  FiTrash2,
  FiDollarSign,
  FiRefreshCw,
  FiTrendingUp,
  FiCreditCard,
  FiMoreVertical,
  FiSettings,
} from "react-icons/fi";
import ViewInvoiceModal from "../components/modals/CustomerInvoices/ViewInvoiceModal";
import GenerateInvoiceModal from "../components/modals/CustomerInvoices/GenerateInvoiceModal";
import RecordPaymentModal from "../components/modals/CustomerInvoices/invoicePaymentmodal";
import SendInvoiceEmailModal from "../components/modals/CustomerInvoices/SendInvoiceEmailModal";
import ConfirmDialog from "../components/modals/ConfirmDialog";
import {
  fetchInvoices,
  searchInvoicesByAccountName,
  generateInvoice as apiGenerateInvoice,
  fetchReportAccounts,
  deleteInvoice as apiDeleteInvoice,
  deleteInvoices as apiDeleteInvoices,
  invoicePayment,
  downloadInvoice,
  sendInvoiceEmail,
  runBillingAutomation,
  bulkSendInvoiceEmails,
  getEmailJobsStatus,
} from "../utils/api";
import { format, differenceInDays, subDays } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import {
  currentBillingPeriodWindow,
  getAutoLastBillingDate,
} from "../utils/billingDateUtils";

// ─── Constants ────────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS  = 60000;

const STATUS_CONFIG = {
  paid:    { color: "green",  icon: FiCheckCircle },
  overdue: { color: "red",    icon: FiAlertTriangle },
  sent:    { color: "orange", icon: FiSend },
  pending: { color: "gray",   icon: FiClock },
};

const DEFAULT_PAGINATION = { total: 0, page: 1, limit: 25, totalPages: 1 };

const DEFAULT_GENERATE_FORM = {
  customerId:   "",
  periodStart:  format(new Date(new Date().setDate(1)), "yyyy-MM-dd"),
  periodEnd:    format(new Date(), "yyyy-MM-dd"),
  billingCycle: "monthly",
};

const DEFAULT_PAYMENT_FORM = {
  customerId:      "",
  paymentSource:   "account_funds", // "account_funds" | "new_payment"
  amount:          "",
  paymentDate:     format(new Date(), "yyyy-MM-dd"),
  paymentMethod:   "bank_transfer",
  transactionId:   "",
  referenceNumber: "",
  notes:           "",
  invoiceId:       "",
};

const DEFAULT_SEND_EMAIL_MODAL = {
  isOpen:    false,
  invoice:   null,
  account:   null,
  isSending: false,
};

const BULK_CONCURRENCY = 5;
const NON_SENDABLE_INVOICE_STATUSES = new Set(["cancelled", "void"]);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const safeParseDateValue = (value) => {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const asNum = Number(value);
  const d = !isNaN(asNum) ? new Date(asNum) : new Date(value);
  return isNaN(d.getTime()) ? null : d;
};

const getStatusColor = (status) => STATUS_CONFIG[status]?.color ?? "gray";
const getStatusIcon  = (status) => STATUS_CONFIG[status]?.icon  ?? FiFileText;

const runWithConcurrency = async (tasks, limit = BULK_CONCURRENCY) => {
  const results = [];
  let index = 0;

  const runNext = async () => {
    while (index < tasks.length) {
      const current = index++;
      try {
        results[current] = { status: "fulfilled", value: await tasks[current]() };
      } catch (err) {
        results[current] = { status: "rejected", reason: err };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, runNext));
  return results;
};

// ─── Stable sx object ─────────────────────────────────────────────────────────

const CHECKBOX_SX = {
  "& .chakra-checkbox__control": {
    borderRadius: "6px",
    border: "2px solid",
    borderColor: "blue.500",
    _checked: { bg: "blue.500", borderColor: "blue.500" },
  },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

const InvoiceStatusBadge = React.memo(({ status }) => {
  const Icon = getStatusIcon(status);
  return (
    <Badge
      colorScheme={getStatusColor(status)}
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      gap={1}
      borderRadius="full"
      px="8px"
      py="2px"
      fontWeight="500"
      fontSize="11px"
      whiteSpace="nowrap"
    >
      {Icon && <Icon size={12} />}
      {status?.charAt(0).toUpperCase() + status?.slice(1)}
    </Badge>
  );
});
InvoiceStatusBadge.displayName = "InvoiceStatusBadge";

// ─── Main Component ───────────────────────────────────────────────────────────

const Invoices = () => {
  const { user } = useAuth();

  // ── Core state ─────────────────────────────────────────────────────────────
  const [invoices,            setInvoices]            = useState([]);
  const [selectedInvoiceIds,  setSelectedInvoiceIds]  = useState([]);
  const [customers,           setCustomers]           = useState([]);
  const [searchTerm,          setSearchTerm]          = useState("");
  const [debouncedSearch,     setDebouncedSearch]     = useState("");
  const [statusFilter,        setStatusFilter]        = useState("all");
  const [page,                setPage]                = useState(1);
  const [pageSize,            setPageSize]            = useState(25);
  const [pagination,          setPagination]          = useState(DEFAULT_PAGINATION);
  const [isLoading,           setIsLoading]           = useState(true);

  // ── Modal state ────────────────────────────────────────────────────────────
  const [selectedInvoice,       setSelectedInvoice]       = useState(null);
  const [isViewModalOpen,       setIsViewModalOpen]       = useState(false);
  const [isGenerateModalOpen,   setIsGenerateModalOpen]   = useState(false);
  const [isGeneratingInvoice,   setIsGeneratingInvoice]   = useState(false);
  const [generateForm,          setGenerateForm]          = useState(DEFAULT_GENERATE_FORM);
  const [isPaymentModalOpen,    setIsPaymentModalOpen]    = useState(false);
  const [isRecordingPayment,    setIsRecordingPayment]    = useState(false);
  const [paymentForm,           setPaymentForm]           = useState(DEFAULT_PAYMENT_FORM);
  const [bulkOperationInProgress, setBulkOperationInProgress] = useState(false);


  const [sendEmailModal, setSendEmailModal] = useState(DEFAULT_SEND_EMAIL_MODAL);

  const sendEmailModalRef = useRef(sendEmailModal);
  useEffect(() => {
    sendEmailModalRef.current = sendEmailModal;
  }, [sendEmailModal]);

  // ── Confirm-dialog state ───────────────────────────────────────────────────
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen:      false,
    title:       "",
    message:     "",
    confirmText: "Confirm",
    type:        "danger",
    onConfirm:   null,
    isLoading:   false,
  });

  // ── Dashboard stats ────────────────────────────────────────────────────────
  const [dashboardStats, setDashboardStats] = useState({
    totalRevenue:     0,
    pendingRevenue:   0,
    collectedRevenue: 0,
    overdueAmount:    0,
    totalCalls:       0,
    averageInvoice:   0,
    paidInvoices:     0,
    pendingInvoices:  0,
    overdueInvoices:  0,
    collectionRate:   0,
    recentInvoices:   0,
    sentInvoices:     0,
  });

  const toast      = useNotify();
  const chakraToast = useToast();
  const bgColor    = useColorModeValue("white", "gray.800");

  // ── Debounce search ────────────────────────────────────────────────────────
  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 800);
    return () => clearTimeout(id);
  }, [searchTerm]);

  // ── Data loading ───────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const queryParams = { page, limit: pageSize };
      if (statusFilter !== "all") queryParams.status = statusFilter;

      const invoicesRequest = debouncedSearch
        ? searchInvoicesByAccountName(debouncedSearch, queryParams)
        : fetchInvoices(queryParams);

      const [invoicesRes, customersData] = await Promise.all([
        invoicesRequest,
        fetchReportAccounts(),
      ]);

      const invoicesData = invoicesRes.success ? invoicesRes.data : [];
      setInvoices(invoicesData);
      setSelectedInvoiceIds([]);
      setPagination(
        invoicesRes.pagination ?? {
          total:      invoicesData.length,
          page,
          limit:      pageSize,
          totalPages: 1,
        },
      );

      if (customersData.success) {
        setCustomers(
          Array.from(
            new Map([
              ...customersData.customers.map((c) => [c.accountId, c]),
              ...customersData.vendors.map((v)   => [v.accountId, v]),
            ]).values(),
          ),
        );
      } else {
        setCustomers([]);
      }

      calculateDashboardStats(invoicesData);
    } catch (error) {
      console.error("Error loading data:", error);
      toast({ title: "Error loading data", description: error.message, status: "error", duration: 3000, isClosable: true });
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, pageSize, toast]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Auto-fill billing period when customer changes ─────────────────────────
  useEffect(() => {
    if (!generateForm.customerId || customers.length === 0) return;

    const selectedAccount = customers.find(
      (c) =>
        c.gatewayId    === generateForm.customerId ||
        c.customerCode === generateForm.customerId ||
        c.accountId    === generateForm.customerId,
    );
    if (!selectedAccount) return;

    const billingCycle     = selectedAccount.billingCycle || "monthly";
    const lastBillingDate  =
      selectedAccount.customerLastBillingDate ||
      selectedAccount.lastbillingdate ||
      "";

    const periodWindow = lastBillingDate
      ? currentBillingPeriodWindow(lastBillingDate, billingCycle)
      : (() => {
          const fallback = getAutoLastBillingDate(
            billingCycle,
            selectedAccount.billingStartDate || selectedAccount.createdAt || new Date(),
          );
          return currentBillingPeriodWindow(fallback, billingCycle);
        })();

    setGenerateForm((prev) => {
      if (prev.customerId !== generateForm.customerId) return prev;
      return {
        ...prev,
        periodStart: periodWindow.periodStart || prev.periodStart,
        periodEnd:   periodWindow.periodEnd   || prev.periodEnd,
      };
    });
  }, [customers, generateForm.customerId]);

  // ── Dashboard stats calculation ────────────────────────────────────────────
  const calculateDashboardStats = (data) => {
    const now          = new Date();
    const thirtyDaysAgo = subDays(now, 30);

    const paidInvoices    = data.filter((i) => i.status === "paid");
    const sentInvoices    = data.filter((i) => i.status === "sent");
    const pendingInvoices = data.filter((i) => ["generated", "pending", "partial"].includes(i.status));
    const overdueInvoices = data.filter((i) => i.status === "overdue");

    const sum = (arr, field) => arr.reduce((s, i) => s + parseFloat(i[field] ?? 0), 0);

    const totalRevenue     = sum(data, "totalAmount");
    const pendingRevenue   = sum(data.filter((i) => ["sent", "generated", "pending", "partial", "overdue"].includes(i.status)), "balanceAmount");
    const collectedRevenue = sum(data, "paidAmount");
    const overdueAmount    = sum(overdueInvoices, "balanceAmount");
    const totalCalls       = data.reduce((s, i) => s + (parseInt(i.totalCalls) || 0), 0);
    const averageInvoice   = data.length > 0 ? totalRevenue / data.length : 0;
    const collectionRate   = totalRevenue > 0 ? (collectedRevenue / totalRevenue) * 100 : 0;
    const recentInvoices   = data.filter((i) => {
      const d = safeParseDateValue(i.invoiceDate);
      return d && d >= thirtyDaysAgo;
    }).length;

    setDashboardStats({
      totalRevenue, pendingRevenue, collectedRevenue, overdueAmount,
      totalCalls, averageInvoice, collectionRate, recentInvoices,
      paidInvoices:    paidInvoices.length,
      sentInvoices:    sentInvoices.length,
      pendingInvoices: pendingInvoices.length,
      overdueInvoices: overdueInvoices.length,
    });
  };

  // ── Confirm dialog helpers ─────────────────────────────────────────────────
  const openConfirm = useCallback(({ title, message, confirmText = "Confirm", type = "danger", onConfirm }) => {
    setConfirmDialog({ isOpen: true, title, message, confirmText, type, onConfirm });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
  }, []);

  // ── Generate invoice ───────────────────────────────────────────────────────
  const handleGenerateInvoice = useCallback(async () => {
    if (isGeneratingInvoice) return;
    setIsGeneratingInvoice(true);
    try {
      const customer = customers.find(
        (c) =>
          c.gatewayId    === generateForm.customerId ||
          c.customerCode === generateForm.customerId ||
          c.accountId    === generateForm.customerId,
      );

      if (!customer) {
        toast({ title: "Customer not found", description: "Please select a valid customer", status: "error", duration: 3000, isClosable: true });
        return;
      }

      const response = await apiGenerateInvoice({
        customerId:         generateForm.customerId,
        billingPeriodStart: generateForm.periodStart,
        billingPeriodEnd:   generateForm.periodEnd,
      });

      if (response.success) {
        toast({ title: "Invoice generated", description: `Invoice ${response.invoice.invoiceNumber} has been generated successfully`, status: "success", duration: 3000, isClosable: true });
        loadData();
        setIsGenerateModalOpen(false);
        setGenerateForm(DEFAULT_GENERATE_FORM);
      }
    } catch (error) {
      console.error("Error generating invoice:", error);
      toast({ title: "Error generating invoice", description: error.message, status: "error", duration: 3000, isClosable: true });
    } finally {
      setIsGeneratingInvoice(false);
    }
  }, [isGeneratingInvoice, generateForm, customers, toast, loadData]);

  // ── View invoice ───────────────────────────────────────────────────────────
  const handleViewInvoice = useCallback((invoice) => {
    setSelectedInvoice(invoice);
    setIsViewModalOpen(true);
  }, []);

  // ── Record payment click ───────────────────────────────────────────────────
  const onRecordPaymentClick = useCallback((invoice) => {
    
    setPaymentForm((prev) => ({
      ...prev,
      customerId:    invoice.customerCode,
      paymentSource: "account_funds", // default to account_funds for invoice payments
      invoiceId:     invoice.id,
      amount:        invoice.balanceAmount,
    }));
    setIsPaymentModalOpen(true);
  }, []);

  // ── Download invoice ───────────────────────────────────────────────────────
  const handleDownloadInvoice = useCallback(async (invoice) => {
    try {
      toast({ title: "Preparing Download", description: "Your invoice PDF is being generated...", status: "info", duration: 2000, isClosable: true });
      await downloadInvoice(invoice.id, invoice.invoiceNumber);
      toast({ title: "Download Started", description: "Your invoice PDF is downloading", status: "success", duration: 3000, isClosable: true });
    } catch (error) {
      console.error("Error downloading PDF:", error);
      toast({ title: "Download Failed", description: error.message ?? "Failed to download invoice PDF", status: "error", duration: 5000, isClosable: true });
    }
  }, [toast]);

  // ── Send email — open modal ────────────────────────────────────────────────
  const handleSendEmail = useCallback(
    (invoice) => {
      const account =
        customers.find(
          (c) =>
            c.customerCode === invoice.customerCode
        ) || null;

      setSendEmailModal({ isOpen: true, invoice, account, isSending: false });
    },
    [customers],
  );

   const pollEmailJobs = useCallback(async (jobIds) => {
  const startedAt = Date.now();

  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    const res = await getEmailJobsStatus(jobIds);
    const jobs = res?.jobs || [];

    const stillRunning = jobs.some((j) => j.state === "waiting" || j.state === "active");
    if (!stillRunning) return jobs;
  }

  return null;
}, []);

  // ── Send email — confirm (reads ref to avoid stale closure) ───────────────
  const handleSendEmailConfirm = useCallback(async (recipients, cc) => {
  const currentInvoice = sendEmailModalRef.current?.invoice;
  if (!currentInvoice) return;

  setSendEmailModal((prev) => ({ ...prev, isSending: true }));
  try {
    const response = await sendInvoiceEmail(currentInvoice.id, { recipients, cc });
    if (!response.success) throw new Error(response.error || "Failed to queue email");

    setSendEmailModal(DEFAULT_SEND_EMAIL_MODAL);
    toast({ title: "Email queued", description: "Sending now...", status: "info", duration: 2000, isClosable: true });

    const settledJobs = await pollEmailJobs([response.jobId]);
    const jobResult = settledJobs?.[0];

    if (jobResult?.state === "completed") {
      toast({ title: "Email sent", description: "Invoice email delivered successfully.", status: "success", duration: 3000, isClosable: true });
    } else if (jobResult?.state === "failed") {
      toast({ title: "Email failed", description: jobResult.failedReason || "Unknown error", status: "error", duration: 4000, isClosable: true });
    } else {
      toast({ title: "Still sending", description: "Taking longer than usual — refresh to check status.", status: "warning", duration: 4000, isClosable: true });
    }

    loadData();
  } catch (error) {
    toast({ title: "Error sending email", description: error.message, status: "error", duration: 3000, isClosable: true });
    setSendEmailModal((prev) => ({ ...prev, isSending: false }));
  }
}, [toast, loadData, pollEmailJobs]); // no longer needs sendEmailModal in deps — uses ref instead

  // ── Delete single invoice ──────────────────────────────────────────────────
  const handleDeleteInvoice = useCallback(
    (invoice) => {
      openConfirm({
        title:       "Delete Invoice",
        message:     `Are you sure you want to delete invoice ${invoice.invoiceNumber}? This action cannot be undone.`,
        confirmText: "Delete Invoice",
        type:        "danger",
        onConfirm:   async () => {
          try {
            await apiDeleteInvoice(invoice.id);
            loadData();
            toast({ title: "Invoice deleted", description: "Invoice has been deleted successfully", status: "success", duration: 3000, isClosable: true });
            if (isViewModalOpen) setIsViewModalOpen(false);
          } catch (error) {
            console.error("Error deleting invoice:", error);
            toast({ title: "Error deleting invoice", description: error.message, status: "error", duration: 3000, isClosable: true });
          }
        },
      });
    },
    [openConfirm, loadData, toast, isViewModalOpen],
  );

  // ── Record payment submit ──────────────────────────────────────────────────
  const handleRecordPayment = useCallback(async () => {
  if (isRecordingPayment) return;
  setIsRecordingPayment(true);
  try {
    const paymentData = {
      customerId:      paymentForm.customerId,
      paymentSource:   paymentForm.paymentSource,   // "new_payment" | "account_funds"
      amount:          parseFloat(paymentForm.amount),
      paymentDate:     paymentForm.paymentDate,
      paymentMethod:   paymentForm.paymentMethod,
      transactionId:   paymentForm.transactionId,
      referenceNumber: paymentForm.referenceNumber,
      notes:           paymentForm.notes,
    };
 
    // Always send allocations so the backend can link payment → invoice
    if (paymentForm.invoiceId) {
      paymentData.invoiceAllocations = [
        { invoiceId: paymentForm.invoiceId, amount: parseFloat(paymentForm.amount) },
      ];
    }
 
    // invoicePayment  →  POST /billing/invoice-payments
    //   new_payment   → creates Payment record + allocates to invoice
    //   account_funds → debits balance + marks invoice paid, NO Payment record
    const response = await invoicePayment(paymentData);
 
    if (response.success) {
      // response.payment is null when paymentSource === "account_funds"
      const paymentNumber = response.payment?.paymentNumber;
      toast({
        title:       "Payment recorded",
        description: paymentNumber
          ? `Payment ${paymentNumber} recorded successfully`
          : "Invoice paid from account balance",
        status:      "success",
        duration:    3000,
        isClosable:  true,
      });
      loadData();
      setIsPaymentModalOpen(false);
      setPaymentForm(DEFAULT_PAYMENT_FORM);
    }
  } catch (error) {
    console.error("Error recording payment:", error);
    toast({
      title:       "Error recording payment",
      description: error.message,
      status:      "error",
      duration:    3000,
      isClosable:  true,
    });
  } finally {
    setIsRecordingPayment(false);
  }
}, [isRecordingPayment, paymentForm, toast, loadData]);

  // ── Auto-generate invoices ─────────────────────────────────────────────────
  const handleAutoGenerateInvoices = useCallback(async () => {
    setBulkOperationInProgress(true);
    const toastId = chakraToast({
      position:   "top-right",
      duration:   null,
      isClosable: false,
      render:     () => (
        <Box bg="blue.50" borderWidth="1px" borderColor="blue.200" borderRadius="md" p={4}>
          <Text fontSize="sm" fontWeight="500" color="blue.700" mb={2}>Auto-generating invoices...</Text>
          <Progress value={25} size="sm" colorScheme="blue" borderRadius="full" isIndeterminate />
        </Box>
      ),
    });

    try {
      const response = await runBillingAutomation();
      if (response.success) {
        const { processed, succeeded, failed, skipped } = response.results;
        chakraToast.update(toastId, {
          render:     () => (
            <Box bg="green.50" borderWidth="1px" borderColor="green.200" borderRadius="md" p={4}>
              <Text fontSize="sm" fontWeight="600" color="green.800" mb={1}>✓ Automation Completed</Text>
              <Text fontSize="xs" color="green.700">Processed: {processed} | Succeeded: {succeeded} | Failed: {failed} | Skipped: {skipped}</Text>
              <Progress value={100} size="sm" colorScheme="green" borderRadius="full" mt={2} />
            </Box>
          ),
          duration:   5000,
          isClosable: true,
        });
        loadData();
      } else {
        chakraToast.update(toastId, {
          render:     () => (
            <Box bg="red.50" borderWidth="1px" borderColor="red.200" borderRadius="md" p={4}>
              <Text fontSize="sm" fontWeight="600" color="red.800">✗ Automation Failed</Text>
            </Box>
          ),
          duration:   4000,
          isClosable: true,
        });
      }
    } catch (error) {
      console.error("Error running automation:", error);
      chakraToast.update(toastId, {
        render:     () => (
          <Box bg="red.50" borderWidth="1px" borderColor="red.200" borderRadius="md" p={4}>
            <Text fontSize="sm" fontWeight="600" color="red.800">✗ Automation Failed: {error.message}</Text>
          </Box>
        ),
        duration:   4000,
        isClosable: true,
      });
    } finally {
      setBulkOperationInProgress(false);
    }
  }, [chakraToast, loadData]);

  // ── Bulk send ──────────────────────────────────────────────────────────────
  const executeBulkSend = useCallback(async (ids, toastId) => {
  const result = await bulkSendInvoiceEmails(ids);
  const jobIds = result?.jobIds || [];

  if (jobIds.length === 0) {
    chakraToast.update(toastId, {
      render: () => (
        <Box bg="red.50" borderWidth="1px" borderColor="red.200" borderRadius="md" p={4}>
          <Text fontSize="sm" fontWeight="600" color="red.800">✗ Failed to queue emails</Text>
        </Box>
      ),
      duration: 4000,
      isClosable: true,
    });
    return;
  }

  chakraToast.update(toastId, {
    render: () => (
      <Box bg="blue.50" borderWidth="1px" borderColor="blue.200" borderRadius="md" p={4}>
        <Text fontSize="sm" fontWeight="600" color="blue.800" mb={2}>
          Sending {jobIds.length} invoice{jobIds.length !== 1 ? "s" : ""}...
        </Text>
        <Progress value={50} size="sm" colorScheme="blue" borderRadius="full" isIndeterminate />
      </Box>
    ),
  });

  const settledJobs = await pollEmailJobs(jobIds);

  if (!settledJobs) {
    chakraToast.update(toastId, {
      render: () => (
        <Box bg="orange.50" borderWidth="1px" borderColor="orange.200" borderRadius="md" p={4}>
          <Text fontSize="sm" fontWeight="600" color="orange.800" mb={1}>
            Still sending in background
          </Text>
          <Text fontSize="xs" color="orange.700">
            This is taking longer than usual. Refresh shortly to see updated statuses.
          </Text>
        </Box>
      ),
      duration: 6000,
      isClosable: true,
    });
    loadData();
    return;
  }

  const succeeded = settledJobs.filter((j) => j.state === "completed").length;
  const failed    = settledJobs.length - succeeded;

  settledJobs
    .filter((j) => j.state === "failed")
    .forEach((j) => console.warn(`[bulkSend] Invoice ${j.invoiceId} failed: ${j.failedReason}`));

  chakraToast.update(toastId, {
    render: () => (
      <Box
        bg={succeeded > 0 ? "green.50" : "red.50"}
        borderWidth="1px"
        borderColor={succeeded > 0 ? "green.200" : "red.200"}
        borderRadius="md"
        p={4}
      >
        <Text fontSize="sm" fontWeight="600" color={succeeded > 0 ? "green.800" : "red.800"} mb={1}>
          ✓ Emails Sent
        </Text>
        <Text fontSize="xs" color={succeeded > 0 ? "green.700" : "red.700"}>
          Sent {succeeded} invoice{succeeded !== 1 ? "s" : ""}
          {failed > 0 ? ` | Failed: ${failed}` : ""}
        </Text>
      </Box>
    ),
    duration:   5000,
    isClosable: true,
  });

  loadData();
}, [chakraToast, loadData, pollEmailJobs]);

  const handleSendSelectedInvoices = useCallback(() => {
  if (selectedInvoiceIds.length === 0) {
    toast({ title: "No invoices selected", status: "warning", duration: 2000, isClosable: true });
    return;
  }

  const selectedInvoices = invoices.filter((inv) => selectedInvoiceIds.includes(inv.id));
  const sendableInvoices = selectedInvoices.filter(
    (inv) => !NON_SENDABLE_INVOICE_STATUSES.has(String(inv.status || "").toLowerCase()),
  );
  const skipped = selectedInvoices.length - sendableInvoices.length;

  if (sendableInvoices.length === 0) {
    toast({ title: "No sendable invoices selected", description: "Selected invoices are cancelled/void or otherwise not eligible for send.", status: "info", duration: 4000, isClosable: true });
    return;
  }

  openConfirm({
    title:       "Send Selected Invoices",
    message:     `Are you sure you want to send ${sendableInvoices.length} selected invoices?${skipped > 0 ? ` ${skipped} selected invoice${skipped !== 1 ? "s" : ""} will be skipped due to status.` : ""}`,
    confirmText: `Send ${sendableInvoices.length} Invoices`,
    type:        "info",
    onConfirm:   async () => {
      closeConfirm();

      const toastId = chakraToast({
        position:   "top-right",
        duration:   null,
        isClosable: false,
        render:     () => (
          <Box bg="blue.50" borderWidth="1px" borderColor="blue.200" borderRadius="md" p={4}>
            <Text fontSize="sm" fontWeight="600" color="blue.800" mb={2}>
              Sending {sendableInvoices.length} invoice{sendableInvoices.length !== 1 ? "s" : ""}...
            </Text>
            <Progress value={20} size="sm" colorScheme="blue" borderRadius="full" isIndeterminate />
          </Box>
        ),
      });

      await executeBulkSend(sendableInvoices.map((inv) => inv.id), toastId);
      setSelectedInvoiceIds([]);
    },
  });
}, [selectedInvoiceIds, invoices, openConfirm, closeConfirm, toast, chakraToast, executeBulkSend]);

  // ── Bulk delete ────────────────────────────────────────────────────────────
  const handleDeleteSelected = useCallback(() => {
    if (selectedInvoiceIds.length === 0) {
      toast({ title: "No invoices selected", status: "warning", duration: 2000, isClosable: true });
      return;
    }
    openConfirm({
      title:       "Delete Selected Invoices",
      message:     `Are you sure you want to delete ${selectedInvoiceIds.length} invoices? This action cannot be undone.`,
      confirmText: `Delete ${selectedInvoiceIds.length} Invoices`,
      type:        "danger",
      onConfirm:   async () => {
        setBulkOperationInProgress(true);
        const toastId = chakraToast({
          position:   "top-right",
          duration:   null,
          isClosable: false,
          render:     () => (
            <Box bg="red.50" borderWidth="1px" borderColor="red.200" borderRadius="md" p={4}>
              <Text fontSize="sm" fontWeight="600" color="red.800" mb={2}>
                Deleting {selectedInvoiceIds.length} invoice{selectedInvoiceIds.length !== 1 ? "s" : ""}...
              </Text>
              <Progress value={30} size="sm" colorScheme="red" borderRadius="full" isIndeterminate />
            </Box>
          ),
        });

        try {
          const result    = await apiDeleteInvoices(selectedInvoiceIds);
          const succeeded = Number(result?.summary?.succeeded || 0);
          const failed    = Number(result?.summary?.failed    || 0);

          chakraToast.update(toastId, {
            render:     () => (
              <Box bg={succeeded > 0 ? "green.50" : "red.50"} borderWidth="1px" borderColor={succeeded > 0 ? "green.200" : "red.200"} borderRadius="md" p={4}>
                <Text fontSize="sm" fontWeight="600" color={succeeded > 0 ? "green.800" : "red.800"} mb={1}>✓ Delete Complete</Text>
                <Text fontSize="xs" color={succeeded > 0 ? "green.700" : "red.700"}>
                  Deleted {succeeded} invoice{succeeded !== 1 ? "s" : ""}{failed > 0 ? ` | Failed: ${failed} paid/sent invoices` : ""}
                </Text>
                <Progress value={100} size="sm" colorScheme={succeeded > 0 ? "green" : "red"} borderRadius="full" mt={2} />
              </Box>
            ),
            duration:   3000,
            isClosable: true,
          });
          loadData();
          setSelectedInvoiceIds([]);
        } catch (error) {
          chakraToast.update(toastId, {
            render:     () => (
              <Box bg="red.50" borderWidth="1px" borderColor="red.200" borderRadius="md" p={4}>
                <Text fontSize="sm" fontWeight="600" color="red.800">✗ Delete Failed: {error.message}</Text>
              </Box>
            ),
            duration:   3000,
            isClosable: true,
          });
        } finally {
          setBulkOperationInProgress(false);
        }
      },
    });
  }, [selectedInvoiceIds, openConfirm, toast, loadData, chakraToast]);

  const handleDownloadSelected = useCallback(() => {
    toast({ title: "Download initiated", description: "Preparing selected invoices for download", status: "info", duration: 3000, isClosable: true });
  }, [toast]);

  // ── Select-all / row select ────────────────────────────────────────────────
  const handleSelectAll = useCallback(
    (e) => { setSelectedInvoiceIds(e.target.checked ? invoices.map((inv) => inv.id) : []); },
    [invoices],
  );

  const handleRowSelect = useCallback((id, checked) => {
    setSelectedInvoiceIds((prev) => checked ? [...prev, id] : prev.filter((x) => x !== id));
  }, []);

  // ── Column definitions ─────────────────────────────────────────────────────
  const invoiceColumns = useMemo(() => {
    const isAllSelected   = invoices.length > 0 && selectedInvoiceIds.length === invoices.length;
    const isIndeterminate = selectedInvoiceIds.length > 0 && selectedInvoiceIds.length < invoices.length;

    return [
      {
        key:      "select",
        header:   <Checkbox sx={CHECKBOX_SX} isChecked={isAllSelected} isIndeterminate={isIndeterminate} onChange={handleSelectAll} />,
        minWidth: "40px",
        render:   (_, row) => (
          <Checkbox
            sx={CHECKBOX_SX}
            isChecked={selectedInvoiceIds.includes(row.id)}
            onChange={(e) => handleRowSelect(row.id, e.target.checked)}
          />
        ),
      },
      {
        key:      "invoiceNumber",
        header:   "Invoice No.",
        minWidth: "160px",
        render:   (value, row) => {
          const invoiceDateParsed = safeParseDateValue(row.invoiceDate);
          return (
            <VStack align="start" spacing={0}>
              <Text fontWeight="500" color="blue.600">{value}</Text>
              <Text fontSize="xs" color="gray.500">
                {invoiceDateParsed ? format(invoiceDateParsed, "MMM dd, yyyy") : "—"}
              </Text>
            </VStack>
          );
        },
      },
      {
        key:      "customerName",
        header:   "Customer",
        minWidth: "180px",
        render:   (value, row) => (
          <Box>
            <Text fontWeight="medium">{value}</Text>
            <Text fontSize="sm" color="gray.600">{row.customerGatewayId ?? row.customerCode}</Text>
          </Box>
        ),
      },
      {
        key:      "period",
        header:   "Period",
        minWidth: "140px",
        render:   (_, row) => {
          const start = safeParseDateValue(row.billingPeriodStart);
          const end   = safeParseDateValue(row.billingPeriodEnd);
          return (
            <VStack align="start" spacing={0}>
              <Text fontSize="sm">{start ? formatInTimeZone(start, "UTC", "MMM dd") : "—"}</Text>
              <Text fontSize="xs" color="gray.500">to {end ? formatInTimeZone(end, "UTC", "MMM dd, yyyy") : "—"}</Text>
            </VStack>
          );
        },
      },
      {
        key:       "totalAmount",
        header:    "Amount",
        minWidth:  "120px",
        isNumeric: true,
        render:    (value) => (
          <Text fontWeight="medium" color="green.700" fontSize="md" textAlign="right">
            ${parseFloat(value ?? 0).toFixed(4)}
          </Text>
        ),
      },
      {
        key:      "dueDate",
        header:   "Due Date",
        minWidth: "140px",
        render:   (value, row) => {
          const dueDateParsed = safeParseDateValue(value);
          const isOverdue     =
            row.status === "overdue" ||
            (row.status === "sent" && dueDateParsed && differenceInDays(new Date(), dueDateParsed) > 0);
          const daysOverdue = dueDateParsed ? differenceInDays(new Date(), dueDateParsed) : 0;
          return (
            <VStack align="start" spacing={1}>
              <Text color={isOverdue ? "red.600" : "inherit"}>
                {dueDateParsed ? format(dueDateParsed, "MMM dd, yyyy") : "—"}
              </Text>
              {isOverdue && daysOverdue > 0 && (
                <Badge colorScheme="red" borderRadius="full" px="8px" py="2px" fontWeight="500" fontSize="13px" textTransform="none">
                  {daysOverdue}d overdue
                </Badge>
              )}
            </VStack>
          );
        },
      },
      {
        key:      "status",
        header:   "Status",
        minWidth: "120px",
        render:   (value) => (
          <Flex justify="center" w="100%">
            <InvoiceStatusBadge status={value || "generated"} />
          </Flex>
        ),
      },
      {
        key:      "actions",
        header:   "Actions",
        minWidth: "160px",
        render:   (_, row) => (
          <HStack spacing={2} justify="center">
            <IconButton bg="transparent" icon={<FiEye />} size="sm" aria-label="View invoice" onClick={() => handleViewInvoice(row)} />
            {row.status !== "paid" && (
              <IconButton bg="transparent" color="green" icon={<FiDollarSign />} size="sm" aria-label="Record payment" onClick={() => onRecordPaymentClick(row)} />
            )}
            <Menu>
              <MenuButton
                as={IconButton}
                icon={<FiMoreVertical />}
                size="sm"
                variant="ghost"
                color="gray.600"
                _hover={{ color: "gray.700", bg: "gray.100" }}
                borderRadius="6px"
                aria-label="Invoice actions"
              />
              <MenuList fontSize="sm" minW="160px" shadow="lg">
                <MenuItem icon={<FiDownload />} fontSize="13px" onClick={() => handleDownloadInvoice(row)}>
                  Download
                </MenuItem>
                <MenuItem icon={<FiMail />} fontSize="13px" onClick={() => handleSendEmail(row)}>
                  Send Email
                </MenuItem>
                <MenuItem icon={<FiCreditCard />} fontSize="13px" onClick={() => onRecordPaymentClick(row)} isDisabled={row.status === "paid"}>
                  Record Payment
                </MenuItem>
                {!["paid", "sent"].includes(String(row.status || "").toLowerCase()) && (
                  <>
                    <MenuDivider />
                    <MenuItem icon={<FiTrash2 />} fontSize="13px" color="red.500" onClick={() => handleDeleteInvoice(row)}>
                      Delete Invoice
                    </MenuItem>
                  </>
                )}
              </MenuList>
            </Menu>
          </HStack>
        ),
      },
    ];
  }, [
    invoices, selectedInvoiceIds,
    handleSelectAll, handleRowSelect,
    handleViewInvoice, handleDownloadInvoice,
    handleSendEmail, onRecordPaymentClick, handleDeleteInvoice,
  ]);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Box>
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <PageNavBar
        mb={6}
        title="Invoice Management"
        description="Manage customer invoices, track payments, and generate reports"
        rightContent={
          <Flex gap={3}>
            {selectedInvoiceIds.length > 0 && (
              <Menu>
                <MenuButton as={Button} colorScheme="blue" leftIcon={<FiSettings />} variant="solid" size="sm">
                  Actions
                </MenuButton>
                <MenuList>
                  <MenuItem icon={<FiSend />}   onClick={handleSendSelectedInvoices} color="gray.600">Send Selected Invoices</MenuItem>
                  <MenuItem icon={<FiDownload />} onClick={handleDownloadSelected}   color="gray.600">Download Selected</MenuItem>
                  <MenuItem icon={<FiTrash2 />}  onClick={handleDeleteSelected}      color="red.500">Delete Selected</MenuItem>
                </MenuList>
              </Menu>
            )}
            <Menu>
              <MenuButton
                as={Button}
                leftIcon={<FiPlus />}
                borderRadius="md"
                colorScheme="green"
                size="sm"
                px={2}
                _hover={{ transform: "translateY(-2px)", boxShadow: "lg" }}
                transition="all 0.2s"
              >
                Generate Invoice
              </MenuButton>
              <MenuList>
                <MenuItem icon={<FiFileText />} onClick={() => setIsGenerateModalOpen(true)}>
                  Manual Invoice
                  <Text fontSize="xs" color="gray.500">Generate invoice for specific customer/period</Text>
                </MenuItem>
                <MenuItem icon={<FiRefreshCw />} onClick={handleAutoGenerateInvoices}>
                  Automatic Invoices
                  <Text fontSize="xs" color="gray.500">Generate invoices for all due customers</Text>
                </MenuItem>
              </MenuList>
            </Menu>
          </Flex>
        }
      />

      {/* ── Filters ─────────────────────────────────────────────────────────── */}
    <Flex
  px={3}
  borderRadius="12px"
  alignItems="center"
  gap={2}
  mb={3}
>
  <HStack spacing={2}>
    <Text display={{ base: "none", md: "block" }} color="gray.600" whiteSpace="nowrap">Status:</Text>
    <Select
      maxW="160px"
      borderRadius="8px"
      value={statusFilter}
      size="sm"
      onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
    >
      <option value="all">All Statuses</option>
      <option value="pending">Pending</option>
      <option value="sent">Sent</option>
      <option value="paid">Paid</option>
      <option value="overdue">Overdue</option>
    </Select>
    {selectedInvoiceIds.length > 0 && (
      <Badge borderRadius="full" px="8px" py="2px" fontWeight="500" fontSize="11px" colorScheme="orange" textTransform="none">
        {selectedInvoiceIds.length} selected
      </Badge>
    )}
  </HStack>

  <InputGroup flex={1} ml="auto" minW={"200px"} maxW="400px" size="sm">
    <InputLeftElement pointerEvents="none">
      <SearchIcon color="gray.400" />
    </InputLeftElement>
    <Input
      pl={8}
      placeholder="Search invoices or customer..."
      value={searchTerm}
      onChange={(e) => setSearchTerm(e.target.value)}
    />
    {searchTerm && (
      <InputRightElement cursor="pointer" onClick={() => setSearchTerm("")}>
        <CloseIcon color="gray.400" boxSize={3} />
      </InputRightElement>
    )}
  </InputGroup>
</Flex>

      {/* ── Table ───────────────────────────────────────────────────────────── */}
      <DataTable
        columns={invoiceColumns}
        data={invoices}
        actions={false}
        serverPagination
        page={pagination.page ?? page}
        pageSize={pagination.limit ?? pageSize}
        total={pagination.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        isLoading={isLoading}
        emptyMessage="No invoices found."
        striped
        height={{ base: "calc(100vh - 340px)", md: "calc(100vh - 240px)" }}
      />

      {/* ── Modals ──────────────────────────────────────────────────────────── */}
      <ViewInvoiceModal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        selectedInvoice={selectedInvoice}
        getStatusColor={getStatusColor}
        onRecordPayment={onRecordPaymentClick}
        onDownload={handleDownloadInvoice}
        onSendEmail={handleSendEmail}
      />

      <GenerateInvoiceModal
        isOpen={isGenerateModalOpen}
        onClose={() => setIsGenerateModalOpen(false)}
        generateForm={generateForm}
        setGenerateForm={setGenerateForm}
        customers={customers}
        onGenerate={handleGenerateInvoice}
        isSubmitting={isGeneratingInvoice}
      />

      <RecordPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        paymentForm={paymentForm}
        setPaymentForm={setPaymentForm}
        customers={customers}
        onRecordPayment={handleRecordPayment}
        isSubmitting={isRecordingPayment}
      />

      {/*
        NAMING FIX: state var was `SendEmailModal` (capital S) in the previous version.
        Corrected to `sendEmailModal` throughout. The ref pattern above ensures
        handleSendEmailConfirm never reads a stale invoice from its closure.
      */}
      <SendInvoiceEmailModal
        isOpen={sendEmailModal.isOpen}
        onClose={() => setSendEmailModal(DEFAULT_SEND_EMAIL_MODAL)}
        invoice={sendEmailModal.invoice}
        account={sendEmailModal.account}
        onSend={handleSendEmailConfirm}
        isSending={sendEmailModal.isSending}
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={closeConfirm}
        onConfirm={async () => {
          if (confirmDialog.onConfirm) {
            setConfirmDialog((prev) => ({ ...prev, isLoading: true }));
            try {
              await confirmDialog.onConfirm();
            } finally {
              closeConfirm();
              setConfirmDialog((prev) => ({ ...prev, isLoading: false }));
            }
          }
        }}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        type={confirmDialog.type}
        isLoading={confirmDialog.isLoading}
      />
    </Box>
  );
};

export default Invoices;