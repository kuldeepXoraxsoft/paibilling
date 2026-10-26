import React, { useMemo, useState } from "react";
import {
  Box,
  Collapse,
  Divider,
  Flex,
  Icon,
  IconButton,
  Text,
  VStack,
} from "@chakra-ui/react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { FiChevronDown, FiChevronRight, FiMoreHorizontal, FiX } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { buildNav } from "../../config/navigation";

export const BOTTOM_NAV_HEIGHT = "60px";
const PINNED_COUNT = 4;

const IconTile = ({ icon, active, size = "38px" }) => (
  <Flex
    w={size}
    h={size}
    borderRadius="xl"
    bg={active ? "blue.100" : "gray.100"}
    align="center"
    justify="center"
    flexShrink={0}
  >
    <Icon as={icon} boxSize={4} color={active ? "blue.600" : "gray.500"} />
  </Flex>
);

const SheetLabel = ({ children }) => (
  <Text px={4} pb={1} textStyle="overline">
    {children}
  </Text>
);

// Navigation only. User / logout / notifications are in TopNavbar (also on mobile).
const MobileBottomNav = () => {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [showMore, setShowMore] = useState(false);
  const [openGroup, setOpenGroup] = useState(null);

  const items = useMemo(() => buildNav(user?.role), [user?.role]);
  const flat = items.filter((i) => !i.isDropdown);
  const groups = items.filter((i) => i.isDropdown);
  const pinned = flat.slice(0, PINNED_COUNT);
  const overflow = flat.slice(PINNED_COUNT);

  const isActive = (path) => pathname === path;
  const closeSheet = () => {
    setShowMore(false);
    setOpenGroup(null);
  };

  const sheetLink = (item, size) => {
    const active = isActive(item.path);
    return (
      <Flex
        key={item.path}
        as={RouterLink}
        to={item.path}
        align="center"
        gap={3}
        px={3}
        py={2.5}
        borderRadius="xl"
        bg={active ? "blue.50" : "transparent"}
        color={active ? "blue.600" : "gray.600"}
        fontWeight={active ? 600 : 500}
        fontSize="sm"
        _hover={{ bg: active ? "blue.50" : "gray.50", textDecoration: "none" }}
        onClick={closeSheet}
      >
        <IconTile icon={item.icon} active={active} size={size} />
        {item.label}
      </Flex>
    );
  };

  return (
    <>
      {showMore && (
        <Box position="fixed" inset={0} zIndex={1400} onClick={closeSheet}>
          <Box
            position="absolute"
            bottom={BOTTOM_NAV_HEIGHT}
            left={0}
            right={0}
            bg="white"
            borderTop="1px solid"
            borderColor="gray.200"
            boxShadow="0 -6px 32px rgba(0,0,0,0.12)"
            borderTopRadius="2xl"
            pb={4}
            maxH="75vh"
            overflowY="auto"
            sx={{
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
              animation: "sheetSlideUp 0.22s cubic-bezier(0.32,0.72,0,1)",
              "@keyframes sheetSlideUp": {
                from: { transform: "translateY(40px)", opacity: 0 },
                to: { transform: "translateY(0)", opacity: 1 },
              },
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <Flex justify="center" pt={3} pb={1}>
              <Box w="36px" h="4px" bg="gray.200" borderRadius="full" />
            </Flex>

            <Flex justify="space-between" align="center" px={4} py={2} mb={1}>
              <Text textStyle="sectionTitle">More</Text>
              <IconButton icon={<FiX />} size="sm" variant="ghost" aria-label="Close more menu" onClick={closeSheet} />
            </Flex>

            {groups.length > 0 && (
              <>
                <SheetLabel>Sections</SheetLabel>
                <VStack spacing={1} align="stretch" px={3} mb={2}>
                  {groups.map((group) => {
                    const active = group.subItems.some((s) => isActive(s.path));
                    const isOpen = openGroup === group.label;
                    return (
                      <Box key={group.label}>
                        <Flex
                          align="center"
                          gap={3}
                          px={3}
                          py={2.5}
                          borderRadius="xl"
                          cursor="pointer"
                          bg={active ? "blue.50" : "transparent"}
                          _hover={{ bg: active ? "blue.50" : "gray.50" }}
                          onClick={() => setOpenGroup(isOpen ? null : group.label)}
                        >
                          <IconTile icon={group.icon} active={active} />
                          <Text flex={1} fontSize="sm" fontWeight={active ? 600 : 500} color={active ? "blue.700" : "gray.700"}>
                            {group.label}
                          </Text>
                          <Icon as={isOpen ? FiChevronDown : FiChevronRight} boxSize={4} color="gray.400" />
                        </Flex>
                        <Collapse in={isOpen} animateOpacity>
                          <VStack spacing={0} align="stretch" mt={1} ml={3} pl={3} borderLeft="2px solid" borderColor="gray.100">
                            {group.subItems.map((sub) => sheetLink(sub, "32px"))}
                          </VStack>
                        </Collapse>
                      </Box>
                    );
                  })}
                </VStack>
              </>
            )}

            {overflow.length > 0 && (
              <>
                {groups.length > 0 && <Divider mx={4} mb={2} />}
                <SheetLabel>Pages</SheetLabel>
                <VStack spacing={1} align="stretch" px={3} mb={2}>
                  {overflow.map((item) => sheetLink(item))}
                </VStack>
              </>
            )}
          </Box>
        </Box>
      )}

      <Box
        as="nav"
        aria-label="Primary"
        position="fixed"
        bottom={0}
        left={0}
        right={0}
        zIndex={1300}
        h={BOTTOM_NAV_HEIGHT}
        bg="white"
        borderTop="1px solid"
        borderColor="gray.100"
        boxShadow="0 -2px 16px rgba(0,0,0,0.06)"
      >
        <Flex h="100%" align="stretch">
          {pinned.map((item) => {
            const active = isActive(item.path);
            return (
              <Flex
                key={item.path}
                as={RouterLink}
                to={item.path}
                direction="column"
                align="center"
                justify="center"
                flex={1}
                gap="3px"
                position="relative"
                color={active ? "blue.600" : "gray.600"}
                _hover={{ textDecoration: "none" }}
                _before={active ? { content: '""', position: "absolute", top: 0, left: "25%", right: "25%", h: "2.5px", bg: "blue.500", borderBottomRadius: "full" } : {}}
              >
                <Icon as={item.icon} boxSize={4} />
                <Text fontSize="11px" fontWeight={active ? 700 : 500} lineHeight={1}>
                  {item.label}
                </Text>
              </Flex>
            );
          })}

          <Flex
            direction="column"
            align="center"
            justify="center"
            flex={1}
            gap="3px"
            position="relative"
            cursor="pointer"
            color={showMore ? "blue.600" : "gray.600"}
            _before={showMore ? { content: '""', position: "absolute", top: 0, left: "25%", right: "25%", h: "2.5px", bg: "blue.500", borderBottomRadius: "full" } : {}}
            onClick={() => setShowMore((v) => !v)}
          >
            <Icon as={showMore ? FiX : FiMoreHorizontal} boxSize={4} />
            <Text fontSize="11px" fontWeight={showMore ? 700 : 500} lineHeight={1}>More</Text>
          </Flex>
        </Flex>
      </Box>
    </>
  );
};

export default MobileBottomNav;
