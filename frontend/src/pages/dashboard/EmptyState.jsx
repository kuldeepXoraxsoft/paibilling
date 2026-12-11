import React from "react";
import { Text, VStack } from "@chakra-ui/react";
import IconTile from "./IconTile";
import { ui } from "./theme";

const EmptyState = ({ icon, title, hint, minH = "180px" }) => (
  <VStack minH={minH} justify="center" spacing={2} px={4} py={6}>
    <IconTile icon={icon} tone="slate" size="40px" />
    <Text fontSize="sm" fontWeight={600} color={ui.inkSoft}>
      {title}
    </Text>
    {hint && (
      <Text fontSize="xs" color={ui.inkMuted} textAlign="center" maxW="280px">
        {hint}
      </Text>
    )}
  </VStack>
);

export default EmptyState;

