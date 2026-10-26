import React from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import AppCard from "./AppCard";

/** KPI tile. <StatCard title="Completed Calls" value="1,204" helpText="Total 1,540" icon={FiPhoneCall} color="purple" /> */
const StatCard = ({ title, value, helpText, icon, color = "blue", isLoading = false }) => (
  <AppCard bodyProps={{ px: 4, py: 3 }}>
    <Flex justify="space-between" align="center" gap={3}>
      <Box minW={0}>
        <Text textStyle="overline" color="gray.500" noOfLines={1}>{title}</Text>
        <Text textStyle="statValue" mt={1.5} opacity={isLoading ? 0.4 : 1}>
          {isLoading ? "…" : value}
        </Text>
        {helpText && <Text textStyle="caption" mt={1} noOfLines={1}>{helpText}</Text>}
      </Box>
      {icon && (
        <Flex w="40px" h="40px" borderRadius="lg" bg={`${color}.50`} color={`${color}.500`} align="center" justify="center" flexShrink={0}>
          <Icon as={icon} boxSize={5} />
        </Flex>
      )}
    </Flex>
  </AppCard>
);

export default StatCard;
