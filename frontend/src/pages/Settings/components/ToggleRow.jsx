import React from "react";
import { HStack, Text, Switch } from "@chakra-ui/react";

const ToggleRow = ({ label, isChecked, onChange }) => (
  <HStack
    justify="space-between"
    py={3}
    borderBottomWidth="0.5px"
    borderColor="gray.100"
  >
    <Text fontSize="14px" color="gray.700">
      {label}
    </Text>
    <Switch
      size="sm"
      colorScheme="blue"
      isChecked={isChecked}
      onChange={onChange}
    />
  </HStack>
);

export default ToggleRow;