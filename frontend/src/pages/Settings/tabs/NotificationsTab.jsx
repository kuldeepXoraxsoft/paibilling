import React, { useEffect, useRef } from "react";
import { Box, Card, CardBody, VStack } from "@chakra-ui/react";
import { CARD_PROPS } from "../constants";
import SectionHeader from "../components/SectionHeader";
import ToggleRow from "../components/ToggleRow";

const NOTIFY_TOGGLES = [
  { key: "notifyInvoiceGenerated", label: "Invoice Generated" },
  { key: "notifyPaymentDue", label: "Payment Due" },
  { key: "notifyPaymentReceived", label: "Payment Received" },
  { key: "notifyDisputes", label: "Dispute Alerts" },
  { key: "notifyErrors", label: "System Errors" },
];

const NotificationsTab = ({ settings, updateSetting }) => {
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  return (
    <VStack spacing={5} align="stretch">
      {/* Notification event toggles */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Notification Events</SectionHeader>
          <Box>
            {NOTIFY_TOGGLES.map(({ key, label }) => (
              <ToggleRow
                key={key}
                label={label}
                isChecked={settings[key] !== false}
                onChange={(e) => updateSetting(key, e.target.checked)}
              />
            ))}
          </Box>
        </CardBody>
      </Card>
    </VStack>
  );
};

export default NotificationsTab;