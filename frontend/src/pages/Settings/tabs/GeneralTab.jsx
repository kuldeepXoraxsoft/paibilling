import React, { useState } from "react";
import { Box, Button, Card, CardBody, FormControl, FormLabel, Grid, VStack } from "@chakra-ui/react";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
} from "../../../components/memoizedinput/memoizedinput";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../constants";
import SectionHeader from "../components/SectionHeader";
import ToggleRow from "../components/ToggleRow";

const GeneralTab = ({ settings, updateSetting }) => {
  const [canEditCompany, setCanEditCompany] = useState(false);

  return (
    <VStack spacing={5} align="stretch">
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>System</SectionHeader>
          <Grid templateColumns={{ base: "1fr", md: "1fr 1fr 1fr" }} gap={4}>
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Company Name</FormLabel>
              <Box position="relative">
                <Input
                  {...INPUT_PROPS}
                  pr="5.5rem"
                  isDisabled={!canEditCompany}
                  value={settings.systemName || ""}
                  onChange={(e) => updateSetting("systemName", e.target.value)}
                />
                <Button
                  size="xs"
                  position="absolute"
                  right="0.5rem"
                  top="50%"
                  transform="translateY(-50%)"
                  height="26px"
                  px={3}
                  fontSize="11px"
                  fontWeight="500"
                  borderRadius="7px"
                  borderWidth="0.5px"
                  boxShadow="none"
                  bg={canEditCompany ? "green.50" : "gray.50"}
                  color={canEditCompany ? "green.600" : "gray.500"}
                  borderColor={canEditCompany ? "green.200" : "gray.200"}
                  _hover={{ bg: canEditCompany ? "green.100" : "gray.100" }}
                  onClick={() => setCanEditCompany((prev) => !prev)}
                >
                  {canEditCompany ? "Done" : "Edit"}
                </Button>
              </Box>
            </FormControl>

            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Currency</FormLabel>
              <Select
                isDisabled={true}
                {...INPUT_PROPS}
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
                isDisabled={true}
                {...INPUT_PROPS}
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
    </VStack>
  );
};

export default GeneralTab;