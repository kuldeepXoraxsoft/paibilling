import React, { useState } from "react";
import { Badge, Grid, HStack, Box, Card, CardBody, Switch, Text, VStack } from "@chakra-ui/react";
import { FiMail } from "react-icons/fi";
import useNotify from "../../../utils/notify";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../../../components/memoizedinput/memoizedinput";
import { sendTestEmail } from "../../../utils/api";
import ActionButton from "../../../components/Button";
import { CARD_PROPS, EMAIL_PROFILE_CARDS, INPUT_PROPS } from "../Constants";
import { applyProfileSnapshot, getProfileSnapshot } from "../Helpers";
import SectionHeader from "../components/SectionHeader";
import EmailProfileCard from "../components/EmailProfileCard";

const EmailSettingsTab = ({ settings, updateSetting }) => {
  const syncEmailProfiles = Boolean(settings.syncEmailProfiles);
  const billingSnapshot = getProfileSnapshot(settings, "billing");
  const notify = useNotify();
  const [testTo, setTestTo] = useState(settings.notificationEmail || "");
  const [testProfile, setTestProfile] = useState("management");
  const [sendingTest, setSendingTest] = useState(false);

  const handleToggleSync = (enabled) => {
    updateSetting("syncEmailProfiles", enabled);
    if (enabled) {
      const sourceSnapshot = getProfileSnapshot(settings, "billing");
      EMAIL_PROFILE_CARDS.map((p) => p.key).forEach((key) =>
        applyProfileSnapshot(updateSetting, key, sourceSnapshot),
      );
    }
  };

  const handleTestMail = async () => {
    if (!testTo.trim()) {
      notify({
        title: "Recipient required",
        status: "warning",
      });
      return;
    }

    setSendingTest(true);

    try {
      await sendTestEmail({
        profile: testProfile,
        to: testTo.trim(),
      });

      notify({
        title: "Test email sent",
        status: "success",
      });
    } catch (error) {
      notify({
        title: "Failed to send test email",
        description: error?.message || "Something went wrong",
        status: "error",
      });
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <VStack spacing={5} align="stretch">
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={4}>
          <HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
            <Box>
              <Text fontSize="15px" fontWeight="500" color="gray.700" mb="2px">
                Use same SMTP settings for all profiles
              </Text>
              <Text fontSize="13px" color="gray.500">
                When enabled, saving any email card copies that SMTP
                configuration to billing, reports, rates, and management.
              </Text>
            </Box>
            <HStack spacing={3}>
              <Badge
                colorScheme={syncEmailProfiles ? "green" : "gray"}
                variant="subtle"
                borderRadius="full"
                px={2}
                fontWeight={500}
              >
                {syncEmailProfiles ? "Linked" : "Independent"}
              </Badge>
              <Switch
                size="sm"
                colorScheme="blue"
                isChecked={syncEmailProfiles}
                onChange={(e) => handleToggleSync(e.target.checked)}
              />
            </HStack>
          </HStack>
        </CardBody>
      </Card>
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={4}>
          <SectionHeader>Test SMTP Configuration</SectionHeader>
          <Grid
            templateColumns={{ base: "1fr", md: "220px minmax(0, 1fr) auto" }}
            gap={3}
            alignItems="center"
          >
            <Select
              {...INPUT_PROPS}
              w="full"
              minW={0}
              value={testProfile}
              onChange={(e) => setTestProfile(e.target.value)}
            >
              {EMAIL_PROFILE_CARDS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.title}
                </option>
              ))}
            </Select>
            <Input
              {...INPUT_PROPS}
              w="full"
              minW={0}
              placeholder="recipient@example.com"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
            />

            <ActionButton
              color="blue"
              leftIcon={<FiMail />}
              onClick={handleTestMail}
              loading={sendingTest}
              loadingText={"Sending..."}
            >
              Send test Email
            </ActionButton>
          </Grid>
        </CardBody>
      </Card>
      <Grid templateColumns={{ base: "1fr", xl: "repeat(2, 1fr)" }} gap={4}>
        {EMAIL_PROFILE_CARDS.map((profile) => (
          <EmailProfileCard
            key={profile.key}
            profileKey={profile.key}
            title={profile.title}
            description={profile.description}
            settings={settings}
            updateSetting={updateSetting}
            syncAllProfiles={syncEmailProfiles}
            linkedSnapshot={billingSnapshot}
          />
        ))}
      </Grid>
    </VStack>
  );
};

export default EmailSettingsTab;