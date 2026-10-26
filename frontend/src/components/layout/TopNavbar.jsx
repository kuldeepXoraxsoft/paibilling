import React, { useEffect } from "react";
import { Box, Flex, HStack, Text } from "@chakra-ui/react";
import { useLocation } from "react-router-dom";
import { getRouteMeta } from "../../config/routes";
import UtcClock from "./UtcClock";
import NotificationBell from "./NotificationBell";
import UserMenu from "./UserMenu";
import { useBranding } from "../../context/BrandingContext";

export const TOPBAR_HEIGHT = "60px";

// Rendered ONCE by AppLayout. Shows: page title (from route config),
// UTC time, notifications and the logged-in user menu. Nothing page-specific.
const TopNavbar = () => {
  const { pathname } = useLocation();
  const meta = getRouteMeta(pathname);
  const { branding } = useBranding();

  useEffect(() => {
    document.title = meta?.title ? `${meta.title} | ${branding.companyName}` : branding.companyName;
  }, [meta?.title, branding.companyName]);

  return (
    <Flex
      as="header"
      position="sticky"
      top={0}
      zIndex="sticky"
      h={TOPBAR_HEIGHT}
      px={{ base: 3, md: 5 }}
      gap={3}
      m={2}
      align="center"
      justify="space-between"
      // bgGradient="linear(to-r, blue.700, blue.600, blue.400)"
      bg={"blue.700"}
      borderBottom="1px solid"
      borderColor="gray.200"
      borderRadius={"12px"}
    >
      <Box minW={0}>
        <Text textStyle="pageTitle" noOfLines={1}>
          {meta?.title}
        </Text>
        {meta?.description && (
          <Text textStyle="subtitle" noOfLines={1} display={{ base: "none", lg: "block" }}>
            {meta.description}
          </Text>
        )}
      </Box>

      <HStack spacing={{ base: 1, md: 3 }} flexShrink={0}>
        <UtcClock />
        <NotificationBell />
        <UserMenu />
      </HStack>
    </Flex>
  );
};

export default TopNavbar;
