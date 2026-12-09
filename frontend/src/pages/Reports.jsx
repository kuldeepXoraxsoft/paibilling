'use strict';

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Box, Button, Badge, Flex, FormControl, FormLabel, Grid, HStack, Icon,
  InputGroup, InputLeftElement, InputRightElement, Menu, MenuButton, MenuList, MenuItem,
  Text, VStack,
} from "@chakra-ui/react";
import { MemoizedInput as Input, MemoizedSelect as Select } from "../components/memoizedinput/memoizedinput";
import { FaFileCsv, FaFileExcel } from "react-icons/fa";
// import PageNavBar from "../components/PageNavBar";
import DataTable from "../components/DataTable";
import { ChevronDownIcon, SearchIcon } from "@chakra-ui/icons";
import { FiCalendar, FiClock, FiPrinter, FiSliders } from "react-icons/fi";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import {
  fetchUsers,
  exportReport,
  fetchReportAccounts,
  generateReport,
} from "../utils/api";
import MissingGateways from "./Reports/missinggateways";
import useNotify from "../utils/notify";
import { useAuth } from "../context/AuthContext";
import { formatDate } from "../utils/formatDate";

import { T } from "./Reports/options/theme";
import {
  REPORT_TYPES, REPORT_TITLES, REPORT_TYPE_MAP, DEFAULT_TRUNK_OPTIONS,
  HOUR_OPTIONS, pad2, normalizeTrunkList, getTrunkLabel,
} from "./Reports/options/constants";
import {
  formatCurrency, formatNumber, formatPercentage,
  formatDateAsYmd, getMinimumStartDate, utcSelectionToBackendPayload,
} from "./Reports/options/formatters";
import { useCountrySearch } from "./Reports/options/hooks";
import {
  buildHourlyColumns, buildMarginColumns, buildNegativeMarginColumns,
  buildCustomerVendorColumns, buildCustomerOnlyColumns, buildVendorOnlyColumns,
} from "./Reports/options/columns";
import DatePickerInput from "./Reports/options/DatePickerInput";
import ReportControls from "./Reports/options/ReportControls";
import { DashboardMetrics, ReportSummaryCards } from "./Reports/options/SummaryCards";
import { FiBarChart2, FiTrendingUp, FiTrendingDown, FiGrid, FiList } from "react-icons/fi";
import { CheckCircleIcon, CloseIcon, InfoIcon, StarIcon, WarningIcon } from "@chakra-ui/icons";
import PageToolbar from "../components/ui/PageToolbar";

const formatMinutes = (value) =>
  Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── Main component ───────────────────────────────────────────────────────────

const Reports = () => {

  // ── State ──────────────────────────────────────────────────────────────────
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [dateRange, setDateRange] = useState({
    startDate:   new Date(),
    endDate:     new Date(),
    startHour:   0,
    startMinute: 0,
    endHour:     23,
    endMinute:   59,
  });
  const [activeTab,             setActiveTab]             = useState(0);
  const [selectedAccount,       setSelectedAccount]       = useState("all");
  const [DestinationBreakdown,  setDestinationBreakdown]  = useState(false);
  const [accounts,              setAccounts]              = useState({ customers: [], vendors: [] });
  const [accountOwners,         setAccountOwners]         = useState([]);
  const [ownersLoading,         setOwnersLoading]         = useState(false);
  const [accountsLoading,       setAccountsLoading]       = useState(false);
  const [isVendorReport,        setIsVendorReport]        = useState(false);
  const [getDailyReport,        setGetDailyReport]        = useState(false);
  const [reportData,            setReportData]            = useState([]);
  const [reportSummary,         setReportSummary]         = useState({});
  const [loading,               setLoading]               = useState(false);
  const [exporting,             setExporting]             = useState(false);
  const [marginThreshold,       setMarginThreshold]       = useState(0);
  const [searchTerm,            setSearchTerm]            = useState("");
  const [sortConfig,            setSortConfig]            = useState({ key: null, direction: "asc" });
  const [page,                  setPage]                  = useState(1);
  const [rowsPerPage,           setRowsPerPage]           = useState(50);
  const [selectedTrunk,         setSelectedTrunk]         = useState("all");
  const [selectedOwner,         setSelectedOwner]         = useState("all");
  const [selectedCountry,       setSelectedCountry]       = useState("all");
  const [countrySearchTerm,     setCountrySearchTerm]     = useState("");
  const [selectedCountryLabel,  setSelectedCountryLabel]  = useState("");
  const { options: countryOptions, loading: countryLoading } = useCountrySearch(countrySearchTerm);
  const [missingGatewayTrigger, setMissingGatewayTrigger] = useState(0);
  const [missingGatewayRows,    setMissingGatewayRows]    = useState([]);

  const toast = useNotify();
  const filteredDataRef = useRef([]);

  const hasActiveFilters =
    searchTerm !== "" ||
    selectedAccount !== "all" ||
    (isAdmin ? selectedOwner !== "all" : false) ||
    selectedCountry !== "all" ||
    selectedTrunk !== "all" ||
    isVendorReport ||
    getDailyReport ||
    DestinationBreakdown ||
    marginThreshold !== 0 ||
    sortConfig.key !== null;

  const handleClearFilters = useCallback(() => {
    setSearchTerm("");
    setSelectedAccount("all");
    setDestinationBreakdown(false);
    if (user?.role === "admin") setSelectedOwner("all");
    setSelectedCountry("all");
    setCountrySearchTerm("");
    setSelectedCountryLabel("");
    setSelectedTrunk("all");
    setIsVendorReport(false);
    setGetDailyReport(false);
    setMarginThreshold(0);
    setSortConfig({ key: null, direction: "asc" });
    setPage(1);
  }, [user]);

  // ── Effects ────────────────────────────────────────────────────────────────

  useEffect(() => { loadAccounts();       }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (user) loadAccountOwners(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [searchTerm, sortConfig, reportData]);

  // ── Data loaders ───────────────────────────────────────────────────────────

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const data = await fetchReportAccounts();
      if (data.success) setAccounts(data);
    } catch (error) {
      toast({ title: "Error loading accounts", description: error.message, status: "error", duration: 2000, isClosable: true });
    } finally {
      setAccountsLoading(false);
    }
  }, [toast]);

  const loadAccountOwners = useCallback(async () => {
    if (!user) return;

    if (user.role !== "admin") {
      setAccountOwners([{ id: user.id, first_name: user.firstName, last_name: user.lastName }]);
      setSelectedOwner(String(user.id));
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
  }, [toast, user]);

  // ── Date / time handlers ───────────────────────────────────────────────────

  const handleStartDateChange = useCallback((date) => {
    if (!date) return;
    const minStartDate = getMinimumStartDate(dateRange.endDate);
    if (date < minStartDate) {
      toast({ title: "Invalid start date", description: "Start date cannot be more than 2 months before end date", status: "warning", duration: 2000, isClosable: true });
      setDateRange((prev) => ({ ...prev, startDate: minStartDate }));
      return;
    }
    setDateRange((prev) => ({ ...prev, startDate: date }));
  }, [dateRange.endDate, toast]);

  const handleEndDateChange = useCallback((date) => {
    if (!date) return;
    const minStartDate = getMinimumStartDate(date);
    setDateRange((prev) => ({
      ...prev,
      endDate:   date,
      startDate: prev.startDate < minStartDate ? minStartDate : prev.startDate,
    }));
  }, []);

  const setStartHour = useCallback((hour) => {
    setDateRange((prev) => ({ ...prev, startHour: hour, endHour: Math.max(hour, prev.endHour) }));
  }, []);

  const setEndHour = useCallback((hour) => {
    setDateRange((prev) => ({ ...prev, endHour: hour, startHour: Math.min(hour, prev.startHour) }));
  }, []);

  const setStartMinute = useCallback((minute) => setDateRange((prev) => ({ ...prev, startMinute: minute })), []);
  const setEndMinute   = useCallback((minute) => setDateRange((prev) => ({ ...prev, endMinute: minute })), []);

  const handleTabChange = useCallback((index) => {
    setActiveTab(index);
    setReportData([]);
    setReportSummary({});
    setSearchTerm("");
    setSortConfig({ key: null, direction: "asc" });
    setSelectedAccount("all");
    setSelectedTrunk("all");
    if (user?.role === "admin") setSelectedOwner("all");
    setGetDailyReport(false);
    setDestinationBreakdown(false);
    if (index === 4)      setIsVendorReport(false);
    else if (index === 5) setIsVendorReport(true);
    if (index !== 6) {
      setMissingGatewayTrigger(0);
      setMissingGatewayRows([]);
    }
  }, [user]);

  // ── Report generation ──────────────────────────────────────────────────────

  const handleGenerateReport = useCallback(async () => {
    if (!dateRange.startDate || !dateRange.endDate) {
      toast({ title: "Date range required", description: "Please select start and end dates", status: "warning", duration: 2000, isClosable: true });
      return;
    }
    if (dateRange.endDate < dateRange.startDate) {
      toast({ title: "Invalid date range", description: "End date must be after start date", status: "warning", duration: 2000, isClosable: true });
      return;
    }
    if (dateRange.startDate < getMinimumStartDate(dateRange.endDate)) {
      toast({ title: "Invalid date range", description: "Start date cannot be more than 2 months before end date", status: "warning", duration: 2000, isClosable: true });
      return;
    }
    if (dateRange.endHour < dateRange.startHour) {
      toast({ title: "Invalid hour range", description: "End hour must be after or equal to start hour", status: "warning", duration: 2000, isClosable: true });
      return;
    }
    if (activeTab !== 0 && dateRange.endHour === dateRange.startHour && dateRange.endMinute < dateRange.startMinute) {
      toast({ title: "Invalid time range", description: "End time must be after start time", status: "warning", duration: 2000, isClosable: true });
      return;
    }

    const daysDiff = Math.ceil((dateRange.endDate - dateRange.startDate) / (1000 * 60 * 60 * 24));
    if (daysDiff > 62) {
      toast({ title: "Large date range", description: "For better performance, please select a date range under 2 months", status: "warning", duration: 2000, isClosable: true });
    }

    if (activeTab === 6) {
      setMissingGatewayTrigger((prev) => prev + 1);
      return;
    }

    setLoading(true);
    try {
      const accountsList       = isVendorReport ? accounts.vendors : accounts.customers;
      const selectedAccountObj = selectedAccount !== "all"
        ? accountsList.find((acc) => (isVendorReport ? acc.vendorCode : acc.customerCode) === selectedAccount)
        : null;

      const accountOwnerId = selectedAccountObj
        ? String(selectedAccountObj.accountOwner ?? "")
        : selectedOwner !== "all" ? selectedOwner : "";

      const startPayload = utcSelectionToBackendPayload(dateRange.startDate, dateRange.startHour, activeTab === 0 ? 0 : dateRange.startMinute);
      const endPayload   = utcSelectionToBackendPayload(dateRange.endDate, dateRange.endHour, activeTab === 0 ? 59 : dateRange.endMinute);

      const params = {
        startDate:    startPayload.date,
        endDate:      endPayload.date,
        startHour:    startPayload.hour,
        startMinute:  startPayload.minute,
        endHour:      endPayload.hour,
        endMinute:    endPayload.minute,
        accountId:    selectedAccount,
        country:      selectedCountry,
        vendorReport: activeTab === 4 ? false : activeTab === 5 ? true : isVendorReport,
        getDailyReport: activeTab === 0 ? false : getDailyReport,
        trunk:        selectedTrunk,
        accountOwner: accountOwnerId,
        DestinationBreakdown: activeTab !== 1 ? false : DestinationBreakdown,
      };

      const result = await generateReport(REPORT_TYPE_MAP[activeTab], params);

      if (result.success || result.data) {
        let data = result.data ?? [];
        if (activeTab === 5) data = data.map((r) => ({ ...r, costPerMin: r.costPerMin ?? 0 }));

        setReportData(data);

        if (result.summary && !Array.isArray(result.summary)) {
          setReportSummary(result.summary);
        } else {
          const uniqueArr = (arr) => [...new Set(arr)].filter(Boolean);
          setReportSummary({
            totalAttempts:        data.reduce((s, r) => s + (r.attempts      ?? 0), 0),
            totalCompleted:       data.reduce((s, r) => s + (r.completed     ?? 0), 0),
            totalRevenue:         data.reduce((s, r) => s + (r.revenue       ?? 0), 0),
            totalCost:            data.reduce((s, r) => s + (r.cost          ?? 0), 0),
            totalMargin:          data.reduce((s, r) => s + (r.margin        ?? 0), 0),
            totalMinutes:         data.reduce((s, r) => s + (r.rawDuration != null ? Number(r.rawDuration) : Number(r.duration ?? 0) / 60), 0),
            avgASR:               data.length > 0 ? data.reduce((s, r) => s + (r.asr ?? 0), 0) / data.length : 0,
            avgMarginPercent:     data.length > 0 ? data.reduce((s, r) => s + (r.marginPercent ?? 0), 0) / data.length : 0,
            totalCustomers:       uniqueArr(data.map((r) => r.customer ?? r.accountName)).length,
            totalVendors:         uniqueArr(data.map((r) => r.vendor   ?? r.vendAccountCode)).length,
            negativeMarginCalls:  data.filter((r) => (r.margin ?? 0) < 0).length,
            totalLoss:            data.filter((r) => (r.margin ?? 0) < 0).reduce((s, r) => s + r.margin, 0),
            affectedCustomers:    uniqueArr(data.filter((r) => (r.margin ?? 0) < 0).map((r) => r.customer ?? r.accountName ?? r.accountCode)).length,
            affectedDestinations: uniqueArr(data.filter((r) => (r.margin ?? 0) < 0).map((r) => r.destination)).length,
          });
        }

        toast({ title: "Report Generated Successfully", description: `${data.length} records processed`, status: "success", duration: 2000, isClosable: true, position: "bottom-right" });
      } else {
        throw new Error(result.error ?? "Failed to generate report");
      }
    } catch (error) {
      console.error("Report generation error:", error);
      toast({ title: "Error generating report", description: error.message, status: "error", duration: 2000, isClosable: true, position: "bottom-right" });
    } finally {
      setLoading(false);
    }
  }, [activeTab, accounts, dateRange, selectedOwner, getDailyReport, DestinationBreakdown, isVendorReport, selectedAccount, selectedCountry, selectedTrunk, toast]);

  const handleExport = useCallback(async (format) => {
    const data = activeTab === 6 ? missingGatewayRows : filteredDataRef.current;

    if (!data.length) {
      toast({ title: "No data to export", description: "Please generate a report first", status: "warning", duration: 2000, isClosable: true });
      return;
    }
    setExporting(true);
    try {
      const fileName = `report_${Date.now()}_${formatDateAsYmd(dateRange.startDate)}_to_${formatDateAsYmd(dateRange.endDate)}`;

      const accountsList       = isVendorReport ? accounts.vendors : accounts.customers;
      const selectedAccountObj = selectedAccount !== "all"
        ? accountsList.find((acc) => (isVendorReport ? acc.vendorCode : acc.customerCode) === selectedAccount)
        : null;

      const meta = {
        title:        REPORT_TITLES[activeTab] ?? "Report",
        startDate:    formatDateAsYmd(dateRange.startDate),
        endDate:      formatDateAsYmd(dateRange.endDate),
        periodLabel:  `${dateRange.startDate.toLocaleDateString()} - ${dateRange.endDate.toLocaleDateString()}`,
        account:      selectedAccountObj ? selectedAccountObj.accountName : "All Accounts",
        accountCode:  selectedAccountObj ? (isVendorReport ? selectedAccountObj.vendorCode : selectedAccountObj.customerCode) : "all",
        trunk:        selectedTrunk,
        generatedAt:  new Date().toISOString(),
        summary:      reportSummary,
        totalRecords: data.length,
      };

      await exportReport(data, format, fileName, meta);
      toast({ title: "Export Complete", description: `Exported as ${format.toUpperCase()}`, status: "success", duration: 2000, isClosable: true });
    } catch (error) {
      toast({ title: "Export Failed", description: error.message, status: "error", duration: 2000, isClosable: true });
    } finally {
      setExporting(false);
    }
  }, [activeTab, missingGatewayRows, dateRange.endDate, dateRange.startDate, accounts, isVendorReport, selectedAccount, selectedTrunk, reportSummary, toast]);

  // ── Derived data ───────────────────────────────────────────────────────────

  const filteredData = useMemo(() => {
    let data = [...reportData];

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      data = data.filter((row) =>
        Object.values(row).some((v) => v != null && v.toString().toLowerCase().includes(term)),
      );
    }
    if (sortConfig.key) {
      data.sort((a, b) => {
        const av = a[sortConfig.key];
        const bv = b[sortConfig.key];
        const an = parseFloat(av);
        const bn = parseFloat(bv);
        const num = !isNaN(an) && !isNaN(bn);
        if (num ? an < bn : av < bv) return sortConfig.direction === "asc" ? -1 : 1;
        if (num ? an > bn : av > bv) return sortConfig.direction === "asc" ?  1 : -1;
        return 0;
      });
    }

    filteredDataRef.current = data;
    return data;
  }, [reportData, searchTerm, sortConfig]);

  const paginatedData = useMemo(() => {
    const start = (page - 1) * rowsPerPage;
    return filteredData.slice(start, start + rowsPerPage);
  }, [filteredData, page, rowsPerPage]);

  const dashboardMetrics = useMemo(() => {
    if (!reportData.length) return null;

    const customerMap    = {};
    const destinationMap = {};
    let totalRevenue = 0, totalCost = 0, totalCalls = 0, totalMargin = 0, sumASR = 0, sumACD = 0;

    for (const row of reportData) {
      totalRevenue += parseFloat(row.revenue ?? row.Revenue ?? row.TotalRevenue ?? 0);
      totalCost    += parseFloat(row.cost    ?? row.Cost    ?? 0);
      totalCalls   += parseInt(  row.attempts ?? row.Attempts ?? row.TotalCalls ?? 0);
      totalMargin  += parseFloat(row.margin  ?? row.Margin  ?? row.TotalMargin ?? 0);
      sumASR       += parseFloat(row.asr     ?? row.ASR     ?? 0);
      sumACD       += parseFloat(row.acd     ?? row.ACD     ?? 0);

      const customer = row.customer ?? row.Customer ?? row.accountName ?? row.customername;
      if (customer) customerMap[customer] = (customerMap[customer] ?? 0) + parseFloat(row.revenue ?? row.Revenue ?? 0);

      const destination = row.destination ?? row.Destination ?? row.custDestination ?? row.calleeareacode;
      if (destination) destinationMap[destination] = (destinationMap[destination] ?? 0) + parseInt(row.attempts ?? row.Attempts ?? 0);
    }

    const n = reportData.length;
    return {
      totalRevenue, totalCost, totalCalls, totalMargin,
      avgASR: n > 0 ? sumASR / n : 0,
      avgACD: (n > 0 ? sumACD / n : 0).toFixed(3),
      topCustomers: Object.entries(customerMap).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, revenue]) => ({ name, revenue })),
      topDestinations: Object.entries(destinationMap).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, calls]) => ({ name, calls })),
    };
  }, [reportData]);

  // ── Summary card config (icons only — color comes from the shared theme now) ─
const summaryConfig = useMemo(() => {
  const minutesCard = {
    label: "Total Minutes",
    value: formatMinutes(reportSummary.totalMinutes),
    icon:  FiClock,
  };

  return {
    0: [
      { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2 },
      { label: "Completed Calls", value: reportSummary.totalCompleted?.toLocaleString() ?? "0", icon: CheckCircleIcon },
      { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp },
      { label: "Avg ASR",         value: formatPercentage(reportSummary.avgASR          ?? 0, 2), icon: StarIcon },
      minutesCard,
    ],
    1: [
      { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0), icon: FiTrendingUp },
      { label: "Total Cost",      value: formatCurrency(reportSummary.totalCost         ?? 0), icon: FiTrendingDown },
      { label: "Total Margin",    value: formatCurrency(reportSummary.totalMargin       ?? 0), icon: FiBarChart2 },
      { label: "Avg Margin %",    value: formatPercentage(reportSummary.avgMarginPercent ?? 0, 2), icon: StarIcon },
      minutesCard,
    ],
    2: [
      { label: "Total Loss",         value: formatCurrency(Math.abs(reportSummary.totalLoss ?? 0)), icon: WarningIcon },
      { label: "Negative Calls",     value: reportSummary.negativeMarginCalls?.toLocaleString()  ?? "0", icon: CloseIcon },
      { label: "Affected Customers", value: reportSummary.affectedCustomers?.toLocaleString()    ?? "0", icon: InfoIcon },
      { label: "Destinations",       value: reportSummary.affectedDestinations?.toLocaleString() ?? "0", icon: FiGrid },
      minutesCard,
    ],
    3: [
      { label: "Total Customers", value: reportSummary.totalCustomers?.toLocaleString() ?? "0", icon: FiList },
      { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2 },
      { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp },
      { label: "Total Cost",      value: formatCurrency(reportSummary.totalCost         ?? 0),  icon: FiTrendingDown },
      minutesCard,
    ],
    4: [
      { label: "Total Customers", value: String(reportSummary.totalCustomers ?? 0),             icon: FiGrid },
      { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2 },
      { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp },
      { label: "Avg ASR",         value: formatPercentage(reportSummary.avgASR ?? 0, 2),        icon: StarIcon },
      minutesCard,
    ],
    5: [
      { label: "Total Vendors",   value: String(reportSummary.totalVendors ?? 0),               icon: FiGrid },
      { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2 },
      { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp },
      { label: "Total Cost",      value: formatCurrency(reportSummary.totalCost         ?? 0),  icon: FiTrendingDown },
      minutesCard,
    ],
  };
}, [reportSummary]);

  // ── Account lists ──────────────────────────────────────────────────────────

  const currentAccounts = isVendorReport ? accounts.vendors : accounts.customers;

  const ownerOptions = useMemo(() => {
    const options = accountOwners.map((u) => ({
      value: String(u.id),
      label: `${String(u.first_name).trim()} ${String(u.last_name).trim()}`,
    }));
    return isAdmin ? [{ value: "all", label: "All Owners" }, ...options] : options;
  }, [accountOwners, isAdmin]);

  const ownerFilteredAccounts = useMemo(() =>
    currentAccounts
      .filter((a) => selectedOwner === "all" || String(a.accountOwner) === String(selectedOwner))
      .sort((a, b) => {
        const ownerA = accountOwners.find((u) => String(u.id) === String(a.accountOwner));
        const ownerB = accountOwners.find((u) => String(u.id) === String(b.accountOwner));
        const nameA  = ownerA ? `${ownerA.first_name} ${ownerA.last_name}` : "";
        const nameB  = ownerB ? `${ownerB.first_name} ${ownerB.last_name}` : "";
        const cmp    = nameA.localeCompare(nameB);
        return cmp !== 0 ? cmp : String(a.accountName || "").localeCompare(String(b.accountName || ""));
      }),
  [currentAccounts, selectedOwner, accountOwners]);

  const selectedAccountObject = useMemo(() => {
    if (selectedAccount === "all") return null;
    return ownerFilteredAccounts.find((account) => {
      const accountCode = isVendorReport ? account.vendorCode : account.customerCode;
      return String(accountCode) === String(selectedAccount);
    }) || null;
  }, [isVendorReport, ownerFilteredAccounts, selectedAccount]);

  const trunkOptions = useMemo(() => {
    if (!selectedAccountObject) return DEFAULT_TRUNK_OPTIONS;

    const trunkField = isVendorReport ? "vendorTrunks" : "customerTrunks";
    const trunkMap = new Map();

    normalizeTrunkList(selectedAccountObject[trunkField]).forEach((trunk) => {
      const name = String(trunk?.name || "").trim();
      const prefix = String(trunk?.prefix || "").trim();
      if (!name || !prefix) return;
      const key = name.toUpperCase();
      const current = trunkMap.get(key) || { name, prefixes: new Set() };
      current.prefixes.add(prefix);
      trunkMap.set(key, current);
    });

    return [
      { value: "all", label: "All Trunks" },
      ...Array.from(trunkMap.values())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((item) => ({
          value: item.name,
          label: getTrunkLabel({ name: item.name, prefix: Array.from(item.prefixes).sort().join(", ") }),
        })),
    ];
  }, [isVendorReport, selectedAccountObject]);

  const selectedTrunkLabel = useMemo(() => {
    if (selectedTrunk === "all") return "All Trunks";
    return trunkOptions.find((option) => option.value === selectedTrunk)?.label || selectedTrunk;
  }, [selectedTrunk, trunkOptions]);

  // ── Active columns ─────────────────────────────────────────────────────────

  const tableColumns = useMemo(() => {
    const dateCol = getDailyReport
      ? [{ key: "date", header: "Date", minWidth: "120px", render: (value, row) => <Text fontSize="sm">{formatDate(row?.date)}</Text> }]
      : [];
    switch (activeTab) {
      case 0:  return [...dateCol, ...buildHourlyColumns()];
      case 1:  return [...dateCol, ...buildMarginColumns(DestinationBreakdown)];
      case 2:  return [...dateCol, ...buildNegativeMarginColumns()];
      case 3:  return [...dateCol, ...buildCustomerVendorColumns(isVendorReport)];
      case 4:  return [...dateCol, ...buildCustomerOnlyColumns()];
      case 5:  return [...dateCol, ...buildVendorOnlyColumns()];
      default: return [];
    }
  }, [activeTab, isVendorReport, getDailyReport, DestinationBreakdown]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <Box  minH="100%">
      {/* <PageNavBar
        title="CDR Analytics Reports"
        description="Generate detailed reports and insights from CDR data"
        rightContent={
         
        }
      /> */}
      <PageToolbar
      right={ <Menu>
            <MenuButton
              as={Button}
              size="sm" h="36px" px={4}
              bg={T.accent} color="white" borderRadius="10px" fontWeight={600}
              _hover={{ bg: "blue.700" }} _active={{ bg: "blue.800" }}
              leftIcon={<Icon as={FiPrinter} />}
              rightIcon={<ChevronDownIcon />}
              isLoading={exporting}
              loadingText="Exporting…"
              isDisabled={activeTab === 6 ? !missingGatewayRows.length : !filteredData.length}
            >
              Download sheet
            </MenuButton>
            <MenuList minW="180px" borderRadius="12px" p={1.5}>
              <MenuItem borderRadius="8px" icon={<FaFileCsv color="#2b6cb0" />} onClick={() => handleExport("csv")}>
                Export as CSV
              </MenuItem>
              <MenuItem borderRadius="8px" icon={<FaFileExcel color="#276749" />} onClick={() => handleExport("excel")}>
                Export as Excel
              </MenuItem>
            </MenuList>
          </Menu>}
      />

      <Box px={{ base: 3, md: 2 }} pb={10}  mx="auto">

        {/* ── Report type + date/time ── */}
        <Box bg={T.card} border="1px solid" borderColor={T.border} borderRadius="16px"
          boxShadow={T.shadow} p={5} mb={4}>
          <HStack spacing={2} mb={4}>
            <Icon as={FiSliders} color={T.accent} boxSize={4} />
            <Text fontSize="sm" fontWeight={700} color={T.ink}>Report configuration</Text>
          </HStack>

          <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(5, 1fr)" }} gap={4} alignItems="end">
            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}>Report type</FormLabel>
              <Select
                isDisabled={loading}
                size="sm" h="36px" borderRadius="8px"
                value={activeTab.toString()}
                onChange={(e) => handleTabChange(parseInt(e.target.value, 10))}
              >
                {REPORT_TYPES.map((t) => (<option key={t.value} value={t.value}>{t.label}</option>))}
              </Select>
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                display="flex" alignItems="center" gap={1}>
                <FiCalendar size={12} />Start date
              </FormLabel>
              <DatePicker
                selected={dateRange.startDate}
                onChange={handleStartDateChange}
                selectsStart
                startDate={dateRange.startDate}
                endDate={dateRange.endDate}
                minDate={getMinimumStartDate(dateRange.endDate)}
                maxDate={dateRange.endDate}
                dateFormat="dd-MM-yyyy"
                customInput={<DatePickerInput size="sm" w="full" />}
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                display="flex" alignItems="center" gap={1}>
                <FiCalendar size={12} />End date
              </FormLabel>
              <DatePicker
                selected={dateRange.endDate}
                onChange={handleEndDateChange}
                selectsEnd
                startDate={dateRange.startDate}
                endDate={dateRange.endDate}
                minDate={dateRange.startDate}
                maxDate={new Date()}
                dateFormat="dd-MM-yyyy"
                customInput={<DatePickerInput size="sm" w="full" />}
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                display="flex" alignItems="center" gap={1}>
                <FiClock size={12} />From time (UTC)
              </FormLabel>
              {activeTab === 0 ? (
                <Select size="sm" h="36px" borderRadius="8px" value={String(dateRange.startHour)}
                  onChange={(e) => setStartHour(Number(e.target.value))}>
                  {HOUR_OPTIONS.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
                </Select>
              ) : (
                <Input
                  type="time" size="sm" h="36px" borderRadius="8px"
                  value={`${pad2(dateRange.startHour)}:${pad2(dateRange.startMinute)}`}
                  step={60}
                  onChange={(e) => {
                    const [h, m] = (e.target.value || "").split(":").map(Number);
                    if (!Number.isInteger(h) || !Number.isInteger(m)) return;
                    setStartHour(h);
                    setStartMinute(m);
                  }}
                />
              )}
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                display="flex" alignItems="center" gap={1}>
                <FiClock size={12} />To time (UTC)
              </FormLabel>
              {activeTab === 0 ? (
                <Select size="sm" h="36px" borderRadius="8px" value={String(dateRange.endHour)}
                  onChange={(e) => setEndHour(Number(e.target.value))}>
                  {HOUR_OPTIONS.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
                </Select>
              ) : (
                <Input
                  type="time" size="sm" h="36px" borderRadius="8px"
                  value={`${pad2(dateRange.endHour)}:${pad2(dateRange.endMinute)}`}
                  step={60}
                  onChange={(e) => {
                    const [h, m] = (e.target.value || "").split(":").map(Number);
                    if (!Number.isInteger(h) || !Number.isInteger(m)) return;
                    setEndHour(h);
                    setEndMinute(m);
                  }}
                />
              )}
            </FormControl>
          </Grid>
        </Box>

        {/* ── Options + filters + actions ── */}
        <ReportControls
          isAdmin={isAdmin}
          activeTab={activeTab}
          isVendorReport={isVendorReport}       setIsVendorReport={setIsVendorReport}
          getDailyReport={getDailyReport}       setGetDailyReport={setGetDailyReport}
          selectedAccount={selectedAccount}     setSelectedAccount={setSelectedAccount}
          DestinationBreakdown={DestinationBreakdown} setDestinationBreakdown={setDestinationBreakdown}
          selectedOwner={selectedOwner}         setSelectedOwner={setSelectedOwner}
          ownerOptions={ownerOptions}
          selectedCountry={selectedCountry}     setSelectedCountry={setSelectedCountry}
          countryOptions={countryOptions}       countryLoading={countryLoading}
          countrySearchTerm={countrySearchTerm} setCountrySearchTerm={setCountrySearchTerm}
          selectedCountryLabel={selectedCountryLabel} setSelectedCountryLabel={setSelectedCountryLabel}
          selectedTrunk={selectedTrunk}         setSelectedTrunk={setSelectedTrunk}
          trunkOptions={trunkOptions}
          accounts={ownerFilteredAccounts}      accountsLoading={accountsLoading}
          marginThreshold={marginThreshold}     setMarginThreshold={setMarginThreshold}
          hasActiveFilters={hasActiveFilters}   onClearFilters={handleClearFilters}
          loading={loading}
          startDate={dateRange.startDate}       endDate={dateRange.endDate}
          onGenerate={handleGenerateReport}
          ownersLoading={ownersLoading}
        />

        {activeTab === 6 ? (
          <MissingGateways
            startDate={formatDateAsYmd(dateRange.startDate)}
            endDate={formatDateAsYmd(dateRange.endDate)}
            startHour={dateRange.startHour}
            startMinute={dateRange.startMinute}
            endHour={dateRange.endHour}
            endMinute={dateRange.endMinute}
            vendorReport={isVendorReport}
            searchTerm={searchTerm}
            triggerLoad={missingGatewayTrigger}
            onDataReady={setMissingGatewayRows}
          />
        ) : (
          <>
            {dashboardMetrics && <DashboardMetrics metrics={dashboardMetrics} />}

            {reportSummary && Object.keys(reportSummary).length > 0 && summaryConfig[activeTab] && (
              <ReportSummaryCards stats={summaryConfig[activeTab]} />
            )}
              <Flex
                px={5} 
                align={{ base: "stretch", md: "center" }}
                gap={4}
                mb={4}
              >
               <InputGroup size="sm" w={{ base: "full", sm: "280px" }}>
                <InputLeftElement pointerEvents="none">
                  <SearchIcon color="gray.400" />
                </InputLeftElement>
                <Input
                  pl={7}
                  borderRadius="8px"
                  placeholder="Search in report…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <InputRightElement>
                    <CloseIcon
                      color="red.500"
                      cursor="pointer"
                      size="5px"
                      onClick={() => setSearchTerm("")}
                    />
                  </InputRightElement>
                )}
              </InputGroup>
              </Flex>

              <Box >
                <DataTable
                  isLoading={loading}
                  columns={tableColumns}
                  data={paginatedData}
                  actions={false}
                  emptyMessage={reportData.length === 0 ? "No report data yet." : "No records match your search criteria."}
                  striped
                  height="500px"
                  serverPagination
                  page={page}
                  pageSize={rowsPerPage}
                  total={filteredData.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => { setRowsPerPage(size); setPage(1); }}
                />
              </Box>
          </>
        )}
      </Box>
    </Box>
  );
};

export default Reports;