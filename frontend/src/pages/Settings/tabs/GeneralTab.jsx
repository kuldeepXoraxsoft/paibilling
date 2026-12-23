import React, { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardBody,
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  Grid,
  HStack,
  Icon,
  IconButton,
  VStack,
} from "@chakra-ui/react";
import { FiCheck, FiX } from "react-icons/fi";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../../../components/memoizedinput/memoizedinput";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../Constants";
import SectionHeader from "../components/SectionHeader";
import ToggleRow from "../components/ToggleRow";
import ExposureStartCard from "../components/ExposureStartCard";
import LogoUploader from "../../../components/ui/Logouploader";
import { useBranding } from "../../../context/BrandingContext";

const GeneralTab = ({
  settings,
  updateSetting,
  logoDraft,
  onLogoChange,
  onExposureStartSaved,
}) => {
  const { branding } = useBranding();
  // Pending pick > pending removal > logo currently saved on the server
  const logoValue = logoDraft?.file
    ? logoDraft.preview
    : logoDraft?.removed
      ? ""
      : branding.logoUrl;
  const [isEditingCompany, setIsEditingCompany] = useState(false);
  const [companyDraft, setCompanyDraft] = useState("");
  const [companyError, setCompanyError] = useState("");
  const companyWrapRef = useRef(null);

  const savedCompanyName = settings.systemName || "";

  // Focus the input as soon as edit mode turns on
  useEffect(() => {
    if (isEditingCompany) {
      const el = companyWrapRef.current?.querySelector("input");
      el?.focus();
      el?.select();
    }
  }, [isEditingCompany]);

  const startEditCompany = () => {
    setCompanyDraft(savedCompanyName);
    setCompanyError("");
    setIsEditingCompany(true);
  };

  const cancelEditCompany = () => {
    setIsEditingCompany(false);
    setCompanyError("");
  };

  const saveCompany = () => {
    const next = companyDraft.trim();
    if (!next) {
      setCompanyError("Company name can't be empty.");
      return;
    }
    if (next !== savedCompanyName) updateSetting("systemName", next);
    setIsEditingCompany(false);
    setCompanyError("");
  };

  const handleCompanyKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveCompany();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEditCompany();
    }
  };

  return (
    <VStack spacing={5} align="stretch">
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>System</SectionHeader>
          <Grid templateColumns={{ base: "1fr", md: "1fr 1fr 1fr" }} gap={4}>
            <FormControl isInvalid={!!companyError}>
              <FormLabel {...FORM_LABEL_PROPS}>Company Name</FormLabel>
              <Box position="relative" ref={companyWrapRef}>
                <Input
                  {...INPUT_PROPS}
                  pr={isEditingCompany ? "8.5rem" : "4.5rem"}
                  isDisabled={!isEditingCompany}
                  value={isEditingCompany ? companyDraft : savedCompanyName}
                  onChange={(e) => {
                    setCompanyDraft(e.target.value);
                    if (companyError) setCompanyError("");
                  }}
                  onKeyDown={handleCompanyKeyDown}
                />

                <HStack
                  spacing={1.5}
                  position="absolute"
                  right="0.5rem"
                  top="50%"
                  transform="translateY(-50%)"
                  zIndex={1}
                >
                  {isEditingCompany ? (
                    <>
                      <IconButton
                        aria-label="Cancel editing"
                        title="Cancel (Esc)"
                        icon={<Icon as={FiX} boxSize={3.5} />}
                        size="xs"
                        height="26px"
                        minW="26px"
                        borderRadius="7px"
                        borderWidth="0.5px"
                        boxShadow="none"
                        bg="gray.50"
                        color="gray.500"
                        borderColor="gray.200"
                        _hover={{ bg: "gray.100" }}
                        onClick={cancelEditCompany}
                      />
                      <Button
                        size="xs"
                        height="26px"
                        px={3}
                        fontSize="11px"
                        fontWeight="500"
                        borderRadius="7px"
                        borderWidth="0.5px"
                        boxShadow="none"
                        bg="green.50"
                        color="green.600"
                        borderColor="green.200"
                        _hover={{ bg: "green.100" }}
                        leftIcon={<Icon as={FiCheck} boxSize={3} />}
                        title="Save (Enter)"
                        onClick={saveCompany}
                      >
                        Save
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="xs"
                      height="26px"
                      px={3}
                      fontSize="11px"
                      fontWeight="500"
                      borderRadius="7px"
                      borderWidth="0.5px"
                      boxShadow="none"
                      bg="gray.50"
                      color="gray.500"
                      borderColor="gray.200"
                      _hover={{ bg: "gray.100" }}
                      onClick={startEditCompany}
                    >
                      Edit
                    </Button>
                  )}
                </HStack>
              </Box>
              <FormErrorMessage fontSize="12px">{companyError}</FormErrorMessage>
            </FormControl>

            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Currency</FormLabel>
              <Select
                {...INPUT_PROPS}
                isDisabled
                value={settings.currency || "USD"}
                onChange={(e) => updateSetting("currency", e.target.value)}
              >
                <option value="USD">USD — US Dollar</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="INR">INR — Indian Rupee</option>
              </Select>
            </FormControl>

            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Timezone</FormLabel>
              <Select
                {...INPUT_PROPS}
                isDisabled
                value={settings.timezone || "UTC"}
                onChange={(e) => updateSetting("timezone", e.target.value)}
              >
                <option value="UTC">UTC</option>
                <option value="EST">EST — Eastern</option>
                <option value="PST">PST — Pacific</option>
                <option value="IST">IST — India</option>
              </Select>
            </FormControl>
          </Grid>
        </CardBody>
      </Card>

      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Branding</SectionHeader>
          <FormControl maxW={{ base: "100%", md: "480px" }}>
            <FormLabel {...FORM_LABEL_PROPS}>Company Logo</FormLabel>
            <LogoUploader value={logoValue} onChange={onLogoChange} />
            <FormHelperText fontSize="12px" color="gray.500">
              Shown in the sidebar. Billing classes can use their own logo. A square image works best.
            </FormHelperText>
          </FormControl>
        </CardBody>
      </Card>

      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Email Preferences</SectionHeader>
          <Box>
            <ToggleRow
              label="Email notifications enabled"
              isChecked={settings.emailNotifications !== false}
              onChange={(e) => updateSetting("emailNotifications", e.target.checked)}
            />
          </Box>
        </CardBody>
      </Card>

      <ExposureStartCard
        exposureStartAt={settings.exposureStartAt}
        onSaved={onExposureStartSaved}
      />
    </VStack>
  );
};

export default GeneralTab;