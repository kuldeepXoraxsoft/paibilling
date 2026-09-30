import React from "react";
import { Box, Card, CardBody, CardHeader, Flex, HStack, Text } from "@chakra-ui/react";
import IconTile from "./IconTile";
import { ui } from "./theme";

// Shared shell for every dashboard panel: icon + title + optional action.
const SectionCard = ({
  icon,
  tone = "teal",
  title,
  subtitle,
  action,
  children,
  bodyProps,
  ...rest
}) => (
  <Card
    bg={ui.surface}
    border="1px solid"
    borderColor={ui.border}
    borderRadius={ui.radius}
    boxShadow={ui.shadow}
    overflow="hidden"
    {...rest}
  >
    <CardHeader
      px={4}
      py={1}
      bg={"rgb(237, 242, 247)"}
    >
      <Flex
        justify="space-between"
        align={{ base: "stretch", md: "center" }}
        direction={{ base: "column", md: "row" }}
        gap={3}
      >
        <HStack spacing={3} minW={0}>
          <IconTile icon={icon} tone={tone} />
          <Box minW={0}>
            <Text fontSize="md" fontWeight={600} color={"gray.600"} noOfLines={1}>
              {title}
            </Text>
            {subtitle && (
              <Text fontSize="xs" color={ui.inkMuted} noOfLines={1}>
                {subtitle}
              </Text>
            )}
          </Box>
        </HStack>
        {action}
      </Flex>
    </CardHeader>
    <CardBody {...bodyProps}>{children}</CardBody>
  </Card>
);

export default SectionCard;