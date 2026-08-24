import React from "react";
import { Text } from "@chakra-ui/react";
import { SECTION_LABEL } from "../constants";

const SectionHeader = ({ children }) => (
  <Text {...SECTION_LABEL} mb={3}>
    {children}
  </Text>
);

export default SectionHeader;