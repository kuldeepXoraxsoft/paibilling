import React from "react";
import { Box, HStack } from "@chakra-ui/react";

const LineTabs = ({
  tabs = [],
  activeTab,
  onChange,
  mb = 4,
  mt = 4,
  px = 5,
  py = 3,
  fontSize = "14px",
}) => {
  return (
    <HStack
      spacing={0}
      borderBottom="1px solid"
      borderColor="gray.200"
      mb={mb}
      // mt={mt}
      overflowX="auto"
      sx={{
        "&::-webkit-scrollbar": {
          display: "none",
        },
        scrollbarWidth: "none",
      }}
    >
      {tabs.map(({ id, label, icon: Icon }) => {
        const isActive = activeTab === id;

        return (
          <Box
            key={id}
            as="button"
            type="button"
            onClick={() => onChange(id)}
            px={px}
            py={py}
            display="flex"
            alignItems="center"
            gap={2}
            fontSize={fontSize}
            fontWeight={isActive ? "600" : "500"}
            color={isActive ? "blue.700" : "gray.600"}
            borderBottom="2px solid"
            borderBottomColor={
              isActive ? "blue.700" : "transparent"
            }
            bg="transparent"
            cursor="pointer"
            whiteSpace="nowrap"
            transition="all 0.15s ease"
            _hover={{
              color: "blue.700",
            }}
          >
            {Icon && <Icon size={15} />}
            {label}
          </Box>
        );
      })}
    </HStack>
  );
};

export default LineTabs;