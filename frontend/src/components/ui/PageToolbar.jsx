import React from "react";
import { Flex, HStack } from "@chakra-ui/react";

/**
 * The row above a table / report: filters on the left, page actions on the right.
 * This is where buttons that used to sit in the per-page navbar now live
 * (Generate Invoice, Download sheet, Add Account, Record Payment ...).
 *
 *   <PageToolbar
 *     left={<><SearchInput onSearch={t.setSearch} /><SelectInput .../></>}
 *     right={<ActionButton color="blue" leftIcon={<FiPlus />}>Add Account</ActionButton>}
 *   />
 */
const PageToolbar = ({ left, right, mb = 3, ...rest }) => (
  <Flex
    direction={{ base: "column", lg: "row" }}
    align={{ base: "stretch", lg: "center" }}
    justify="space-between"
    gap={2}
    mb={mb}
    {...rest}
  >
    <Flex flex={1} minW={0} gap={2} wrap="wrap" align="center">
      {left}
    </Flex>
    {right && (
      <HStack spacing={2} flexShrink={0} wrap="wrap" justify={{ base: "flex-start", lg: "flex-end" }}>
        {right}
      </HStack>
    )}
  </Flex>
);

export default PageToolbar;
