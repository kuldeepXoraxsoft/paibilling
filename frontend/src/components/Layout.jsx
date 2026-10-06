import React, { useCallback, useState } from "react";
import {
  Box,
  Flex,
  Link as ChakraLink,
  VStack,
  Icon,
  useColorModeValue,
  Avatar,
  Image,
  Text,
  HStack,
  Badge,
  Collapse,
  Button,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  Portal,
  Spinner,
  useDisclosure,
  IconButton,
  Divider,
} from "@chakra-ui/react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ConfirmDialog from "./modals/ConfirmDialog";
import ChangePasswordModal from "./modals/ChangePasswordModal";
import {
  FiHome,
  FiUsers,
  FiUser,
  FiLock,
  FiFileText,
  FiSettings,
  FiDollarSign,
  FiBell,
  FiCreditCard,
  FiLogOut,
  FiChevronDown,
  FiChevronRight,
  FiFile,
  FiAlertTriangle,
  FiBellOff,
  FiDownload,
  FiTrendingUp,
  FiCheckCircle,
  FiMoreHorizontal,
  FiX,
  FiClock,
  FiMail,
  FiMap,
} from "react-icons/fi";
import { deleteNotification, deleteAllNotifications } from "../utils/api";
import { NotificationsProvider, useNotifications } from "../context/NotificationsContext";
import { formatNotificationTime } from "../utils/notificationTime";
import NotificationsList from "./NotificationList";

// ─── Shared nav item definitions ─────────────────────────────────────────────

const NAV_ITEMS = [
  {
    path: "/dashboard",
    label: "Dashboard",
    icon: FiHome,
    roles: ["admin", "sales-manager", "rates-dept", "noc-dept", "view only"],
  },
  {
    path: "/accounts",
    label: "Accounts",
    icon: FiUsers,
    roles: ["admin", "sales-manager", "rates-dept", "view only"],
  },
  {
    label: "Billing",
    icon: FiDollarSign,
    isDropdown: true,
    roles: ["admin", "sales-manager", "rates-dept", "view only"],
    subItems: [
      { path: "/invoices", label: "Customer Invoices", icon: FiFileText, roles: ["admin", "sales-manager", "rates-dept", "view only"] },
      { path: "/vendorinvoice", label: "Vendor Invoices", icon: FiFile, roles: ["admin", "sales-manager", "rates-dept", "view only"] },
      { path: "/soa", label: "Account Statement", icon: FiDollarSign, roles: ["admin", "sales-manager", "view only"] },
    ],
  },
  {
    label: "Rates",
    icon: FiTrendingUp,
    isDropdown: true,
    roles: ["admin", "sales-manager", "rates-dept", "view only"],
    subItems: [
      { path: "/rates", label: "Upload Rates", icon: FiUsers, roles: ["admin", "sales-manager", "rates-dept", "view only"] },
      { path: "/rates-history", label:"Rates History", icon: FiClock, roles: ["admin","sales-manager", "rates-dept", "view-only"]},
    ],
  },
  {
    path: "/payments",
    label: "Payments",
    icon: FiCreditCard,
    roles: ["admin", "sales-manager", "rates-dept"],
  },
  {
    path: "/disputes",
    label: "Disputes",
    icon: FiAlertTriangle,
    roles: ["admin", "sales-manager", "noc-dept", "view only"],
  },
  {
    path: "/reports",
    label: "Reports",
    icon: FiFileText,
    roles: ["admin", "sales-manager", "rates-dept", "noc-dept", "view only"],
  },
  {
    path: "/account-exposure",
    label: "Account Exposure",
    icon: FiUser,
    roles: ["admin", "sales-manager", "rates-dept", "noc-dept", "view only"],
  },
  
  // { 
  //   path: "/countries", 
  //   label: "Countries", 
  //   icon: FiMap, 
  //   roles:["admin", "sales-manager", "rates-dept", "view-only"]
  // },
  // {
  //  path: "/email-templates",
  //  label: "Email Templates",
  //  icon: FiMail,
  //  roles: ["admin", "sales-manager", "rates-dept", "noc-dept"],
  // },
  {
    path: "/adduser",
    label: "Users",
    icon: FiUsers,
    roles: ["admin"],
  },
  {
    path: "/admin-cdr-download",
    label: "Download CDR",
    icon: FiDownload,
    roles: ["admin"],
  },
  {
    path: "/settings",
    label: "Settings",
    icon: FiSettings,
    roles: ["admin"],
  },
];

function filterNavItems(userRole) {
  return NAV_ITEMS
    .filter((item) => item.roles.includes(userRole))
    .map((item) => {
      if (item.isDropdown && item.subItems) {
        return { ...item, subItems: item.subItems.filter((s) => s.roles.includes(userRole)) };
      }
      return item;
    })
    .filter((item) => !item.isDropdown || item.subItems?.length > 0);
}

// ─── Sidebar (desktop only) ──────────────────────────────────────────────────

const SidebarContent = ({ onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isOpen: isLogoutOpen, onOpen: onLogoutOpen, onClose: onLogoutClose } = useDisclosure();
  const { isOpen: isChangePasswordOpen, onOpen: onChangePasswordOpen, onClose: onChangePasswordClose } = useDisclosure();
  const [openDropdown, setOpenDropdown] = useState(null);
  const { notifications, unreadCount, loading: loadingNotifications, refresh } = useNotifications();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  console.log("Sidebar user:", user);
console.log("Sidebar role:", user?.role);
console.log("Sidebar role type:", typeof user?.role);

const userRole =
  typeof user?.role === "string"
    ? user.role.trim().toLowerCase()
    : "";
  const filteredNavItems = filterNavItems(userRole);

 
  React.useEffect(() => {
    filteredNavItems.forEach((item) => {
      if (item.isDropdown) {
        const isActive = item.subItems.some((sub) => sub.path === location.pathname);
        if (isActive) setOpenDropdown(item.label);
      }
    });
  }, [location.pathname]);

  const onLogoutConfirm = async () => {
    setIsLoggingOut(true);
    try { await logout(); navigate("/"); }
    finally { setIsLoggingOut(false); onLogoutClose(); }
  };

  const handleNavClick = (closesDropdown = true) => {
    if (closesDropdown) setOpenDropdown(null);
    onClose?.();
  };

  const renderNavItem = (item) => {
    if (item.isDropdown) {
      const isActive = item.subItems.some((sub) => sub.path === location.pathname);
      const isOpen = openDropdown === item.label;
      return (
        <Box key={item.label}>
          <Flex p={3} borderRadius="md" textTransform={isActive ? "uppercase" : "none"} color={isActive ? "blue.600" : "gray.500"} fontWeight={isActive ? "600" : "500"}  fontSize="sm"
            alignItems="center" justifyContent="space-between" cursor="pointer" transition="all 0.2s"
            onClick={() => setOpenDropdown(isOpen ? null : item.label)}>
            <Flex alignItems="center"><Icon as={item.icon} mr={3} boxSize={4} strokeWidth={3}  />{item.label}</Flex>
            <Icon as={isOpen ? FiChevronDown : FiChevronRight} boxSize={4} />
          </Flex>
          <Collapse in={isOpen} animateOpacity>
            <VStack spacing={1} align="stretch" mt={1} ml={6}>
              {item.subItems.map((subItem) => (
                <ChakraLink as={RouterLink} to={subItem.path} key={subItem.path} p={2} pl={6} borderRadius="md"
                  color={location.pathname === subItem.path ? "blue.600" : "gray.500"} fontSize="sm"
                  fontWeight={location.pathname === subItem.path ? "600" : "500"}  textTransform={location.pathname === subItem.path ? "uppercase" : "none"}
                   _hover={{
                      textDecoration: "none",
                      bg: "gray.50",
                      transform: "translateX(4px)",
                      color: "blue.600",
                    }} display="flex" alignItems="center" transition="all 0.2s"
                  onClick={() => handleNavClick(false)}>
                  <Icon as={subItem.icon} mr={2} boxSize={4}  strokeWidth={3} />{subItem.label}
                </ChakraLink>
              ))}
            </VStack>
          </Collapse>
        </Box>
      );
    }
    return (
      <ChakraLink as={RouterLink} to={item.path} key={item.path} p={3} borderRadius="md"
        color={location.pathname === item.path ? "blue.600" : "gray.500"} fontSize="sm"
        fontWeight={location.pathname === item.path ? "600" : "500"} textTransform={location.pathname === item.path ? "uppercase" : "none"}
         _hover={{
    textDecoration: "none",
    bg: "gray.50",
    transform: "translateX(4px)",
    color: "blue.600",
  }} display="flex" alignItems="center" transition="all 0.2s"
        onClick={() => handleNavClick()}>
        <Icon as={item.icon} mr={3} boxSize={4} strokeWidth={3} />{item.label}
      </ChakraLink>
    );
  };

  return (
    <Box bg="white" borderRight="1px" borderColor={useColorModeValue("gray.200", "gray.700")}
      w="250px" h="100%" display="flex" flexDirection="column" overflow="hidden">
      <ConfirmDialog isOpen={isLogoutOpen} onClose={onLogoutClose} onConfirm={onLogoutConfirm}
        title="Logout Confirmation" message="Are you sure you want to log out of your account?"
        confirmText="Logout" type="danger" isLoading={isLoggingOut} />
      <ChangePasswordModal isOpen={isChangePasswordOpen} onClose={onChangePasswordClose} />

      <Flex direction="row" align="center" justify="center" gap={1} mb={3} pt={2}>
        <Image src="/Cyvora.png" alt="Cyvora logo" boxSize="70px" objectFit="contain" />
        <VStack spacing={0} align="flex-start">
          <Text fontSize="lg" fontWeight="bold" lineHeight="short">CyvoraTech</Text>
          <Text fontSize="xs" color="gray.500" lineHeight="short">Reports & Billing Platform</Text>
        </VStack>
      </Flex>

      <VStack p={2} pl={4} spacing={1} align="stretch" flex={1} minH={0} overflowY="auto"
        sx={{ "&::-webkit-scrollbar": { display: "none" }, scrollbarWidth: "none", msOverflowStyle: "none" }}>
        {filteredNavItems.map((item) => renderNavItem(item))}
      </VStack>

      <Box mt={2} borderTop="1px solid" borderColor="gray.300" flexShrink={0}  px={2}>
        <HStack spacing={3} p={2} borderRadius="md" transition="all 0.2s">
          <Menu placement="top-start">
            <MenuButton as={Box} display="flex" alignItems="center" gap={3} flex={1} minW={0}>
              <HStack spacing={3}>
                <Avatar size="xs" name={user?.email || "Admin User"} color="white" bg="blue.300" />
                <Box flex={2} minW={0}>
                  <Text fontWeight="medium" fontSize="sm" noOfLines={1}>{user?.firstName} {user?.lastName}</Text>
                  <Badge fontSize="xs" colorScheme="blue" border={"1px solid"} borderColor={"blue.400"} px={"8px"} borderRadius = "full" textTransform="capitalize">{user?.role}</Badge>
                </Box>
              </HStack>
            </MenuButton>
            <MenuList bg="gray.200" shadow="md" minW="150px" zIndex="popover">
              <MenuItem icon={<Icon as={FiLock} />} bg="gray.200" fontSize="sm" _hover={{ bg: "gray.300" }} onClick={onChangePasswordOpen}>
                Change Password
              </MenuItem>
            </MenuList>
          </Menu>

          <Flex gap={5} alignItems="center">
            <Menu placement="right-end" closeOnSelect={false} strategy="fixed">
              <MenuButton as={Box} cursor="pointer" position="relative">
                <Box position="relative">
                  <Icon boxSize={5} as={FiBell} color="blue.600" _hover={{ color: "blue.300" }} />
                  {unreadCount > 0 && (
                    <Badge position="absolute" top="-8px" right="-8px" fontSize="2xs" colorScheme="red"
                      borderRadius="full" minW="16px" px={1} display="flex" alignItems="center" justifyContent="center">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </Badge>
                  )}
                </Box>
              </MenuButton>
              <Portal>
                <MenuList
                  bg="white"
                  color="gray.800"
                  minW="340px"
                  maxW="340px"
                  boxShadow="2xl"
                  p={0}
                  zIndex="tooltip"
                  overflow="hidden"
                  borderRadius="xl"
                >
                  <NotificationsList maxH="300px" compact={false} />
                </MenuList>
              </Portal>
            </Menu>
            <Icon as={FiLogOut} color="red.600" cursor="pointer" _hover={{ color: "red.400" }} onClick={onLogoutOpen} />
          </Flex>
        </HStack>
      </Box>
    </Box>
  );
};

// ─── Mobile Bottom Nav ────────────────────────────────────────────────────────

const MobileBottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { notifications, unreadCount, loading: loadingNotifications, refresh } = useNotifications();
  const [showMore, setShowMore] = useState(false);
  const [openSubMenu, setOpenSubMenu] = useState(null); // label of expanded dropdown in More sheet
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { isOpen: isLogoutOpen, onOpen: onLogoutOpen, onClose: onLogoutClose } = useDisclosure();
  const { isOpen: isChangePasswordOpen, onOpen: onChangePasswordOpen, onClose: onChangePasswordClose } = useDisclosure();

  const userRole =
  typeof user?.role === "string"
    ? user.role.trim().toLowerCase()
    : "";
  const filteredNavItems = filterNavItems(userRole);

  // Separate flat items and dropdown items for the bottom bar
  // We want exactly 4 pinned slots from flat (non-dropdown) items, rest go to More
  const flatItems = filteredNavItems.filter((i) => !i.isDropdown);
  const dropdownItems = filteredNavItems.filter((i) => i.isDropdown);

  const pinned = flatItems.slice(0, 4);
  const overflowFlat = flatItems.slice(4);
  // All dropdown items always go to More sheet

  const loadNotifications = useCallback(async () => {
    try { await refresh(); } catch (e) { console.error(e); }
  }, [refresh]);

  const isActive = (path) => location.pathname === path;
  const isDropdownActive = (item) => item.subItems?.some((s) => s.path === location.pathname);

  const onLogoutConfirm = async () => {
    setIsLoggingOut(true);
    try { await logout(); navigate("/"); }
    finally { setIsLoggingOut(false); onLogoutClose(); }
  };

  const closeSheet = () => {
    setShowMore(false);
    setOpenSubMenu(null);
  };

  return (
    <>
      <ConfirmDialog isOpen={isLogoutOpen} onClose={onLogoutClose} onConfirm={onLogoutConfirm}
        title="Logout Confirmation" message="Are you sure you want to log out of your account?"
        confirmText="Logout" type="danger" isLoading={isLoggingOut} />
      <ChangePasswordModal isOpen={isChangePasswordOpen} onClose={onChangePasswordClose} />

      {/* ── More sheet backdrop + panel ── */}
      {showMore && (
        <Box position="fixed" inset={0} zIndex={1400} onClick={closeSheet}>
          <Box
            position="absolute"
            bottom="60px"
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
            sx={{ scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}
            onClick={(e) => e.stopPropagation()}
            style={{ animation: "slideUp 0.22s cubic-bezier(0.32,0.72,0,1)" }}
          >
            <style>{`
              @keyframes slideUp {
                from { transform: translateY(40px); opacity: 0; }
                to   { transform: translateY(0);    opacity: 1; }
              }
            `}</style>

            {/* Sheet drag handle */}
            <Flex justify="center" pt={3} pb={1}>
              <Box w="36px" h="4px" bg="gray.200" borderRadius="full" />
            </Flex>

            {/* Sheet header */}
            <Flex justify="space-between" align="center" px={4} py={2} mb={1}>
              <Text fontWeight="700" fontSize="sm" color="gray.700" letterSpacing="0.01em">More</Text>
              <IconButton icon={<FiX />} size="sm" variant="ghost" aria-label="Close more menu" onClick={closeSheet} />
            </Flex>

            {/* ── Dropdown nav items (Billing, Rates, etc.) ── */}
            {dropdownItems.length > 0 && (
              <>
                <Text px={4} pb={1} fontSize="10px" fontWeight="700" color="gray.400" textTransform="uppercase" letterSpacing="0.08em">
                  Sections
                </Text>
                <VStack spacing={1} align="stretch" px={3} mb={2}>
                  {dropdownItems.map((item) => {
                    const active = isDropdownActive(item);
                    const isOpen = openSubMenu === item.label;
                    return (
                      <Box key={item.label}>
                        <Flex
                          align="center" gap={3} px={3} py={2.5} borderRadius="xl"
                          bg={active ? "blue.50" : "transparent"}
                          cursor="pointer"
                          _hover={{ bg: active ? "blue.50" : "gray.50" }}
                          onClick={() => setOpenSubMenu(isOpen ? null : item.label)}
                        >
                          <Flex w="38px" h="38px" borderRadius="xl"
                            bg={active ? "blue.100" : "gray.100"}
                            align="center" justify="center" flexShrink={0}>
                            <Icon as={item.icon} boxSize={4} color={active ? "blue.600" : "gray.500"} />
                          </Flex>
                          <Text flex={1} fontSize="sm" fontWeight={active ? "600" : "500"} color={active ? "blue.700" : "gray.700"}>
                            {item.label}
                          </Text>
                          <Icon as={isOpen ? FiChevronDown : FiChevronRight} boxSize={4} color="gray.400" />
                        </Flex>

                        <Collapse in={isOpen} animateOpacity>
                          <VStack spacing={0} align="stretch" mt={1} ml={3} pl={3}
                            borderLeft="2px solid" borderColor="gray.100">
                            {item.subItems.map((sub) => {
                              const subActive = isActive(sub.path);
                              return (
                                <Flex
                                  key={sub.path}
                                  as={RouterLink}
                                  to={sub.path}
                                  align="center"
                                  gap={3}
                                  px={3}
                                  py={2.5}
                                  borderRadius="xl"
                                  bg={subActive ? "blue.50" : "transparent"}
                                  color={subActive ? "blue.600" : "gray.600"}
                                  fontWeight={subActive ? "600" : "500"}
                                  fontSize="sm"
                                  _hover={{ bg: subActive ? "blue.50" : "gray.50", textDecoration: "none" }}
                                  onClick={closeSheet}
                                >
                                  <Flex w="32px" h="32px" borderRadius="lg"
                                    bg={subActive ? "blue.100" : "gray.100"}
                                    align="center" justify="center" flexShrink={0}>
                                    <Icon as={sub.icon} boxSize={4} />
                                  </Flex>
                                  {sub.label}
                                </Flex>
                              );
                            })}
                          </VStack>
                        </Collapse>
                      </Box>
                    );
                  })}
                </VStack>
              </>
            )}

            {/* ── Overflow flat items ── */}
            {overflowFlat.length > 0 && (
              <>
                <Divider mx={4} mb={2} />
                <Text px={4} pb={1} fontSize="10px" fontWeight="700" color="gray.400" textTransform="uppercase" letterSpacing="0.08em">
                  Pages
                </Text>
                <VStack spacing={1} align="stretch" px={3} mb={2}>
                  {overflowFlat.map((item) => {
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
                        fontWeight={active ? "600" : "500"}
                        fontSize="sm"
                        _hover={{ bg: active ? "blue.50" : "gray.50", textDecoration: "none" }}
                        onClick={closeSheet}
                      >
                        <Flex w="38px" h="38px" borderRadius="xl"
                          bg={active ? "blue.100" : "gray.100"}
                          align="center" justify="center" flexShrink={0}>
                          <Icon as={item.icon} boxSize={4} color={active ? "blue.600" : "gray.500"} />
                        </Flex>
                        {item.label}
                      </Flex>
                    );
                  })}
                </VStack>
              </>
            )}

            <Divider mx={4} my={3} />
            <Box mx={4} mb={3}>
  <NotificationsList maxH="220px" compact={true} />
</Box>

            <Divider mx={4} mb={3} />

            {/* ── User section ── */}
            <Box px={3}>
              <Text px={1} pb={2} fontSize="10px" fontWeight="700" color="gray.400" textTransform="uppercase" letterSpacing="0.08em">Account</Text>

              {/* User info card */}
              <Flex align="center" gap={3} px={3} py={2.5} borderRadius="xl" bg="gray.50" mb={1}>
                <Avatar size="sm" name={user?.email || "User"} bg="green.700" color="white" />
                <Box flex={1} minW={0}>
                  <Text fontWeight="600" fontSize="sm" noOfLines={1} color="gray.800">{user?.email}</Text>
                  <Text fontSize="11px" color="gray.500" textTransform="capitalize">{user?.role}</Text>
                </Box>
              </Flex>

              <Flex align="center" gap={3} px={3} py={2.5} borderRadius="xl" cursor="pointer"
                color="gray.600" fontSize="sm" fontWeight="500" _hover={{ bg: "gray.50" }}
                onClick={() => { closeSheet(); onChangePasswordOpen(); }}>
                <Flex w="38px" h="38px" borderRadius="xl" bg="gray.100" align="center" justify="center" flexShrink={0}>
                  <Icon as={FiLock} boxSize={4} color="gray.500" />
                </Flex>
                Change Password
              </Flex>

              <Flex align="center" gap={3} px={3} py={2.5} borderRadius="xl" cursor="pointer"
                color="red.600" fontSize="sm" fontWeight="500" _hover={{ bg: "red.50" }}
                onClick={() => { closeSheet(); onLogoutOpen(); }}>
                <Flex w="38px" h="38px" borderRadius="xl" bg="red.50" align="center" justify="center" flexShrink={0}>
                  <Icon as={FiLogOut} boxSize={4} color="red.500" />
                </Flex>
                Logout
              </Flex>
            </Box>
          </Box>
        </Box>
      )}

      {/* ── Bottom tab bar ── */}
      <Box
        position="fixed"
        bottom={0}
        left={0}
        right={0}
        zIndex={1300}
        bg="white"
        borderTop="1px solid"
        borderColor="gray.100"
        boxShadow="0 -2px 16px rgba(0,0,0,0.06)"
        h="60px"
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
                fontWeight={active ? 600 : 500}
                _hover={{ textDecoration: "none", color: active ? "blue.600" : "gray.500" }}
                _before={active ? {
                  content: '""',
                  position: "absolute",
                  top: 0,
                  left: "25%",
                  right: "25%",
                  h: "2.5px",
                  bg: "blue.500",
                  borderBottomRadius: "full",
                } : {}}
                sx={{ transition: "color 0.2s ease" }}
              >
                <Icon
                  as={item.icon}
                  boxSize={4}
                  sx={{
                    transition: "transform 0.2s cubic-bezier(0.34,1.56,0.64,1), color 0.2s ease",
                    transform: active ? "translateY(-1px) scale(1.15)" : "translateY(0) scale(1)",
                  }}
                />
                <Text
                  fontSize="11px"
                  fontWeight={active ? "700" : "500"}
                  letterSpacing="0.01em"
                  lineHeight={1}
                  sx={{ transition: "font-weight 0.15s, color 0.2s" }}
                >
                  {item.label}
                </Text>
              </Flex>
            );
          })}

          {/* More tab */}
          <Flex
            direction="column"
            align="center"
            justify="center"
            flex={1}
            gap="3px"
            position="relative"
            cursor="pointer"
            color={showMore ? "blue.600" : "gray.600"}
            _hover={{ color: showMore ? "blue.600" : "gray.500" }}
            _before={showMore ? {
              content: '""',
              position: "absolute",
              top: 0,
              left: "25%",
              right: "25%",
              h: "2.5px",
              bg: "blue.500",
              borderBottomRadius: "full",
            } : {}}
            sx={{ transition: "color 0.2s ease" }}
            onClick={() => setShowMore((v) => !v)}
          >
            <Box position="relative">
              <Icon
                as={showMore ? FiX : FiMoreHorizontal}
                boxSize={4}
                sx={{
                  transition: "transform 0.2s cubic-bezier(0.34,1.56,0.64,1)",
                  transform: showMore ? "rotate(90deg) scale(1.1)" : "rotate(0deg) scale(1)",
                }}
              />
              {unreadCount > 0 && !showMore && (
                <Badge
                  position="absolute" top="-9px" right="-9px"
                  fontSize="11px" colorScheme="red" borderRadius="full"
                  minW="15px" h="15px" px={1}
                  display="flex" alignItems="center" justifyContent="center"
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Badge>
              )}
            </Box>
            <Text fontSize="11px" fontWeight={showMore ? "700" : "500"} letterSpacing="0.01em" lineHeight={1}>
              More
            </Text>
          </Flex>
        </Flex>
      </Box>
    </>
  );
};

// ─── Page transition wrapper ──────────────────────────────────────────────────

const PageTransition = ({ children }) => {
  const location = useLocation();
  return (
    <Box
      key={location.pathname}
      sx={{
        animation: "pageFadeSlide 0.25s cubic-bezier(0.25,0.46,0.45,0.94) both",
        "@keyframes pageFadeSlide": {
          from: { opacity: 0, transform: "translateY(10px)" },
          to:   { opacity: 1, transform: "translateY(0)" },
        },
      }}
    >
      {children}
    </Box>
  );
};

// ─── Layout ───────────────────────────────────────────────────────────────────

const Layout = ({ children }) => {
  return (
    <NotificationsProvider>
      <Box minH="100%" bg="white" maxW="100%" overflowX="clip">

        {/* Desktop sidebar */}
        <Box display={{ base: "none", md: "block" }} position="fixed" zIndex="sticky" h="100vh" w="250px">
          <SidebarContent />
        </Box>

        {/* Mobile bottom nav */}
        <Box display={{ base: "block", md: "none" }}>
          <MobileBottomNav />
        </Box>

        {/* Main content */}
        <Box
          ml={{ base: 0, md: "250px" }}
          pb={{ base: "68px", md: 0 }}
          mb={{base:"60px", md:0}}
          pt={{ base: 3, md: 2 }}
          p={{ base: 3, md: 4 }}
          maxW="100%"
          minW={0}
          overflowX="clip"
        >
          <PageTransition>{children}</PageTransition>
        </Box>

      </Box>
    </NotificationsProvider>
  );
};

export default Layout;