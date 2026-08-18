import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Box,
  Container,
  Heading,
  VStack,
  Text,
  Button,
  HStack,
  Badge,
  useColorModeValue,
  Icon,
  IconButton,
  Spacer,
  Grid,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Stack,
  Spinner,
  Tooltip,
  Flex,
  Avatar,
} from "@chakra-ui/react";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../components/memoizedinput/memoizedinput";
import PageNavBar from "../components/PageNavBar";
import { formatDate } from "../utils/formatDate";
import {
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiSearch,
  FiX,
  FiBriefcase,
  FiGlobe,
  FiClock,
  FiTrendingUp,
  FiArrowUp,
  FiUpload,
  FiEye,
  FiCloud,
} from "react-icons/fi";
import DataTable from "../components/DataTable";
import useNotify from "../utils/notify";
import ConfirmDialog from "../components/modals/ConfirmDialog";
import CreateAccountModal from "../components/modals/Accounts/CreateAccountModal";
import BulkAccountUploadModal from "../components/modals/Accounts/BulkAccountUploadModal";
import {
  fetchCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  fetchUsers,
} from "../utils/api";
import { useAuth } from "../context/AuthContext";

// ─── constants ───

const DEFAULT_CDR_STATS = {
  totalCalls: 0,
  totalDuration: 0,
  totalRevenue: 0,
  totalTax: 0,
  answeredCalls: 0,
};

const BLANK_FORM = {
  accountRole: "customer",
  accountType: "prepaid",
  accountStatus: "active",
  accountId: "",
  customerauthenticationType: "ip",
  customerauthenticationValue: "",
  vendorauthenticationType: "ip",
  vendorauthenticationValue: "",
  customerCode: "",
  vendorCode: "",
  gatewayId: "",
  productId: "",
  accountName: "",
  accountOwner: "",
  ownership: "None",
  phone: "",
  vendorFax: "",
  email: "",
  billingEmail: "",
  active: true,
  vatNumber: "",
  verificationStatus: "pending",
  resellerAccount: false,
  reseller: "",
  currency: "USD",
  nominalCode: "",
  balance: 0.0,
  outstandingAmount: 0.0,
  timezone: "UTC",
  languages: "en",
  addressLine1: "",
  addressLine2: "",
  addressLine3: "",
  city: "",
  state: "",
  postalCode: "",
  country: "US",
  countryCode: "US",
  billingClass: "",
  billingType: "prepaid",
  billingTimezone: "UTC",
  billingStartDate: new Date().toISOString().split("T")[0],
  billingCycle: "monthly",
  lastbillingdate: null,
  nextbillingdate: null,
  sendInvoiceEmail: true,
  lateFeeEnabled: true,
};

const accountRoleOptions = [
  { value: "customer", label: "Customer" },
  { value: "vendor",   label: "Vendor"   },
  { value: "both",     label: "Bilateral" },
];

const statusOptions = [
  { value: "active",   label: "Active"   },
  { value: "inactive", label: "Inactive" },
];

const billingTypeOptions = [
  { value: "prepaid",  label: "Prepaid",  color: "green"  },
  { value: "postpaid", label: "Postpaid", color: "orange" },
];

const roleColorScheme = {
  customer: "green",
  vendor:   "blue",
  both:     "purple",
};

// ─── helpers ──────────────────────────────────────────────────────────────────

const genCustomerCode = () => `C_${Math.floor(10000 + Math.random() * 90000)}`;
const genVendorCode   = () => `P_${Math.floor(10000 + Math.random() * 90000)}`;

function validateForm(formData) {
  const errors = [];
  if (!formData.accountName?.trim()) errors.push("Account name is required");
  if (!formData.email?.trim())       errors.push("Email is required");
  if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email))
    errors.push("Invalid email format");
  if ((formData.accountRole === "customer" || formData.accountRole === "both") && !formData.customerCode)
    errors.push("Customer code is required for customer accounts");
  if ((formData.accountRole === "vendor" || formData.accountRole === "both") && !formData.vendorCode)
    errors.push("Vendor code is required for vendor accounts");
  return errors;
}

// ─── component ────────────────────────────────────────────────────────────────

const Accounts = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const selfOwnerValue = String(user?.id ?? "");
  const initialOwnerFilter = isAdmin ? "all" : selfOwnerValue;

  // ── data ──────────────────────────────────────────────────────────────────
  const [customers,     setCustomers]     = useState([]);
  const [accountOwners, setAccountOwners] = useState([]);
  const [pagination,    setPagination]    = useState({ total: 0, page: 1, limit: 25, totalPages: 1 });

  // ── search ────────────────────────────────────────────────────────────────
  const [searchTerm,      setSearchTerm]      = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // ── pagination ────────────────────────────────────────────────────────────
  const [page,     setPage]     = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // ── filters ───────────────────────────────────────────────────────────────
  const [roleFilter,        setRoleFilter]        = useState("all");
  const [statusFilter,      setStatusFilter]      = useState("all");
  const [billingTypeFilter, setBillingTypeFilter] = useState("all");
  const [ownerFilter,       setOwnerFilter]       = useState(initialOwnerFilter);

  // ── modals / selection ────────────────────────────────────────────────────
  const [isModalOpen,           setIsModalOpen]           = useState(false);
  const [isDeleteOpen,          setIsDeleteOpen]          = useState(false);
  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);
  const [selectedCustomer,      setSelectedCustomer]      = useState(null);
  const [accountModalMode,      setAccountModalMode]      = useState("create");
  const [formData,              setFormData]              = useState(BLANK_FORM);
  const [cdrStats,              setCdrStats]              = useState(DEFAULT_CDR_STATS);

  // ── loading flags ─────────────────────────────────────────────────────────
  const [loading,       setLoading]       = useState(false);
  const [ownersLoading, setOwnersLoading] = useState(false);

  const toast = useNotify();

  // ── derived ───────────────────────────────────────────────────────────────
  const userMap = useMemo(
    () =>
      accountOwners.reduce((map, u) => {
        if (u?.id != null) map[u.id] = u;
        return map;
      }, {}),
    [accountOwners]
  );

  const ownerOptions = useMemo(() => {
    const options = accountOwners.map((u) => ({
      value: String(u.id),
      label: `${String(u.first_name ?? "").trim()} ${String(u.last_name ?? "").trim()}`,
    }));
    return isAdmin ? [{ value: "all", label: "All Owners" }, ...options] : options;
  }, [accountOwners, isAdmin]);

  // ── debounced search ──────────────────────────────────────────────────────
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 800);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // ── load account owners ───────────────────────────────────────────────────
  const loadAccountOwners = useCallback(async () => {
    if (!user) return;

    if (!isAdmin) {
      setAccountOwners([{
        id:         user.id,
        first_name: user.firstName ?? user.first_name ?? "",
        last_name:  user.lastName  ?? user.last_name  ?? "",
      }]);
      return;
    }

    setOwnersLoading(true);
    try {
      const data = await fetchUsers();
      if (Array.isArray(data)) setAccountOwners(data);
    } catch (error) {
      toast({ title: "Error loading account owners", description: error.message, status: "error", duration: 2000, isClosable: true });
    } finally {
      setOwnersLoading(false);
    }
  }, [user, isAdmin, toast]);

  useEffect(() => { if (user) loadAccountOwners(); }, [user, loadAccountOwners]);

  // ── load customers ────────────────────────────────────────────────────────
  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCustomers({
        role:        roleFilter,
        status:      statusFilter,
        billingType: billingTypeFilter,
        owner:       isAdmin ? ownerFilter : selfOwnerValue,
        query:       debouncedSearch,
        page,
        limit:       pageSize,
      });
      setCustomers(data.accounts ?? []);
      setPagination({
        total:      Number(data.total      ?? 0),
        page:       Number(data.page       ?? page),
        limit:      Number(data.limit      ?? pageSize),
        totalPages: Number(data.totalPages ?? 1),
      });
    } catch (error) {
      toast({ title: "Error loading accounts", description: error.message, status: "error", duration: 5000, isClosable: true });
      setCustomers([]);
      setPagination({ total: 0, page: 1, limit: pageSize, totalPages: 1 });
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter, billingTypeFilter, ownerFilter, debouncedSearch, page, pageSize, isAdmin, selfOwnerValue, toast]);

  useEffect(() => { loadCustomers(); }, [loadCustomers]);

 

  // ── handlers ──────────────────────────────────────────────────────────────
  const handleClearFilters = useCallback(() => {
    setSearchTerm("");
    setDebouncedSearch("");
    setRoleFilter("all");
    setStatusFilter("all");
    setBillingTypeFilter("all");
    setOwnerFilter(initialOwnerFilter);
    setPage(1);
  }, [initialOwnerFilter]);

  const isFiltersActive = useMemo(
    () =>
      !!searchTerm ||
      roleFilter        !== "all" ||
      statusFilter      !== "all" ||
      billingTypeFilter !== "all" ||
      (isAdmin && ownerFilter !== "all"),
    [searchTerm, roleFilter, statusFilter, billingTypeFilter, isAdmin, ownerFilter]
  );

  const openModal = useCallback((mode, customer = null) => {
    setAccountModalMode(mode);
    setSelectedCustomer(customer);
    setFormData(
      customer
        ? customer
        : { ...BLANK_FORM, customerCode: genCustomerCode(), billingStartDate: new Date().toISOString().split("T")[0] }
    );
    setIsModalOpen(true);
  }, []);

  const handleAddNew = useCallback(() => openModal("create"), [openModal]);
  const handleEdit   = useCallback((row) => openModal("edit", row), [openModal]);
  const handleView   = useCallback((row) => openModal("view", row), [openModal]);
  const handleDelete = useCallback((row) => { setSelectedCustomer(row); setIsDeleteOpen(true); }, []);

  const handleAccountRoleChange = useCallback((role) => {
    setFormData((prev) => ({
      ...prev,
      accountRole:  role,
      customerCode:
        (role === "customer" || role === "both") && !prev.customerCode
          ? genCustomerCode()
          : role === "vendor" ? "" : prev.customerCode,
      vendorCode:
        (role === "vendor" || role === "both") && !prev.vendorCode
          ? genVendorCode()
          : role === "customer" ? "" : prev.vendorCode,
    }));
  }, []);

  const handleSave = useCallback(async () => {
    const errors = validateForm(formData);
    if (errors.length) {
      toast({ title: "Validation Error", description: errors.join(", "), status: "error", duration: 5000, isClosable: true });
      return;
    }
    setLoading(true);
    try {
      if (selectedCustomer) {
        await updateCustomer(selectedCustomer.id, formData);
      } else {
        await createCustomer(formData);
      }
      await loadCustomers();
      setIsModalOpen(false);
      setSelectedCustomer(null);
      toast({
        title:       selectedCustomer ? "Account updated" : "Account created",
        description: `Account ${formData.accountName} has been ${selectedCustomer ? "updated" : "created"} successfully`,
        status:      "success",
        duration:    3000,
        isClosable:  true,
      });
    } catch (error) {
      toast({ title: "Error saving account", description: error.message, status: "error", duration: 5000, isClosable: true });
    } finally {
      setLoading(false);
    }
  }, [formData, selectedCustomer, loadCustomers, toast]);

  const confirmDelete = useCallback(async () => {
    setLoading(true);
    try {
      await deleteCustomer(selectedCustomer.id);
      await loadCustomers();
      setIsDeleteOpen(false);
      setSelectedCustomer(null);
      toast({ title: "Account deleted", description: `Account ${selectedCustomer.accountName} has been deleted`, status: "success", duration: 3000, isClosable: true });
    } catch (error) {
      toast({ title: "Error deleting account", description: error.message, status: "error", duration: 5000, isClosable: true });
    } finally {
      setLoading(false);
    }
  }, [selectedCustomer, loadCustomers, toast]);

  // ── row helpers ───────────────────────────────────────────────────────────
  const getRowBg = useCallback((row) => {
    if (!row) return "transparent";
    const balance = parseFloat(row.balance ?? 0);
    const limit   = parseFloat(row.originalCreditLimit ?? 0);
    return limit > 0 && balance <= -limit ? "red.50" : "transparent";
  }, []);

  // ── columns ───────────────────────────────────────────────────────────────
  const columns = useMemo(() => [
    {
      key: "accountOwner",
      header: "Account Owner",
      minWidth: "120px",
      render: (value, row) => {
         const owner = row.owner ?? userMap[value];
        if (!owner) return value ?? "—";
         const fullName = `${owner.first_name ?? ""} ${owner.last_name ?? ""}`.trim();
        return (
         <HStack spacing={2}>
           <Text fontSize="sm">{fullName || "—"}</Text>
         </HStack>
       );
      },
    },
    {
      key: "accountRole",
      header: "Account Type",
      minWidth: "100px",
      render: (value) => {
        const label = accountRoleOptions.find((r) => r.value === value)?.label ?? value ?? "-";
        return (
          <Badge borderRadius="full" px="8px" py="2px" fontWeight="600" fontSize="11px" colorScheme={roleColorScheme[value] ?? "gray"}>
   {label}
</Badge>
        );
      },
    },
    {
      key: "accountName",
      header: "Account Name",
      maxWidth: "200px",
      render: (value, row) => (
          <Text fontWeight="medium" fontSize="sm" noOfLines={2}>{value}</Text>
        ),
    },
    {
      key: "billingType",
      header: "Billing",
      minWidth: "80px",
      render: (value) => {
        const opt = billingTypeOptions.find((b) => b.value === value);
        return (
          <Badge borderRadius="full" px="8px" py="2px" fontWeight="600" fontSize="11px"
            colorScheme={opt?.color ?? "gray"}  variant="subtle">
             {opt?.label ?? "-"}
          </Badge>
        );
      },
    },
    {
      key: "balance",
      header: "Balance",
      minWidth: "110px",
      isNumeric: true,
      render: (value) => (
        <Text fontWeight="medium" color={parseFloat(value) < 0 ? "red.600" : "green.600"}>
          ${parseFloat(value ?? 0).toFixed(4)}
        </Text>
      ),
    },
    {
      key: "lastbillingdate",
      header: "Last Billing",
      maxWidth: "100px",
      render: (value, row) => {
        const cust = row.customerLastBillingDate ?? row.lastbillingdate ?? "-";
        return <Text fontSize="sm">{formatDate(cust)}</Text>;
      },
    },
    {
      key: "nextbillingdate",
      header: "Next Billing",
      maxWidth: "100px",
      render: (value, row) => {
        const cust = row.customerNextBillingDate ?? row.nextbillingdate ?? "-";
        return <Text fontSize="sm">{formatDate(cust)}</Text>;
      },
    },
  ], [userMap]);

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <Box>
      <VStack spacing={4} align="stretch">
        {/* Header */}
        <PageNavBar
          title="Accounts Management"
          description="Manage customers, vendors, resellers and agents"
          rightContent={
            <Flex align={{ base: "start", md: "center" }} direction="row" gap={2} w={{ base: "auto", md: "auto" }}>
              {isAdmin && (
                <Button minW={"100px"} size="sm" border="1px solid" borderColor="blue.500" bg="blue.100"
                      _hover={{ bg: "blue.200" }} borderRadius="8px" color="blue.700" fontWeight={600} leftIcon={<FiCloud/>}
                  onClick={() => setIsBulkUploadModalOpen(true)} isDisabled>
                  Bulk Upload
                </Button>
              )}
              <Button minW={"100px"} size="sm" border="1px solid" borderColor="blue.500" bg="blue.100"
                      _hover={{ bg: "blue.200" }} borderRadius="8px" color="blue.700" fontWeight={600}
                      leftIcon={<Icon as={FiPlus} color="blue.500" />}
                onClick={handleAddNew} size="sm">
                Add Account
              </Button>
            </Flex>
          }
        />

        {/* Stats */}
        <Grid templateColumns={{ base: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" }} gap={2}>
          {[
            { label: "Active", value: customers.filter((c) => c.active === true).length },
            { label: "Customers",       value: customers.filter((c) => c.accountRole === "customer").length },
            { label: "Vendors",         value: customers.filter((c) => c.accountRole === "vendor").length },
            { label: "Bilateral",       value: customers.filter((c) => c.accountRole === "both").length },
          ].map(({ label, value }) => (
            <Box key={label} p={3} px={5} bg="gray.50" borderRadius="lg" border="1px solid" borderColor="gray.200" shadow="sm">
              <HStack justify="space-between" align="center">
              <Text fontSize="xs" fontWeight="500" color="gray.600" letterSpacing="wider" textTransform="uppercase" mb={1}>{label}</Text>
                <Text fontSize="2xl" fontWeight="500" color="gray.700" lineHeight="1">{value}</Text>
              </HStack>
            </Box>
          ))}
        </Grid>

        {/* Filters */}
        <Flex
          align={{ base: "stretch", md: "center" }}
          direction="row"
          gap={2}
          w="full"
          wrap="wrap"
        >
          <Select size="sm" w={{ base: "calc(50% - 4px)", md: "170px" }} value={roleFilter}
            onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}>
            <option value="all">All Account Type</option>
            {accountRoleOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>

          <Select size="sm" w={{ base: "calc(50% - 4px)", md: "150px" }} value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="all">All Status</option>
            {statusOptions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>

          <Select size="sm" w={{ base: "calc(50% - 4px)", md: "170px" }} value={billingTypeFilter}
            onChange={(e) => { setBillingTypeFilter(e.target.value); setPage(1); }}>
            <option value="all">All Billing Types</option>
            {billingTypeOptions.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </Select>

          <Select size="sm" w={{ base: "calc(50% - 4px)", md: "190px" }} value={ownerFilter}
            onChange={(e) => { setOwnerFilter(e.target.value); setPage(1); }}
            isDisabled={!isAdmin || ownersLoading}>
            {ownerOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>

          <InputGroup size="sm" flex={1} minW={{ base: "200px", md: "250px" }} maxW={{ base: "100%", md: "250px" }}>
            <InputLeftElement pointerEvents="none"><Icon as={FiSearch} color="blue.500" /></InputLeftElement>
            <Input w="100%" placeholder="Search by account name..." value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              border="none" pl={8} pr={searchTerm ? 10 : 4}
              _placeholder={{ color: "gray.600", fontSize: "sm" }}
              _focus={{ outline: "none", boxShadow: "none" }} />
            {searchTerm && (
              <InputRightElement>
                <IconButton aria-label="Clear search" icon={<FiX />} size="xs" variant="ghost"
                  color="gray.500" _hover={{ color: "red.500", bg: "red.50" }}
                  onClick={() => setSearchTerm("")} />
              </InputRightElement>
            )}
          </InputGroup>

          <Button color={"red.600"} fontWeight={600} border={"1px solid"} borderColor={"red.600"} size="sm" bg={"red.50"} _hover={{bg: "red.100"}} borderRadius={"8px"}
            onClick={handleClearFilters} isDisabled={!isFiltersActive}>
            Clear Filters
          </Button>
        </Flex>

        {/* Table */}
        <DataTable
          columns={columns}
          data={customers}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onView={handleView}
          getRowBg={getRowBg}
          serverPagination
          page={pagination.page || page}
          pageSize={pagination.limit || pageSize}
          total={pagination.total || 0}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          isPaginationDisabled={loading}
          rowActions={(row) => (
            <HStack spacing={2}>
              <IconButton size="sm" colorScheme="blue" variant="ghost" icon={<FiEye />} onClick={() => handleView(row)} />
              <IconButton size="sm" colorScheme="blue" variant="ghost" icon={<FiEdit2 />} onClick={() => handleEdit(row)} />
            </HStack>
          )}
          striped
          height="calc(100vh - 300px)"
          isLoading={loading}
          emptyMessage="No accounts found."
        />

        {/* Modals */}
        <CreateAccountModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setSelectedCustomer(null); setAccountModalMode("create"); setCdrStats(DEFAULT_CDR_STATS); }}
          onSuccess={loadCustomers}
          selectedCustomer={selectedCustomer}
          mode={accountModalMode}
          users={accountOwners}
          currentUser={user}
        />
        <BulkAccountUploadModal
          isOpen={isBulkUploadModalOpen}
          onClose={() => setIsBulkUploadModalOpen(false)}
          onUploaded={loadCustomers}
        />
        <ConfirmDialog
          isOpen={isDeleteOpen}
          onClose={() => setIsDeleteOpen(false)}
          onConfirm={confirmDelete}
          title="Delete Account"
          message={`Are you sure you want to delete account ${selectedCustomer?.accountName}? This will also remove all associated CDRs and invoices.`}
          confirmText="Delete Account"
          type="danger"
          isLoading={loading}
        />
      </VStack>
    </Box>
  );
};

export default Accounts;
