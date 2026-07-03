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
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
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

// ─── Constants ────────────────────────────────────────────────────────────────
const DEBOUNCE_MS = 500;
const COUNTRY_FETCH_LIMIT = 50;
const ACCOUNT_DRAFT_STORAGE_KEY = "createAccountModalDraft.v1";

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
// Used in BOTH directions so the label format is defined once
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
/**
 * Returns a debounced version of the value.
 * The timer resets each time the raw value changes.
 */
function useDebounced(value, delay = DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debounced;
}

// ─── useCountrySearch hook ────────────────────────────────────────────────────
/**
 * Encapsulates all country fetching logic:
 *  - Debounced search (500 ms)
 *  - Race-condition-safe via AbortController pattern (isCancelled flag)
 *  - Only fetches when the modal is open AND the search term is non-empty
 *  - Returns { options, loading, buildLabel }
 */
function useCountrySearch(searchTerm, isOpen) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const debouncedTerm = useDebounced(searchTerm, DEBOUNCE_MS);

  useEffect(() => {
    // Guard: skip fetch when modal is closed or search is empty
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
        // Only clear options if the request was not superseded
        if (!cancelled) setOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedTerm, isOpen]);

  // Reset when modal closes
  useEffect(() => {
    if (!isOpen) {
      setOptions([]);
      setLoading(false);
    }
  }, [isOpen]);

  return { options, loading };
}

// ─── Main Modal ───────────────────────────────────────────────────────────────
const CreateAccountModal = ({
  isOpen,
  onClose,
  selectedCustomer,
  // cdrStats,
  onSuccess,
  users = [],
  currentUser = null,
  mode = "create",
}) => {
  const isAdmin = currentUser?.role === "admin";
  const [loading, setLoading] = useState(false);
  const toast = useNotify();
  const isViewMode = mode === "view";

  // ── Initial form shape ──────────────────────────────────────────────────────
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
      country: "", // human-readable name  e.g. "United States"
      countryCode: "", // ISO code             e.g. "US"
      // Directional billing dates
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

  // ── Country search state ────────────────────────────────────────────────────
  // searchTerm drives what the user has typed in the country field.
  // It is SEPARATE from formData.country (the saved value).
  const [countrySearchTerm, setCountrySearchTerm] = useState("");

  const { options: countryOptions, loading: countryLoading } = useCountrySearch(
    countrySearchTerm,
    isOpen,
  );

  // ── Derived ─────────────────────────────────────────────────────────────────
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
    if (!isOpen) return;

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
      .catch(() => {
        // Keep local fallback options when API is unavailable.
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // The label shown in the SearchSelect input once a country is selected.
  // Recomputed only when the saved country values change.
  const savedCountryLabel = useMemo(
    () => buildCountryLabel(formData.country, formData.countryCode),
    [formData.country, formData.countryCode],
  );

  // Option labels for the SearchSelect dropdown — memoized over API results
  const countryOptionLabels = useMemo(
    () =>
      countryOptions.map((item) =>
        buildCountryLabel(item.country_name, item.code),
      ),
    [countryOptions],
  );

  // ── Normalizers ─────────────────────────────────────────────────────────────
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

  // ── Calendar billing helpers (aligned with docs) ────────────────────────────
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
        // lastBillingDate is the inclusive period start, so trigger is next day
        return addDays(lastBillingDateStr, 1);

      case "weekly": {
        // lastBillingDate is the inclusive Monday start; trigger is next Monday.
        const day = last.getDay(); // 0 = Sunday, 1 = Monday, ... 6 = Saturday
        const daysToSunday = day === 0 ? 0 : 7 - day;
        return addDays(lastBillingDateStr, daysToSunday + 1);
      }

      case "monthly": {
        // lastBillingDate is the 1st of the month; trigger is the 1st of next month
        return formatLocalDate(
          new Date(last.getFullYear(), last.getMonth() + 1, 1),
        );
      }

      case "biweekly": {
        const day = last.getDate();

        // Period starts are 1st or 16th; trigger is the day after period end.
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
        // Start (1st) of the current month
        return formatLocalDate(new Date(ref.getFullYear(), ref.getMonth(), 1));
      }

      case "weekly": {
        // Return the Monday anchor for the current week.
        const d = new Date(ref);
        const day = d.getDay(); // 0=Sun..6=Sat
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
        // For daily the lastBillingDate default is yesterday (period start)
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

  // ── Reset on open / customer change ─────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;

    if (selectedCustomer) {
      createDraftBaselineRef.current = null;
      const merged = sanitizeFormShape({
        ...initialFormData,
        ...selectedCustomer,
      });
      const normalizedCreditLimit = Number(merged.originalCreditLimit ?? 0);

      // FIX: Resolve the stored country name and code clearly
      // API may return `country` as ISO code OR as a name — normalise here.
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

      // FIX: Pre-populate search term with the canonical label so the field
      // shows the saved value — but DO NOT trigger a fetch (isOpen guard handles it
      // by requiring non-empty debouncedTerm; empty options are fine on open)
      setCountrySearchTerm(storedCountryName);
    } else {
      const baseFormData = {
        ...initialFormData,
        accountId: `ACC${Math.floor(1000 + Math.random() * 9000)}`,
        customerCode: `C_${Math.floor(10000 + Math.random() * 90000)}`,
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
        // Initialize directional billing dates for new accounts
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
  }, [selectedCustomer, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const handleCountryInputChange = useCallback((e) => {
    const raw = typeof e === "string" ? e : (e?.target?.value ?? "");
    setCountrySearchTerm(raw);

    // If the user clears the field, also clear the saved country in formData
    if (!raw.trim()) {
      setFormData((fd) => ({ ...fd, country: "", countryCode: "" }));
    }
  }, []);

  const handleCountrySelect = useCallback(
    (eventOrValue) => {
      // Normalise: SearchSelect may fire a string or a synthetic event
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
    },
    [countryOptions],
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
      const next = Array.isArray(fd.customerTrunks) ? [...fd.customerTrunks] : [];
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
  const validateForm = () => {
    const errors = [];
    const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    const validateEmailList = (rawValue, label, required = false) => {
      const emails = splitEmailList(rawValue);
      if (required && emails.length === 0) {
        errors.push(`${label} is required`);
        return;
      }
      const invalid = emails.filter((e) => !emailRx.test(e));
      if (invalid.length > 0)
        errors.push(
          `${label} contains invalid email(s): ${invalid.join(", ")}`,
        );
    };

    if (!formData.accountName?.trim()) errors.push("Account name is required");
    if (!formData.email?.trim()) errors.push("Email is required");
    if (formData.email && !emailRx.test(formData.email))
      errors.push("Invalid email format");
    if (
      formData.contactPersonEmail?.trim() &&
      !emailRx.test(formData.contactPersonEmail)
    ) {
      errors.push("Contact person email is invalid");
    }

    validateEmailList(formData.ratesEmails, "Rates emails", true);
    validateEmailList(formData.billingEmails, "Billing emails", true);
    validateEmailList(formData.disputeEmails, "Dispute emails", true);
    validateEmailList(formData.nocEmails, "NOC emails", true);

    if (users.length > 0 && !formData.accountOwner)
      errors.push("Account owner is required");
    if (!formData.billingStartDate)
      errors.push("Billing Start Date is required");

    if (!String(formData.billingClass || "").trim())
      errors.push("Billing Class is required");

    // FIX: Validate that a country was actually selected (not just typed)
    if (!formData.countryCode)
      errors.push("Country is required — please select from the list");

    if (
      formData.accountRole === "customer" ||
      formData.accountRole === "both"
    ) {
      const customerAuthValues = normalizeAuthValues(
        formData.customerauthenticationValue,
      );
      if (!formData.customerauthenticationType)
        errors.push("Customer authentication type is required");
      if (customerAuthValues.length === 0)
        errors.push("Customer authentication value is required");
    }
    if (formData.accountRole === "vendor" || formData.accountRole === "both") {
      const vendorAuthValues = normalizeAuthValues(
        formData.vendorauthenticationValue,
      );
      if (!formData.vendorauthenticationType)
        errors.push("Vendor authentication type is required");
      if (vendorAuthValues.length === 0)
        errors.push("Vendor authentication value is required");
    }

    return errors;
  };

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (isViewMode) return;
    const validationErrors = validateForm();
    if (validationErrors.length > 0) {
      toast({
        title: "Validation Error",
        description: validationErrors.join(" • "),
        status: "error",
        duration: 6000,
        isClosable: true,
      });
      return;
    }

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
        // DB column `accounts.country` is VARCHAR(2), so always persist ISO code here.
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

      // Clean up legacy / derived keys
      [
        "ratesMobileNumber",
        "billingPhoneNumbers",
        "disputePhoneNumber",
        "nocPhoneNumbers",
        "carrierType",
        "syncContactEmailsWithRates",
      ].forEach((k) => delete sanitizedData[k]);

      // Re-compute nextbillingdate with calendar-aligned rules only.
      if (sanitizedData.lastbillingdate && sanitizedData.billingCycle) {
        sanitizedData.nextbillingdate =
          calculateNextBillingDate(
            sanitizedData.lastbillingdate,
            sanitizedData.billingCycle,
          ) || sanitizedData.nextbillingdate;
      }
      // Re-compute directional next dates if last dates are provided
      const custNext = calculateNextBillingDate(
        sanitizedData.customerLastBillingDate,
        sanitizedData.billingCycle,
      );
      if (custNext) sanitizedData.customerNextBillingDate = custNext;

      const savedAccount = selectedCustomer
        ? await updateCustomer(selectedCustomer.id, sanitizedData)
        : await createCustomer(sanitizedData);

      // Upload queued documents after creation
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
      onClose();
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
        customerCode:
          (role === "customer" || role === "both") && !fd.customerCode
            ? `C_${Math.floor(10000 + Math.random() * 90000)}`
            : role === "vendor"
              ? ""
              : fd.customerCode,
        vendorCode:
          (role === "vendor" || role === "both") && !fd.vendorCode
            ? `P_${Math.floor(10000 + Math.random() * 90000)}`
            : role === "customer"
              ? ""
              : fd.vendorCode,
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
      accountId: `ACC${Math.floor(1000 + Math.random() * 9000)}`,
      customerCode: `C_${Math.floor(10000 + Math.random() * 90000)}`,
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

    toast({
      title: "Draft cleared",
      description: "Saved draft removed.",
      status: "info",
      duration: 2000,
      isClosable: true,
    });
  }, [canUseDraft, initialFormData, toast]);

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !loading && onClose()}
      size={{ base: "md", md: "4xl", lg: "6xl" }}
      closeOnOverlayClick={!loading}
    >
      <ModalOverlay />
      <ModalContent my={6} borderRadius="8px" maxH="90vh">
        {/* Header */}
        <ModalHeader
          borderTopRadius="8px"
          bgColor="blue.500"
          color="white"
          position="sticky"
          top={0}
          zIndex={1}
          borderBottom="1px"
          borderColor="gray.200"
        >
          <VStack align="start" spacing={1}>
            <Heading size="md" fontWeight="semibold" color="white">
              {isViewMode
                ? "View Account Details"
                : selectedCustomer
                  ? "Edit Account"
                  : "Create Account"}
              {formData.accountName ? ` — ${formData.accountName}` : ""}
            </Heading>
            {selectedCustomer && (
              <Text fontSize="sm" color="white">
                Account ID: {selectedCustomer.accountId}
              </Text>
            )}
          </VStack>
          <ModalCloseButton
            color="white"
            top={4}
            right={4}
            isDisabled={loading}
          />
        </ModalHeader>

        <ModalBody overflowY="auto" maxH="calc(90vh - 150px)">
          <VStack spacing={6} align="stretch" pb={4}>
            <Tabs variant="line" colorScheme="blue" isFitted>
              <TabList
                position="sticky"
                zIndex={1}
                top={0}
                bg={stickyTabListBg}
                borderBottom="1px"
                borderColor="gray.200"
              >
                <Tab>Account Information</Tab>
                <Tab>Billing &amp; Authentication</Tab>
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

                          <FormControl isRequired>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Account Name
                            </FormLabel>
                            <Input
                              value={formData.accountName}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  accountName: e.target.value,
                                }))
                              }
                              placeholder="Company Name"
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

                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Contact Person Email
                            </FormLabel>
                            <Input
                              value={formData.contactPersonEmail}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  contactPersonEmail: e.target.value,
                                }))
                              }
                              placeholder="contact@example.com"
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

                          <FormControl>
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
                                placeholder={
                                  isAdmin ? "Select owner" : undefined
                                }
                                value={formData.accountOwner || ""}
                                onChange={(e) =>
                                  setFormData((fd) => ({
                                    ...fd,
                                    accountOwner: e.target.value,
                                  }))
                                }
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
                                value={formData.accountOwner}
                                onChange={(e) =>
                                  setFormData((fd) => ({
                                    ...fd,
                                    accountOwner: e.target.value,
                                  }))
                                }
                                placeholder="Sales Rep Name"
                                isDisabled={isViewMode || !isAdmin}
                              />
                            )}
                            {!isAdmin && (
                              <Box fontSize="xs" color="gray.500" mt={1}>
                                Assigned to you automatically
                              </Box>
                            )}
                          </FormControl>

                          <FormControl isRequired>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Account Email
                            </FormLabel>
                            <Input
                              type="email"
                              value={formData.email}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  email: e.target.value,
                                }))
                              }
                              placeholder="account@example.com"
                              isDisabled={isViewMode}
                            />
                          </FormControl>
                        </SimpleGrid>
                      </Box>

                      <Divider />

                      <Box>
                        <Heading size="sm" mb={2}>
                          Contact Information
                        </Heading>
                        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Rates Emails
                            </FormLabel>
                            <Input
                              value={formData.ratesEmails}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  ratesEmails: e.target.value,
                                }))
                              }
                              placeholder="rates1@example.com, rates2@example.com"
                              isDisabled={isViewMode}
                            />
                            <FormHelperText>
                              Comma-separated emails
                            </FormHelperText>
                          </FormControl>

                          <FormControl>
                            <HStack
                              justify="space-between"
                              align="center"
                              spacing={4}
                            >
                              <Box>
                                <FormLabel mb={0}>
                                  Same as Rates Emails
                                </FormLabel>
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

                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Billing Emails
                            </FormLabel>
                            <Input
                              value={formData.billingEmails}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  billingEmails: e.target.value,
                                }))
                              }
                              placeholder="billing1@example.com, billing2@example.com"
                              isDisabled={
                                isViewMode ||
                                formData.syncContactEmailsWithRates
                              }
                            />
                            <FormHelperText>
                              Comma-separated emails
                            </FormHelperText>
                          </FormControl>

                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              Dispute Emails
                            </FormLabel>
                            <Input
                              value={formData.disputeEmails}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  disputeEmails: e.target.value,
                                }))
                              }
                              placeholder="dispute@example.com"
                              isDisabled={
                                isViewMode ||
                                formData.syncContactEmailsWithRates
                              }
                            />
                            <FormHelperText>
                              Comma-separated emails
                            </FormHelperText>
                          </FormControl>

                          <FormControl>
                            <FormLabel
                              fontSize="xs"
                              fontWeight="600"
                              color="gray.500"
                              mb={2}
                            >
                              NOC Emails
                            </FormLabel>
                            <Input
                              value={formData.nocEmails}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  nocEmails: e.target.value,
                                }))
                              }
                              placeholder="noc@example.com"
                              isDisabled={
                                isViewMode ||
                                formData.syncContactEmailsWithRates
                              }
                            />
                            <FormHelperText>
                              Comma-separated emails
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
                                isViewMode ||
                                formData.syncContactEmailsWithRates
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

                            {/*
                              ── Country SearchSelect ──────────────────────────
                              KEY FIX SUMMARY:
                              • `data` (displayed/selected value) = savedCountryLabel
                                — derived from formData.country + formData.countryCode
                                — only updates after a confirmed selection
                              • `options` = countryOptionLabels from API (debounced)
                              • onChange fires on EVERY keystroke → updates countrySearchTerm
                                → triggers debounced API fetch
                              • onSelect fires ONLY when user picks from dropdown
                                → updates formData.country + formData.countryCode
                              • These two streams are fully independent, preventing
                                the display / search conflict that broke the original.
                            */}
                            <FormControl isRequired>
                              <FormLabel
                                fontSize="xs"
                                fontWeight="600"
                                color="gray.500"
                                mb={2}
                              >
                                Country
                              </FormLabel>
                              <SearchSelect
                                // The confirmed selection label (from formData)
                                data={savedCountryLabel}
                                // Live dropdown options from API
                                options={countryOptionLabels}
                                placeholder="Type to search country…"
                                disabled={isViewMode}
                                // Keystroke handler — drives search term only
                                onChange={handleCountryInputChange}
                                // Selection handler — commits to formData
                                onSelect={handleCountrySelect}
                              />
                              <FormHelperText>
                                {countryLoading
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
                          {/* <FormControl>
                            <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>VAT Number</FormLabel>
                            <Input
                              value={formData.vatNumber}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  vatNumber: e.target.value,
                                }))
                              }
                              placeholder="VAT / Tax ID"
                              isDisabled={isViewMode}
                            />
                          </FormControl> */}
                          {/* <FormControl>
                            <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>Nominal Code</FormLabel>
                            <Input
                              value={formData.nominalCode}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  nominalCode: e.target.value,
                                }))
                              }
                              placeholder="Accounting code"
                              isDisabled={isViewMode}
                            />
                          </FormControl> */}
                          {/* <FormControl>
                            <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>Verification Status</FormLabel>
                            <Select
                              value={formData.verificationStatus}
                              onChange={(e) =>
                                setFormData((fd) => ({
                                  ...fd,
                                  verificationStatus: e.target.value,
                                }))
                              }
                              isDisabled={isViewMode}
                            >
                              <option value="pending">Pending</option>
                              <option value="verified">Verified</option>
                              <option value="unverified">Not Verified</option>
                            </Select>
                          </FormControl> */}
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
                        <FormControl>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Billing Class
                          </FormLabel>
                          <Select
                            placeholder="Select class"
                            value={formData.billingClass}
                            onChange={(e) =>
                              setFormData((fd) => ({
                                ...fd,
                                billingClass: e.target.value,
                              }))
                            }
                            isDisabled={isViewMode}
                          >
                            {billingClassOptions.map((option) => (
                              <option key={option.tag} value={option.tag}>
                                {option.displayName}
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

                        <FormControl isRequired>
                          <FormLabel
                            fontSize="xs"
                            fontWeight="600"
                            color="gray.500"
                            mb={2}
                          >
                            Billing Start Date
                          </FormLabel>
                          <Input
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
                            }}
                            isDisabled={isViewMode}
                          />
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
                                  originalCreditLimit: Number.isFinite(
                                    nextLimit,
                                  )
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

                        {/* Customer + Vendor side-by-side columns */}
                        <SimpleGrid columns={2} spacing={6} mb={6}>
                          {/* ── CUSTOMER COLUMN ── */}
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
                                    placeholder="C_XXXXX"
                                    isDisabled={isViewMode}
                                    // bg="white"
                                    // _dark={{ bg: "gray.800" }}
                                  />
                                </FormControl>

                                <FormControl isRequired>
                                  <FormLabel
                                    fontSize="xs"
                                    fontWeight="600"
                                    color="gray.500"
                                    mb={2}
                                  >
                                    Auth Type
                                  </FormLabel>
                                  <Select
                                    value={formData.customerauthenticationType}
                                    onChange={(e) =>
                                      setFormData((fd) => ({
                                        ...fd,
                                        customerauthenticationType:
                                          e.target.value,
                                      }))
                                    }
                                    isDisabled={isViewMode}
                                    // bg="white"
                                    _dark={{ bg: "gray.800" }}
                                  >
                                    {authTypeOptions.map((o) => (
                                      <option key={o.value} value={o.value}>
                                        {o.label}
                                      </option>
                                    ))}
                                  </Select>
                                  <FormHelperText>
                                    {
                                      authTypeOptions.find(
                                        (o) =>
                                          o.value ===
                                          formData.customerauthenticationType,
                                      )?.description
                                    }
                                  </FormHelperText>
                                </FormControl>

                                <FormControl isRequired>
                                  <FormLabel
                                    fontSize="xs"
                                    fontWeight="600"
                                    color="gray.500"
                                    mb={2}
                                  >
                                    Auth Value
                                  </FormLabel>
                                  <Input
                                    value={
                                      Array.isArray(
                                        formData.customerauthenticationValue,
                                      )
                                        ? formData.customerauthenticationValue.join(
                                            ", ",
                                          )
                                        : formData.customerauthenticationValue
                                    }
                                    onChange={(e) =>
                                      setFormData((fd) => ({
                                        ...fd,
                                        customerauthenticationValue:
                                          e.target.value,
                                      }))
                                    }
                                    placeholder={
                                      formData.customerauthenticationType ===
                                      "ip"
                                        ? "192.168.1.1, 192.168.1.2"
                                        : "Value 1, Value 2"
                                    }
                                    isDisabled={isViewMode}
                                    // bg="white"
                                    _dark={{ bg: "gray.800" }}
                                  />
                                  <FormHelperText>
                                    Comma-separated{" "}
                                    {formData.customerauthenticationType ===
                                    "ip"
                                      ? "IP addresses"
                                      : "values"}
                                  </FormHelperText>
                                </FormControl>
                              </VStack>
                            </Box>
                          )}

                          {/* ── VENDOR COLUMN ── */}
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
                                    placeholder="P_XXXXX"
                                    isDisabled={isViewMode}
                                  />
                                </FormControl>

                                <FormControl isRequired>
                                  <FormLabel
                                    fontSize="xs"
                                    fontWeight="600"
                                    color="gray.500"
                                    mb={2}
                                  >
                                    Auth Type
                                  </FormLabel>
                                  <Select
                                    value={formData.vendorauthenticationType}
                                    onChange={(e) =>
                                      setFormData((fd) => ({
                                        ...fd,
                                        vendorauthenticationType:
                                          e.target.value,
                                      }))
                                    }
                                    isDisabled={isViewMode}
                                  >
                                    {authTypeOptions.map((o) => (
                                      <option key={o.value} value={o.value}>
                                        {o.label}
                                      </option>
                                    ))}
                                  </Select>
                                  <FormHelperText>
                                    {
                                      authTypeOptions.find(
                                        (o) =>
                                          o.value ===
                                          formData.vendorauthenticationType,
                                      )?.description
                                    }
                                  </FormHelperText>
                                </FormControl>

                                <FormControl isRequired>
                                  <FormLabel
                                    fontSize="xs"
                                    fontWeight="600"
                                    color="gray.500"
                                    mb={2}
                                  >
                                    Auth Value
                                  </FormLabel>
                                  <Input
                                    value={
                                      Array.isArray(
                                        formData.vendorauthenticationValue,
                                      )
                                        ? formData.vendorauthenticationValue.join(
                                            ", ",
                                          )
                                        : formData.vendorauthenticationValue
                                    }
                                    onChange={(e) =>
                                      setFormData((fd) => ({
                                        ...fd,
                                        vendorauthenticationValue:
                                          e.target.value,
                                      }))
                                    }
                                    placeholder={
                                      formData.vendorauthenticationType === "ip"
                                        ? "192.168.1.1, 192.168.1.2"
                                        : "Value 1, Value 2"
                                    }
                                    isDisabled={isViewMode}
                                  />
                                  <FormHelperText>
                                    Comma-separated{" "}
                                    {formData.vendorauthenticationType === "ip"
                                      ? "IP addresses"
                                      : "values"}
                                  </FormHelperText>
                                </FormControl>
                              </VStack>
                            </Box>
                          )}
                        </SimpleGrid>
                      </Box>
                      {/* ── CUSTOMER TRUNKS SECTION ── */}
                      <SimpleGrid columns={{ base: 1, xl: trunkColumns }} spacing={6}>
                        {( formData.accountRole === "customer" || formData.accountRole === "both") && (
                        <Box
                          borderWidth="1px"
                          borderRadius="lg"
                          overflow="hidden"
                        >
                          {/* Header row */}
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

                          {/* Column labels */}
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

                          {/* Trunk rows */}
                          <VStack
                            align="stretch"
                            spacing={0}
                            divider={<Divider />}
                          >
                            {(formData.customerTrunks || []).length === 0 ? (
                              <VStack py={8} spacing={2} color="gray.400">
                                {/* <Icon as={FiServer} boxSize={6} /> */}
                                {/* <Text fontSize="sm">No trunks configured</Text> */}
                                {!isViewMode && (
                                  <Button
                                    size="sm"
                                    leftIcon={<FiPlus size={12} />}
                                    variant="outline"
                                    onClick={handleAddCustomerTrunk}
                                    colorScheme={"blue"}
                                  >
                                    Add your first customer trunk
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
                                      onClick={() => handleRemoveCustomerTrunk(idx)}
                                    />
                                  )}
                                </HStack>
                              ))
                            )}
                          </VStack>
                        </Box>)}

                        {/* ── VENDOR TRUNKS SECTION ── */}
                        {(formData.accountRole === "vendor" || formData.accountRole === "both") && (
                        <Box
                          borderWidth="1px"
                          borderRadius="lg"
                          overflow="hidden"
                        >
                          {/* Header row */}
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

                          {/* Column labels */}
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

                          {/* Trunk rows */}
                          <VStack
                            align="stretch"
                            spacing={0}
                            divider={<Divider />}
                          >
                            {(formData.vendorTrunks || []).length === 0 ? (
                              <VStack py={8} spacing={2} color="gray.400">
                                {/* <Icon as={FiServer} boxSize={6} /> */}
                                {/* <Text fontSize="sm">No trunks configured</Text> */}
                                {!isViewMode && (
                                  <Button
                                    size="sm"
                                    leftIcon={<FiPlus size={12} />}
                                    variant="outline"
                                    onClick={handleAddVendorTrunk}
                                    colorScheme={"blue"}
                                  >
                                    Add your first vendor trunk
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
                                      onClick={() => handleRemoveVendorTrunk(idx)}
                                    />
                                  )}
                                </HStack>
                              ))
                            )}
                          </VStack>
                        </Box>)}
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
                            <Text
                              fontSize="md"
                              fontWeight="700"
                              color="gray.800"
                            >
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
                            Contracts, invoices, compliance certificates and
                            other account files.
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
                            Documents added here will be uploaded once the
                            account is saved.
                          </Text>
                        </HStack>
                      )}

                      {/* Upload form */}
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
                              borderColor={
                                documentFile ? "blue.400" : "gray.300"
                              }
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
                                    color={
                                      documentFile ? "blue.500" : "gray.400"
                                    }
                                    boxSize="15px"
                                  />
                                </Flex>
                                <Box minW={0}>
                                  <Text
                                    fontSize="sm"
                                    fontWeight="600"
                                    isTruncated
                                    color={
                                      documentFile ? "blue.700" : "gray.600"
                                    }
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

                      {/* Document list */}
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
                            <Text
                              fontSize="sm"
                              color="gray.400"
                              fontWeight="500"
                            >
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
                                  viewAccountDocument(
                                    selectedCustomer.id,
                                    doc.id,
                                  )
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
        </ModalBody>

        {/* Footer */}
        <ModalFooter
  position="sticky"
  bottom={0}
  bg={useColorModeValue("white", "gray.800")}
  borderTopWidth="1px"
  borderRadius={"lg"}
  borderColor="gray.200"
  py={4}
  px={6}
>
  <Flex
    w="100%"
    justify="space-between"
    align="center"
    flexWrap="wrap"
    gap={4}
  >
   <VStack align="start" spacing={0}>
  <Text fontWeight="semibold" fontSize="sm">
    {formData.accountName}
  </Text>

  <Text fontSize="xs" color="gray.500">
    {selectedCustomer
      ? `Last updated ${new Date(
          selectedCustomer.updatedAt
        ).toLocaleDateString()}`
      : "New account"}
  </Text>
</VStack>

    <HStack spacing={3}>
      {showDraftActions && (
        <>
          <Button
            size="sm"
            variant="link"
            colorScheme="red"
            onClick={handleClearDraft}
            isDisabled={loading}
          >
            Clear Draft
          </Button>

          <Button
            size="sm"
            variant="outline"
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
        variant="outline"
        onClick={onClose}
        isDisabled={loading}
      >
        {isViewMode ? "Close" : "Cancel"}
      </Button>

      {!isViewMode && (
        <Button
          size="sm"
          colorScheme="blue"
          leftIcon={<FiUser />}
          onClick={handleSave}
          isLoading={loading}
        >
          {selectedCustomer
            ? "Update Account"
            : "Create Account"}
        </Button>
      )}
    </HStack>
  </Flex>
</ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default CreateAccountModal;
