import React from "react";
import { HStack, Icon, Text } from "@chakra-ui/react";
import { FiClock } from "react-icons/fi";
import { formatInTimeZone } from "date-fns-tz";
import { useNow } from "../../hooks/useNow";

const UtcClock = () => {
  const now = useNow(1000);

  return (
    <HStack
      spacing={2}
      px={3}
      py={1.5}
      // bg="blue.100"
      // bg={"white"}
      borderRadius="full"
      whiteSpace="nowrap"
      flexShrink={0}
      title="Current UTC time"
      align="center"
    >
      <Icon as={FiClock} color="white" boxSize={4} flexShrink={0} />

      <Text
        display={{ base: "none", lg: "block" }}
        fontSize="13px"
        fontWeight={500}
        lineHeight="1"
        // color="gray.700"
        color={"white"}
      >
        {formatInTimeZone(now, "UTC", "MMM dd, yyyy")}
      </Text>

      <Text
        fontSize="13px"
        fontWeight={700}
        lineHeight="1"
        // color="gray.600"
        color={"white"}
        sx={{ fontVariantNumeric: "tabular-nums" }}
      >
        {formatInTimeZone(now, "UTC", "HH:mm:ss")} UTC
      </Text>
    </HStack>
  );
};

export default UtcClock;