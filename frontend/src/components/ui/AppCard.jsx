import React from "react";
import { Box, Card, CardBody, CardHeader, Flex, HStack, Icon, Text } from "@chakra-ui/react";

/**
 * The standard card. Plain:   <AppCard>...</AppCard>
 * With header:               <AppCard title="Report configuration" icon={FiSliders}
 *                                     actions={<ActionButton>Download</ActionButton>}>...</AppCard>
 * `noPadding` for tables; `accent="blue.400"` adds the left accent bar used on filter cards.
 */
const AppCard = ({ title, subtitle, icon, actions, children, noPadding = false, accent, bodyProps, ...rest }) => (
  <Card
    variant="app"
    overflow="hidden"
    borderLeft={accent ? "3px solid" : undefined}
    borderLeftColor={accent}
    {...rest}
  >
    {(title || actions) && (
      <CardHeader px={4} py={2.5} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
        <Flex justify="space-between" align="center" gap={3} wrap="wrap">
          <HStack spacing={2.5} minW={0}>
            {icon && <Icon as={icon} boxSize={4} color="blue.500" />}
            <Box minW={0}>
              {title && <Text textStyle="cardTitle" noOfLines={1}>{title}</Text>}
              {subtitle && <Text textStyle="caption" noOfLines={1}>{subtitle}</Text>}
            </Box>
          </HStack>
          {actions}
        </Flex>
      </CardHeader>
    )}
    <CardBody p={noPadding ? 0 : 4} {...bodyProps}>
      {children}
    </CardBody>
  </Card>
);

export default AppCard;
