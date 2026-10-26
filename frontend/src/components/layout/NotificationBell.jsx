import React from "react";
import {
  Badge,
  Box,
  Icon,
  Menu,
  MenuButton,
  MenuList,
  Portal,
} from "@chakra-ui/react";
import { FiBell } from "react-icons/fi";
import { useNotifications } from "../../context/NotificationsContext";
import NotificationsList from "../NotificationList";

const NotificationBell = () => {
  const { unreadCount } = useNotifications();

  return (
    <Menu placement="bottom-end" closeOnSelect={false} strategy="fixed" isLazy>
      <MenuButton
        as={Box}
        role="button"
        aria-label="Notifications"
        cursor="pointer"
        position="relative"
        p={2}
        py={1}
        borderRadius="full"
        _hover={{ bg: "blue.600" }}
      >
        <Icon as={FiBell} boxSize={5} color="white" />
        {unreadCount > 0 && (
          <Badge
            position="absolute"
            top="0"
            right="0"
            fontSize="2xs"
            color={"green.700"}
            bg={"green.200"}
            borderRadius="full"
            minW="16px"
            px={1}
            display="flex"
            alignItems="center"
            justifyContent="center"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </Badge>
        )}
      </MenuButton>
      <Portal>
        <MenuList
          bg="white"
          color="gray.800"
          w="min(340px, calc(100vw - 24px))"
          boxShadow="2xl"
          p={0}
          zIndex="popover"
          overflow="hidden"
          borderRadius="xl"
        >
          <NotificationsList maxH="320px" compact={false} />
        </MenuList>
      </Portal>
    </Menu>
  );
};

export default NotificationBell;
