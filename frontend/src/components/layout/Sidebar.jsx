import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Collapse,
  Flex,
  Icon,
  Image,
  Link as ChakraLink,
  Text,
  VStack,
} from "@chakra-ui/react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { FiChevronDown, FiChevronRight } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { buildNav } from "../../config/navigation";
import { useBranding, FALLBACK_LOGO } from "../../context/BrandingContext";

export const SIDEBAR_WIDTH = "250px";

const linkStyles = (active) => ({
  color: active ? "blue.700" : "gray.500",
  fontWeight: active ? 600 : 500,
  fontSize: "sm",
  borderRadius: "full",
  display: "flex",
  alignItems: "center",
  transition: "all 0.2s",
  bgGradient: active ? "linear(to-r,gray.200,gray.50)" : "transparent",
  _hover: {
    textDecoration: "none",
    bg: "gray.100",
    color: "blue.700",
  },
});

// Brand + navigation only. Notifications, user, logout and change-password
// now live in TopNavbar.
const Sidebar = () => {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { branding } = useBranding();
  const [logoFailed, setLogoFailed] = useState(false);
  const [openGroup, setOpenGroup] = useState(null);

  // If the uploaded logo URL is broken, fall back to the bundled one.
  useEffect(() => {
    setLogoFailed(false);
  }, [branding.logoUrl]);

  const items = useMemo(() => buildNav(user?.role), [user?.role]);

  // Open the dropdown that contains the current route.
  useEffect(() => {
    const group = items.find((i) => i.isDropdown && i.subItems.some((s) => s.path === pathname));
    if (group) setOpenGroup(group.label);
  }, [pathname, items]);

  return (
    <Flex
      direction="column"
      w={SIDEBAR_WIDTH}
      h="100%"
      bg="white"
      borderRight="1px solid"
      borderColor="gray.200"
      overflow="hidden"
    >
      <Flex align="center" justify="center" gap={1} py={3} bgGradient="linear(to-r,gray.100,gray.50)" mb={2}>
        <Image
          src={branding.logoUrl && !logoFailed ? branding.logoUrl : FALLBACK_LOGO}
          alt={`${branding.companyName} logo`}
          boxSize="60px"
          objectFit="contain"
          onError={() => setLogoFailed(true)}
        />
        <VStack spacing={0} align="start">
          <Text
            fontSize="lg"
            fontWeight="medium"
            color={"blue.700"}
            lineHeight="short"
            noOfLines={1}
            maxW="140px"
            title={branding.companyName}
          >
            {branding.companyName}
          </Text>
          <Text textStyle="caption" lineHeight="short">Reports & Billing Platform</Text>
        </VStack>
      </Flex>

      <VStack
        as="nav"
        aria-label="Main navigation"
        p={2}
        pl={4}
        spacing={1}
        align="stretch"
        flex={1}
        minH={0}
        overflowY="auto"
        sx={{ "&::-webkit-scrollbar": { display: "none" }, scrollbarWidth: "none" }}
      >
        {items.map((item) => {
          if (!item.isDropdown) {
            const active = pathname === item.path;
            return (
              <ChakraLink
                key={item.path}
                as={RouterLink}
                to={item.path}
                p={3}
                {...linkStyles(active)}
                onClick={() => setOpenGroup(null)}
              >
                <Icon as={item.icon} mr={3} boxSize={4} />
                {item.label}
              </ChakraLink>
            );
          }

          const groupActive = item.subItems.some((s) => s.path === pathname);
          const isOpen = openGroup === item.label;
          return (
            <Box key={item.label}>
              <Flex
                p={3}
                alignItems="center"
                justifyContent="space-between"
                cursor="pointer"
                borderRadius="md"
                fontSize="sm"
                transition="all 0.2s"
                color={groupActive ? "blue.600" : "gray.500"}
                fontWeight={groupActive ? 600 : 500}
                // textTransform={groupActive ? "uppercase" : "none"}
                onClick={() => setOpenGroup(isOpen ? null : item.label)}
              >
                <Flex alignItems="center">
                  <Icon as={item.icon} mr={3} boxSize={4} />
                  {item.label}
                </Flex>
                <Icon as={isOpen ? FiChevronDown : FiChevronRight} boxSize={4} />
              </Flex>
              <Collapse in={isOpen} animateOpacity>
                <VStack spacing={1} align="stretch" mt={1} ml={6}>
                  {item.subItems.map((sub) => (
                    <ChakraLink
                      key={sub.path}
                      as={RouterLink}
                      to={sub.path}
                      p={2}
                      pl={6}
                      {...linkStyles(pathname === sub.path)}
                    >
                      <Icon as={sub.icon} mr={2} boxSize={4} />
                      {sub.label}
                    </ChakraLink>
                  ))}
                </VStack>
              </Collapse>
            </Box>
          );
        })}
      </VStack>
    </Flex>
  );
};

export default Sidebar;
