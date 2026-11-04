import React, { useState, useEffect } from "react";
import {
  Box,
  VStack,
  Text,
  Button,
  Badge,
  Flex,
  InputGroup,
  InputLeftElement,
} from "@chakra-ui/react";
import useNotify from "../utils/notify";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../components/memoizedinput/memoizedinput";
import {
  FiDollarSign,
  FiSearch,
  FiArrowDown,
  FiArrowUp,
  FiPrinter,
} from "react-icons/fi";
import DataTable from "../components/DataTable";
import TopupModal from "../components/modals/Payments/RecordPaymentModal";
import ViewPaymentModal from "../components/modals/Payments/ViewPaymentModal";
import {
  fetchPayments,
  fetchReportAccounts,
  exportReport,
  fetchUsers,
  deletePayment,
} from "../utils/api";
import { format } from "date-fns";
import { formatDate } from "../utils/formatDate";
import ActionButton from "../components/Button";
import PageToolbar from "../components/ui/PageToolbar";
import { useAuth } from "../context/AuthContext";
import ConfirmDialog from "../components/modals/ConfirmDialog";

const Payments = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [payments, setPayments] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [accountOwners, setAccountOwners] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [paymentDirectionFilter, setPaymentDirectionFilter] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState(null);
  // TopupModal handles its own customer selection when account is null.
  const [selectedAccountForPayment, setSelectedAccountForPayment] = useState(null);

  // ── Delete state ──────────────────────────────────────────────────────────
  const [paymentToDelete, setPaymentToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const toast = useNotify();

  const getPaymentFlowMeta = (payment) => {
    const direction = String(
      payment?.paymentDirection || "inbound",
    ).toLowerCase();
    return {
      direction,
      label: direction === "outbound" ? "Outbound" : "Inbound",
      colorScheme: direction === "outbound" ? "red" : "green",
      icon: direction === "outbound" ? FiArrowUp : FiArrowDown,
    };
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setDebouncedSearch("");
    setPaymentDirectionFilter("");
    setPaymentMethodFilter("");
    setPage(1);
  };
  const handleCloseDelete = () => {
  if (!isDeleting) setPaymentToDelete(null);
};

  useEffect(() => {
    loadCustomers();
    loadUsers();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 700);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    loadPayments();
  }, [
    debouncedSearch,
    paymentDirectionFilter,
    paymentMethodFilter,
    page,
    pageSize,
  ]);

  const loadCustomers = async () => {
    try {
      const customersData = await fetchReportAccounts();
      setCustomers(customersData.success ? customersData.customers : []);
    } catch (error) {
      console.error("Error loading customers:", error);
    }
  };

  const loadUsers = async () => {
    try {
      const usersData = await fetchUsers();
      if (Array.isArray(usersData)) setAccountOwners(usersData);
    } catch (error) {
      console.error("Error loading users:", error);
      toast({
        title: "Error loading users",
        description: error.message,
        status: "error",
        duration: 2000,
        isClosable: true,
      });
    }
  };

  const loadPayments = async () => {
    setIsLoading(true);
    try {
      const paymentsRes = await fetchPayments({
        page,
        limit: pageSize,
        search: debouncedSearch,
        paymentDirection: paymentDirectionFilter,
        paymentMethod: paymentMethodFilter,
      });

      const paymentsData = paymentsRes.success ? paymentsRes.data : [];
      setPayments(paymentsData);
      setPagination(
        paymentsRes.pagination || {
          total: paymentsData.length,
          page,
          limit: pageSize,
          totalPages: 1,
        },
      );
    } catch (error) {
      console.error("Error loading payments:", error);
      toast({
        title: "Error loading payments",
        description: error.message,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePaymentSuccess = () => {
    loadPayments();
  };

  const handleExport = async () => {
    try {
      const exportData = payments.map((p) => ({
        "Payment #": p.paymentNumber,
        "Account Name": p.AccountName,
        Date: format(
          new Date(
            isNaN(p.paymentDate) ? p.paymentDate : parseInt(p.paymentDate),
          ),
          "yyyy-MM-dd",
        ),
        Amount: parseFloat(p.amount).toFixed(2),
        Direction: String(p.paymentDirection || "inbound").toUpperCase(),
        "Account Type": String(p.partyType || "customer").toUpperCase(),
        Method: p.paymentMethod,
        Allocated: parseFloat(p.allocatedAmount).toFixed(2),
        Unapplied: parseFloat(p.unappliedAmount).toFixed(2),
        "Credit Note": parseFloat(p.creditNoteAmount || 0).toFixed(2),
        "Transaction ID": p.transactionId || "",
        "Reference #": p.referenceNumber || "",
      }));

      await exportReport(
        exportData,
        "csv",
        `payments_export_${format(new Date(), "yyyyMMdd")}`,
      );

      toast({
        title: "Export successful",
        description: "Your payment records have been exported.",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
    } catch (error) {
      console.error("Export error:", error);
      toast({
        title: "Export failed",
        description: error.message,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!paymentToDelete) return;
    setIsDeleting(true);
    try {
      const result = await deletePayment(paymentToDelete.id);

      toast({
        title: "Payment deleted",
        description:
          result?.newBalance !== undefined &&
          String(paymentToDelete.paymentDirection || "inbound").toLowerCase() === "inbound"
            ? `Account balance adjusted to $${Number(result.newBalance).toFixed(2)}`
            : "Exposure adjusted",
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      setPaymentToDelete(null);

      // Last row of a non-first page deleted → step back one page (effect refetches)
      if (payments.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        loadPayments();
      }
    } catch (error) {
      toast({
        title: "Delete failed",
        description: error.message,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const columns = [
    {
      header: "Payment Direction",
      key: "paymentDirection",
      render: (_, row) => {
        const flow = getPaymentFlowMeta(row);
        return (
          <Badge
            borderRadius="full"
            px="8px"
            py="2px"
            mt={2}
            display="inline-flex"
            alignItems="center"
            gap={1}
            fontWeight="500"
            fontSize="11px"
            colorScheme={flow.colorScheme}
          >
            <Box as={flow.icon} boxSize="12px" />
            {flow.label}
          </Badge>
        );
      },
    },
    {
      header: "Account Name",
      maxWidth: "180px",
      key: "AccountName",
      render: (value) => (
        <VStack align="start" spacing={0}>
          <Text noOfLines={2} maxWidth="250px" fontWeight="medium">
            {value}
          </Text>
        </VStack>
      ),
    },
    {
      header: "Payment Date",
      key: "recordedDate",
      type: "date",
      render: (value) => <Text size="sm">{formatDate(value)}</Text>,
    },
    {
      header: "Amount",
      key: "amount",
      type: "currency",
      isNumeric: true,
      render: (_, row) => `$ ${parseFloat(row.amount || 0).toFixed(4)}`,
    },
    {
      header: "Method",
      key: "paymentMethod",
      render: (value) => (
        <Text
          borderRadius="full"
          display="inline-flex"
          alignItems="center"
          gap={1}
          fontWeight="500"
          fontSize="13px"
          textTransform="capitalize"
        >
          {value?.replace("_", " ")}
        </Text>
      ),
    },
  ];

  const handleViewDetails = (payment) => {
    setSelectedPayment(payment);
    setIsViewModalOpen(true);
  };

  const handleOpenPaymentModal = () => {
    setSelectedAccountForPayment(null);
    setIsPaymentModalOpen(true);
  };

  const deleteDirection = String(
    paymentToDelete?.paymentDirection || "inbound",
  ).toLowerCase();

  return (
    <Box>
      <VStack spacing={4} align="stretch">
        <PageToolbar
          right={
            <>
              <ActionButton
                color="purple"
                leftIcon={<FiPrinter />}
                onClick={handleExport}
                disabled={payments.length === 0}
              >
                Download Sheet
              </ActionButton>
              <ActionButton
                color="blue"
                leftIcon={<FiDollarSign />}
                onClick={handleOpenPaymentModal}
              >
                Record Payment
              </ActionButton>
            </>
          }
        />

        {/* Filter Section */}
        <Flex
          gap={3}
          align={{ base: "stretch", md: "center" }}
          direction={{ base: "column", md: "row" }}
        >
          <InputGroup size="sm" w={{ base: "100%", md: "300px" }}>
            <InputLeftElement pointerEvents="none">
              <FiSearch color="gray.400" />
            </InputLeftElement>
            <Input
              pl={8}
              placeholder="Search by payment, account..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </InputGroup>

          <Flex gap={3} align="center" flexWrap="wrap" flex={1}>
            <Select
              size="sm"
              flex={{ base: 1, md: "none" }}
              w={{ base: "auto", md: "250px" }}
              placeholder="Both Direction"
              value={paymentDirectionFilter}
              onChange={(e) => {
                setPaymentDirectionFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="inbound">Inbound</option>
              <option value="outbound">Outbound</option>
            </Select>

            <Select
              size="sm"
              flex={{ base: 1, md: "none" }}
              w={{ base: "auto", md: "300px" }}
              placeholder="All Payment Method"
              value={paymentMethodFilter}
              onChange={(e) => {
                setPaymentMethodFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="bank_transfer">Bank Transfer</option>
              <option value="usdt">USDT</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="credit_card">Credit Card</option>
              <option value="other">Other</option>
            </Select>

            <Button
              color="red.600"
              fontWeight={600}
              border="1px solid"
              borderColor="red.600"
              size="sm"
              bg="red.50"
              _hover={{ bg: "red.100" }}
              borderRadius="8px"
              onClick={handleClearFilters}
              isDisabled={
                !searchTerm && !paymentDirectionFilter && !paymentMethodFilter
              }
            >
              Clear Filters
            </Button>
          </Flex>
        </Flex>

        {/* Data Table */}
        <DataTable
          isLoading={isLoading}
          emptyMessage={isLoading ? "Loading payments..." : "No payments found."}
          columns={columns}
          data={payments}
          onView={handleViewDetails}
          onDelete={isAdmin ? setPaymentToDelete : undefined}
          height={{ base: "calc(100vh - 360px)", md: "calc(100vh - 250px)" }}
          serverPagination
          page={pagination.page || page}
          pageSize={pagination.limit || pageSize}
          total={pagination.total || 0}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          isPaginationDisabled={isLoading}
        />

        <TopupModal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          account={selectedAccountForPayment}
          customers={customers}
          onTopupSuccess={handlePaymentSuccess}
        />

        <ViewPaymentModal
          isOpen={isViewModalOpen}
          onClose={() => setIsViewModalOpen(false)}
          payment={selectedPayment}
          recordedByUsers={accountOwners}
        />

        {/* Delete confirmation */}
        <ConfirmDialog
          isOpen={!!paymentToDelete}
          onClose={handleCloseDelete}
          onConfirm={handleConfirmDelete}
          isLoading={isDeleting}
          type="danger"
          title={`Delete payment ${paymentToDelete?.paymentNumber || ""}?`}
          message={
            paymentToDelete
              ? `${paymentToDelete.AccountName} · $${parseFloat(paymentToDelete.amount || 0).toFixed(4)} · ${
                  deleteDirection === "outbound" ? "Outbound" : "Inbound"
                }. ${
                  deleteDirection === "inbound"
                    ? "Account balance will be reduced by this amount and receivable exposure will be restored."
                    : "Payable exposure will be restored. Account balance is not affected for outbound payments."
                }`
              : ""
          }
          confirmText="Delete"
          warningNote="This cannot be undone."
        />
      </VStack>
    </Box>
  );
};

export default Payments;