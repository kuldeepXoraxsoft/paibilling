import React, { useState } from "react";
import {
  Avatar,
  Box,
  Button,
  Badge,
  HStack,
  Icon,
  Menu,
  MenuButton,
  MenuDivider,
  MenuItem,
  MenuList,
  Text,
  useDisclosure,
} from "@chakra-ui/react";
import { FiChevronDown, FiKey, FiLogOut, FiSettings } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import ConfirmDialog from "../modals/ConfirmDialog";
import ChangePasswordModal from "../modals/ChangePasswordModal";

// The only place in the app that owns logout / change-password.
// (Layout sidebar, MobileBottomNav and Dashboard each had their own copy.)
const UserMenu = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const logoutDialog = useDisclosure();
  const passwordModal = useDisclosure();
  const [loggingOut, setLoggingOut] = useState(false);

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate("/", { replace: true });
    } finally {
      setLoggingOut(false);
      logoutDialog.onClose();
    }
  };

  return (
    <>
      <Menu placement="bottom-end" isLazy>
        <MenuButton
          as={Button}
          variant="ghost"
          h="auto"
          p={1}
          px={"12px"}
          pr={{ base: 1, md: 2 }}
          _hover={{ bg: "blue.600" }}
          _active={{ bg: "blue.600" }}
        >
          <HStack spacing={2}>
            <Avatar size="xs" src={user?.avatar} bg="blue.400" color="white" />
            <Box display={{ base: "none", md: "block" }} textAlign="left" maxW="160px">
              <Text fontSize="13px" fontWeight={600} color="gray.50" lineHeight="1.2" noOfLines={1}>
                {fullName}
              </Text>
              <Badge fontSize="11px" borderRadius={"full"} colorScheme="green" px={"6px"} textTransform="capitalize" lineHeight="1.2">
                {user?.role}
              </Badge>
            </Box>
          </HStack>
        </MenuButton>

        <MenuList zIndex="popover" minW="220px" borderRadius={"12px"}>
          <Box px={4} py={2}>
            <Text fontWeight={600} fontSize="sm" noOfLines={1}>{fullName}</Text>
            {user?.email && <Text fontSize="xs" color="gray.500" noOfLines={1}>{user.email}</Text>}
          </Box>
          <MenuDivider color={"gray.600"} />
          <MenuItem fontSize={"13px"} fontWeight={600} icon={<FiKey color="green" strokeWidth={2.5} size={13}  />} onClick={passwordModal.onOpen}>
            Change Password
          </MenuItem>
          <MenuItem fontSize={"13px"} fontWeight={600} icon={<FiLogOut strokeWidth={2.5} size={13} />} color="red.500" onClick={logoutDialog.onOpen}>
            Logout
          </MenuItem>
        </MenuList>
      </Menu>

      <ConfirmDialog
        isOpen={logoutDialog.isOpen}
        onClose={logoutDialog.onClose}
        onConfirm={handleLogout}
        title="Logout Confirmation"
        message="Are you sure you want to log out of your account?"
        confirmText="Logout"
        type="danger"
        isLoading={loggingOut}
      />
      <ChangePasswordModal isOpen={passwordModal.isOpen} onClose={passwordModal.onClose} />
    </>
  );
};

export default UserMenu;
