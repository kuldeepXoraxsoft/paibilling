import React, { useCallback, useEffect, useRef, useState } from "react";
import { Box, HStack, Spinner, Text, VStack } from "@chakra-ui/react";
import { FiSave } from "react-icons/fi";
import useNotify from "../../utils/notify";
import {
  getGlobalSettings,
  getSettingsSections,
  updateSettingsSections,
  updateGlobalSettings,
  uploadCompanyLogo,
  deleteCompanyLogo,
} from "../../utils/api";
import { useNotifications } from "../../context/NotificationsContext";
// import PageNavBar from "../../components/PageNavBar";
import ActionButton from "../../components/Button";
import LineTabs from "../../components/LineTabs";

import { DEFAULT_SETTINGS, DEFAULT_TABS, POLLING_MAX, POLLING_MIN } from "./Constants";
import { buildTabsFromSections, normalizeSettingsShape, validateNumericInput } from "./Helpers";

import GeneralTab from "./tabs/GeneralTab";
import DataRetentionTab from "./tabs/DataRetentionTab";
import BillingSettingsTab from "./tabs/BillingSettingsTab";
import AreaPrefixesTab from "./tabs/AreaPrefixesTab";
import CountryCodesTab from "./tabs/CountryCodesTab";
import NotificationsTab from "./tabs/NotificationsTab";
import EmailSettingsTab from "./tabs/EmailSettingsTab";
import EmailTemplateTab from "./tabs/EmailTemplate";
import PageToolbar from "../../components/ui/PageToolbar";

// ─── Loading fallback ─────────────────────────────────────────────────────────

const TabLoadingFallback = () => (
  <Box py={20} textAlign="center">
    <Spinner size="md" color="blue.400" thickness="2px" />
    <Text mt={3} fontSize="14px" color="gray.500">
      Loading settings…
    </Text>
  </Box>
);

// ─── Settings (root) ──────────────────────────────────────────────────────────

const EMPTY_LOGO_DRAFT = { file: null, removed: false, preview: "" };

const Settings = () => {
  const notify = useNotify();

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState(null);
  const [isDirty, setIsDirty] = useState(false);
  // Pending company-logo change. Nothing is uploaded until "Save Settings" is clicked.
  const [logoDraft, setLogoDraft] = useState(EMPTY_LOGO_DRAFT);
  const [activeTab, setActiveTab] = useState("general");
  // Track which tabs have been visited (for lazy mounting)
  const [visitedTabs, setVisitedTabs] = useState(new Set(["general"]));

  const [retentionDisplay, setRetentionDisplay] = useState(
    String(DEFAULT_SETTINGS.dataRetentionDays),
  );
  const [pollingDisplay, setPollingDisplay] = useState(
    String(DEFAULT_SETTINGS.notificationPollingSeconds),
  );
  const [retentionError, setRetentionError] = useState("");
  const [pollingError, setPollingError] = useState("");

  const isMounted = useRef(true);

  const { refresh: refreshNotifications } = useNotifications();

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const applySettings = useCallback((merged) => {
    setSettings(merged);
    setIsDirty(false);
    setRetentionDisplay(
      String(merged.dataRetentionDays ?? DEFAULT_SETTINGS.dataRetentionDays),
    );
    setPollingDisplay(
      String(
        merged.notificationPollingSeconds ??
          DEFAULT_SETTINGS.notificationPollingSeconds,
      ),
    );
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [serverSettings, serverSections] = await Promise.all([
        getGlobalSettings(),
        getSettingsSections().catch(() => null),
      ]);
      if (!isMounted.current) return;
      const merged = {
        ...DEFAULT_SETTINGS,
        ...normalizeSettingsShape(serverSettings),
      };
      applySettings(merged);
      setSections(serverSections);
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to load settings",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setLoading(false);
    }
  }, [notify, applySettings]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const updateSetting = useCallback((key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  }, []);

  const handleLogoChange = useCallback((preview, file) => {
    setLogoDraft({ file: file || null, removed: !preview && !file, preview: preview || "" });
    setIsDirty(true);
  }, []);

  // Exposure start is saved through its own endpoint; reflect it locally WITHOUT marking the page dirty.
  const handleExposureStartSaved = useCallback((value) => {
    setSettings((prev) => ({ ...prev, exposureStartAt: value }));
  }, []);

  const handleTabChange = (id) => {
    setActiveTab(id);
    setVisitedTabs((prev) => new Set([...prev, id]));
  };

  const handleSave = async () => {
    const RETENTION_MIN = Number(settings.dataRetentionMinDays ?? 60);
    const RETENTION_MAX = Number(settings.dataRetentionMaxDays ?? 180);

    const retentionValidation = validateNumericInput(
      retentionDisplay,
      "CDR data retention (days)",
      RETENTION_MIN,
      RETENTION_MAX,
    );
    const pollingValidation = validateNumericInput(
      pollingDisplay,
      "Notification refresh (seconds)",
      POLLING_MIN,
      POLLING_MAX,
    );
    setRetentionError(retentionValidation.message);
    setPollingError(pollingValidation.message);
    if (!retentionValidation.valid || !pollingValidation.valid) {
      notify({
        title: "Fix validation errors before saving",
        status: "warning",
        isClosable: true,
      });
      return;
    }
    const settingsToSave = {
      ...settings,
      dataRetentionDays: retentionValidation.value,
      notificationPollingSeconds: pollingValidation.value,
    };
    setSaving(true);
    try {
      // Logo goes first (multipart upload). The "settings-updated" event fired below
      // then makes the sidebar refetch /branding, so it picks up the new logo + name together.
      if (logoDraft.file) await uploadCompanyLogo(logoDraft.file);
      else if (logoDraft.removed) await deleteCompanyLogo();
      if (logoDraft.file || logoDraft.removed) setLogoDraft(EMPTY_LOGO_DRAFT);

      // If server supports sections, send grouped payload
      if (sections) {
        const nextSections = {
          generalSettings: {
            systemName: settingsToSave.systemName,
            currency: settingsToSave.currency,
            timezone: settingsToSave.timezone,
          },
          emailSettings: {
            syncEmailProfiles: settingsToSave.syncEmailProfiles,
            billing: {
              email: settingsToSave.billingSmtpEmail,
              password: settingsToSave.billingSmtpPassword,
              host: settingsToSave.billingSmtpHost,
              port: settingsToSave.billingSmtpPort,
              secure: settingsToSave.billingSmtpSecure,
              certificateCheck: settingsToSave.billingSmtpCertificateCheck,
            },
            reports: {
              email: settingsToSave.reportsSmtpEmail,
              password: settingsToSave.reportsSmtpPassword,
              host: settingsToSave.reportsSmtpHost,
              port: settingsToSave.reportsSmtpPort,
              secure: settingsToSave.reportsSmtpSecure,
              certificateCheck: settingsToSave.reportsSmtpCertificateCheck,
            },
            rates: {
              email: settingsToSave.ratesSmtpEmail,
              password: settingsToSave.ratesSmtpPassword,
              host: settingsToSave.ratesSmtpHost,
              port: settingsToSave.ratesSmtpPort,
              secure: settingsToSave.ratesSmtpSecure,
              certificateCheck: settingsToSave.ratesSmtpCertificateCheck,
            },
            management: {
              email: settingsToSave.managementSmtpEmail,
              password: settingsToSave.managementSmtpPassword,
              host: settingsToSave.managementSmtpHost,
              port: settingsToSave.managementSmtpPort,
              secure: settingsToSave.managementSmtpSecure,
              certificateCheck: settingsToSave.managementSmtpCertificateCheck,
            },
          },
          notificationSettings: {
            emailNotifications: settingsToSave.emailNotifications,
            notifyInvoiceGenerated: settingsToSave.notifyInvoiceGenerated,
            notifyPaymentDue: settingsToSave.notifyPaymentDue,
            notifyDisputes: settingsToSave.notifyDisputes,
            notifyErrors: settingsToSave.notifyErrors,
            notifyPaymentReceived: settingsToSave.notifyPaymentReceived,
            notificationEmail: settingsToSave.notificationEmail,
            notificationPollingSeconds: settingsToSave.notificationPollingSeconds,
          },
          dataFetchSettings: {
            dataRetentionDays: settingsToSave.dataRetentionDays,
            dataRetentionMinDays: settingsToSave.dataRetentionMinDays,
            dataRetentionMaxDays: settingsToSave.dataRetentionMaxDays,
          },
        };

        const resp = await updateSettingsSections(nextSections);
        if (!isMounted.current) return;
        // resp may include { settings, sections }
        const savedFlat = resp?.settings || resp || {};
        const merged = { ...DEFAULT_SETTINGS, ...normalizeSettingsShape(savedFlat) };
        applySettings(merged);
        setSections(resp?.sections || nextSections);
        window.dispatchEvent(new CustomEvent("settings-updated", { detail: savedFlat }));
      } else {
        const payload = {
          ...DEFAULT_SETTINGS,
          ...normalizeSettingsShape(settingsToSave),
        };
        const saved = await updateGlobalSettings(payload);
        if (!isMounted.current) return;
        const merged = { ...DEFAULT_SETTINGS, ...normalizeSettingsShape(saved) };
        applySettings(merged);
        // refresh sections if server returned grouped payload
        try {
          const refreshedSections = await getSettingsSections();
          setSections(refreshedSections);
        } catch (e) {
          // ignore section refresh failures
        }
        window.dispatchEvent(new CustomEvent("settings-updated", { detail: saved }));
      }
      notify({
        title: "Settings saved",
        status: "success",
        isClosable: true,
      });
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Save failed",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setSaving(false);
    }
  };

  return (
    <VStack spacing={0} align="stretch">
      {/* <PageNavBar
        title="Settings"
        description="Project-wide controls for CDR retention, notifications, and system defaults."
        rightContent={
          <HStack spacing={3}>
           
          </HStack>
        }
      /> */}
     <PageToolbar
      right={ isDirty && (
              <ActionButton
                color="blue"
                leftIcon={<FiSave />}
                onClick={handleSave}
                loading={saving}
                disabled={saving}
                loadingText={"Saving..."}
              >
                Save Settings
              </ActionButton>
            )}
     />
      <LineTabs
        tabs={buildTabsFromSections(sections) || DEFAULT_TABS}
        activeTab={activeTab}
        onChange={handleTabChange}
      />

      <Box>
        {/* General — always mounted */}
        <Box display={activeTab === "general" ? "block" : "none"}>
          {loading ? (
            <TabLoadingFallback />
          ) : (
            <GeneralTab
              settings={settings}
              updateSetting={updateSetting}
              logoDraft={logoDraft}
              onLogoChange={handleLogoChange}
              onExposureStartSaved={handleExposureStartSaved}
            />
          )}
        </Box>

        {/* Data Retention — lazy mount on first visit */}
        {visitedTabs.has("retention") && (
          <Box display={activeTab === "retention" ? "block" : "none"}>
            {loading ? (
              <TabLoadingFallback />
            ) : (
              <DataRetentionTab
                settings={settings}
                retentionDisplay={retentionDisplay}
                setRetentionDisplay={setRetentionDisplay}
                retentionError={retentionError}
                setRetentionError={setRetentionError}
                pollingDisplay={pollingDisplay}
                setPollingDisplay={setPollingDisplay}
                pollingError={pollingError}
                setPollingError={setPollingError}
                updateSetting={updateSetting}
                setIsDirty={setIsDirty}
                loadNotifications={refreshNotifications}
              />
            )}
          </Box>
        )}

        {/* Billing Settings — lazy mount on first visit */}
        {visitedTabs.has("billing") && (
          <Box display={activeTab === "billing" ? "block" : "none"}>
            {loading ? <TabLoadingFallback /> : <BillingSettingsTab />}
          </Box>
        )}

        {/* Country Codes — lazy mount on first visit */}
        {visitedTabs.has("codes") && (
          <Box display={activeTab === "codes" ? "block" : "none"}>
            {loading ? (
              <TabLoadingFallback />
            ) : (
              <CountryCodesTab loadNotifications={refreshNotifications} />
            )}
          </Box>
        )}
        {visitedTabs.has("areaprefix") && (
          <Box display={activeTab === "areaprefix" ? "block" : "none"}>
            {loading ? (
              <TabLoadingFallback />
            ) : (
              <AreaPrefixesTab loadNotifications={refreshNotifications} />
            )}
          </Box>
        )}

        {/* Notifications — lazy mount on first visit */}
        {visitedTabs.has("notifs") && (
          <Box display={activeTab === "notifs" ? "block" : "none"}>
            {loading ? (
              <TabLoadingFallback />
            ) : (
              <NotificationsTab settings={settings} updateSetting={updateSetting} />
            )}
          </Box>
        )}

        {/* System Emails — lazy mount on first visit */}
        {visitedTabs.has("email") && (
          <Box display={activeTab === "email" ? "block" : "none"}>
            {loading ? (
              <TabLoadingFallback />
            ) : (
              <EmailSettingsTab settings={settings} updateSetting={updateSetting} />
            )}
          </Box>
        )}
                {/* Email Templates — lazy mount, has its own Save button (not part of Settings save) */}
        {visitedTabs.has("template") && (
          <Box display={activeTab === "template" ? "block" : "none"}>
            {loading ? <TabLoadingFallback /> : <EmailTemplateTab />}
          </Box>
        )}
      </Box>
    </VStack>
  );
};

export default Settings;