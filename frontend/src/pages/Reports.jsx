  'use strict';

  import React, {
    useState,
    useEffect,
    useMemo,
    useCallback,
    useRef,
    forwardRef,
  } from "react";

  import {Box,Button,
    Badge,
    Card,
    CardBody,
    CardHeader,
    Center,
    Divider,
    Flex,
    FormControl,
    FormLabel,
    Heading,
    HStack,
    Icon,
    IconButton,
    InputGroup,
    InputLeftElement,
    InputRightElement,
    Menu,
    MenuButton,
    MenuList,
    MenuItem,
    NumberInput,
    NumberInputField,
    NumberInputStepper,
    NumberIncrementStepper,
    NumberDecrementStepper,
    Progress,
    Radio,
    RadioGroup,
    SimpleGrid,
    Grid,
    Spinner,
    Stat,
    StatLabel,
    StatNumber,
    Text,
    useColorModeValue,
    VStack,
    Wrap,
    WrapItem,
    Switch,
  } from "@chakra-ui/react";
  import { MemoizedInput as Input, MemoizedSelect as Select, MemoizedSearchSelect as SearchSelect } from "../components/memoizedinput/memoizedinput";
  import { FaFileCsv, FaFileExcel } from "react-icons/fa";
  import PageNavBar from "../components/PageNavBar";
  import DataTable from "../components/DataTable";
  import {
    ArrowDownIcon,
    ArrowUpIcon,
    CalendarIcon,
    CheckCircleIcon,
    ChevronDownIcon,
    CloseIcon,
    DownloadIcon,
    InfoIcon,
    SearchIcon,
    SettingsIcon,
    StarIcon,
    WarningIcon,
  } from "@chakra-ui/icons";
  import {
    FiBarChart2,
    FiCalendar,
    FiClock,
    FiFileText,
    FiGrid,
    FiList,
    FiPrinter,
    FiTrendingDown,
    FiTrendingUp,
    FiUser,
    FiUsers,
    FiX,
    FiMapPin,
    FiGlobe,
  } from "react-icons/fi";
  import DatePicker from "react-datepicker";
  import "react-datepicker/dist/react-datepicker.css";
  import {
    fetchUsers,
    exportReport,
    fetchCountryCodes,
    fetchReportAccounts,
    generateReport,
  } from "../utils/api";
  import MissingGateways from "./missinggateways";
  import useNotify from "../utils/notify";
  import { useAuth } from "../context/AuthContext";
  import { formatDate } from "../utils/formatDate";
import ActionButton from "../components/Button";
import { Globe2, Network, UserRound, Users } from "lucide-react";
  
  // ─── Constants ────────────────────────────────────────────────────────────────

  const REPORT_TYPES = [
    { value: "0", label: "Hourly Reports" },
    { value: "1", label: "Margin Reports" },
    { value: "2", label: "Negative Margin" },
    { value: "3", label: "Customer - Vendor Traffic" },
    { value: "4", label: "Customer Traffic" },
    { value: "5", label: "Vendor Traffic" },
    { value: "6", label: "Missing Gateways" },
  ];

  const REPORT_TITLES = {
    0: "Hourly Report",
    1: "Margin Report",
    2: "Negative Margin Report",
    3: "Customer - Vendor Traffic Report",
    4: "Customer Traffic Report",
    5: "Vendor Traffic Report",
    6: "Missing Gateways Report",
  };

  const REPORT_TYPE_MAP = {
    0: "hourly-report",
    1: "margin-report",
    2: "negative-margin-report",
    3: "customer-traffic",
    4: "customer-only-traffic",
    5: "vendor-traffic",
  };

  const DEFAULT_TRUNK_OPTIONS = [
    { value: "all", label: "All Trunks" },
    { value: "CC", label: "CC" },
    { value: "NCLI", label: "NCLI" },
    { value: "CLI", label: "CLI" },
    { value: "ORTP/TDM", label: "ORTP/TDM" },
  ];

  const normalizeTrunkList = (trunks) => {
    if (!trunks) return [];
    if (Array.isArray(trunks)) return trunks;
    if (typeof trunks === "string") {
      try {
        const parsed = JSON.parse(trunks);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  const getTrunkLabel = (trunk) => {
    const name = String(trunk?.name || "").trim();
    const prefix = String(trunk?.prefix || "").trim();
    if (!name) return "";
    return prefix ? `${name} (${prefix})` : name;
  };

  const pad2 = (value) => String(value).padStart(2, "0");

  const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => ({
    value: String(hour),
    label: `${pad2(hour)}:00`,
  }));

  // ─── DatePicker custom input ──────────────────────────────────────────────────

  const DatePickerInput = forwardRef(({ value, onClick, size, w }, ref) => (
    <Input
      ref={ref}
      value={value}
      onClick={onClick}
      onChange={() => {}}
      size={size}
      w={w}
      readOnly
      cursor="pointer"
    />
  ));
  DatePickerInput.displayName = "DatePickerInput";

  const DEBOUNCE_MS = 500;
const COUNTRY_FETCH_LIMIT = 50;

// ─── Custom debounce hook ─────────────────────────────────────────────────
function useDebounced(value, delay = DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

// ─── Debounced server-side country search ──────────────────────────────────
function useCountrySearch(searchTerm) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const debouncedTerm = useDebounced(searchTerm);

  useEffect(() => {
    if (!debouncedTerm.trim()) {
      setOptions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchCountryCodes({ search: debouncedTerm.trim(), limit: COUNTRY_FETCH_LIMIT })
      .then((response) => {
        if (cancelled) return;
        const rows = Array.isArray(response?.countryCodes) ? response.countryCodes : [];
        const countryMap = new Map();
        rows.forEach((row) => {
          const countryName = String(row.country_name || "").trim();
          if (!countryName) return;
          const key = countryName.toLowerCase();
          const existing = countryMap.get(key) ?? { value: countryName, label: countryName, codes: [] };
          const code = String(row.code || "").trim();
          if (code && !existing.codes.includes(code)) existing.codes.push(code);
          countryMap.set(key, existing);
        });
        setOptions(
          Array.from(countryMap.values()).sort((a, b) => a.label.localeCompare(b.label)),
        );
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedTerm]);

  return { options, loading };
}

  // ─── Formatters ───────────────────────────────────────────────────────────────

  const formatCurrency = (value, fractionDigits = 4) => {
    const parsed = parseFloat(value);
    if (value === undefined || value === null || isNaN(parsed)) return "$0.00";
    return new Intl.NumberFormat("en-US", {
      style:                 "currency",
      currency:              "USD",
      minimumFractionDigits: 4,
      maximumFractionDigits: fractionDigits,
    }).format(parsed);
  };

  const formatCurrencyRate = (value) => formatCurrency(value, 4);

  const formatNumber = (value) => {
    const parsed = parseFloat(value);
    if (value === undefined || value === null || isNaN(parsed)) return "0";
    return new Intl.NumberFormat("en-US").format(parsed);
  };

  const formatPercentage = (value, decimals = 3) => {
    const parsed = parseFloat(value);
    if (value === undefined || value === null || isNaN(parsed)) return "0.000%";
    return `${parsed.toFixed(decimals)}%`;
  };


  const formatDuration = (minutes) =>
    !minutes ? "0 min" : `${Number(minutes).toFixed(3)}`;

  const formatDateAsYmd = (date) =>
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

  const getMinimumStartDate = (endDate) => {
    const minDate = new Date(endDate);
    minDate.setHours(0, 0, 0, 0);
    minDate.setMonth(minDate.getMonth() - 2);
    return minDate;
  };

  const utcSelectionToBackendPayload = (date, hour, minute) => {
    if (!date) return { date: null, hour: 0, minute: 0 };
    return { date: formatDateAsYmd(date), hour, minute };
  };

  const formatTimetominutes = (seconds) => {
    if (!seconds || seconds === 0) return "0 ";
    const minutes = seconds / 60;
    return `${Number(minutes).toFixed(3)} `;
  };

  // ─── Column definitions ───────────────────────────────────────────────────────

  const buildHourlyColumns = () => [
    {
      key:      "hour",
      header:   "Hours",
      minWidth: "50px",
    },
    {
      key:       "attempts",
      header:    "Attempts",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key:       "completed",
      header:    "Completed",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key: "failed",
      header: "Failed",
      isNumeric: true,
      minWidth: "80px",
      render: (_, row) => formatNumber((row.attempts || 0) - (row.completed || 0)),
    },
    {
      key:       "asr",
      header:    "ASR",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => (
        <Badge
          borderRadius="full"
          px="8px" py="2px"
          fontWeight="500" fontSize="11px"
          colorScheme={value > 50 ? "green" : value > 20 ? "yellow" : "red"}
        >
          {formatPercentage(value)}
        </Badge>
      ),
    },
    {
      key:       "acd",
      header:    "ACD (min)",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => formatDuration(value),
    },
    {
      key:       "duration",
      header:    "Duration (Min)",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatTimetominutes(value),
    },
    {
      key:       "revenue",
      header:    "Revenue",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "cost",
      header:    "Cost",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "margin",
      header:    "Margin",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => (
        <Text fontWeight="semibold" color={value >= 0 ? "green.600" : "red.500"}>
          {formatCurrency(value)}
        </Text>
      ),
    },
  ];

  const buildMarginColumns = (DestinationBreakdown = false) => [
    {
      key:      "accountOwner",
      header:   "Account Owner",
      minWidth: "100px",
      render:   (value) => value ?? "—",
    },
    {
      key:      "accountName",
      header:   "Customer",
      minWidth: "110px",
    },
   ...(DestinationBreakdown ? [{ key: "destination", header: "Destination", minWidth: "120px" }] : []),
    {
      key:       "attempts",
      header:    "Attempts",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key:       "completed",
      header:    "Completed",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key: "failed",
      header: "Failed",
      isNumeric: true,
      minWidth: "60px",
      render: (_, row) => formatNumber((row.attempts || 0) - (row.completed || 0)),
    },
    {
      key:       "revenue",
      header:    "Revenue",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "cost",
      header:    "Cost",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "margin",
      header:    "Margin",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => (
        <Text color={value >= 0 ? "green.600" : "red.500"} fontWeight="bold">
          {formatCurrency(value)}
        </Text>
      ),
    },
    {
      key:       "marginPercent",
      header:    "Margin %",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => (
        <Badge
          borderRadius="full"
          px="8px" py="2px"
          fontWeight="500" fontSize="11px"
          colorScheme={value >= 0 ? "green" : "red"}
        >
          {formatPercentage(value)}
        </Badge>
      ),
    },
    {
      key:       "duration",
      header:    "Duration (Min)",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatTimetominutes(value),
    },
  ];

  const buildNegativeMarginColumns = () => [
  
    {
      key:      "accountOwner",
      header:   "Account Owner",
      minWidth: "110px",
      render:   (value) => value ?? "—",
    },
    {
      key:      "accountName",
      header:   "Customer",
      minWidth: "110px",
    },
    {
      key:      "destination",
      header:   "Destination",
      minWidth: "110px",
    },
    {
      key:       "attempts",
      header:    "Attempts",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key:       "completed",
      header:    "Completed",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
     {
      key: "failed",
      header: "Failed",
      isNumeric: true,
      minWidth: "80px",
      render: (_, row) => formatNumber((row.attempts || 0) - (row.completed || 0)),
    },
    {
      key:       "revenue",
      header:    "Revenue",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "cost",
      header:    "Cost",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "margin",
      header:    "Margin",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => (
        <Text color="red.600" fontWeight="bold">{formatCurrency(value)}</Text>
      ),
    },
    {
      key:       "marginPercent",
      header:    "Margin %",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => (
        <Badge
          borderRadius="full"
          px="8px" py="2px"
          fontWeight="500" fontSize="11px"
          colorScheme="red"
        >
          {formatPercentage(value)}
        </Badge>
      ),
    },
  ];

  const buildCustomerVendorColumns = (isVendorReport) => [
    {
      key:      "accountOwner",
      header:   "Account Owner",
      minWidth: "110px",
    },
    {
      key:      "customer",
      header:   "Customer",
      minWidth: "110px",
      render:   (value) => <Text fontSize="13px">{value}</Text>,
    },
    {
      key:      "vendDestination",
      header:   "Destination",
      minWidth: "110px",
    },
    {
      key:      "vendor",
      header:   "Vendor",
      minWidth: "110px",
      render:   (value) => <Text fontSize="xs">{value}</Text>,
    },
    {
      key:       "attempts",
      header:    "Attempts",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key:       "completed",
      header:    "Comp",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => <Text color="green.600">{formatNumber(value)}</Text>,
    },
    {
      key: "failed",
      header: "Failed",
      isNumeric: true,
      minWidth: "80px",
      render: (_, row) => formatNumber((row.attempts || 0) - (row.completed || 0)),
    },
    {
      key:       "asr",
      header:    "ASR%",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => (
        <Badge
          borderRadius="full"
          px="8px" py="2px"
          fontWeight="500" fontSize="11px"
          colorScheme={value > 40 ? "green" : "orange"}
        >
          {formatPercentage(value)}
        </Badge>
      ),
    },
    {
      key:       "acd",
      header:    "ACD",
      isNumeric: true,
      minWidth:  "60px",
      render:    (value) => formatDuration(value),
    },
    {
      key:       "revenue",
      header:    "Revenue",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "revenuePerMin",
      header:    "Rev/min",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrencyRate(value),
    },
    ...(isVendorReport
      ? [
          {
            key:       "cost",
            header:    "Cost",
            isNumeric: true,
            minWidth:  "80px",
            render:    (value) => formatCurrency(value),
          },
          {
            key:       "costPerMin",
            header:    "Cost/min",
            isNumeric: true,
            minWidth:  "70px",
            render:    (value) => formatCurrencyRate(value),
          },
        ]
      : []),
    {
      key:       "margin",
      header:    "Margin",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => (
        <Text color={value >= 0 ? "green.600" : "red.500"}>{formatCurrency(value)}</Text>
      ),
    },
    {
      key:       "marginPercent",
      header:    "Margin %",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatPercentage(value),
    },
  ];

  const buildCustomerOnlyColumns = () => [
    {
      key:      "accountOwner",
      header:   "Account Owner",
      minWidth: "110px",
      render:   (value) => <Text fontSize="xs">{value ?? "—"}</Text>,
    },
    {
      key:      "customer",
      header:   "Customer",
      minWidth: "110px",
      render:   (value) => <Text fontSize="xs">{value}</Text>,
    },
    {
      key:      "vendDestination",
      header:   "Destination",
      minWidth: "110px",
    },
    {
      key:       "attempts",
      header:    "Attempts",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key:       "completed",
      header:    "Comp",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => <Text color="green.600">{formatNumber(value)}</Text>,
    },
    {
      key:       "asr",
      header:    "ASR%",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => (
        <Badge
          borderRadius="full"
          px="8px" py="2px"
          fontWeight="500" fontSize="11px"
          colorScheme={value > 40 ? "green" : "orange"}
        >
          {formatPercentage(value)}
        </Badge>
      ),
    },
    {
      key:       "acd",
      header:    "ACD",
      isNumeric: true,
      minWidth:  "60px",
      render:    (value) => formatDuration(value),
    },
    {
      key:       "revenue",
      header:    "Revenue",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "revenuePerMin",
      header:    "Rev/min",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrencyRate(value),
    },
    {
      key:       "margin",
      header:    "Margin",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => (
        <Text color={value >= 0 ? "green.600" : "red.500"}>{formatCurrency(value)}</Text>
      ),
    },
    {
      key:       "marginPercent",
      header:    "Margin %",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => formatPercentage(value),
    },
  ];

  const buildVendorOnlyColumns = () => [
    {
      key:      "accountOwner",
      header:   "Account Owner",
      minWidth: "110px",
      render:   (value) => <Text fontSize="xs">{value ?? "—"}</Text>,
    },
    {
      key:      "vendor",
      header:   "Vendor",
      minWidth: "110px",
      render:   (value) => <Text fontSize="xs">{value}</Text>,
    },
    {
      key:      "vendDestination",
      header:   "Destination Country",
      minWidth: "110px",
    },
    {
      key:       "attempts",
      header:    "Attempts",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatNumber(value),
    },
    {
      key:       "completed",
      header:    "Comp",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => <Text color="green.600">{formatNumber(value)}</Text>,
    },
     {
      key: "failed",
      header: "Failed",
      isNumeric: true,
      minWidth: "80px",
      render: (_, row) => formatNumber((row.attempts || 0) - (row.completed || 0)),
    },
    {
      key:       "asr",
      header:    "ASR%",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => (
        <Badge
          borderRadius="full"
          px="8px" py="2px"
          fontWeight="500" fontSize="11px"
          colorScheme={value > 40 ? "green" : "orange"}
        >
          {formatPercentage(value)}
        </Badge>
      ),
    },
    {
      key:       "acd",
      header:    "ACD",
      isNumeric: true,
      minWidth:  "60px",
      render:    (value) => formatDuration(value),
    },
    {
      key:       "cost",
      header:    "Cost",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrency(value),
    },
    {
      key:       "costPerMin",
      header:    "Cost/min",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => formatCurrencyRate(value),
    },
    {
      key:       "margin",
      header:    "Margin",
      isNumeric: true,
      minWidth:  "80px",
      render:    (value) => (
        <Text color={value >= 0 ? "green.600" : "red.500"}>{formatCurrency(value)}</Text>
      ),
    },
    {
      key:       "marginPercent",
      header:    "Margin %",
      isNumeric: true,
      minWidth:  "50px",
      render:    (value) => formatPercentage(value),
    },
  ];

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
    const [DestinationBreakdown,   setDestinationBreakdown]   = useState(false);
    const [accounts,              setAccounts]              = useState({ customers: [], vendors: [] });
    const [accountOwners,         setAccountOwners]         = useState([]);
    const [ownersLoading,        setOwnersLoading]        = useState(false);
    const [accountsLoading,       setAccountsLoading]       = useState(false);
    const [isVendorReport,        setIsVendorReport]        = useState(false);
    const [getDailyReport,         setGetDailyReport]       = useState(false);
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
    const [countrySearchTerm, setCountrySearchTerm] = useState("");
    const [selectedCountryLabel, setSelectedCountryLabel] = useState("");
    const { options: countryOptions, loading: countryLoading } = useCountrySearch(countrySearchTerm);
    const [missingGatewayTrigger, setMissingGatewayTrigger] = useState(0);
    const [missingGatewayRows, setMissingGatewayRows] = useState([]);

    const toast       = useNotify();
    const cardBg      = useColorModeValue("white", "gray.800");
    const borderColor = useColorModeValue("gray.200", "gray.700");
    const mutedColor  = useColorModeValue("gray.700", "gray.400");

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
        // Non-admin: set only themselves, pre-select their id
        setAccountOwners([{
          id:         user.id,
          first_name: user.firstName,
          last_name:  user.lastName,
        }]);
        setSelectedOwner(String(user.id));
        return;
      }

      setOwnersLoading(true);
      try {
        const data = await fetchUsers();
        if (Array.isArray(data)) {
          setAccountOwners(data);
        }
      } catch (error) {
        toast({ title: "Error loading account owners", description: error.message, status: "error", duration: 2000, isClosable: true });
      } finally {
        setOwnersLoading(false);
      }
    }, [toast, user]);


    // ── Date / time handlers ───────────────────────────────────────────────────

    const handleStartDateChange = useCallback(
      (date) => {
        if (!date) return;
        const minStartDate = getMinimumStartDate(dateRange.endDate);
        if (date < minStartDate) {
          toast({ title: "Invalid start date", description: "Start date cannot be more than 2 months before end date", status: "warning", duration: 2000, isClosable: true });
          setDateRange((prev) => ({ ...prev, startDate: minStartDate }));
          return;
        }
        setDateRange((prev) => ({ ...prev, startDate: date }));
      },
      [dateRange.endDate, toast],
    );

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
      setDateRange((prev) => ({
        ...prev,
        startHour: hour,
        endHour:   Math.max(hour, prev.endHour),
      }));
    }, []);

    const setEndHour = useCallback((hour) => {
      setDateRange((prev) => ({
        ...prev,
        endHour:   hour,
        startHour: Math.min(hour, prev.startHour),
      }));
    }, []);

    const setStartMinute = useCallback(
      (minute) => setDateRange((prev) => ({ ...prev, startMinute: minute })),
      [],
    );

    const setEndMinute = useCallback(
      (minute) => setDateRange((prev) => ({ ...prev, endMinute: minute })),
      [],
    );


   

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
      setDestinationBreakdown(false); // ← add this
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
      if (
        activeTab !== 0 &&
        dateRange.endHour === dateRange.startHour &&
        dateRange.endMinute < dateRange.startMinute
      ) {
        toast({ title: "Invalid time range", description: "End time must be after start time", status: "warning", duration: 2000, isClosable: true });
        return;
      }

      const daysDiff = Math.ceil((dateRange.endDate - dateRange.startDate) / (1000 * 60 * 60 * 24));
      if (daysDiff > 62) {
        toast({ title: "Large date range", description: "For better performance, please select a date range under 2 months", status: "warning", duration: 2000, isClosable: true });
      }

      // ── Tab 6: delegate to MissingGateways via trigger ──────────────────────
      if (activeTab === 6) {
        setMissingGatewayTrigger((prev) => prev + 1);
        return;
      }

      // ── Tabs 0-5: standard report generation ───────────────────────────────
      setLoading(true);
      try {
        const accountsList       = isVendorReport ? accounts.vendors : accounts.customers;
        const selectedAccountObj = selectedAccount !== "all"
          ? accountsList.find((acc) =>
              (isVendorReport ? acc.vendorCode : acc.customerCode) === selectedAccount
            )
          : null;

          const accountOwnerId = selectedAccountObj
    ? String(selectedAccountObj.accountOwner ?? "")
    : selectedOwner !== "all" ? selectedOwner : "";

        const startPayload = utcSelectionToBackendPayload(
          dateRange.startDate,
          dateRange.startHour,
          activeTab === 0 ? 0 : dateRange.startMinute,
        );
        const endPayload = utcSelectionToBackendPayload(
          dateRange.endDate,
          dateRange.endHour,
          activeTab === 0 ? 59 : dateRange.endMinute,
        );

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
          DestinationBreakdown: activeTab !== 1 ? false : DestinationBreakdown, // Only for Tab 1
        };

        const result = await generateReport(REPORT_TYPE_MAP[activeTab], params);

        if (result.success || result.data) {
          let data = result.data ?? [];

          if (activeTab === 5) {
            data = data.map((r) => ({ ...r, costPerMin: r.costPerMin ?? 0 }));
          }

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

          toast({
            title:       "Report Generated Successfully",
            description: `${data.length} records processed`,
            status:      "success",
            duration:    2000,
            isClosable:  true,
            position:    "bottom-right",
          });
        } else {
          throw new Error(result.error ?? "Failed to generate report");
        }
      } catch (error) {
        console.error("Report generation error:", error);
        toast({
          title:       "Error generating report",
          description: error.message,
          status:      "error",
          duration:    2000,
          isClosable:  true,
          position:    "bottom-right",
        });
      } finally {
        setLoading(false);
      }
    }, [activeTab, accounts, dateRange, accountOwners, selectedOwner, getDailyReport,DestinationBreakdown, isVendorReport, selectedAccount, selectedCountry, selectedTrunk, toast]);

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
  }, [activeTab, missingGatewayRows, dateRange.endDate, dateRange.startDate, accounts, getDailyReport,DestinationBreakdown, isVendorReport, selectedAccount, selectedTrunk, reportSummary, toast]);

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
      const av  = a[sortConfig.key];
      const bv  = b[sortConfig.key];
      const an  = parseFloat(av);
      const bn  = parseFloat(bv);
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
      let   totalRevenue = 0, totalCost = 0, totalCalls = 0,
            totalMargin = 0, sumASR = 0, sumACD = 0;

      for (const row of reportData) {
        totalRevenue += parseFloat(row.revenue      ?? row.Revenue      ?? row.TotalRevenue ?? 0);
        totalCost    += parseFloat(row.cost         ?? row.Cost         ?? 0);
        totalCalls   += parseInt(  row.attempts     ?? row.Attempts     ?? row.TotalCalls   ?? 0);
        totalMargin  += parseFloat(row.margin       ?? row.Margin       ?? row.TotalMargin  ?? 0);
        sumASR       += parseFloat(row.asr          ?? row.ASR          ?? 0);
        sumACD       += parseFloat(row.acd          ?? row.ACD          ?? 0);

        const customer    = row.customer ?? row.Customer ?? row.accountName ?? row.customername;
        if (customer) customerMap[customer] = (customerMap[customer] ?? 0) + parseFloat(row.revenue ?? row.Revenue ?? 0);

        const destination = row.destination ?? row.Destination ?? row.custDestination ?? row.calleeareacode;
        if (destination) destinationMap[destination] = (destinationMap[destination] ?? 0) + parseInt(row.attempts ?? row.Attempts ?? 0);
      }

      const n = reportData.length;
      return {
        totalRevenue,
        totalCost,
        totalCalls,
        totalMargin,
        avgASR:  n > 0 ? sumASR / n : 0,
        avgACD:  (n > 0 ? sumACD / n : 0).toFixed(3),
        topCustomers: Object.entries(customerMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, revenue]) => ({ name, revenue })),
        topDestinations: Object.entries(destinationMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, calls]) => ({ name, calls })),
      };
    }, [reportData]);

    // ── Summary card config ────────────────────────────────────────────────────

    const summaryConfig = useMemo(() => ({
      0: [
        { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2,    color: "blue"   },
        { label: "Completed Calls", value: reportSummary.totalCompleted?.toLocaleString() ?? "0", icon: CheckCircleIcon, color: "green"  },
        { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp,   color: "green"  },
        { label: "Avg ASR",         value: formatPercentage(reportSummary.avgASR          ?? 0, 2), icon: StarIcon,     color: "yellow" },
      ],
      1: [
        { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0), icon: FiTrendingUp,   color: "green"  },
        { label: "Total Cost",      value: formatCurrency(reportSummary.totalCost         ?? 0), icon: FiTrendingDown, color: "red"    },
        { label: "Total Margin",    value: formatCurrency(reportSummary.totalMargin       ?? 0), icon: FiBarChart2,    color: "blue"   },
        { label: "Avg Margin %",    value: formatPercentage(reportSummary.avgMarginPercent ?? 0, 2), icon: StarIcon,   color: "purple" },
      ],
      2: [
        { label: "Total Loss",         value: formatCurrency(Math.abs(reportSummary.totalLoss            ?? 0)), icon: WarningIcon,  color: "red"    },
        { label: "Negative Calls",     value: reportSummary.negativeMarginCalls?.toLocaleString()         ?? "0", icon: CloseIcon,   color: "blue" },
        { label: "Affected Customers", value: reportSummary.affectedCustomers?.toLocaleString()           ?? "0", icon: InfoIcon,    color: "blue" },
        { label: "Destinations",       value: reportSummary.affectedDestinations?.toLocaleString()        ?? "0", icon: FiGrid,      color: "blue"   },
      ],
      3: [
        { label: "Total Customers", value: reportSummary.totalCustomers?.toLocaleString() ?? "0", icon: FiList,         color: "blue"   },
        { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2,    color: "green"  },
        { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp,   color: "purple" },
        { label: "Total Cost",      value: formatCurrency(reportSummary.totalCost         ?? 0),  icon: FiTrendingDown, color: "red"    },
      ],
      4: [
        { label: "Total Customers", value: String(reportSummary.totalCustomers            ?? 0),  icon: FiGrid,         color: "purple" },
        { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2,    color: "blue"   },
        { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp,   color: "green"  },
        { label: "Avg ASR",         value: formatPercentage(reportSummary.avgASR          ?? 0, 2), icon: StarIcon,     color: "yellow" },
      ],
      5: [
        { label: "Total Vendors",   value: String(reportSummary.totalVendors              ?? 0),  icon: FiGrid,         color: "purple" },
        { label: "Total Attempts",  value: reportSummary.totalAttempts?.toLocaleString()  ?? "0", icon: FiBarChart2,    color: "blue"   },
        { label: "Total Revenue",   value: formatCurrency(reportSummary.totalRevenue      ?? 0),  icon: FiTrendingUp,   color: "green"  },
        { label: "Total Cost",      value: formatCurrency(reportSummary.totalCost         ?? 0),  icon: FiTrendingDown, color: "red"    },
      ],
    }), [reportSummary]);

    // ── Account lists ──────────────────────────────────────────────────────────

    const currentAccounts = isVendorReport ? accounts.vendors : accounts.customers;

      const ownerOptions = useMemo(() => {
  const options = accountOwners.map((u) => ({
    value: String(u.id),
    label: `${String(u.first_name).trim()} ${String(u.last_name).trim()}`,
  }));
  return isAdmin
    ? [{ value: "all", label: "All Owners" }, ...options]
    : options;
}, [accountOwners, isAdmin]);

    const ownerFilteredAccounts = useMemo(() =>
    currentAccounts
      .filter((a) =>
        selectedOwner === "all" || String(a.accountOwner) === String(selectedOwner)
      )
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
  const dateCol = getDailyReport ? [{ key: "date", header: "Date", minWidth: "120px", render: (value, row) => (<Text fontSize="sm"> {formatDate(row?.date)} </Text>), }, ] : [];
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
      <Box>
        <PageNavBar
          title="CDR Analytics Reports"
          description="Generate detailed reports and insights from CDR data"
          rightContent={
    <Menu>
      <MenuButton
        as={Button}
        minW={"150px"} w={"150px"} size="sm" border="1px solid" borderColor="purple.500" bg="purple.100"
                      _hover={{ bg: "purple.200" }} borderRadius="8px" color="purple.700" fontWeight={600}
                      leftIcon={<Icon as={FiPrinter} color="purple.600" />}
        isLoading={exporting}
        isDisabled={activeTab === 6 ? !missingGatewayRows.length : !filteredData.length}
      >
       Download sheet
      </MenuButton>
     <MenuList minW="160px">
        <MenuItem icon={<FaFileCsv color="blue" />} onClick={() => handleExport("csv")}>
          Export as CSV
        </MenuItem>
        <MenuItem icon={<FaFileExcel color="green" />} onClick={() => handleExport("excel")}>
         Export as Excel
        </MenuItem>
      </MenuList>
    </Menu>
  }
        />
  <Box mt={6} px={2}>

    {/* ── Card 1: Report type + date/time ─────────────────────────── */}
    <Box p={5} pb={1}>
    
      <Grid
        templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(5, 1fr)" }}
        gap={4}
        alignItems="end"
      >
        {/* Report type */}
        <FormControl>
          <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}>
            Report type
          </FormLabel>
          <Select
            isDisabled={loading}
            size="sm" h="32px"
            value={activeTab.toString()}
            onChange={(e) => handleTabChange(parseInt(e.target.value, 10))}
          >
            {REPORT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Select>
        </FormControl>

        {/* Start date */}
        <FormControl>
          <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
            display="flex" alignItems="center" gap={1}>
            <FiCalendar size={12} />Date Range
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

        {/* End date */}
        <FormControl>
          <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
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

        {/* From time */}
        <FormControl>
          <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
            display="flex" alignItems="center" gap={1}>
            <FiClock size={12} />From time (UTC)
          </FormLabel>
          {activeTab === 0 ? (
            <Select
              size="sm" h="32px"
              value={String(dateRange.startHour)}
              onChange={(e) => setStartHour(Number(e.target.value))}
            >
              {HOUR_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          ) : (
            <Input
              type="time" size="sm" h="32px"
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

        {/* To time */}
        <FormControl>
          <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
            display="flex" alignItems="center" gap={1}>
            <FiClock size={12} />To time (UTC)
          </FormLabel>
          {activeTab === 0 ? (
            <Select
              size="sm" h="32px"
              value={String(dateRange.endHour)}
              onChange={(e) => setEndHour(Number(e.target.value))}
            >
              {HOUR_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          ) : (
            <Input
              type="time" size="sm" h="32px"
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

    {/* ── Card 2: Options + filters + actions ─────────────────────── */}
    <ReportControls
  isAdmin={isAdmin}
  activeTab={activeTab}
  isVendorReport={isVendorReport}       setIsVendorReport={setIsVendorReport}
  getDailyReport={getDailyReport}       setGetDailyReport={setGetDailyReport}
  selectedAccount={selectedAccount}     setSelectedAccount={setSelectedAccount}
  DestinationBreakdown={DestinationBreakdown}     setDestinationBreakdown={setDestinationBreakdown}
  selectedOwner={selectedOwner}         setSelectedOwner={setSelectedOwner}
  ownerOptions={ownerOptions}
  selectedCountry={selectedCountry}     setSelectedCountry={setSelectedCountry}
  countryOptions={countryOptions}       countryLoading={countryLoading}
  countrySearchTerm={countrySearchTerm} setCountrySearchTerm={setCountrySearchTerm}    
  selectedCountryLabel={selectedCountryLabel} setSelectedCountryLabel={setSelectedCountryLabel}  
  selectedTrunk={selectedTrunk}         setSelectedTrunk={setSelectedTrunk}
  trunkOptions={trunkOptions}          selectedTrunkLabel={selectedTrunkLabel}
  accounts={ownerFilteredAccounts}      accountsLoading={accountsLoading}
  marginThreshold={marginThreshold}     setMarginThreshold={setMarginThreshold}
  hasActiveFilters={hasActiveFilters}   onClearFilters={handleClearFilters}
  loading={loading}
  startDate={dateRange.startDate}       endDate={dateRange.endDate}
  onGenerate={handleGenerateReport}
  cardBg={cardBg}
  ownersLoading={ownersLoading}
/>

          {activeTab === 6 ? (
            /* ── Missing Gateways ─────────────────────────────────────────────── */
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
            /* ── Standard report tabs 0-5 ─────────────────────────────────────── */
            <>
              {dashboardMetrics && (
                <DashboardMetrics
                  metrics={dashboardMetrics}
                  cardBg={cardBg}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                />
              )}

              {reportSummary && Object.keys(reportSummary).length > 0 && summaryConfig[activeTab] && (
                <ReportSummaryCards
                  stats={summaryConfig[activeTab]}
                  cardBg={cardBg}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                />
              )}
              <Box mt={5} >
                  <Flex
                    mb={3}
                    justify="space-between"
                    align={{ base: "stretch", md: "center" }}
                    gap={4}
                    direction={{ base: "column", md: "row" }}
                  >
                    <VStack align="start" spacing={1}>
                      <HStack spacing={3} alignItems="center">
                      <Text color={"blue.600"} fontWeight={600} size="md">{REPORT_TITLES[activeTab] ?? "Report"}</Text>
                      <Badge
                        colorScheme={selectedTrunk === "all" ? "gray" : "blue"}
                        borderRadius="full"
                        px="8px" py="2px"
                        fontWeight="500" fontSize="11px"
                      >
                        Trunk: {selectedTrunkLabel}
                      </Badge>
                      </HStack>
                      <Text fontSize="sm" color={mutedColor}>
                        Generated on {new Date().toLocaleDateString()} | Data range:{" "}
                        {dateRange.startDate.toLocaleDateString()} to {dateRange.endDate.toLocaleDateString()}
                      </Text>
                    
                    </VStack>

                    <HStack spacing={3} align="center" justify={{ base: "flex-start", md: "flex-end" }}>
                      <InputGroup size="sm" w={{ base: "full", sm: "280px" }}>
                        <InputLeftElement pointerEvents="none">
                          <SearchIcon color="gray.500" />
                        </InputLeftElement>
                        <Input
                          pl={9}
                          placeholder="Search in report…"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                        />
                      </InputGroup>
                    </HStack>
                  </Flex>

                  <DataTable
  isLoading={loading}
  columns={tableColumns}
  data={paginatedData}
  actions={false}
  emptyMessage={
    reportData.length === 0
      ? "No report data yet."
      : "No records match your search criteria."
  }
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

  // ─── ReportControls ───────────────────────────────────────────────────────────

  const ReportControls = React.memo(({
    activeTab, getDailyReport, setGetDailyReport, isVendorReport, setIsVendorReport,
    selectedAccount, setSelectedAccount,
    DestinationBreakdown, setDestinationBreakdown,
    selectedOwner, setSelectedOwner, ownerOptions,
    selectedCountry, setSelectedCountry, countryOptions, countryLoading,
    countrySearchTerm, setCountrySearchTerm,           
    selectedCountryLabel, setSelectedCountryLabel,
    selectedTrunk, setSelectedTrunk,
    trunkOptions, 
    accounts, accountsLoading, ownersLoading,
    marginThreshold, setMarginThreshold,isAdmin,
    loading, startDate, endDate, onGenerate, onClearFilters, hasActiveFilters, cardBg,
  }) => {
    const showReportSide   = [0, 1, 3, 6].includes(activeTab);
    const showDailyToggle  = [1, 2, 3, 4, 5].includes(activeTab);
    const showDestinationBreakdown = activeTab === 1;
    const showMarginInput  = activeTab === 2;
    const showTopRow       = showReportSide || showDailyToggle || showMarginInput;
    const showFilters      = activeTab !== 6;

    return (
      <Box mb={4} p={5} pb={0} bg={cardBg}  borderRadius="lg">
        <VStack spacing={4} align="stretch">

          {/* ── Section label ── */}
          {showTopRow && (
            <>
              <Grid
                templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" }}
                gap={5}
                alignItems="end"
              >
                {/* Report Side */}
                {showReportSide && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                      display="flex" alignItems="center" gap={1}>
                      <FiFileText size={13} />Report side
                    </FormLabel>
                    <RadioGroup
                      value={isVendorReport ? "vendor" : "customer"}
                      onChange={(val) => {
                        setIsVendorReport(val === "vendor");
                        setSelectedOwner("all");
                        setSelectedAccount("all");
                        setSelectedTrunk("all");
                      }}
                    >
                      <HStack spacing={5} h="32px" align="center">
                        <Radio value="customer" size="sm">Customer</Radio>
                        <Radio value="vendor"   size="sm">Vendor</Radio>
                      </HStack>
                    </RadioGroup>
                  </FormControl>
                )}

                {/* Daily toggle */}
                {showDailyToggle && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                      display="flex" alignItems="center" gap={1}>
                      <FiCalendar size={13} />Daily breakdown
                    </FormLabel>
                    <HStack h="32px" align="center" spacing={3}>
                      <Switch
                        id="daily-toggle"
                        size="sm"
                        isChecked={getDailyReport}
                        onChange={(e) => setGetDailyReport(e.target.checked)}
                      />
                      <FormLabel htmlFor="daily-toggle" mb={0} fontSize="sm" cursor="pointer">
                        Daily report
                      </FormLabel>
                    </HStack>
                  </FormControl>
                )}
                {showDestinationBreakdown && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                      display="flex" alignItems="center" gap={1}>
                      <FiMapPin size={13} />Destination breakdown
                    </FormLabel>
                    <HStack h="32px" align="center" spacing={3}>
                      <Switch
                        id="destination-toggle"
                        size="sm"
                        isChecked={DestinationBreakdown}
                        onChange={(e) => setDestinationBreakdown(e.target.checked)}
                      />
                      <FormLabel htmlFor="destination-toggle" mb={0} fontSize="sm" cursor="pointer">
                        Show destination breakdown
                      </FormLabel>
                    </HStack>
                  </FormControl>
                )}

                <FormControl>
  <FormLabel
    fontSize="xs"
    fontWeight="500"
    color="gray.500"
    mb={2}
    display="flex"
    alignItems="center"
    gap={1}
  >
    <FiBarChart2 size={13} />
    Destination Breaks
  </FormLabel>

  <HStack h="32px" align="center" spacing={3}>
    <Switch
      id="area-prefix-toggle"
      size="sm"
      // isChecked={AreaPrefixBreakdown}
      onChange={(e) => setAreaPrefixBreakdown(e.target.checked)}
    />

    <FormLabel
      htmlFor="area-prefix-toggle"
      mb={0}
      fontSize="sm"
      cursor="pointer"
    >
      Show AreaPrefix Breakdown
    </FormLabel>
  </HStack>
</FormControl>
                

                {/* Negative margin threshold */}
                {showMarginInput && (
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                      display="flex" alignItems="center" gap={1}>
                      <FiTrendingDown size={13} />Negative margin threshold
                    </FormLabel>
                    <NumberInput
                      value={marginThreshold}
                      onChange={(val) => setMarginThreshold(val)}
                      precision={2} step={0.1} min={-100} max={0}
                      size="sm" maxW="150px"
                      borderRadius={"lg"}
                    >
                      <NumberInputField h="32px" />
                      <NumberInputStepper>
                        <NumberIncrementStepper />
                        <NumberDecrementStepper />
                      </NumberInputStepper>
                    </NumberInput>
                  </FormControl>
                )}
              </Grid>

              {/* <Divider /> */}
            </>
          )}

          {/* ── Filters row ── */}
          {showFilters && (
            <>
            

              <Grid
                templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" }}
                gap={5}
                alignItems="end"
              >
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <Icon as={FiUser} boxSize={3} />Account owner
                  </FormLabel>
                 <Select
                  size="sm" h="32px"
                  value={selectedOwner}
                  onChange={(e) => { setSelectedOwner(e.target.value); setSelectedAccount("all"); setSelectedTrunk("all"); }}
                  isDisabled={ownersLoading || !isAdmin}  
                >
                  {ownerOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
                </FormControl>

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <Icon as={Users} boxSize={3} />
                    {isVendorReport ? "Vendor account" : "Customer account"}
                  </FormLabel>
                 <SearchSelect
                    name="accountSearch"
                    placeholder={accountsLoading ? "Loading..." : "Search account..."}
                    bg="gray.100"
                    data={
                      selectedAccount === "all"
                        ? ""
                        : (() => {
                            const found = accounts.find(
                              (a) =>
                                (isVendorReport ? a.vendorCode : a.customerCode) === selectedAccount
                            );
                            if (!found) return "";
                            const roleLabel =
                              found.accountRole === "both" ? "Bilateral" : found.accountRole;
                            return `${found.accountName} (${roleLabel})`;
                          })()
                    }
                    
                    disabled={accountsLoading}
                    options={[
                      "All accounts",
                      ...accounts.map((account) => {
                        return `${account.accountName} (${account.accountRole === "both" ? "Bilateral" : account.accountRole })`;
                      }),
                    ]}
                  onSelect={(e) => {
                    const label = e.target.value;

                    if (!label || label === "All accounts") {   
                      setSelectedAccount("all");
                      setSelectedTrunk("all");
                      return;
                    }

                    const match = accounts.find((account) => {
                      return `${account.accountName} (${account.accountRole === "both" ? "Bilateral" : account.accountRole })` === label;
                    });

                    if (match) {
                      setSelectedAccount(
                        isVendorReport ? match.vendorCode : match.customerCode
                      );
                      setSelectedTrunk("all");
                    }
                  }}
                  />
                </FormControl>

                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <Network size={13}/>Trunk
                  </FormLabel>
                  <Select
                    size="sm" h="32px"
                    value={selectedTrunk}
                    onChange={(e) => setSelectedTrunk(e.target.value)}
                    isDisabled={loading || trunkOptions.length === 0}
                  >
                    {trunkOptions.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </FormControl>

                <FormControl maxW={{ base: "100%", lg: "260px" }}>
                  <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <Globe2 size={13} />Country
                  </FormLabel>
                  <SearchSelect
                    name="countrySearch"
                    placeholder={countryLoading ? "Searching…" : "Type to search country..."}
                    bg="gray.100"
                    disabled={loading}
                    data={selectedCountry === "all" ? "" : selectedCountryLabel}
                    options={[
                      "All Countries",
                      ...countryOptions.map((c) =>
                        c.codes?.length ? `${c.label} (${c.codes.join(", ")})` : c.label,
                      ),
                    ]}
                    onChange={(e) => setCountrySearchTerm(e.target.value)}
                    onSelect={(e) => {
                      const label = e.target.value;
                      if (label === "All Countries" || !label) {
                        setSelectedCountry("all");
                        setSelectedCountryLabel("");
                        return;
                      }
                      const match = countryOptions.find((c) => {
                        const formatted = c.codes?.length ? `${c.label} (${c.codes.join(", ")})` : c.label;
                        return formatted === label;
                      });
                      if (match) {
                        setSelectedCountry(match.value);
                        setSelectedCountryLabel(
                          match.codes?.length ? `${match.label} (${match.codes.join(", ")})` : match.label,
                        );
                      }
                    }}
                  />
                </FormControl>
              </Grid>

              <Divider />
            </>
          )}

          {/* ── Actions ── */}
          <Flex justify="flex-end" gap={3} wrap="wrap">
            <Button color={"red.600"} fontWeight={600} border={"1px solid"} borderColor={"red.600"} size="sm" bg={"red.50"} _hover={{bg: "red.100"}} borderRadius={"8px"}          
              onClick={onClearFilters}
              isDisabled={!hasActiveFilters}
            >
              Clear filters
            </Button>
            <ActionButton leftIcon={<FiFileText/>} color="blue" onClick={onGenerate} loading={loading} loadingText={"Generating..."} disabled={loading || accountsLoading || !startDate || !endDate}>Generate Report</ActionButton>
          </Flex>

        </VStack>
      </Box>
    );
  });
  ReportControls.displayName = "ReportControls";

  // ─── DashboardMetrics ─────────────────────────────────────────────────────────

  const DashboardMetrics = React.memo(({ metrics, mutedColor }) => {
    const marginPct = metrics.totalRevenue > 0
      ? ((metrics.totalMargin / metrics.totalRevenue) * 100).toFixed(2)
      : "0.000000";

    return (
      <Box p={4} bg={"blue.50"} border="1px solid" borderColor={"blue.200"} borderRadius="12px"  mb={2}>
        <SimpleGrid columns={{ base: 2, md: 2, lg: 4 }} spacing={6}>
          <HStack align="center" spacing={{base:2,md:4}}>
            <Text fontWeight={600} fontSize="sm" color={mutedColor}> Margin :</Text>
            <Text fontWeight={600} size="sm" color={metrics.totalMargin >= 0 ? "green.600" : "red.600"}>
              {formatCurrency(metrics.totalMargin)} ({marginPct}%)
            </Text>
          </HStack>
          <HStack align="center" spacing={{base:2,md:4}}>
            <Text fontWeight={600} fontSize="sm" color={mutedColor}>ASR :</Text>
            <Text color={metrics.avgASR > 20 ? "green.600" : "red.600" } fontWeight={600} size="sm">{formatPercentage(metrics.avgASR)}</Text>
          </HStack>
          <HStack align="center" spacing={{base:2,md:4}}>
            <Text fontWeight={600} fontSize="sm" color={mutedColor}>ACD (min) :</Text>
            <Text fontWeight={600} size="sm">{formatDuration(metrics.avgACD)}</Text>
          </HStack>
          <HStack align="center" spacing={{base:2,md:4}}>
            <Text fontWeight={600} fontSize="sm" color={mutedColor}>Total Calls :</Text>
            <Text fontWeight={600} size="sm">{formatNumber(metrics.totalCalls)}</Text>
          </HStack>
        </SimpleGrid>
      </Box>
    );
  });
  DashboardMetrics.displayName = "DashboardMetrics";

  // ─── ReportSummaryCards ────────────────────────────────────────────────────────

  const ReportSummaryCards = React.memo(({ stats }) => (
    <SimpleGrid columns={{ base: 2, md: 2, lg: 4 }} spacing={4} mb={4}>
      {stats.map((stat) => (
        <Box
          pt={4}
          pl={4}
          borderRadius="12px"
          key={stat.label}
          bg={"gray.100"}
          border={"2px"}
          borderColor={"gray.300"}
          transition="all 0.2s"
        >
          {/* <CardBody> */}
            <HStack justify="space-between" mb={2}>
              <Box p={2} bg={"transparent"} borderRadius="md">
                <Icon as={stat.icon} color={`${stat.color}.600`} boxSize={4} />
              </Box>
              <Stat>
                <Text color={"gray.600"} fontSize="sm">{stat.label}</Text>
                <Text color={`${stat.color}.600`} fontWeight={600} fontSize="lg" >{stat.value}</Text>
              </Stat>
            </HStack>
          {/* </CardBody> */}
        </Box>
      ))}
    </SimpleGrid>
  ));
  ReportSummaryCards.displayName = "ReportSummaryCards";

  // ─── TimePickerButton ─────────────────────────────────────────────────────────

  const TimePickerButton = React.memo(({ label, hour, minute, onHourChange, onMinuteChange }) => (
    <WrapItem>
      <Box>
        <FormLabel fontSize="xs" fontWeight="500" color="gray.500" display="flex" alignItems="center" gap={2} mb={2}>
          <FiClock />{label}
        </FormLabel>
        <InputGroup w="170px">
          <InputLeftElement pointerEvents="none" color="gray.500" />
          <Input
            type="time"
            value={`${pad2(hour)}:${pad2(minute)}`}
            step={60}
            size="sm"
            pl={9}
            bg="white"
            borderColor="gray.300"
            _hover={{ borderColor: "blue.400" }}
            _focus={{ borderColor: "blue.500", boxShadow: "0 0 0 1px var(--chakra-colors-blue-500)" }}
            onChange={(e) => {
              const [nextHour, nextMinute] = (e.target.value || "")
                .split(":")
                .map((v) => Number(v));
              if (!Number.isInteger(nextHour)   || !Number.isInteger(nextMinute))  return;
              if (nextHour < 0 || nextHour > 23 || nextMinute < 0 || nextMinute > 59) return;
              onHourChange(nextHour);
              onMinuteChange(nextMinute);
            }}
          />
        </InputGroup>
      </Box>
    </WrapItem>
  ));
  TimePickerButton.displayName = "TimePickerButton";

  const HourPickerButton = React.memo(({ label, hour, onHourChange }) => (
    <WrapItem>
      <Box>
        <FormLabel fontSize="xs" fontWeight="500" color="gray.500" display="flex" alignItems="center" gap={2} mb={2}>
          <FiClock />{label}
        </FormLabel>
        <Box w="120px">
          <Select
            size="xs"
            value={String(hour)}
            onChange={(e) => {
              const nextHour = Number(e.target.value);
              if (!Number.isInteger(nextHour) || nextHour < 0 || nextHour > 23) return;
              onHourChange(nextHour);
            }}
            options={HOUR_OPTIONS}
          />
        </Box>
      </Box>
    </WrapItem>
  ));
  HourPickerButton.displayName = "HourPickerButton";

  // ─── CountrySearchSelect ──────────────────────────────────────────────────────

  const CountrySearchSelect = React.memo(({
    icon,
    label,
    value,
    options,
    onChange,
    placeholder = "Search country...",
    loading = false,
  }) => {
    const wrapperRef = useRef(null);

    const [query,            setQuery]            = useState("");
    const [isOpen,           setIsOpen]           = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(0);

    const selectedOption = useMemo(
      () => options.find((o) => o.value === value) || null,
      [options, value],
    );

    useEffect(() => {
      if (!isOpen) setQuery(selectedOption?.label || "");
    }, [selectedOption, isOpen]);

    useEffect(() => {
      const handleOutsideClick = (event) => {
        if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
          setIsOpen(false);
        }
      };
      document.addEventListener("mousedown", handleOutsideClick);
      return () => document.removeEventListener("mousedown", handleOutsideClick);
    }, []);

    const filteredOptions = useMemo(() => {
      const term = query.trim().toLowerCase();
      const all  = [{ value: "all", label: "All Countries", codes: [] }, ...options];
      if (!term) return all;
      return all.filter((o) =>
        `${o.label} ${(o.codes || []).join(" ")}`.toLowerCase().includes(term)
      );
    }, [options, query]);

    useEffect(() => {
      if (!isOpen) return;
      const idx = filteredOptions.findIndex((o) => o.value === value);
      if (idx >= 0) {
        setHighlightedIndex(idx);
        setTimeout(() => {
          document.getElementById(`country-option-${idx}`)?.scrollIntoView({ block: "nearest" });
        }, 0);
      }
    }, [isOpen, value, filteredOptions]);

    const handleSelect = (option) => {
      onChange(option.value);
      setQuery(option.value === "all" ? "" : option.label);
      setIsOpen(false);
    };

    const handleKeyDown = (event) => {
      if (!isOpen) return;
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          setHighlightedIndex((prev) => Math.min(prev + 1, filteredOptions.length - 1));
          break;
        case "ArrowUp":
          event.preventDefault();
          setHighlightedIndex((prev) => Math.max(prev - 1, 0));
          break;
        case "Enter":
          event.preventDefault();
          if (filteredOptions[highlightedIndex]) handleSelect(filteredOptions[highlightedIndex]);
          break;
        case "Escape":
          setIsOpen(false);
          break;
        default:
          break;
      }
    };

    return (
      <FormControl maxW={{ base: "100%", lg: "260px" }}>
        <FormLabel fontSize="xs" fontWeight="500" color="gray.500" mb={2}
                    display="flex" alignItems="center" gap={1}>{icon}{label}</FormLabel>
        <Box ref={wrapperRef} position="relative">
          <InputGroup size="sm">
            <Input
              value={query}
              placeholder={placeholder}
              disabled={loading}
              onFocus={() => setIsOpen(true)}
              onClick={() => setIsOpen(true)}
              onKeyDown={handleKeyDown}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
                if (!e.target.value.trim()) onChange("all");
              }}
            />
            <InputRightElement>
              {loading ? (
                <Spinner size="xs" />
              ) : query ? (
                <IconButton
                  icon={<FiX />}
                  size="xs"
                  variant="ghost"
                  aria-label="Clear"
                  onClick={() => { setQuery(""); onChange("all"); setIsOpen(false); }}
                />
              ) : null}
            </InputRightElement>
          </InputGroup>

          {isOpen && (
            <Box
              position="absolute"
              top="calc(100% + 6px)"
              left={0}
              right={0}
              zIndex={999}
              bg="white"
              borderWidth="1px"
              borderColor="gray.200"
              borderRadius="md"
              boxShadow="xl"
              maxH="280px"
              overflowY="auto"
            >
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option, index) => {
                  const isSelected    = option.value === value;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <Box
                      id={`country-option-${index}`}
                      key={option.value}
                      px={3} py={2}
                      cursor="pointer"
                      bg={isHighlighted ? "gray.100" : isSelected ? "blue.50" : "transparent"}
                      _hover={{ bg: "gray.100" }}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onClick={() => handleSelect(option)}
                    >
                      <VStack spacing={0} align="start">
                        <Text fontSize="xs" fontWeight="500" color="gray.500" mb={2}>
                          {option.label}
                        </Text>
                        {option.codes?.length > 0 && option.value !== "all" && (
                          <Text fontSize="xs" color="gray.500">
                            {option.codes.join(", ")}
                          </Text>
                        )}
                      </VStack>
                    </Box>
                  );
                })
              ) : (
                <Box px={3} py={3}>
                  <Text fontSize="sm" color="gray.500">No matching countries</Text>
                </Box>
              )}
            </Box>
          )}
        </Box>
      </FormControl>
    );
  });
  CountrySearchSelect.displayName = "CountrySearchSelect";

  export default Reports;
