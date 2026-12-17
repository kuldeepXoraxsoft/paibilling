import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  Box,
  Heading,
  VStack,
  Text,
  Button,
  HStack,
  IconButton,
  FormControl,
  FormLabel,
  Switch,
  useColorModeValue,
  NumberInput,
  NumberInputField,
  Icon,
  NumberInputStepper,
  NumberIncrementStepper,
  NumberDecrementStepper,
  useBreakpointValue,
  Tab,
  FormHelperText,
  Tabs,
  TabList,
  TabPanels,
  TabPanel,
  SimpleGrid,
  Divider,
  Flex,
  Badge,
} from "@chakra-ui/react";
import {
  FiUser,
  FiUpload,
  FiDownload,
  FiTrash2,
  FiFileText,
  FiServer,
  FiPlus,
  FiEye,
  FiPaperclip,
  FiAlertCircle,
  FiFile,
  FiArrowLeft,
} from "react-icons/fi";
import useNotify from "../../../utils/notify";
import {
  createCustomer,
  updateCustomer,
  uploadAccountDocument,
  deleteAccountDocument,
  downloadAccountDocument,
  viewAccountDocument,
  fetchCountryCodes,
  fetchBillingClassProfiles,
} from "../../../utils/api";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
  MemoizedSearchSelect as SearchSelect,
} from "../../memoizedinput/memoizedinput";
import ActionButton from "../../Button";
import LineTabs from "../../LineTabs";

// ─── Constants ────────────────────────────────────────────────────────────────
const DEBOUNCE_MS = 500;
const COUNTRY_FETCH_LIMIT = 50;
const ACCOUNT_DRAFT_STORAGE_KEY = "createAccountModalDraft.v2";

const formatLocalDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseLocalDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== "string") return null;
  const [year, month, day] = dateStr.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return null;

  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
};

const todayLocalDate = () => formatLocalDate(new Date());

const normalizeTrunks = (input) => {
  let parsed = input;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = parsed
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => {
      if (!item && item !== 0) return null;
      if (typeof item === "string") {
        return { name: String(item).trim(), prefix: String(item).trim() };
      }
      if (typeof item === "object") {
        const name = String(item.name ?? item.label ?? item.trunk ?? "").trim();
        const prefix = String(
          item.prefix ?? item.value ?? item.code ?? "",
        ).trim();
        if (!name && !prefix) return null;
        return { name: name || prefix, prefix: prefix || name };
      }
      return null;
    })
    .filter(Boolean);
};

// ─── Helper: file extension → color + label ───────────────────────────────────
const getFileAccent = (name = "") => {
  const ext = name.split(".").pop().toLowerCase();
  const map = {
    pdf: { color: "red", label: "PDF" },
    doc: { color: "blue", label: "DOC" },
    docx: { color: "blue", label: "DOCX" },
    xls: { color: "green", label: "XLS" },
    xlsx: { color: "green", label: "XLSX" },
    csv: { color: "teal", label: "CSV" },
    png: { color: "purple", label: "PNG" },
    jpg: { color: "purple", label: "JPG" },
    jpeg: { color: "purple", label: "JPEG" },
    txt: { color: "gray", label: "TXT" },
  };
  return map[ext] ?? { color: "gray", label: ext.toUpperCase() || "FILE" };
};

// ─── Helper: build canonical option label ─────────────────────────────────────
const buildCountryLabel = (countryName, code) =>
  countryName && code ? `${countryName} (${code})` : "";

const loadAccountDraft = () => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACCOUNT_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

const persistAccountDraft = (payload) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    ACCOUNT_DRAFT_STORAGE_KEY,
    JSON.stringify(payload),
  );
};

const clearAccountDraft = () => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCOUNT_DRAFT_STORAGE_KEY);
};

// ─── Field ↔ tab / label registry (drives auto tab-switch + focus + toast) ─────
// Tab indices match the <Tab> order: 0 = Account Information, 1 = Billing & Authentication, 2 = Documents
const FIELD_TAB = {
  accountName: 0,
  email: 0,
  contactPersonEmail: 0,
  ratesEmails: 0,
  billingEmails: 0,
  disputeEmails: 0,
  nocEmails: 0,
  accountOwner: 0,
  countryCode: 0,
  billingStartDate: 1,
  billingClass: 1,
  customerauthenticationType: 1,
  customerauthenticationValue: 1,
  vendorauthenticationType: 1,
  vendorauthenticationValue: 1,
};

const FIELD_LABELS = {
  accountName: "Account Name",
  email: "Account Email",
  contactPersonEmail: "Contact Person Email",
  ratesEmails: "Rates Emails",
  billingEmails: "Billing Emails",
  disputeEmails: "Dispute Emails",
  nocEmails: "NOC Emails",
  accountOwner: "Account Owner",
  countryCode: "Country",
  billingStartDate: "Billing Start Date",
  billingClass: "Billing Class",
  customerauthenticationType: "Customer Auth Type",
  customerauthenticationValue: "Customer Auth Value",
  vendorauthenticationType: "Vendor Auth Type",
  vendorauthenticationValue: "Vendor Auth Value",
};

// ─── DocumentRow ──────────────────────────────────────────────────────────────
const DocumentRow = ({
  doc,
  isPending = false,
  isViewMode,
  documentBusy,
  onView,
  onDownload,
  onRemove,
}) => {
  const fileName = doc.originalName || doc.filePath || "";
  const { color, label } = getFileAccent(fileName);

  return (
    <Flex
      align="center"
      justify="space-between"
      px={4}
      py={3}
      bg={isPending ? "blue.50" : "white"}
      borderRadius="lg"
      border="1px solid"
      borderColor={isPending ? "blue.200" : "gray.200"}
      transition="all 0.15s"
      _hover={{
        boxShadow: "sm",
        borderColor: isPending ? "blue.300" : "gray.300",
      }}
      gap={3}
    >
      <HStack spacing={3} minW={0} flex={1}>
        <Flex
          align="center"
          justify="center"
          w={10}
          h={10}
          borderRadius="md"
          flexShrink={0}
          bg={`${color}.50`}
          border="1px solid"
          borderColor={`${color}.200`}
        >
          <Box as={FiFile} color={`${color}.500`} boxSize="18px" />
        </Flex>
        <Box minW={0} flex={1}>
          <HStack spacing={2} mb={0.5}>
            <Text fontSize="sm" fontWeight="600" color="gray.800" isTruncated>
              {doc.title}
            </Text>
            <Badge
              colorScheme={color}
              fontSize="9px"
              px={1.5}
              py={0.5}
              borderRadius="sm"
              flexShrink={0}
            >
              {label}
            </Badge>
            {isPending && (
              <Badge
                colorScheme="blue"
                fontSize="9px"
                px={1.5}
                py={0.5}
                borderRadius="sm"
                flexShrink={0}
              >
                Queued
              </Badge>
            )}
          </HStack>
          <Text fontSize="xs" color="gray.500" isTruncated>
            {fileName || "—"}
          </Text>
        </Box>
      </HStack>

      <HStack spacing={1} flexShrink={0}>
        {!isPending && onView && (
          <IconButton
            size="sm"
            aria-label="View"
            icon={<FiEye size={14} />}
            variant="ghost"
            colorScheme="blue"
            onClick={onView}
            title="View"
            isDisabled={documentBusy}
          />
        )}
        {!isPending && onDownload && (
          <IconButton
            size="sm"
            aria-label="Download"
            icon={<FiDownload size={14} />}
            variant="ghost"
            colorScheme="gray"
            onClick={onDownload}
            isDisabled={documentBusy}
            title="Download"
          />
        )}
        {!isViewMode && (
          <IconButton
            size="sm"
            aria-label="Delete"
            icon={<FiTrash2 size={14} />}
            variant="ghost"
            colorScheme="red"
            onClick={onRemove}
            isDisabled={documentBusy}
            title="Delete"
          />
        )}
      </HStack>
    </Flex>
  );
};

// ─── Custom debounce hook ─────────────────────────────────────────────────────
function useDebounced(value, delay = DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debounced;
}

// ─── useCountrySearch hook ────────────────────────────────────────────────────
function useCountrySearch(searchTerm, isOpen) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const debouncedTerm = useDebounced(searchTerm, DEBOUNCE_MS);

  useEffect(() => {
    if (!isOpen || !debouncedTerm.trim()) {
      setOptions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchCountryCodes({
      search: debouncedTerm.trim(),
      limit: COUNTRY_FETCH_LIMIT,
    })
      .then((response) => {
        if (cancelled) return;
        setOptions(
          Array.isArray(response?.countryCodes) ? response.countryCodes : [],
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
  }, [debouncedTerm, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setOptions([]);
      setLoading(false);
    }
  }, [isOpen]);

  return { options, loading };
}

// ─── Main Panel ───────────────────────────────────────────────────────────────
// Same form as the old CreateAccountModal, just unwrapped from <Modal> so it can
// render inline as the "Add/Edit/View Account" tab. All validation, document
// handling, trunk handling and API calls (createCustomer/updateCustomer/etc.)
// are unchanged.
const AccountFormPanel = ({
  selectedCustomer,
  onSuccess,
  onCancel,
  users = [],
  currentUser = null,
  mode = "create",
}) => {
  const isAdmin = currentUser?.role === "admin";
  const [loading, setLoading] = useState(false);
  const toast = useNotify();
  const isViewMode = mode === "view";

  const initialFormData = useMemo(
    () => ({
      accountRole: "customer",
      accountType: "prepaid",
      accountStatus: "active",
      accountId: "",
      customerauthenticationType: "ip",
      customerauthenticationValue: [],
      vendorauthenticationType: "ip",
      vendorauthenticationValue: [],
      customerCode: "",
      vendorCode: "",
      gatewayId: "",
      productId: "",
      accountName: "",
      accountOwner: "",
      ownership: "None",
      contactPerson: "",
      contactPersonEmail: "",
      contactPersonPhone: "",
      phone: "",
      vendorFax: "",
      email: "",
      billingEmail: "",
      disputeEmail: "",
      nocEmail: "",
      soaEmail: "",
      ratesEmails: "",
      billingEmails: "",
      disputeEmails: "",
      nocEmails: "",
      syncContactEmailsWithRates: false,
      active: true,
      vatNumber: "",
      verificationStatus: "pending",
      resellerAccount: false,
      reseller: "",
      currency: "USD",
      nominalCode: "",
      originalCreditLimit: 1000.0,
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
      country: "",
      countryCode: "",
      customerLastBillingDate: "",
      customerNextBillingDate: "",
      billingClass: "",
      billingType: "prepaid",
      billingTimezone: "UTC",
      billingStartDate: todayLocalDate(),
      billingCycle: "monthly",
      lastbillingdate: "",
      nextbillingdate: "",
      sendInvoiceEmail: true,
      lateFeeEnabled: true,
      documents: [],
      customerTrunks: [],
      vendorTrunks: [],
    }),
    [],
  );

  const [formData, setFormData] = useState(initialFormData);
  const [documentTitle, setDocumentTitle] = useState("");
  const [documentFile, setDocumentFile] = useState(null);
  const [pendingDocuments, setPendingDocuments] = useState([]);
  const [documentBusy, setDocumentBusy] = useState(false);
  const createDraftBaselineRef = useRef(null);
  const [billingClassOptions, setBillingClassOptions] = useState([]);

  // ── Validation UX state ─────────────────────────────────────────────────────
  // activeTab is controlled so we can auto-jump to whichever tab holds the
  // first invalid field. fieldErrors maps fieldName -> message so each
  // FormControl can render isInvalid + an inline message instead of only a toast.
  const [activeTab, setActiveTab] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});

  const [countrySearchTerm, setCountrySearchTerm] = useState("");

  const { options: countryOptions, loading: countryLoading } = useCountrySearch(
    countrySearchTerm,
    true,
  );

  const canAddDocument =
    !isViewMode && documentTitle.trim().length > 0 && !!documentFile;
  const totalDocs = (formData.documents?.length ?? 0) + pendingDocuments.length;

  useEffect(() => {
    if (!formData.syncContactEmailsWithRates) return;

    setFormData((fd) => ({
      ...fd,
      ...getSyncedContactEmailValues(fd.ratesEmails),
    }));
  }, [formData.ratesEmails, formData.syncContactEmailsWithRates]);

  useEffect(() => {
    let cancelled = false;

    fetchBillingClassProfiles()
      .then((profiles) => {
        if (cancelled || !Array.isArray(profiles) || profiles.length === 0)
          return;

        const normalizedOptions = profiles
          .map((profile) => {
            const tag = String(profile?.tag || "")
              .trim()
              .toLowerCase();
            if (!tag) return null;
            return {
              tag,
              displayName:
                String(
                  profile?.displayName || profile?.companyName || tag,
                ).trim() || tag,
            };
          })
          .filter(Boolean);

        if (!normalizedOptions.length) return;

        setBillingClassOptions(normalizedOptions);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const savedCountryLabel = useMemo(
    () => buildCountryLabel(formData.country, formData.countryCode),
    [formData.country, formData.countryCode],
  );

  const countryOptionLabels = useMemo(
    () =>
      countryOptions.map((item) =>
        buildCountryLabel(item.country_name, item.code),
      ),
    [countryOptions],
  );

  const normalizeListToInput = (value) => {
    if (Array.isArray(value))
      return value
        .map((v) => String(v).trim())
        .filter(Boolean)
        .join(", ");
    if (typeof value === "string") return value;
    return "";
  };

  const splitEmailList = (value = "") => {
    if (Array.isArray(value))
      return value.map((item) => String(item).trim()).filter(Boolean);
    return String(value)
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
  };

  const firstEmailFromList = (value = "") => splitEmailList(value)[0] ?? "";

  const getSyncedContactEmailValues = (ratesValue = "") => {
    const normalizedRates = normalizeListToInput(ratesValue);
    const primaryRateEmail = firstEmailFromList(normalizedRates);

    return {
      billingEmails: normalizedRates,
      billingEmail: primaryRateEmail,
      disputeEmails: normalizedRates,
      disputeEmail: primaryRateEmail,
      nocEmails: normalizedRates,
      nocEmail: primaryRateEmail,
      soaEmail: primaryRateEmail,
    };
  };

  const normalizeAuthValues = (value) => {
    if (Array.isArray(value))
      return [
        ...new Set(value.map((item) => String(item).trim()).filter(Boolean)),
      ];
    if (typeof value === "string" && value.trim()) {
      const trimmed = value.trim();
      if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed))
            return [
              ...new Set(
                parsed.map((item) => String(item).trim()).filter(Boolean),
              ),
            ];
        } catch {
          /* fall through */
        }
      }
      return [
        ...new Set(
          trimmed
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ];
    }
    return [];
  };

  const normalizeDocuments = (input) => {
    if (!Array.isArray(input)) return [];
    return input
      .map((doc) => {
        if (!doc || typeof doc !== "object") return null;
        const title = String(doc.title || "").trim();
        const filePath = String(doc.filePath || "").trim();
        if (!title || !filePath) return null;
        return {
          id: String(
            doc.id || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          ),
          title,
          filePath,
          originalName:
            String(doc.originalName || "").trim() || filePath.split("/").pop(),
          uploadedAt: doc.uploadedAt ?? null,
        };
      })
      .filter(Boolean);
  };

  const sanitizeFormShape = useCallback(
    (data) => {
      const safe = { ...data };
      Object.keys(initialFormData).forEach((key) => {
        const init = initialFormData[key];
        const curr = safe[key];
        if (typeof init === "string" && (curr === null || curr === undefined))
          safe[key] = "";
        if (typeof init === "number") {
          const n = Number(curr);
          safe[key] = Number.isFinite(n) ? n : init;
        }
        if (typeof init === "boolean" && typeof curr !== "boolean")
          safe[key] = init;
      });
      return safe;
    },
    [initialFormData],
  );

  const addDays = (dateStr, days) => {
    const d = parseLocalDate(dateStr);
    if (!d) return null;
    d.setDate(d.getDate() + Number(days));
    return formatLocalDate(d);
  };

  const calculateNextBillingDate = (lastBillingDateStr, billingCycle) => {
    if (!lastBillingDateStr || !billingCycle) return null;
    const last = parseLocalDate(lastBillingDateStr);
    if (!last) return null;

    switch (billingCycle) {
      case "daily":
        return addDays(lastBillingDateStr, 1);

      case "weekly": {
        const day = last.getDay();
        const daysToSunday = day === 0 ? 0 : 7 - day;
        return addDays(lastBillingDateStr, daysToSunday + 1);
      }

      case "monthly": {
        return formatLocalDate(
          new Date(last.getFullYear(), last.getMonth() + 1, 1),
        );
      }

      case "biweekly": {
        const day = last.getDate();

        if (day <= 15) {
          const dt = new Date(last.getFullYear(), last.getMonth(), 15);
          dt.setDate(dt.getDate() + 1);
          return formatLocalDate(dt);
        }

        if (day === 16) {
          const dt = new Date(last.getFullYear(), last.getMonth() + 1, 0);
          dt.setDate(dt.getDate() + 1);
          return formatLocalDate(dt);
        }

        if (day < 16) {
          const dt = new Date(last.getFullYear(), last.getMonth(), 15);
          dt.setDate(dt.getDate() + 1);
          return formatLocalDate(dt);
        }

        const dt = new Date(last.getFullYear(), last.getMonth() + 1, 0);
        dt.setDate(dt.getDate() + 1);
        return formatLocalDate(dt);
      }

      case "quarterly": {
        const month = last.getMonth();
        const quarterEndMonth = Math.floor(month / 3) * 3 + 2;
        const currentQuarterEnd = new Date(
          last.getFullYear(),
          quarterEndMonth + 1,
          0,
        );
        const nextQuarterStart = new Date(
          currentQuarterEnd.getFullYear(),
          currentQuarterEnd.getMonth() + 1,
          1,
        );
        return formatLocalDate(nextQuarterStart);
      }

      case "annually": {
        return formatLocalDate(new Date(last.getFullYear() + 1, 0, 1));
      }

      default:
        return null;
    }
  };

  const getInitialLastBillingDate = (billingCycle, referenceDateStr) => {
    const ref = referenceDateStr
      ? parseLocalDate(referenceDateStr)
      : new Date();
    if (!ref) return null;

    switch (billingCycle) {
      case "monthly": {
        return formatLocalDate(new Date(ref.getFullYear(), ref.getMonth(), 1));
      }

      case "weekly": {
        const d = new Date(ref);
        const day = d.getDay();
        const offsetToMonday = day === 0 ? -6 : 1 - day;
        const prevMonday = new Date(d);
        prevMonday.setDate(d.getDate() + offsetToMonday);
        return formatLocalDate(prevMonday);
      }

      case "biweekly": {
        const day = ref.getDate();
        return day <= 15
          ? formatLocalDate(new Date(ref.getFullYear(), ref.getMonth(), 1))
          : formatLocalDate(new Date(ref.getFullYear(), ref.getMonth(), 16));
      }

      case "quarterly": {
        const month = ref.getMonth();
        const q = Math.floor(month / 3);
        const prevQuarterEnd = new Date(ref.getFullYear(), q * 3, 0);
        return formatLocalDate(prevQuarterEnd);
      }

      case "annually": {
        return formatLocalDate(new Date(ref.getFullYear() - 1, 11, 31));
      }

      case "daily": {
        return formatLocalDate(
          new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 1),
        );
      }

      default:
        return null;
    }
  };

  const buildBillingDateDefaults = (
    billingCycle,
    referenceDateStr,
    accountRole,
  ) => {
    const lastBillingDate = getInitialLastBillingDate(
      billingCycle,
      referenceDateStr,
    );
    const nextBillingDate = lastBillingDate
      ? calculateNextBillingDate(lastBillingDate, billingCycle)
      : "";

    return {
      lastbillingdate: lastBillingDate || "",
      nextbillingdate: nextBillingDate || "",
      customerLastBillingDate: lastBillingDate || "",
      customerNextBillingDate: nextBillingDate || "",
    };
  };

  // ── Reset on mount / customer change ─────────────────────────────────────────
  // The parent (Accounts.jsx) remounts this panel with a fresh `key` whenever
  // it switches between create/edit/view or a different account, so this only
  // needs to run once per mount rather than being gated on a modal's isOpen.
  useEffect(() => {
    if (selectedCustomer) {
      createDraftBaselineRef.current = null;
      const merged = sanitizeFormShape({
        ...initialFormData,
        ...selectedCustomer,
      });
      const normalizedCreditLimit = Number(merged.originalCreditLimit ?? 0);

      const storedCountryName = merged.country || "";
      const storedCountryCode = merged.countryCode || "";

      setFormData({
        ...merged,
        balance: Number(merged.balance ?? 0),
        originalCreditLimit:
          merged.billingType === "postpaid" ? normalizedCreditLimit : 0,
        country: storedCountryName,
        countryCode: storedCountryCode,
        customerauthenticationValue: normalizeAuthValues(
          merged.customerauthenticationValue,
        ),
        vendorauthenticationValue: normalizeAuthValues(
          merged.vendorauthenticationValue,
        ),
        ratesEmails: normalizeListToInput(merged.ratesEmails),
        billingEmails: normalizeListToInput(
          merged.billingEmails || merged.billingEmail,
        ),
        disputeEmails: normalizeListToInput(
          merged.disputeEmails || merged.disputeEmail,
        ),
        nocEmails: normalizeListToInput(merged.nocEmails || merged.nocEmail),
        documents: normalizeDocuments(merged.documents),
        customerTrunks: normalizeTrunks(merged.customerTrunks || []),
        vendorTrunks: normalizeTrunks(merged.vendorTrunks || []),
        billingStartDate:
          merged.billingStartDate || initialFormData.billingStartDate,
        lastbillingdate: merged.lastbillingdate || "",
        nextbillingdate: merged.nextbillingdate || "",
        accountOwner:
          selectedCustomer.accountOwner || selectedCustomer.owner?.id || "",
      });

      setCountrySearchTerm(storedCountryName);
    } else {
      const baseFormData = {
        ...initialFormData,
      };
      if (!isAdmin && currentUser?.id) {
        baseFormData.accountOwner = String(currentUser.id);
      }
      createDraftBaselineRef.current = { ...baseFormData, documents: [] };

      const draft = loadAccountDraft();
      const draftData =
        draft?.data && typeof draft.data === "object" ? draft.data : null;

      if (draftData) {
        const merged = sanitizeFormShape({ ...baseFormData, ...draftData });
        setFormData({
          ...merged,
          customerauthenticationValue: normalizeAuthValues(
            merged.customerauthenticationValue,
          ),
          vendorauthenticationValue: normalizeAuthValues(
            merged.vendorauthenticationValue,
          ),
          ratesEmails: normalizeListToInput(merged.ratesEmails),
          billingEmails: normalizeListToInput(
            merged.billingEmails || merged.billingEmail,
          ),
          disputeEmails: normalizeListToInput(
            merged.disputeEmails || merged.disputeEmail,
          ),
          nocEmails: normalizeListToInput(merged.nocEmails || merged.nocEmail),
          documents: [],
          customerTrunks: normalizeTrunks(merged.customerTrunks || []),
          vendorTrunks: normalizeTrunks(merged.vendorTrunks || []),
        });
        setCountrySearchTerm(String(merged.country || ""));
        toast({
          title: "Draft restored",
          description: "Loaded your saved account draft.",
          status: "info",
          duration: 2200,
          isClosable: true,
        });
      } else {
        setFormData({
          ...baseFormData,
          ...buildBillingDateDefaults(
            baseFormData.billingCycle,
            baseFormData.billingStartDate,
            baseFormData.accountRole,
          ),
        });
        setCountrySearchTerm("");
      }
    }

    setPendingDocuments([]);
    setDocumentTitle("");
    setDocumentFile(null);
    setFieldErrors({});
    setActiveTab(0);
  }, [selectedCustomer]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Next billing date auto-calc ──────────────────────────────────────────────
  useEffect(() => {
    const { lastbillingdate, customerLastBillingDate, billingCycle } = formData;
    if (!billingCycle) return;

    const computeNext = (lastDate) =>
      lastDate ? calculateNextBillingDate(lastDate, billingCycle) || "" : "";

    const updates = {};
    const nextMain = computeNext(lastbillingdate);
    if (nextMain && nextMain !== formData.nextbillingdate)
      updates.nextbillingdate = nextMain;

    const nextCustomer = computeNext(customerLastBillingDate);
    if (nextCustomer && nextCustomer !== formData.customerNextBillingDate)
      updates.customerNextBillingDate = nextCustomer;

    if (Object.keys(updates).length > 0)
      setFormData((fd) => ({ ...fd, ...updates }));
  }, [
    formData.lastbillingdate,
    formData.customerLastBillingDate,
    formData.vendorLastBillingDate,
    formData.billingCycle,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Field error helper ───────────────────────────────────────────────────────
  // Clears a single field's error the moment the user edits it, so the red
  // outline / message disappears as soon as they start fixing it instead of
  // only after the next Save attempt.
  const clearFieldError = useCallback((field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const handleCountryInputChange = useCallback(
    (e) => {
      const raw = typeof e === "string" ? e : (e?.target?.value ?? "");
      setCountrySearchTerm(raw);

      if (!raw.trim()) {
        setFormData((fd) => ({ ...fd, country: "", countryCode: "" }));
      }
      clearFieldError("countryCode");
    },
    [clearFieldError],
  );

  const handleCountrySelect = useCallback(
    (eventOrValue) => {
      const selectedLabel =
        typeof eventOrValue === "string"
          ? eventOrValue
          : (eventOrValue?.target?.value ?? eventOrValue?.value ?? "");

      if (!selectedLabel) return;

      const matched = countryOptions.find(
        (item) =>
          buildCountryLabel(item.country_name, item.code) === selectedLabel,
      );

      if (!matched) {
        return;
      }

      setFormData((fd) => ({
        ...fd,
        country: matched.country_name,
        countryCode: matched.code,
      }));

      setCountrySearchTerm(matched.country_name);
      clearFieldError("countryCode");
    },
    [countryOptions, clearFieldError],
  );

  // ── Document handlers ────────────────────────────────────────────────────────
  const handleAddDocument = async () => {
    if (!canAddDocument || documentBusy) return;
    const title = documentTitle.trim();

    if (!selectedCustomer?.id) {
      setPendingDocuments((prev) => [
        ...prev,
        {
          id: `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          title,
          file: documentFile,
          originalName: documentFile.name,
        },
      ]);
      setDocumentTitle("");
      setDocumentFile(null);
      toast({
        title: "Document queued",
        description: "It will be uploaded after the account is saved.",
        status: "success",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    setDocumentBusy(true);
    try {
      const result = await uploadAccountDocument(selectedCustomer.id, {
        title,
        file: documentFile,
      });
      setFormData((prev) => ({
        ...prev,
        documents: normalizeDocuments(result?.documents ?? prev.documents),
      }));
      setDocumentTitle("");
      setDocumentFile(null);
      toast({
        title: "Document uploaded",
        status: "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "Failed to upload document",
        description: error.message,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setDocumentBusy(false);
    }
  };

  const handleRemoveDocument = async (documentId, isPending = false) => {
    if (isViewMode || documentBusy) return;
    if (isPending) {
      setPendingDocuments((prev) => prev.filter((d) => d.id !== documentId));
      return;
    }
    if (!selectedCustomer?.id) return;
    setDocumentBusy(true);
    try {
      const result = await deleteAccountDocument(
        selectedCustomer.id,
        documentId,
      );
      setFormData((prev) => ({
        ...prev,
        documents: normalizeDocuments(result?.documents ?? []),
      }));
      toast({
        title: "Document removed",
        status: "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "Failed to remove document",
        description: error.message,
        status: "error",
        duration: 3500,
        isClosable: true,
      });
    } finally {
      setDocumentBusy(false);
    }
  };

  const handleDownloadDocument = async (doc) => {
    if (documentBusy || !selectedCustomer?.id) return;
    setDocumentBusy(true);
    try {
      await downloadAccountDocument(
        selectedCustomer.id,
        doc.id,
        doc.originalName || doc.filePath.split("/").pop(),
      );
      toast({
        title: "Download started",
        status: "success",
        duration: 2000,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "Failed to download document",
        description: error.message,
        status: "error",
        duration: 3500,
        isClosable: true,
      });
    } finally {
      setDocumentBusy(false);
    }
  };

  const handleAddCustomerTrunk = () => {
    setFormData((fd) => ({
      ...fd,
      customerTrunks: [...(fd.customerTrunks || []), { name: "", prefix: "" }],
    }));
  };

  const handleUpdateCustomerTrunk = (index, key, value) => {
    setFormData((fd) => {
      const next = Array.isArray(fd.customerTrunks)
        ? [...fd.customerTrunks]
        : [];
      next[index] = { ...(next[index] || {}), [key]: value };
      return { ...fd, customerTrunks: next };
    });
  };

  const handleRemoveCustomerTrunk = (index) => {
    setFormData((fd) => ({
      ...fd,
      customerTrunks: (fd.customerTrunks || []).filter((_, i) => i !== index),
    }));
  };

  const handleAddVendorTrunk = () => {
    setFormData((fd) => ({
      ...fd,
      vendorTrunks: [...(fd.vendorTrunks || []), { name: "", prefix: "" }],
    }));
  };

  const handleUpdateVendorTrunk = (index, key, value) => {
    setFormData((fd) => {
      const next = Array.isArray(fd.vendorTrunks) ? [...fd.vendorTrunks] : [];
      next[index] = { ...(next[index] || {}), [key]: value };
      return { ...fd, vendorTrunks: next };
    });
  };

  const handleRemoveVendorTrunk = (index) => {
    setFormData((fd) => ({
      ...fd,
      vendorTrunks: (fd.vendorTrunks || []).filter((_, i) => i !== index),
    }));
  };

  // ── Options ──────────────────────────────────────────────────────────────────
  const accountRoleOptions = [
    { value: "customer", label: "Customer" },
    { value: "vendor", label: "Vendor" },
    { value: "both", label: "Bilateral" },
  ];
  const statusOptions = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
  ];
  const authTypeOptions = [
    { value: "ip", label: "IP Address", description: "Match by source IP" },
    {
      value: "custom",
      label: "Custom Field",
      description: "Match by custom field",
    },
  ];
  const trunkColumns = formData.accountRole === "both" ? 2 : 1;

  // ── Validation ───────────────────────────────────────────────────────────────
  // Returns an object keyed by field name -> error message (instead of a flat
  // array) so every FormControl can look up its own error and render it
  // in-place, and so the Save handler knows exactly which tab/field to jump to.
  const validateForm = () => {
    const fieldErrs = {};
    const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    const addError = (field, message) => {
      if (!fieldErrs[field]) fieldErrs[field] = message;
    };

    const validateEmailList = (rawValue, field, label, required = false) => {
      const emails = splitEmailList(rawValue);
      if (required && emails.length === 0) {
        addError(field, `${label} is required`);
        return;
      }
      const invalid = emails.filter((e) => !emailRx.test(e));
      if (invalid.length > 0) {
        addError(
          field,
          `${label} contains invalid email(s): ${invalid.join(", ")}`,
        );
      }
    };

    if (!formData.accountName?.trim())
      addError("accountName", "Account name is required");

    if (!formData.email?.trim()) {
      addError("email", "Email is required");
    } else if (!emailRx.test(formData.email)) {
      addError("email", "Invalid email format");
    }

    if (
      formData.contactPersonEmail?.trim() &&
      !emailRx.test(formData.contactPersonEmail)
    ) {
      addError("contactPersonEmail", "Contact person email is invalid");
    }

    validateEmailList(
      formData.ratesEmails,
      "ratesEmails",
      "Rates emails",
      true,
    );
    validateEmailList(
      formData.billingEmails,
      "billingEmails",
      "Billing emails",
      true,
    );
    validateEmailList(
      formData.disputeEmails,
      "disputeEmails",
      "Dispute emails",
      true,
    );
    validateEmailList(formData.nocEmails, "nocEmails", "NOC emails", true);

    if (users.length > 0 && !formData.accountOwner)
      addError("accountOwner", "Account owner is required");
    if (!formData.billingStartDate)
      addError("billingStartDate", "Billing Start Date is required");

    if (!String(formData.billingClass || "").trim())
      addError("billingClass", "Billing Class is required");

    if (!formData.countryCode)
      addError(
        "countryCode",
        "Country is required — please select from the list",
      );

    if (
      formData.accountRole === "customer" ||
      formData.accountRole === "both"
    ) {
      const customerAuthValues = normalizeAuthValues(
        formData.customerauthenticationValue,
      );
      if (!formData.customerauthenticationType)
        addError(
          "customerauthenticationType",
          "Customer authentication type is required",
        );
      if (customerAuthValues.length === 0)
        addError(
          "customerauthenticationValue",
          "Customer authentication value is required",
        );
    }
    if (formData.accountRole === "vendor" || formData.accountRole === "both") {
      const vendorAuthValues = normalizeAuthValues(
        formData.vendorauthenticationValue,
      );
      if (!formData.vendorauthenticationType)
        addError(
          "vendorauthenticationType",
          "Vendor authentication type is required",
        );
      if (vendorAuthValues.length === 0)
        addError(
          "vendorauthenticationValue",
          "Vendor authentication value is required",
        );
    }

    return fieldErrs;
  };

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (isViewMode) return;
    const errors = validateForm();
    const errorFields = Object.keys(errors);

    if (errorFields.length > 0) {
      setFieldErrors(errors);

      // Jump to whichever tab holds the first invalid field, then scroll to
      // and focus that exact input so the user isn't left guessing.
      const firstField = errorFields[0];
      const targetTab = FIELD_TAB[firstField] ?? 0;
      setActiveTab(targetTab);

      setTimeout(() => {
        const el = document.getElementById(`field-${firstField}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          if (typeof el.focus === "function") el.focus();
        }
      }, 150);

      toast({
        title: `Validation Error — ${errorFields.length} field${errorFields.length > 1 ? "s" : ""} need attention`,
        description: errorFields
          .map((f) => `${FIELD_LABELS[f] || f}: ${errors[f]}`)
          .join(" • "),
        status: "error",
        duration: 7000,
        isClosable: true,
      });
      return;
    }

    setFieldErrors({});

    setLoading(true);
    try {
      const nBilling = splitEmailList(
        formData.billingEmails || formData.billingEmail,
      ).join(", ");
      const nDispute = splitEmailList(
        formData.disputeEmails || formData.disputeEmail,
      ).join(", ");
      const nNoc = splitEmailList(formData.nocEmails || formData.nocEmail).join(
        ", ",
      );
      const nRates = splitEmailList(formData.ratesEmails).join(", ");
      const syncedContactEmails = formData.syncContactEmailsWithRates
        ? getSyncedContactEmailValues(formData.ratesEmails)
        : {};

      const sanitizedData = {
        ...formData,
        ...syncedContactEmails,
        country: (formData.countryCode || formData.country || "").trim(),
        countryCode: (formData.countryCode || "").trim(),
        ratesEmails: splitEmailList(nRates),
        billingEmails: splitEmailList(nBilling),
        disputeEmails: splitEmailList(nDispute),
        nocEmails: splitEmailList(nNoc),
        billingEmail:
          firstEmailFromList(nBilling) || formData.billingEmail || "",
        disputeEmail:
          firstEmailFromList(nDispute) || formData.disputeEmail || "",
        nocEmail: firstEmailFromList(nNoc) || formData.nocEmail || "",
        customerauthenticationValue: normalizeAuthValues(
          formData.customerauthenticationValue,
        ),
        vendorauthenticationValue: normalizeAuthValues(
          formData.vendorauthenticationValue,
        ),
        documents: normalizeDocuments(formData.documents),
        customerTrunks: normalizeTrunks(formData.customerTrunks),
        vendorTrunks: normalizeTrunks(formData.vendorTrunks),
        lastbillingdate: formData.lastbillingdate || null,
        nextbillingdate: formData.nextbillingdate || null,
        billingClass: String(formData.billingClass || "").trim(),
      };

      const normalizedCreditLimit = Number(
        sanitizedData.originalCreditLimit ?? 0,
      );
      sanitizedData.originalCreditLimit =
        sanitizedData.billingType === "postpaid" ? normalizedCreditLimit : 0;
      sanitizedData.balance = Number(sanitizedData.balance ?? 0);

      [
        "ratesMobileNumber",
        "billingPhoneNumbers",
        "disputePhoneNumber",
        "nocPhoneNumbers",
        "carrierType",
        "syncContactEmailsWithRates",
      ].forEach((k) => delete sanitizedData[k]);

      if (sanitizedData.lastbillingdate && sanitizedData.billingCycle) {
        sanitizedData.nextbillingdate =
          calculateNextBillingDate(
            sanitizedData.lastbillingdate,
            sanitizedData.billingCycle,
          ) || sanitizedData.nextbillingdate;
      }
      const custNext = calculateNextBillingDate(
        sanitizedData.customerLastBillingDate,
        sanitizedData.billingCycle,
      );
      if (custNext) sanitizedData.customerNextBillingDate = custNext;

      const savedAccount = selectedCustomer
        ? await updateCustomer(selectedCustomer.id, sanitizedData)
        : await createCustomer(sanitizedData);

      if (
        !selectedCustomer &&
        pendingDocuments.length > 0 &&
        savedAccount?.id
      ) {
        const failed = [];
        for (const pending of pendingDocuments) {
          try {
            await uploadAccountDocument(savedAccount.id, {
              title: pending.title,
              file: pending.file,
            });
          } catch (err) {
            failed.push(`${pending.title}: ${err.message}`);
          }
        }
        if (failed.length > 0) {
          toast({
            title: "Some documents failed to upload",
            description: failed.join(" | "),
            status: "warning",
            duration: 6000,
            isClosable: true,
          });
        }
      }

      toast({
        title: selectedCustomer ? "Account updated" : "Account created",
        description: `${formData.accountName} has been ${selectedCustomer ? "updated" : "created"} successfully.`,
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      if (!selectedCustomer) clearAccountDraft();

      onSuccess?.();
    } catch (error) {
      toast({
        title: "Error saving account",
        description: error.message,
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  // ── Account role change ──────────────────────────────────────────────────────
  const handleAccountRoleChange = (role) => {
    setFormData((fd) => {
      const nextState = {
        ...fd,
        accountRole: role,
      };

      if (!selectedCustomer) {
        return {
          ...nextState,
          ...buildBillingDateDefaults(
            nextState.billingCycle,
            nextState.billingStartDate,
            role,
          ),
        };
      }

      return nextState;
    });
  };

  const stickyTabListBg = useColorModeValue("white", "gray.800");
  const canUseDraft = !isViewMode && !selectedCustomer;

  const hasDraftableChanges = useMemo(() => {
    if (!canUseDraft || !createDraftBaselineRef.current) return false;
    const normalize = (value) => ({ ...value, documents: [] });

    try {
      return (
        JSON.stringify(normalize(formData)) !==
        JSON.stringify(normalize(createDraftBaselineRef.current))
      );
    } catch {
      return false;
    }
  }, [canUseDraft, formData]);

  const showDraftActions = canUseDraft && hasDraftableChanges;

  const handleSaveDraft = useCallback(() => {
    if (!showDraftActions) return;

    persistAccountDraft({
      savedAt: new Date().toISOString(),
      data: {
        ...formData,
        documents: [],
      },
    });

    toast({
      title: "Draft saved",
      description: "Your progress is saved locally.",
      status: "success",
      duration: 2200,
      isClosable: true,
    });
  }, [formData, showDraftActions, toast]);

  const handleClearDraft = useCallback(() => {
    clearAccountDraft();
    if (!canUseDraft) return;

    const resetData = {
      ...initialFormData,
    };

    createDraftBaselineRef.current = {
      ...resetData,
      documents: [],
    };

    setFormData(resetData);
    setCountrySearchTerm("");
    setPendingDocuments([]);
    setDocumentTitle("");
    setDocumentFile(null);
    setFieldErrors({});

    toast({
      title: "Draft cleared",
      description: "Saved draft removed.",
      status: "info",
      duration: 2000,
      isClosable: true,
    });
  }, [canUseDraft, initialFormData, toast]);

  const accountIcon = useBreakpointValue({
    base: null,
    md: <FiUser />,
  });

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <Box>
      {/* Header — plain page-style header, not a modal banner */}
      <Flex align="center" gap={3} mb={5}>
        <IconButton
          aria-label="Back to accounts"
          icon={<FiArrowLeft />}
          size="sm"
          variant="ghost"
          color="blue.700"
          isDisabled={loading}
          onClick={() => !loading && onCancel?.()}
        />
        <VStack align="start" spacing={0}>
          <Heading size="md" fontWeight="600" color="blue.700">
            {isViewMode
              ? "View Account Details"
              : selectedCustomer
                ? "Edit Account"
                : "Create Account"}
            {formData.accountName ? ` — ${formData.accountName}` : ""}
          </Heading>
          {selectedCustomer && (
            <Text fontSize="sm" color="gray.500">
              Account ID: {selectedCustomer.accountId}
            </Text>
          )}
        </VStack>
      </Flex>

      <Box>
        <VStack spacing={6} align="stretch" pb={4}>
          <Tabs
            variant="line"
            colorScheme="blue"
            isFitted
            index={activeTab}
            onChange={setActiveTab}
          >
            <TabList
              position="sticky"
              zIndex={1}
              top={0}
              bg={stickyTabListBg}
              borderBottom="1px"
              borderColor="gray.200"
            >
              <Tab>
                Basic Info.
                {[
                  "accountName",
                  "email",
                  "contactPersonEmail",
                  "ratesEmails",
                  "billingEmails",
                  "disputeEmails",
                  "nocEmails",
                  "accountOwner",
                  "countryCode",
                ].some((f) => fieldErrors[f]) && (
                  <Badge
                    ml={2}
                    colorScheme="red"
                    borderRadius="full"
                    fontSize="9px"
                  >
                    !
                  </Badge>
                )}
              </Tab>
              <Tab>
                Billing &amp; Auth.
                {[
                  "billingStartDate",
                  "billingClass",
                  "customerauthenticationType",
                  "customerauthenticationValue",
                  "vendorauthenticationType",
                  "vendorauthenticationValue",
                ].some((f) => fieldErrors[f]) && (
                  <Badge
                    ml={2}
                    colorScheme="red"
                    borderRadius="full"
                    fontSize="9px"
                  >
                    !
                  </Badge>
                )}
              </Tab>
              <Tab>Documents</Tab>
            </TabList>

            <Box
              as="fieldset"
              disabled={isViewMode}
              border="0"
              p={0}
              m={0}
              minW="100%"
            >
              <TabPanels>
                {/* ── Tab 1: Account Information ── */}
                <TabPanel>
                  <VStack spacing={4} align="stretch">
                    <Box>
                      <Heading size="sm" mb={2}>
                        Account Information
                      </Heading>
                      <SimpleGrid
                        columns={{ base: 1, md: 2, lg: 4 }}
                        spacing={4}
                      >
                        <FormControl isRequired>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Account Role
                          </FormLabel>
                          <Select
                            value={formData.accountRole}
                            onChange={(e) =>
                              handleAccountRoleChange(e.target.value)
                            }
                            isDisabled={!!selectedCustomer || isViewMode}
                          >
                            {accountRoleOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </Select>
                          <FormHelperText>
                            Determines billing and CDR mapping
                          </FormHelperText>
                        </FormControl>

                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Billing Type
                          </FormLabel>
                          <Select
                            value={formData.billingType}
                            onChange={(e) =>
                              setFormData((fd) => {
                                const billingType = e.target.value;
                                if (billingType === "prepaid") {
                                  return {
                                    ...fd,
                                    billingType,
                                    originalCreditLimit: 0,
                                  };
                                }
                                const syncedLimit = Number(
                                  fd.originalCreditLimit ?? 0,
                                );
                                return {
                                  ...fd,
                                  billingType,
                                  originalCreditLimit: Number.isFinite(
                                    syncedLimit,
                                  )
                                    ? syncedLimit
                                    : 0,
                                };
                              })
                            }
                            isDisabled={isViewMode}
                          >
                            <option value="prepaid">Prepaid</option>
                            <option value="postpaid">Postpaid</option>
                          </Select>
                        </FormControl>

                        <FormControl
                          isRequired
                          isInvalid={!!fieldErrors.accountName}
                        >
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Account Name
                          </FormLabel>
                          <Input
                            id="field-accountName"
                            value={formData.accountName}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                accountName: e.target.value,
                              }));
                              clearFieldError("accountName");
                            }}
                            placeholder="Company Name"
                            isDisabled={isViewMode}
                          />
                          {fieldErrors.accountName && (
                            <Text fontSize="xs" color="red.500" mt={1}>
                              {fieldErrors.accountName}
                            </Text>
                          )}
                        </FormControl>

                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Contact Person
                          </FormLabel>
                          <Input
                            value={formData.contactPerson}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                contactPerson: e.target.value,
                              }))
                            }
                            placeholder="Contact Person"
                            isDisabled={isViewMode}
                          />
                        </FormControl>

                        <FormControl
                          isInvalid={!!fieldErrors.contactPersonEmail}
                        >
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Contact Person Email
                          </FormLabel>
                          <Input
                            id="field-contactPersonEmail"
                            value={formData.contactPersonEmail}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                contactPersonEmail: e.target.value,
                              }));
                              clearFieldError("contactPersonEmail");
                            }}
                            placeholder="contact@example.com"
                            isDisabled={isViewMode}
                          />
                          {fieldErrors.contactPersonEmail && (
                            <Text fontSize="xs" color="red.500" mt={1}>
                              {fieldErrors.contactPersonEmail}
                            </Text>
                          )}
                        </FormControl>

                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Contact Person Phone
                          </FormLabel>
                          <Input
                            value={formData.contactPersonPhone}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                contactPersonPhone: e.target.value,
                              }))
                            }
                            placeholder="+1234567890"
                            isDisabled={isViewMode}
                          />
                        </FormControl>

                        <FormControl isInvalid={!!fieldErrors.accountOwner}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Account Owner
                          </FormLabel>
                          {users.length > 0 ? (
                            <Select
                              id="field-accountOwner"
                              placeholder={isAdmin ? "Select owner" : undefined}
                              value={formData.accountOwner || ""}
                              onChange={(e) => {
                                setFormData((fd) => ({
                                  ...fd,
                                  accountOwner: e.target.value,
                                }));
                                clearFieldError("accountOwner");
                              }}
                              isDisabled={isViewMode || !isAdmin}
                            >
                              {users.map((u) => (
                                <option key={u.id} value={String(u.id)}>
                                  {u.first_name} {u.last_name}
                                  {isAdmin ? ` (${u.role})` : ""}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <Input
                              id="field-accountOwner"
                              value={formData.accountOwner}
                              onChange={(e) => {
                                setFormData((fd) => ({
                                  ...fd,
                                  accountOwner: e.target.value,
                                }));
                                clearFieldError("accountOwner");
                              }}
                              placeholder="Sales Rep Name"
                              isDisabled={isViewMode || !isAdmin}
                            />
                          )}
                          {!isAdmin && (
                            <Box fontSize="xs" color="gray.500" mt={1}>
                              Assigned to you automatically
                            </Box>
                          )}
                          {fieldErrors.accountOwner && (
                            <Text fontSize="xs" color="red.500" mt={1}>
                              {fieldErrors.accountOwner}
                            </Text>
                          )}
                        </FormControl>

                        <FormControl isRequired isInvalid={!!fieldErrors.email}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Account Email
                          </FormLabel>
                          <Input
                            id="field-email"
                            type="email"
                            value={formData.email}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                email: e.target.value,
                              }));
                              clearFieldError("email");
                            }}
                            placeholder="account@example.com"
                            isDisabled={isViewMode}
                          />
                          {fieldErrors.email && (
                            <Text fontSize="xs" color="red.500" mt={1}>
                              {fieldErrors.email}
                            </Text>
                          )}
                        </FormControl>
                      </SimpleGrid>
                    </Box>

                    <Divider />

                    <Box>
                      <Heading size="sm" mb={2}>
                        Contact Information
                      </Heading>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                        <FormControl isInvalid={!!fieldErrors.ratesEmails}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Rates Emails
                          </FormLabel>
                          <Input
                            id="field-ratesEmails"
                            value={formData.ratesEmails}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                ratesEmails: e.target.value,
                              }));
                              clearFieldError("ratesEmails");
                            }}
                            placeholder="rates1@example.com, rates2@example.com"
                            isDisabled={isViewMode}
                          />
                          <FormHelperText
                            color={
                              fieldErrors.ratesEmails ? "red.500" : undefined
                            }
                          >
                            {fieldErrors.ratesEmails ||
                              "Comma-separated emails"}
                          </FormHelperText>
                        </FormControl>

                        <FormControl>
                          <HStack
                            justify="space-between"
                            align="center"
                            spacing={4}
                          >
                            <Box>
                              <FormLabel mb={0}>Same as Rates Emails</FormLabel>
                              <FormHelperText mt={1}>
                                Mirror the rates email value into all contact
                                email fields.
                              </FormHelperText>
                            </Box>
                            <Switch
                              isChecked={formData.syncContactEmailsWithRates}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setFormData((fd) => ({
                                  ...fd,
                                  syncContactEmailsWithRates: checked,
                                  ...(checked
                                    ? getSyncedContactEmailValues(
                                        fd.ratesEmails,
                                      )
                                    : {}),
                                }));
                              }}
                              isDisabled={isViewMode}
                              colorScheme="blue"
                            />
                          </HStack>
                        </FormControl>

                        <FormControl isInvalid={!!fieldErrors.billingEmails}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Billing Emails
                          </FormLabel>
                          <Input
                            id="field-billingEmails"
                            value={formData.billingEmails}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                billingEmails: e.target.value,
                              }));
                              clearFieldError("billingEmails");
                            }}
                            placeholder="billing1@example.com, billing2@example.com"
                            isDisabled={
                              isViewMode || formData.syncContactEmailsWithRates
                            }
                          />
                          <FormHelperText
                            color={
                              fieldErrors.billingEmails ? "red.500" : undefined
                            }
                          >
                            {fieldErrors.billingEmails ||
                              "Comma-separated emails"}
                          </FormHelperText>
                        </FormControl>

                        <FormControl isInvalid={!!fieldErrors.disputeEmails}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Dispute Emails
                          </FormLabel>
                          <Input
                            id="field-disputeEmails"
                            value={formData.disputeEmails}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                disputeEmails: e.target.value,
                              }));
                              clearFieldError("disputeEmails");
                            }}
                            placeholder="dispute@example.com"
                            isDisabled={
                              isViewMode || formData.syncContactEmailsWithRates
                            }
                          />
                          <FormHelperText
                            color={
                              fieldErrors.disputeEmails ? "red.500" : undefined
                            }
                          >
                            {fieldErrors.disputeEmails ||
                              "Comma-separated emails"}
                          </FormHelperText>
                        </FormControl>

                        <FormControl isInvalid={!!fieldErrors.nocEmails}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            NOC Emails
                          </FormLabel>
                          <Input
                            id="field-nocEmails"
                            value={formData.nocEmails}
                            onChange={(e) => {
                              setFormData((fd) => ({
                                ...fd,
                                nocEmails: e.target.value,
                              }));
                              clearFieldError("nocEmails");
                            }}
                            placeholder="noc@example.com"
                            isDisabled={
                              isViewMode || formData.syncContactEmailsWithRates
                            }
                          />
                          <FormHelperText
                            color={
                              fieldErrors.nocEmails ? "red.500" : undefined
                            }
                          >
                            {fieldErrors.nocEmails || "Comma-separated emails"}
                          </FormHelperText>
                        </FormControl>

                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            SOA Email
                          </FormLabel>
                          <Input
                            type="email"
                            value={formData.soaEmail}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                soaEmail: e.target.value,
                              }))
                            }
                            placeholder="soa@example.com"
                            isDisabled={
                              isViewMode || formData.syncContactEmailsWithRates
                            }
                          />
                        </FormControl>

                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Primary Phone
                          </FormLabel>
                          <Input
                            value={formData.phone}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                phone: e.target.value,
                              }))
                            }
                            placeholder="+1234567890"
                            isDisabled={isViewMode}
                          />
                        </FormControl>
                      </SimpleGrid>
                    </Box>

                    <Divider />

                    <Box>
                      <Heading size="sm" mb={4}>
                        Account Status
                      </Heading>
                      <FormControl isRequired>
                        <FormLabel
                          fontSize="xs"
                          fontWeight="600"
                          color="gray.500"
                          mb={2}
                        >
                          Account Status
                        </FormLabel>
                        <Select
                          value={formData.accountStatus}
                          onChange={(e) =>
                            setFormData((fd) => ({
                              ...fd,
                              accountStatus: e.target.value,
                              active: e.target.value === "active",
                            }))
                          }
                          isDisabled={isViewMode}
                        >
                          {statusOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>

                    <Divider />

                    <Box>
                      <Heading size="sm" mb={2}>
                        Address Information
                      </Heading>
                      <VStack spacing={3}>
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Address Line 1
                          </FormLabel>
                          <Input
                            value={formData.addressLine1}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                addressLine1: e.target.value,
                              }))
                            }
                            placeholder="Street address"
                            isDisabled={isViewMode}
                          />
                        </FormControl>
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Address Line 2
                          </FormLabel>
                          <Input
                            value={formData.addressLine2}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                addressLine2: e.target.value,
                              }))
                            }
                            placeholder="Apartment, suite, etc."
                            isDisabled={isViewMode}
                          />
                        </FormControl>
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Address Line 3
                          </FormLabel>
                          <Input
                            value={formData.addressLine3}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                addressLine3: e.target.value,
                              }))
                            }
                            placeholder="Additional address"
                            isDisabled={isViewMode}
                          />
                        </FormControl>

                        <SimpleGrid columns={2} spacing={4} w="full">
                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              City
                            </FormLabel>
                            <Input
                              value={formData.city}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  city: e.target.value,
                                }))
                              }
                              placeholder="City"
                              isDisabled={isViewMode}
                            />
                          </FormControl>
                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              State / Province
                            </FormLabel>
                            <Input
                              value={formData.state}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  state: e.target.value,
                                }))
                              }
                              placeholder="State"
                              isDisabled={isViewMode}
                            />
                          </FormControl>
                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Postal Code
                            </FormLabel>
                            <Input
                              value={formData.postalCode}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  postalCode: e.target.value,
                                }))
                              }
                              placeholder="ZIP / Postal code"
                              isDisabled={isViewMode}
                            />
                          </FormControl>

                          <FormControl
                            isRequired
                            id="field-countryCode"
                            isInvalid={!!fieldErrors.countryCode}
                          >
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Country
                            </FormLabel>
                            <SearchSelect
                              data={savedCountryLabel}
                              options={countryOptionLabels}
                              placeholder="Type to search country…"
                              disabled={isViewMode}
                              onChange={handleCountryInputChange}
                              onSelect={handleCountrySelect}
                            />
                            <FormHelperText
                              color={
                                fieldErrors.countryCode ? "red.500" : undefined
                              }
                            >
                              {fieldErrors.countryCode
                                ? fieldErrors.countryCode
                                : countryLoading
                                  ? "Searching…"
                                  : countryOptions.length > 0
                                    ? `${countryOptions.length} result(s) found`
                                    : countrySearchTerm.trim()
                                      ? "No matches — try a different term"
                                      : "Start typing to search"}
                            </FormHelperText>
                          </FormControl>
                        </SimpleGrid>
                      </VStack>
                    </Box>

                    <Divider />

                    <Box>
                      <Heading size="sm" mb={2}>
                        Localization
                      </Heading>
                      <SimpleGrid columns={2} spacing={4}>
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Timezone
                          </FormLabel>
                          <Select
                            value={formData.timezone}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                timezone: e.target.value,
                              }))
                            }
                            isDisabled
                          >
                            {[
                              "UTC",
                              "EST",
                              "CST",
                              "PST",
                              "GMT",
                              "IST",
                              "HST",
                              "AEST",
                            ].map((tz) => (
                              <option key={tz} value={tz}>
                                {tz}
                              </option>
                            ))}
                          </Select>
                        </FormControl>
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Preferred Language
                          </FormLabel>
                          <Select
                            value={formData.languages}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                languages: e.target.value,
                              }))
                            }
                            isDisabled
                          >
                            {[
                              ["en", "English"],
                              ["es", "Spanish"],
                              ["fr", "French"],
                              ["de", "German"],
                              ["it", "Italian"],
                              ["pt", "Portuguese"],
                              ["zh", "Chinese"],
                              ["ja", "Japanese"],
                              ["hi", "Hindi"],
                            ].map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </Select>
                        </FormControl>
                      </SimpleGrid>
                    </Box>

                    <Divider />

                    <Box>
                      <Heading color="gray.700" size="sm" mb={2}>
                        Financial Information
                      </Heading>
                      <SimpleGrid columns={2} spacing={4}>
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Currency
                          </FormLabel>
                          <Select
                            value={formData.currency}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                currency: e.target.value,
                              }))
                            }
                            isDisabled
                          >
                            {["USD", "EUR", "GBP", "INR", "AUD", "CAD"].map(
                              (c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ),
                            )}
                          </Select>
                        </FormControl>
                      </SimpleGrid>
                    </Box>
                  </VStack>
                </TabPanel>

                {/* ── Tab 2: Billing & Authentication ── */}
                <TabPanel>
                  <VStack spacing={4} align="stretch">
                    <Heading size="sm" mb={2}>
                      Billing Settings
                    </Heading>
                    <SimpleGrid columns={3} spacing={4}>
                      <FormControl isInvalid={!!fieldErrors.billingClass}>
                        <FormLabel
                          fontSize="xs"
                          fontWeight="600"
                          color="gray.500"
                          mb={2}
                        >
                          Billing Class
                        </FormLabel>
                        <Select
                          id="field-billingClass"
                          placeholder="Select class"
                          value={formData.billingClass}
                          onChange={(e) => {
                            setFormData((fd) => ({
                              ...fd,
                              billingClass: e.target.value,
                            }));
                            clearFieldError("billingClass");
                          }}
                          isDisabled={isViewMode}
                        >
                          {billingClassOptions.map((option) => (
                            <option key={option.tag} value={option.tag}>
                              {option.displayName}
                            </option>
                          ))}
                        </Select>
                        {fieldErrors.billingClass && (
                          <Text fontSize="xs" color="red.500" mt={1}>
                            {fieldErrors.billingClass}
                          </Text>
                        )}
                      </FormControl>

                      <FormControl>
                        <FormLabel
                          fontSize="xs"
                          fontWeight="600"
                          color="gray.500"
                          mb={2}
                        >
                          Billing Timezone
                        </FormLabel>
                        <Select value={formData.billingTimezone} isDisabled>
                          {["UTC", "EST", "PST", "IST", "GMT"].map((tz) => (
                            <option key={tz} value={tz}>
                              {tz}
                            </option>
                          ))}
                        </Select>
                      </FormControl>

                      <FormControl
                        isRequired
                        isInvalid={!!fieldErrors.billingStartDate}
                      >
                        <FormLabel
                          fontSize="xs"
                          fontWeight="600"
                          color="gray.500"
                          mb={2}
                        >
                          Billing Start Date
                        </FormLabel>
                        <Input
                          id="field-billingStartDate"
                          type="date"
                          value={formData.billingStartDate}
                          onChange={(e) => {
                            const billingStartDate = e.target.value;
                            setFormData((fd) => {
                              const nextState = { ...fd, billingStartDate };
                              if (selectedCustomer) return nextState;
                              return {
                                ...nextState,
                                ...buildBillingDateDefaults(
                                  fd.billingCycle,
                                  billingStartDate,
                                  fd.accountRole,
                                ),
                              };
                            });
                            clearFieldError("billingStartDate");
                          }}
                          isDisabled={isViewMode}
                        />
                        {fieldErrors.billingStartDate && (
                          <Text fontSize="xs" color="red.500" mt={1}>
                            {fieldErrors.billingStartDate}
                          </Text>
                        )}
                      </FormControl>

                      <FormControl isRequired>
                        <FormLabel
                          fontSize="xs"
                          fontWeight="600"
                          color="gray.500"
                          mb={2}
                        >
                          Billing Cycle
                        </FormLabel>
                        <Select
                          value={formData.billingCycle}
                          onChange={(e) => {
                            const billingCycle = e.target.value;
                            setFormData((fd) => {
                              const nextState = { ...fd, billingCycle };
                              if (selectedCustomer) return nextState;
                              return {
                                ...nextState,
                                ...buildBillingDateDefaults(
                                  billingCycle,
                                  fd.billingStartDate,
                                  fd.accountRole,
                                ),
                              };
                            });
                          }}
                          isDisabled={isViewMode}
                        >
                          {["daily", "weekly", "biweekly", "monthly"].map(
                            (c) => (
                              <option key={c} value={c}>
                                {c.charAt(0).toUpperCase() + c.slice(1)}
                              </option>
                            ),
                          )}
                        </Select>
                      </FormControl>

                      {selectedCustomer && (
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Last Billing Date
                          </FormLabel>
                          <Input
                            type="date"
                            value={formData.lastbillingdate || ""}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                lastbillingdate: e.target.value,
                              }))
                            }
                            isDisabled={isViewMode}
                          />
                        </FormControl>
                      )}
                      {formData.billingType === "postpaid" && (
                        <FormControl isDisabled={isViewMode}>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Credit Limit ($)
                          </FormLabel>
                          <NumberInput
                            value={formData.originalCreditLimit}
                            onChange={(v) => {
                              const nextLimit = parseFloat(v);
                              setFormData((fd) => ({
                                ...fd,
                                originalCreditLimit: Number.isFinite(nextLimit)
                                  ? nextLimit
                                  : 0,
                              }));
                            }}
                            min={0}
                          >
                            <NumberInputField />
                            <NumberInputStepper>
                              <NumberIncrementStepper />
                              <NumberDecrementStepper />
                            </NumberInputStepper>
                          </NumberInput>
                          <FormHelperText>
                            Maximum credit cap for postpaid. Balance can go
                            negative up to this amount.
                          </FormHelperText>
                        </FormControl>
                      )}
                    </SimpleGrid>
                    <Divider />
                    <Heading size={"sm"} mb={2}>
                      {" "}
                      Billing Dates
                    </Heading>
                    <SimpleGrid columns={1} spacing={4}>
                      {(formData.accountRole === "customer" ||
                        formData.accountRole === "both") && (
                        <SimpleGrid columns={2} spacing={4}>
                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Customer Last Billing Date
                            </FormLabel>
                            <Input
                              type="date"
                              value={formData.customerLastBillingDate || ""}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  customerLastBillingDate: e.target.value,
                                }))
                              }
                              isDisabled={isViewMode}
                            />
                          </FormControl>

                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Customer Next Billing Date
                            </FormLabel>
                            <Input
                              type="date"
                              value={formData.customerNextBillingDate || ""}
                              readOnly
                            />
                          </FormControl>
                        </SimpleGrid>
                      )}
                    </SimpleGrid>
                    <Divider />
                    <Box>
                      <Heading size="sm" mb={4}>
                        CDR Mapping Configuration
                      </Heading>

                      <SimpleGrid columns={2} spacing={6} mb={6}>
                        {(formData.accountRole === "customer" ||
                          formData.accountRole === "both") && (
                          <Box>
                            <VStack align="stretch" spacing={4}>
                              <FormControl>
                                <FormLabel
                                  fontSize="xs"
                                  fontWeight="600"
                                  color="gray.500"
                                  mb={2}
                                >
                                  Customer Code
                                </FormLabel>
                                <Input
                                  value={formData.customerCode}
                                  onChange={(e) =>
                                    setFormData((fd) => ({
                                      ...fd,
                                      customerCode: e.target.value,
                                    }))
                                  }
                                  placeholder={
                                    selectedCustomer
                                      ? "C_XXXXX"
                                      : "Generated on save"
                                  }
                                  isDisabled={isViewMode || !selectedCustomer}
                                />
                              </FormControl>

                              <FormControl
                                isRequired
                                isInvalid={
                                  !!fieldErrors.customerauthenticationType
                                }
                              >
                                <FormLabel
                                  fontSize="xs"
                                  fontWeight="600"
                                  color="gray.500"
                                  mb={2}
                                >
                                  Auth Type
                                </FormLabel>
                                <Select
                                  id="field-customerauthenticationType"
                                  value={formData.customerauthenticationType}
                                  onChange={(e) => {
                                    setFormData((fd) => ({
                                      ...fd,
                                      customerauthenticationType:
                                        e.target.value,
                                    }));
                                    clearFieldError(
                                      "customerauthenticationType",
                                    );
                                  }}
                                  isDisabled={isViewMode}
                                  _dark={{ bg: "gray.800" }}
                                >
                                  {authTypeOptions.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </Select>
                                <FormHelperText
                                  color={
                                    fieldErrors.customerauthenticationType
                                      ? "red.500"
                                      : undefined
                                  }
                                >
                                  {fieldErrors.customerauthenticationType ||
                                    authTypeOptions.find(
                                      (o) =>
                                        o.value ===
                                        formData.customerauthenticationType,
                                    )?.description}
                                </FormHelperText>
                              </FormControl>

                              <FormControl
                                isRequired
                                isInvalid={
                                  !!fieldErrors.customerauthenticationValue
                                }
                              >
                                <FormLabel
                                  fontSize="xs"
                                  fontWeight="600"
                                  color="gray.500"
                                  mb={2}
                                >
                                  Auth Value
                                </FormLabel>
                                <Input
                                  id="field-customerauthenticationValue"
                                  value={normalizeListToInput(
                                    formData.customerauthenticationValue,
                                  )}
                                  onChange={(e) => {
                                    setFormData((fd) => ({
                                      ...fd,
                                      customerauthenticationValue:
                                        e.target.value, // raw string rakho typing ke time
                                    }));
                                    clearFieldError(
                                      "customerauthenticationValue",
                                    );
                                  }}
                                  onBlur={() =>
                                    // blur pe clean + dedupe kar do
                                    setFormData((fd) => ({
                                      ...fd,
                                      customerauthenticationValue:
                                        normalizeAuthValues(
                                          fd.customerauthenticationValue,
                                        ).join(", "),
                                    }))
                                  }
                                  placeholder={
                                    formData.customerauthenticationType === "ip"
                                      ? "e.g. 1.1.1.1, 2.2.2.2"
                                      : "e.g. value1, value2"
                                  }
                                  isDisabled={isViewMode}
                                  _dark={{ bg: "gray.800" }}
                                />
                                <FormHelperText
                                  color={
                                    fieldErrors.customerauthenticationValue
                                      ? "red.500"
                                      : undefined
                                  }
                                >
                                  {fieldErrors.customerauthenticationValue ||
                                    `Comma-separated ${formData.customerauthenticationType === "ip" ? "IP addresses" : "values"}`}
                                </FormHelperText>
                              </FormControl>
                            </VStack>
                          </Box>
                        )}

                        {(formData.accountRole === "vendor" ||
                          formData.accountRole === "both") && (
                          <Box>
                            <VStack align="stretch" spacing={4}>
                              <FormControl>
                                <FormLabel
                                  fontSize="xs"
                                  fontWeight="600"
                                  color="gray.500"
                                  mb={2}
                                >
                                  Vendor Code
                                </FormLabel>
                                <Input
                                  value={formData.vendorCode}
                                  onChange={(e) =>
                                    setFormData((fd) => ({
                                      ...fd,
                                      vendorCode: e.target.value,
                                    }))
                                  }
                                  placeholder={
                                    selectedCustomer
                                      ? "P_XXXXX"
                                      : "Generated on save"
                                  }
                                  isDisabled={isViewMode || !selectedCustomer}
                                />
                              </FormControl>

                              <FormControl
                                isRequired
                                isInvalid={
                                  !!fieldErrors.vendorauthenticationType
                                }
                              >
                                <FormLabel
                                  fontSize="xs"
                                  fontWeight="600"
                                  color="gray.500"
                                  mb={2}
                                >
                                  Auth Type
                                </FormLabel>
                                <Select
                                  id="field-vendorauthenticationType"
                                  value={formData.vendorauthenticationType}
                                  onChange={(e) => {
                                    setFormData((fd) => ({
                                      ...fd,
                                      vendorauthenticationType: e.target.value,
                                    }));
                                    clearFieldError("vendorauthenticationType");
                                  }}
                                  isDisabled={isViewMode}
                                >
                                  {authTypeOptions.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </Select>
                                <FormHelperText
                                  color={
                                    fieldErrors.vendorauthenticationType
                                      ? "red.500"
                                      : undefined
                                  }
                                >
                                  {fieldErrors.vendorauthenticationType ||
                                    authTypeOptions.find(
                                      (o) =>
                                        o.value ===
                                        formData.vendorauthenticationType,
                                    )?.description}
                                </FormHelperText>
                              </FormControl>

                              <FormControl
                                isRequired
                                isInvalid={
                                  !!fieldErrors.vendorauthenticationValue
                                }
                              >
                                <FormLabel
                                  fontSize="xs"
                                  fontWeight="600"
                                  color="gray.500"
                                  mb={2}
                                >
                                  Auth Value
                                </FormLabel>
                                <Input
                                  id="field-vendorauthenticationValue"
                                  value={normalizeListToInput(
                                    formData.vendorauthenticationValue,
                                  )}
                                  onChange={(e) => {
                                    setFormData((fd) => ({
                                      ...fd,
                                      vendorauthenticationValue: e.target.value,
                                    }));
                                    clearFieldError(
                                      "vendorauthenticationValue",
                                    );
                                  }}
                                  onBlur={() =>
                                    setFormData((fd) => ({
                                      ...fd,
                                      vendorauthenticationValue:
                                        normalizeAuthValues(
                                          fd.vendorauthenticationValue,
                                        ).join(", "),
                                    }))
                                  }
                                  placeholder={
                                    formData.vendorauthenticationType === "ip"
                                      ? "e.g. 1.1.1.1, 2.2.2.2"
                                      : "e.g. value1, value2"
                                  }
                                  isDisabled={isViewMode}
                                />
                                <FormHelperText
                                  color={
                                    fieldErrors.vendorauthenticationValue
                                      ? "red.500"
                                      : undefined
                                  }
                                >
                                  {fieldErrors.vendorauthenticationValue ||
                                    `Comma-separated ${formData.vendorauthenticationType === "ip" ? "IP addresses" : "values"}`}
                                </FormHelperText>
                              </FormControl>
                            </VStack>
                          </Box>
                        )}
                      </SimpleGrid>
                    </Box>
                    {/* ── CUSTOMER TRUNKS SECTION ── */}
                    <SimpleGrid
                      columns={{ base: 1, xl: trunkColumns }}
                      spacing={6}
                    >
                      {(formData.accountRole === "customer" ||
                        formData.accountRole === "both") && (
                        <Box
                          borderWidth="1px"
                          borderRadius="lg"
                          overflow="hidden"
                        >
                          <HStack
                            px={4}
                            py={3}
                            bg="gray.50"
                            borderBottomWidth="1px"
                            borderColor="gray.200"
                            _dark={{ bg: "gray.750", borderColor: "gray.600" }}
                            justify="space-between"
                          >
                            <HStack spacing={2}>
                              <Icon
                                as={FiServer}
                                color="gray.500"
                                boxSize={4}
                              />
                              <Text fontWeight="semibold" fontSize="sm">
                                Customer Trunks
                              </Text>
                              <Badge
                                colorScheme="gray"
                                fontSize="xs"
                                borderRadius="full"
                              >
                                {(formData.customerTrunks || []).length}
                              </Badge>
                            </HStack>
                            {!isViewMode && (
                              <Button
                                size="xs"
                                leftIcon={<FiPlus size={12} />}
                                colorScheme="blue"
                                variant="ghost"
                                onClick={handleAddCustomerTrunk}
                              >
                                Add Trunk
                              </Button>
                            )}
                          </HStack>

                          {(formData.customerTrunks || []).length > 0 && (
                            <HStack
                              px={4}
                              py={2}
                              bg="gray.25"
                              borderBottomWidth="1px"
                              borderColor="gray.100"
                              _dark={{
                                bg: "gray.800",
                                borderColor: "gray.700",
                              }}
                              spacing={2}
                            >
                              <Text
                                fontSize="xs"
                                fontWeight="medium"
                                color="gray.500"
                                flex={1}
                              >
                                NAME
                              </Text>
                              <Text
                                fontSize="xs"
                                fontWeight="medium"
                                color="gray.500"
                                flex={1}
                              >
                                PREFIX
                              </Text>
                              {!isViewMode && <Box w="32px" />}
                            </HStack>
                          )}

                          <VStack
                            align="stretch"
                            spacing={0}
                            divider={<Divider />}
                          >
                            {(formData.customerTrunks || []).length === 0 ? (
                              <VStack py={8} spacing={2} color="gray.400">
                                {!isViewMode && (
                                  <Button
                                    size="sm"
                                    leftIcon={<FiPlus size={12} />}
                                    variant="outline"
                                    onClick={handleAddCustomerTrunk}
                                    colorScheme={"blue"}
                                  >
                                    Add customer trunk
                                  </Button>
                                )}
                              </VStack>
                            ) : (
                              (formData.customerTrunks || []).map((t, idx) => (
                                <HStack
                                  key={idx}
                                  px={4}
                                  py={2}
                                  spacing={2}
                                  _hover={{
                                    bg: "gray.50",
                                    _dark: { bg: "gray.750" },
                                  }}
                                  transition="background 0.15s"
                                >
                                  <Input
                                    value={t.name || ""}
                                    onChange={(e) =>
                                      handleUpdateCustomerTrunk(
                                        idx,
                                        "name",
                                        e.target.value,
                                      )
                                    }
                                    placeholder="e.g. NCLI"
                                    isDisabled={isViewMode}
                                    size="sm"
                                    variant="filled"
                                    flex={1}
                                  />
                                  <Input
                                    value={t.prefix || ""}
                                    onChange={(e) =>
                                      handleUpdateCustomerTrunk(
                                        idx,
                                        "prefix",
                                        e.target.value,
                                      )
                                    }
                                    placeholder="e.g. 100256"
                                    isDisabled={isViewMode}
                                    size="sm"
                                    variant="filled"
                                    flex={1}
                                  />
                                  {!isViewMode && (
                                    <IconButton
                                      size="sm"
                                      aria-label="Remove trunk"
                                      icon={<FiTrash2 size={13} />}
                                      variant="ghost"
                                      colorScheme="red"
                                      onClick={() =>
                                        handleRemoveCustomerTrunk(idx)
                                      }
                                    />
                                  )}
                                </HStack>
                              ))
                            )}
                          </VStack>
                        </Box>
                      )}

                      {(formData.accountRole === "vendor" ||
                        formData.accountRole === "both") && (
                        <Box
                          borderWidth="1px"
                          borderRadius="lg"
                          overflow="hidden"
                        >
                          <HStack
                            px={4}
                            py={3}
                            bg="gray.50"
                            borderBottomWidth="1px"
                            borderColor="gray.200"
                            _dark={{ bg: "gray.750", borderColor: "gray.600" }}
                            justify="space-between"
                          >
                            <HStack spacing={2}>
                              <Icon
                                as={FiServer}
                                color="gray.500"
                                boxSize={4}
                              />
                              <Text fontWeight="semibold" fontSize="sm">
                                Vendor Trunks
                              </Text>
                              <Badge
                                colorScheme="gray"
                                fontSize="xs"
                                borderRadius="full"
                              >
                                {(formData.vendorTrunks || []).length}
                              </Badge>
                            </HStack>
                            {!isViewMode && (
                              <Button
                                size="xs"
                                leftIcon={<FiPlus size={12} />}
                                colorScheme="blue"
                                variant="ghost"
                                onClick={handleAddVendorTrunk}
                              >
                                Add Trunk
                              </Button>
                            )}
                          </HStack>

                          {(formData.vendorTrunks || []).length > 0 && (
                            <HStack
                              px={4}
                              py={2}
                              bg="gray.25"
                              borderBottomWidth="1px"
                              borderColor="gray.100"
                              _dark={{
                                bg: "gray.800",
                                borderColor: "gray.700",
                              }}
                              spacing={2}
                            >
                              <Text
                                fontSize="xs"
                                fontWeight="medium"
                                color="gray.500"
                                flex={1}
                              >
                                NAME
                              </Text>
                              <Text
                                fontSize="xs"
                                fontWeight="medium"
                                color="gray.500"
                                flex={1}
                              >
                                PREFIX
                              </Text>
                              {!isViewMode && <Box w="32px" />}
                            </HStack>
                          )}

                          <VStack
                            align="stretch"
                            spacing={0}
                            divider={<Divider />}
                          >
                            {(formData.vendorTrunks || []).length === 0 ? (
                              <VStack py={8} spacing={2} color="gray.400">
                                {!isViewMode && (
                                  <Button
                                    size="sm"
                                    leftIcon={<FiPlus size={12} />}
                                    variant="outline"
                                    onClick={handleAddVendorTrunk}
                                    colorScheme={"blue"}
                                  >
                                    Add vendor trunk
                                  </Button>
                                )}
                              </VStack>
                            ) : (
                              (formData.vendorTrunks || []).map((t, idx) => (
                                <HStack
                                  key={idx}
                                  px={4}
                                  py={2}
                                  spacing={2}
                                  _hover={{
                                    bg: "gray.50",
                                    _dark: { bg: "gray.750" },
                                  }}
                                  transition="background 0.15s"
                                >
                                  <Input
                                    value={t.name || ""}
                                    onChange={(e) =>
                                      handleUpdateVendorTrunk(
                                        idx,
                                        "name",
                                        e.target.value,
                                      )
                                    }
                                    placeholder="e.g. NCLI"
                                    isDisabled={isViewMode}
                                    size="sm"
                                    variant="filled"
                                    flex={1}
                                  />
                                  <Input
                                    value={t.prefix || ""}
                                    onChange={(e) =>
                                      handleUpdateVendorTrunk(
                                        idx,
                                        "prefix",
                                        e.target.value,
                                      )
                                    }
                                    placeholder="e.g. 100256"
                                    isDisabled={isViewMode}
                                    size="sm"
                                    variant="filled"
                                    flex={1}
                                  />
                                  {!isViewMode && (
                                    <IconButton
                                      size="sm"
                                      aria-label="Remove trunk"
                                      icon={<FiTrash2 size={13} />}
                                      variant="ghost"
                                      colorScheme="red"
                                      onClick={() =>
                                        handleRemoveVendorTrunk(idx)
                                      }
                                    />
                                  )}
                                </HStack>
                              ))
                            )}
                          </VStack>
                        </Box>
                      )}
                    </SimpleGrid>
                  </VStack>
                </TabPanel>

                {/* ── Tab 3: Documents ── */}
                <TabPanel px={0} pt={4}>
                  <VStack spacing={5} align="stretch">
                    <Flex align="center" justify="space-between" px={1}>
                      <Box>
                        <HStack spacing={2} mb={1}>
                          <Box as={FiPaperclip} color="blue.500" />
                          <Text fontSize="md" fontWeight="700" color="gray.800">
                            Account Documents
                          </Text>
                          {totalDocs > 0 && (
                            <Badge
                              colorScheme="blue"
                              borderRadius="full"
                              px={2}
                            >
                              {totalDocs}
                            </Badge>
                          )}
                        </HStack>
                        <Text fontSize="sm" color="gray.500">
                          Contracts, invoices, compliance certificates and other
                          account files.
                        </Text>
                      </Box>
                    </Flex>

                    {!selectedCustomer && (
                      <HStack
                        spacing={3}
                        px={4}
                        py={3}
                        bg="blue.50"
                        border="1px solid"
                        borderColor="blue.200"
                        borderRadius="lg"
                        mx={1}
                      >
                        <Box
                          as={FiAlertCircle}
                          color="blue.500"
                          flexShrink={0}
                        />
                        <Text fontSize="sm" color="blue.600">
                          Documents added here will be uploaded once the account
                          is saved.
                        </Text>
                      </HStack>
                    )}

                    <Box
                      bg="gray.50"
                      border="1px solid"
                      borderColor="gray.200"
                      borderRadius="xl"
                      p={5}
                      mx={1}
                    >
                      <Text
                        fontSize="xs"
                        fontWeight="700"
                        color="gray.500"
                        textTransform="uppercase"
                        letterSpacing="wide"
                        mb={4}
                      >
                        Add New Document
                      </Text>
                      <SimpleGrid
                        columns={{ base: 1, md: 3 }}
                        spacing={4}
                        alignItems="end"
                      >
                        <FormControl>
                          <FormLabel
                            fontSize="sm"
                            fontWeight="600"
                            color="gray.700"
                            mb={1}
                          >
                            Document Title{" "}
                            <Text as="span" color="red.400">
                              *
                            </Text>
                          </FormLabel>
                          <Input
                            value={documentTitle}
                            onChange={(e) => setDocumentTitle(e.target.value)}
                            placeholder="e.g. Service Contract 2026"
                            isDisabled={isViewMode || documentBusy}
                            bg="white"
                            borderColor="gray.300"
                            borderRadius="lg"
                            fontSize="sm"
                            _focus={{
                              borderColor: "blue.400",
                              boxShadow: "0 0 0 3px rgba(66,153,225,0.15)",
                            }}
                          />
                        </FormControl>

                        <FormControl>
                          <FormLabel
                            fontSize="sm"
                            fontWeight="600"
                            color="gray.700"
                            mb={1}
                          >
                            File{" "}
                            <Text as="span" color="red.400">
                              *
                            </Text>
                          </FormLabel>
                          <Box
                            position="relative"
                            overflow="hidden"
                            borderWidth="2px"
                            borderStyle="dashed"
                            borderColor={documentFile ? "blue.400" : "gray.300"}
                            borderRadius="lg"
                            py={3}
                            px={4}
                            bg={documentFile ? "blue.50" : "white"}
                            transition="all 0.2s"
                            _hover={
                              !isViewMode && !documentBusy
                                ? { borderColor: "blue.400", bg: "blue.50" }
                                : {}
                            }
                            cursor={
                              isViewMode || documentBusy
                                ? "not-allowed"
                                : "pointer"
                            }
                            opacity={isViewMode || documentBusy ? 0.6 : 1}
                          >
                            <input
                              type="file"
                              onChange={(e) =>
                                setDocumentFile(e.target.files?.[0] ?? null)
                              }
                              disabled={isViewMode || documentBusy}
                              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.csv,.txt"
                              style={{
                                position: "absolute",
                                inset: 0,
                                width: "100%",
                                height: "100%",
                                opacity: 0,
                                cursor: "pointer",
                              }}
                            />
                            <HStack spacing={3} pointerEvents="none">
                              <Flex
                                align="center"
                                justify="center"
                                w={8}
                                h={8}
                                borderRadius="md"
                                bg={documentFile ? "blue.100" : "gray.100"}
                                flexShrink={0}
                              >
                                <Box
                                  as={documentFile ? FiFileText : FiUpload}
                                  color={documentFile ? "blue.500" : "gray.400"}
                                  boxSize="15px"
                                />
                              </Flex>
                              <Box minW={0}>
                                <Text
                                  fontSize="sm"
                                  fontWeight="600"
                                  isTruncated
                                  color={documentFile ? "blue.700" : "gray.600"}
                                >
                                  {documentFile
                                    ? documentFile.name
                                    : "Click to choose file"}
                                </Text>
                                <Text fontSize="xs" color="gray.400">
                                  {documentFile
                                    ? `${(documentFile.size / 1024).toFixed(1)} KB`
                                    : "PDF, Word, Excel, Image, CSV"}
                                </Text>
                              </Box>
                            </HStack>
                          </Box>
                        </FormControl>

                        <FormControl>
                          <Button
                            leftIcon={<FiUpload size={14} />}
                            colorScheme="blue"
                            onClick={handleAddDocument}
                            isLoading={documentBusy}
                            isDisabled={!canAddDocument}
                            size={"sm"}
                            borderRadius="lg"
                            fontWeight="600"
                            title={
                              !documentTitle.trim()
                                ? "Enter a document title first"
                                : !documentFile
                                  ? "Choose a file first"
                                  : undefined
                            }
                          >
                            Add Document
                          </Button>
                        </FormControl>
                      </SimpleGrid>
                    </Box>

                    <Box mx={1}>
                      {totalDocs === 0 ? (
                        <Flex
                          direction="column"
                          align="center"
                          justify="center"
                          py={10}
                          borderRadius="xl"
                          border="2px dashed"
                          borderColor="gray.200"
                          bg="gray.50"
                          gap={2}
                        >
                          <Box
                            as={FiPaperclip}
                            color="gray.300"
                            boxSize="32px"
                          />
                          <Text fontSize="sm" color="gray.400" fontWeight="500">
                            No documents attached yet
                          </Text>
                          <Text fontSize="xs" color="gray.400">
                            Use the form above to upload your first document.
                          </Text>
                        </Flex>
                      ) : (
                        <VStack spacing={2} align="stretch">
                          {(formData.documents ?? []).map((doc) => (
                            <DocumentRow
                              key={doc.id}
                              doc={doc}
                              isPending={false}
                              isViewMode={isViewMode}
                              documentBusy={documentBusy}
                              onView={() =>
                                viewAccountDocument(selectedCustomer.id, doc.id)
                              }
                              onDownload={() => handleDownloadDocument(doc)}
                              onRemove={() =>
                                handleRemoveDocument(doc.id, false)
                              }
                            />
                          ))}

                          {pendingDocuments.length > 0 && (
                            <>
                              {(formData.documents?.length ?? 0) > 0 && (
                                <Text
                                  fontSize="xs"
                                  fontWeight="700"
                                  color="blue.500"
                                  textTransform="uppercase"
                                  letterSpacing="wide"
                                  pt={2}
                                  pb={1}
                                >
                                  Queued for upload
                                </Text>
                              )}
                              {pendingDocuments.map((doc) => (
                                <DocumentRow
                                  key={doc.id}
                                  doc={doc}
                                  isPending
                                  isViewMode={isViewMode}
                                  documentBusy={documentBusy}
                                  onRemove={() =>
                                    handleRemoveDocument(doc.id, true)
                                  }
                                />
                              ))}
                            </>
                          )}
                        </VStack>
                      )}
                    </Box>
                  </VStack>
                </TabPanel>

                {/* ── Tab 4: Usage Statistics ── */}
              </TabPanels>
            </Box>
          </Tabs>
        </VStack>
      </Box>

      {/* Footer */}
      <Divider my={4} />
      <Flex
        w="100%"
        justify="space-between"
        align="center"
        flexWrap="wrap"
        gap={4}
      >
        <VStack align="start" spacing={0}>
          <Text fontWeight="600" fontSize="sm" color="gray.700">
            {formData.accountName}
          </Text>

          <Text fontSize="xs" color="gray.500">
            {selectedCustomer
              ? `Last updated ${new Date(
                  selectedCustomer.updatedAt,
                ).toLocaleDateString()}`
              : "New account"}
          </Text>
        </VStack>

        <HStack spacing={{ base: 0, md: 3 }}>
          {showDraftActions && (
            <>
              <Button
                size="sm"
                variant="ghost"
                colorScheme="red"
                onClick={handleClearDraft}
                isDisabled={loading}
              >
                Clear Draft
              </Button>

              <Button
                size="sm"
                variant="ghost"
                colorScheme="green"
                onClick={handleSaveDraft}
                isDisabled={loading}
              >
                Save Draft
              </Button>
            </>
          )}

          <Button
            size="sm"
            variant="ghost"
            color="gray.600"
            onClick={onCancel}
            isDisabled={loading}
          >
            {isViewMode ? "Close" : "Cancel"}
          </Button>

          {!isViewMode && (
            <ActionButton
              color="blue"
              leftIcon={accountIcon}
              loading={loading}
              loadingText={selectedCustomer ? "Updating..." : "Creating..."}
              onClick={handleSave}
            >
              {selectedCustomer ? "Update Account" : "Create Account"}
            </ActionButton>
          )}
        </HStack>
      </Flex>
    </Box>
  );
};

export default AccountFormPanel;
