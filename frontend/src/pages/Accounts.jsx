import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Box,
  Heading,
  VStack,
  Text,
  Button,
  HStack,
  Badge,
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
import LineTabs from "../components/LineTabs";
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
  FiUsers,
} from "react-icons/fi";
import DataTable from "../components/DataTable";
import useNotify from "../utils/notify";
import ConfirmDialog from "../components/modals/ConfirmDialog";
import AccountFormPanel from "../components/modals/Accounts/AccountFormPanel";
import BulkAccountUploadModal from "../components/modals/Accounts/BulkAccountUploadModal";
import {
  fetchCustomers,
  deleteCustomer,
  fetchUsers,
} from "../utils/api";
import { useAuth } from "../context/AuthContext";
import ActionButton from "../components/Button";
import PageToolbar from "../components/ui/PageToolbar";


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

// Tab ids: 0 = Accounts list, 1 = Add/Edit/View Account (inline panel)
const LIST_TAB = 0;
const FORM_TAB = 1;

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

  // ── tabs / selection ──────────────────────────────────────────────────────
  // Replaces the old isModalOpen + CreateAccountModal combo: tab 0 is the list,
  // tab 1 renders AccountFormPanel inline in create/edit/view mode.
  const [activeTab,             setActiveTab]             = useState(LIST_TAB);
  const [isDeleteOpen,          setIsDeleteOpen]          = useState(false);
  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);
  const [selectedCustomer,      setSelectedCustomer]      = useState(null);
  const [accountFormMode,       setAccountFormMode]       = useState("create");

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

  const formTabLabel = useMemo(() => {
    if (accountFormMode === "edit") return "Edit Account";
    if (accountFormMode === "view") return "View Account";
    return "Add Account";
  }, [accountFormMode]);

  const tabs = useMemo(
    () => [
      { id: LIST_TAB, label: "Accounts", icon: FiUsers },
      { id: FORM_TAB, label: formTabLabel, icon: FiPlus },
    ],
    [formTabLabel]
  );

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

  // Opens the inline form tab in the given mode. Passing customer = null means
  // "create"; AccountFormPanel generates its own account/customer/vendor codes
  // for a brand-new account the same way it always did inside the modal.
  const openAccountForm = useCallback((mode, customer = null) => {
    setAccountFormMode(mode);
    setSelectedCustomer(customer);
    setActiveTab(FORM_TAB);
  }, []);

  const handleAddNew = useCallback(() => openAccountForm("create"), [openAccountForm]);
  const handleEdit   = useCallback((row) => openAccountForm("edit", row), [openAccountForm]);
  const handleView   = useCallback((row) => openAccountForm("view", row), [openAccountForm]);
  const handleDelete = useCallback((row) => { setSelectedCustomer(row); setIsDeleteOpen(true); }, []);

  // Tab switching: clicking back to "Accounts" abandons any in-progress
  // create/edit and clears the selection, same as closing the old modal did.
  const handleTabChange = useCallback((id) => {
    setActiveTab(id);
    if (id === LIST_TAB) {
      setSelectedCustomer(null);
      setAccountFormMode("create");
    }
  }, []);

  const handleFormCancel = useCallback(() => {
    setActiveTab(LIST_TAB);
    setSelectedCustomer(null);
    setAccountFormMode("create");
  }, []);

  const handleFormSuccess = useCallback(async () => {
    await loadCustomers();
    setActiveTab(LIST_TAB);
    setSelectedCustomer(null);
    setAccountFormMode("create");
  }, [loadCustomers]);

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
      sortable: true,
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
      sortable: true,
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
      {/* Header */}
      {/* <PageNavBar
        title="Accounts Management"
        description="Manage customers, vendors, resellers and agents"
        rightContent={
         
        }
      /> */}
      <PageToolbar
      left={<></>}
      right={activeTab === LIST_TAB && (
            <Flex align={{ base: "start", md: "center" }} direction="row" gap={2} w={{ base: "auto", md: "auto" }}>
              {isAdmin && (
                <ActionButton leftIcon={<FiCloud/>}
                  onClick={() => setIsBulkUploadModalOpen(true)} disabled>
                  Bulk Upload
                </ActionButton>
              )}
              <ActionButton color={"blue"} leftIcon={<Icon as={FiPlus}  />}
                onClick={handleAddNew} size="sm">
                Add Account
              </ActionButton>
            </Flex>
          )}
      />

      <LineTabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />

      {activeTab === LIST_TAB && (
        <VStack spacing={4} align="stretch">
            {/* Stats */}
            {/* <Grid templateColumns={{ base: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" }} gap={2}>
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
            </Grid> */}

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
                  {/* <IconButton size="sm" colorScheme="blue" variant="ghost" icon={<FiEye />} onClick={() => handleView(row)} /> */}
                  {/* <IconButton size="sm" colorScheme="blue" variant="ghost" icon={<FiEdit2 />} onClick={() => handleEdit(row)} /> */}
                </HStack>
              )}
              striped
              height="calc(100vh - 335px)"
              isLoading={loading}
              emptyMessage="No accounts found."
            />
        </VStack>
      )}

      {activeTab === FORM_TAB && (
        <AccountFormPanel
          // Remounts fresh whenever the mode or the selected account changes,
          // so the panel's internal reset-on-mount effect always runs with
          // the right starting data (same behavior the modal had via isOpen).
          key={`${accountFormMode}-${selectedCustomer?.id ?? "new"}`}
          mode={accountFormMode}
          selectedCustomer={selectedCustomer}
          onSuccess={handleFormSuccess}
          onCancel={handleFormCancel}
          users={accountOwners}
          currentUser={user}
        />
      )}

      {/* Modals */}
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
    </Box>
  );
};

export default Accounts;
