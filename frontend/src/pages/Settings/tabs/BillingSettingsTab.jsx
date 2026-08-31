import React, { useCallback, useEffect, useState } from "react";
import { Box, Card, CardBody, Grid, Spinner, Text, VStack } from "@chakra-ui/react";
import { FiPlus } from "react-icons/fi";
import useNotify from "../../../utils/notify";
import { MemoizedInput as Input } from "../../../components/memoizedinput/memoizedinput";
import { fetchBillingClassProfiles, updateBillingClassProfile } from "../../../utils/api";
import ActionButton from "../../../components/Button";
import { CARD_PROPS, INPUT_PROPS } from "../Constants";
import { normalizeBillingProfile } from "../Helpers";
import SectionHeader from "../components/SectionHeader";
import BillingProfileCard from "../components/BillingProfileCard";


const BillingSettingsTab = () => {
  const notify = useNotify();
  const [profiles, setProfiles] = useState([]);
  const [newTag, setNewTag] = useState("");
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadProfiles = useCallback(async () => {
    setLoadingProfiles(true);
    try {
      const list = await fetchBillingClassProfiles();
      const normalized = Array.isArray(list)
        ? list.map((item) => normalizeBillingProfile(item)).filter((item) => item.tag)
        : [];
      setProfiles(normalized);

      if (normalized.length === 0) return;
    } catch (error) {
      notify({
        title: "Failed to load billing settings",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      setLoadingProfiles(false);
    }
  }, [notify]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const handleCreateTag = async () => {
    const tag = String(newTag || "").trim().toLowerCase();
    if (!tag) {
      notify({ title: "Tag required", status: "warning" });
      return;
    }
    if (profiles.some((item) => item.tag === tag)) {
      notify({ title: "Tag already exists", status: "warning" });
      return;
    }

    setSavingProfile(true);
    try {
      await updateBillingClassProfile(tag, {
        tag,
        displayName: tag,
        companyName: "",
        addressLines: [],
        email: "",
        phone: "",
        footerText: "",
        paymentInfo: {
          beneficiaryName: "",
          bankName: "",
          swiftCode: "",
          accountNo: "",
          iban: "",
          bankAddress: "",
          accountCurrency: "",
        },
      });
      setNewTag("");
      await loadProfiles();
      notify({ title: "Billing class created", status: "success" });
    } catch (error) {
      notify({
        title: "Failed to create billing class",
        description: error.message,
        status: "error",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <VStack spacing={5} align="stretch">
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Billing Class Profiles</SectionHeader>
          <Grid templateColumns={{ base: "1fr", md: "minmax(0, 1fr) auto" }} gap={3} alignItems="center">
            <Input
              {...INPUT_PROPS}
              placeholder="New billing class tag (e.g. cyvoraeu)"
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
            />
            <ActionButton
              color="blue"
              leftIcon={<FiPlus />}
              onClick={handleCreateTag}
              loading={savingProfile}
              disabled={savingProfile}
            >
              Add Tag
            </ActionButton>
          </Grid>
        </CardBody>
      </Card>

      {loadingProfiles ? (
        <Box py={12} textAlign="center">
          <Spinner size="sm" color="blue.400" />
        </Box>
      ) : profiles.length === 0 ? (
        <Text textAlign="center" fontSize="13px" color="gray.500">
          No billing classes defined yet.
        </Text>
      ) : (
        <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={4}>
          {profiles.map((p) => (
            <Box key={p.tag}>
              <BillingProfileCard profile={p} profiles={profiles} onSaved={loadProfiles} />
            </Box>
          ))}
        </Grid>
      )}
    </VStack>
  );
};

export default BillingSettingsTab;
