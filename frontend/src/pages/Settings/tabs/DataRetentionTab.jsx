import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardBody,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  HStack,
  NumberInput,
  NumberInputField,
  Text,
  VStack,
} from "@chakra-ui/react";
import { FiRefreshCw } from "react-icons/fi";
import useNotify from "../../../utils/notify";
import { fetchCDRCount, runRetentionCleanup } from "../../../utils/api";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS, POLLING_MAX, POLLING_MIN } from "../Constants";
import { validateNumericInput } from "../Helpers";
import SectionHeader from "../components/SectionHeader";

const DataRetentionTab = ({
  settings,
  retentionDisplay,
  setRetentionDisplay,
  retentionError,
  setRetentionError,
  pollingDisplay,
  setPollingDisplay,
  pollingError,
  setPollingError,
  updateSetting,
  setIsDirty,
  loadNotifications,
}) => {
  const notify = useNotify();
  const isMounted = useRef(true);

  const [retentionRunning, setRetentionRunning] = useState(false);
  const [systemInfo, setSystemInfo] = useState({ cdrs: 0 });
  const [caneditretention, setCaneditretention] = useState(false);
  const [caneditpoll, setCaneditpoll] = useState(false);

  // Retention bounds editing state
  const [caneditbounds, setCaneditbounds] = useState(false);
  const [minDraft, setMinDraft] = useState(String(settings.dataRetentionMinDays ?? 60));
  const [maxDraft, setMaxDraft] = useState(String(settings.dataRetentionMaxDays ?? 180));
  const [boundsError, setBoundsError] = useState("");

  useEffect(() => {
    if (caneditbounds) return;
    setMinDraft(String(settings.dataRetentionMinDays ?? 60));
    setMaxDraft(String(settings.dataRetentionMaxDays ?? 180));
  }, [settings.dataRetentionMinDays, settings.dataRetentionMaxDays, caneditbounds]);

  const RETENTION_MIN = Number(settings.dataRetentionMinDays ?? 60);
  const RETENTION_MAX = Number(settings.dataRetentionMaxDays ?? 180);

  const handleSaveBounds = () => {
    const min = Number(minDraft);
    const max = Number(maxDraft);

    if (!Number.isFinite(min) || !Number.isInteger(min)) {
      setBoundsError("Minimum must be a whole number.");
      return;
    }
    if (!Number.isFinite(max) || !Number.isInteger(max)) {
      setBoundsError("Maximum must be a whole number.");
      return;
    }
    if (min < 1 || min > 3650) {
      setBoundsError("Minimum must be between 1 and 3650.");
      return;
    }
    if (max < 1 || max > 3650) {
      setBoundsError("Maximum must be between 1 and 3650.");
      return;
    }
    if (min >= max) {
      setBoundsError("Minimum must be less than maximum.");
      return;
    }
    // Current dataRetentionDays must fall within the new bounds
    const currentRetention = Number(settings.dataRetentionDays);
    if (Number.isFinite(currentRetention) && (currentRetention < min || currentRetention > max)) {
      setBoundsError(
        `Current retention (${currentRetention} days) falls outside ${min}–${max}. Update retention days first.`,
      );
      return;
    }

    setBoundsError("");
    updateSetting("dataRetentionMinDays", min);
    updateSetting("dataRetentionMaxDays", max);
    setCaneditbounds(false);
  };

  const handleCancelBounds = () => {
    setMinDraft(String(settings.dataRetentionMinDays ?? 60));
    setMaxDraft(String(settings.dataRetentionMaxDays ?? 180));
    setBoundsError("");
    setCaneditbounds(false);
  };

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const loadSystemInfo = useCallback(async () => {
    try {
      const cdrCount = await fetchCDRCount();
      if (!isMounted.current) return;
      setSystemInfo({ cdrs: Number(cdrCount || 0) });
    } catch (error) {
      console.error("Failed to load system counts", error);
    }
  }, []);

  useEffect(() => {
    loadSystemInfo();
  }, [loadSystemInfo]);

  const handleRunRetention = async () => {
    setRetentionRunning(true);
    try {
      const result = await runRetentionCleanup();
      if (!isMounted.current) return;
      await loadNotifications(true);
      await loadSystemInfo();
      notify({
        title: "Retention cleanup completed",
        description: `${result.deletedCount} CDRs removed (policy: ${result.retentionDays} days).`,
        status: "success",
        isClosable: true,
      });
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Retention cleanup failed",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setRetentionRunning(false);
    }
  };

  return (
    <VStack spacing={5} align="stretch">
      {/* CDR count stat */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={4}>
          <HStack justify="space-between" align="center">
            <Box>
              <Text {...{ fontSize: "14px", fontWeight: "500", textTransform: "uppercase", color: "gray.600" }} mb={1}>
                Total CDR Records
              </Text>
              <Text
                fontSize="22px"
                fontWeight="500"
                color="gray.800"
                fontVariantNumeric="tabular-nums"
              >
                {systemInfo.cdrs.toLocaleString()}
              </Text>
            </Box>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<FiRefreshCw size={12} />}
              onClick={loadSystemInfo}
              color="blue.600"
              fontSize="12px"
              fontWeight="600"
              _hover={{ color: "blue.700", bg: "blue.50" }}
            >
              Refresh
            </Button>
          </HStack>
        </CardBody>
      </Card>

      {/* Retention Bounds */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Retention Policy Bounds</SectionHeader>
          <FormControl isInvalid={Boolean(boundsError)}>
            <Flex direction={{ base: "column", md: "row" }} gap={4} align="flex-start">
              <Box flex={1}>
                <FormLabel {...FORM_LABEL_PROPS}>Minimum Allowed (days)</FormLabel>
                <NumberInput
                  isDisabled={!caneditbounds}
                  min={1}
                  max={3650}
                  value={minDraft}
                  keepWithinRange={false}
                  clampValueOnBlur={false}
                  onChange={(v) => setMinDraft(v)}
                >
                  <NumberInputField {...INPUT_PROPS} />
                </NumberInput>
              </Box>
              <Box flex={1}>
                <FormLabel {...FORM_LABEL_PROPS}>Maximum Allowed (days)</FormLabel>
                <NumberInput
                  isDisabled={!caneditbounds}
                  min={1}
                  max={3650}
                  value={maxDraft}
                  keepWithinRange={false}
                  clampValueOnBlur={false}
                  onChange={(v) => setMaxDraft(v)}
                >
                  <NumberInputField {...INPUT_PROPS} />
                </NumberInput>
              </Box>
              <HStack pt={{ base: 0, md: 7 }} spacing={2}>
                <Button
                  size="sm"
                  height="34px"
                  px={3}
                  fontSize="12px"
                  fontWeight="500"
                  borderRadius="8px"
                  borderWidth="0.5px"
                  boxShadow="none"
                  bg={caneditbounds ? "green.50" : "gray.50"}
                  color={caneditbounds ? "green.600" : "gray.500"}
                  borderColor={caneditbounds ? "green.200" : "gray.200"}
                  _hover={{ bg: caneditbounds ? "green.100" : "gray.100" }}
                  onClick={() => {
                    if (caneditbounds) {
                      handleSaveBounds();
                      return;
                    }
                    setCaneditbounds(true);
                  }}
                >
                  {caneditbounds ? "Done" : "Edit"}
                </Button>
                {caneditbounds && (
                  <Button
                    size="sm"
                    height="34px"
                    px={3}
                    fontSize="12px"
                    fontWeight="500"
                    borderRadius="8px"
                    borderWidth="0.5px"
                    boxShadow="none"
                    bg="red.50"
                    color="red.500"
                    borderColor="red.100"
                    _hover={{ bg: "red.100" }}
                    onClick={handleCancelBounds}
                  >
                    Cancel
                  </Button>
                )}
              </HStack>
            </Flex>
            <FormErrorMessage fontSize="11px">{boundsError}</FormErrorMessage>
            <Text fontSize="12px" color="gray.500" mt={1}>
              These bounds control the min/max allowed for CDR data retention below. Hard system limits: 1–3650 days.
            </Text>
          </FormControl>
        </CardBody>
      </Card>

      {/* Settings fields */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Retention Policy</SectionHeader>
          <Flex direction={{ base: "column", lg: "row" }} gap={5} align="flex-start">
            <FormControl isInvalid={Boolean(retentionError)}>
              <FormLabel {...FORM_LABEL_PROPS}>CDR Data Retention (days)</FormLabel>
              <HStack spacing={2}>
                <NumberInput
                  isDisabled={!caneditretention}
                  flex={1}
                  min={RETENTION_MIN}
                  max={RETENTION_MAX}
                  value={retentionDisplay}
                  keepWithinRange={false}
                  clampValueOnBlur={false}
                  onChange={(valueString) => {
                    setRetentionDisplay(valueString);
                    setRetentionError("");
                    setIsDirty(true);
                    const parsed = Number(valueString);
                    if (Number.isFinite(parsed)) updateSetting("dataRetentionDays", parsed);
                  }}
                  onBlur={() => {
                    const result = validateNumericInput(
                      retentionDisplay,
                      "CDR data retention (days)",
                      RETENTION_MIN,
                      RETENTION_MAX,
                    );
                    setRetentionError(result.message);
                    if (result.valid) updateSetting("dataRetentionDays", result.value);
                  }}
                >
                  <NumberInputField {...INPUT_PROPS} />
                </NumberInput>
                <Button
                  size="sm"
                  height="34px"
                  px={3}
                  fontSize="12px"
                  fontWeight="500"
                  borderRadius="8px"
                  borderWidth="0.5px"
                  boxShadow="none"
                  bg={caneditretention ? "green.50" : "gray.50"}
                  color={caneditretention ? "green.600" : "gray.500"}
                  borderColor={caneditretention ? "green.200" : "gray.200"}
                  _hover={{ bg: caneditretention ? "green.100" : "gray.100" }}
                  onClick={() => {
                    if (caneditretention) {
                      const result = validateNumericInput(
                        retentionDisplay,
                        "CDR data retention (days)",
                        RETENTION_MIN,
                        RETENTION_MAX,
                      );
                      setRetentionError(result.message);
                      if (!result.valid) return;
                      updateSetting("dataRetentionDays", result.value);
                    }
                    setCaneditretention((prev) => !prev);
                  }}
                >
                  {caneditretention ? "Done" : "Edit"}
                </Button>
                {caneditretention && (
                  <Button
                    size="sm"
                    height="34px"
                    px={3}
                    fontSize="12px"
                    fontWeight="500"
                    borderRadius="8px"
                    borderWidth="0.5px"
                    boxShadow="none"
                    bg="red.50"
                    color="red.500"
                    borderColor="red.100"
                    _hover={{ bg: "red.100" }}
                    onClick={() => {
                      setRetentionDisplay(String(settings.dataRetentionDays));
                      setRetentionError("");
                      setCaneditretention(false);
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </HStack>
              <FormErrorMessage fontSize="11px">{retentionError}</FormErrorMessage>
              <Text fontSize="12px" color="gray.500" mt={1}>
                Min {RETENTION_MIN} days · Max {RETENTION_MAX} days
              </Text>
            </FormControl>
            <FormControl isInvalid={Boolean(pollingError)}>
              <FormLabel {...FORM_LABEL_PROPS}>Notification Poll Interval (seconds)</FormLabel>
              <HStack spacing={2}>
                <NumberInput
                  isDisabled={!caneditpoll}
                  flex={1}
                  min={POLLING_MIN}
                  max={POLLING_MAX}
                  value={pollingDisplay}
                  keepWithinRange={false}
                  clampValueOnBlur={false}
                  onChange={(valueString) => {
                    setPollingDisplay(valueString);
                    setPollingError("");
                    setIsDirty(true);
                    const parsed = Number(valueString);
                    if (Number.isFinite(parsed)) updateSetting("notificationPollingSeconds", parsed);
                  }}
                  onBlur={() => {
                    const result = validateNumericInput(
                      pollingDisplay,
                      "Notification refresh (seconds)",
                      POLLING_MIN,
                      POLLING_MAX,
                    );
                    setPollingError(result.message);
                    if (result.valid) updateSetting("notificationPollingSeconds", result.value);
                  }}
                >
                  <NumberInputField {...INPUT_PROPS} />
                </NumberInput>
                <Button
                  size="sm"
                  height="34px"
                  px={3}
                  fontSize="12px"
                  fontWeight="500"
                  borderRadius="8px"
                  borderWidth="0.5px"
                  boxShadow="none"
                  bg={caneditpoll ? "green.50" : "gray.50"}
                  color={caneditpoll ? "green.600" : "gray.500"}
                  borderColor={caneditpoll ? "green.200" : "gray.200"}
                  _hover={{ bg: caneditpoll ? "green.100" : "gray.100" }}
                  onClick={() => {
                    if (caneditpoll) {
                      const result = validateNumericInput(
                        pollingDisplay,
                        "Notification refresh (seconds)",
                        POLLING_MIN,
                        POLLING_MAX,
                      );
                      setPollingError(result.message);
                      if (!result.valid) return;
                      updateSetting("notificationPollingSeconds", result.value);
                    }
                    setCaneditpoll((prev) => !prev);
                  }}
                >
                  {caneditpoll ? "Done" : "Edit"}
                </Button>
                {caneditpoll && (
                  <Button
                    size="sm"
                    height="34px"
                    px={3}
                    fontSize="12px"
                    fontWeight="500"
                    borderRadius="8px"
                    borderWidth="0.5px"
                    boxShadow="none"
                    bg="red.50"
                    color="red.500"
                    borderColor="red.100"
                    _hover={{ bg: "red.100" }}
                    onClick={() => {
                      setPollingDisplay(String(settings.notificationPollingSeconds));
                      setPollingError("");
                      setCaneditpoll(false);
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </HStack>
              <FormErrorMessage fontSize="11px">{pollingError}</FormErrorMessage>
              <Text fontSize="12px" color="gray.500" mt={1}>
                Min {POLLING_MIN}s · Max {POLLING_MAX}s · Changes apply on next poll tick
              </Text>
            </FormControl>
          </Flex>
        </CardBody>
      </Card>

      {/* Danger zone */}
      <Card {...CARD_PROPS} borderColor="red.100">
        <CardBody px={5} py={4}>
          <HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
            <Box>
              <Text fontSize="13px" fontWeight="500" color="gray.700" mb="2px">
                Run Retention Cleanup
              </Text>
              <Text fontSize="12px" color="gray.500">
                Immediately deletes CDRs older than the configured retention window.
              </Text>
            </Box>
            <Button
              size="sm"
              leftIcon={<FiRefreshCw size={12} />}
              onClick={handleRunRetention}
              isLoading={retentionRunning}
              isDisabled={retentionRunning}
              bg="red.50"
              color="red.600"
              borderWidth="0.5px"
              borderColor="red.200"
              fontWeight="500"
              fontSize="12px"
              borderRadius="8px"
              _hover={{ bg: "red.100" }}
              boxShadow="none"
            >
              Run Now
            </Button>
          </HStack>
        </CardBody>
      </Card>
    </VStack>
  );
};

export default DataRetentionTab;