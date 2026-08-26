import React from "react";
import { Text } from "@chakra-ui/react";
import { SECTION_LABEL } from "../Constants";

const SectionHeader = ({ children }) => (
  <Text {...SECTION_LABEL} mb={3}>
    {children}
  </Text>
);

export default SectionHeader;