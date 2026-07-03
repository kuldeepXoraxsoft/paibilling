import React, { useEffect, useState, useCallback } from "react";
import {
  Box,
  Flex,
  Text,
  Icon,
  VStack,
  Badge,
  Button,
  Spinner,
  IconButton,
  HStack,
  Tooltip,
} from "@chakra-ui/react";
import {
  FiBell,
  FiBellOff,
  FiCheckCircle,
  FiTrash2,
  FiAlertTriangle,
  FiFileText,
  FiCreditCard,
  FiChevronLeft,
  FiChevronRight,
} from "react-icons/fi";
import { useNotifications } from "../context/NotificationsContext";
import {
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
} from "../utils/api";
import { formatNotificationTime } from "../utils/notificationTime";

// ─── Constants ────────────────────────────────────────────────────────────────


// ─── Type → icon / colour helpers ────────────────────────────────────────────

function notifIcon(type) {
  if (type === "payment") return FiCreditCard;
  if (type === "alert")   return FiAlertTriangle;
  if (type === "invoice") return FiFileText;
  return FiBell;
}

function notifBg(type) {
  if (type === "payment") return "green.50";
  if (type === "alert")   return "red.50";
  if (type === "invoice") return "orange.50";
  return "blue.50";
}

function notifColor(type) {
  if (type === "payment") return "green.600";
  if (type === "alert")   return "red.600";
  if (type === "invoice") return "orange.500";
  return "blue.600";
}

// ─── NotificationsList ────────────────────────────────────────────────────────
//
// Props
//   compact   boolean  — tighter sizing for the mobile sheet (default false)
//   maxH      string   — max-height of the scrollable list area (default "300px")

const NotificationsList = ({ compact = false, maxH = "300px" }) => {
  const { notifications,unreadCount,loading,refresh,page,setPage,pagination, } = useNotifications();
  const [deletingId, setDeletingId]   = useState(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [markingAll, setMarkingAll]   = useState(false);

  

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handleMarkRead = useCallback(async (id) => {
    try { await markNotificationRead(id); await refresh(); } catch (e) { console.error(e); }
  }, [refresh]);

  const handleMarkAllRead = useCallback(async () => {
    setMarkingAll(true);
    try { await markAllNotificationsRead(); await refresh(); }
    catch (e) { console.error(e); }
    finally { setMarkingAll(false); }
  }, [refresh]);

  const handleDelete = useCallback(async (e, id) => {
    e.stopPropagation();
    setDeletingId(id);
    try { await deleteNotification(id); await refresh(); }
    catch (e) { console.error(e); }
    finally { setDeletingId(null); }
  }, [refresh]);

  const handleDeleteAll = useCallback(async () => {
    setDeletingAll(true);
    try {await deleteAllNotifications(); await refresh(); }
    catch (e) { console.error(e); }
    finally { setDeletingAll(false); }
  }, [refresh]);

 

  // ── Sizes depending on compact prop ─────────────────────────────────────────

  const sz = compact
    ? { title: "12px", body: "11px", time: "10px", iconBox: "30px", iconBoxR: "lg", icon: 3.5, dot: "6px" }
    : { title: "13px", body: "12px", time: "11px", iconBox: "34px", iconBoxR: "full", icon: 4,   dot: "7px" };

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <Box>
      {/* ── Header ── */}
      <Flex align="center" justify="space-between" px={4} py={2} flexWrap="wrap" gap={2}>
        <Text fontWeight={600} color="gray.600" fontSize={compact ? "sm" : "md"}>
          Notifications
          {unreadCount > 0 && (
            <Badge ml={2} colorScheme="red" borderRadius="full" fontSize="10px" px={1.5}>
              {unreadCount > 9 ? "9+" : unreadCount}
            </Badge>
          )}
        </Text>

        <HStack spacing={1}>
          {unreadCount > 0 && (
            <Button
              size="xs"
              leftIcon={<FiCheckCircle />}
              variant="ghost"
              fontSize="11px"
              fontWeight="500"
              color="green.600"
              isLoading={markingAll}
              onClick={handleMarkAllRead}
              _hover={{ bg: "green.50" }}
              px={2}
              h="26px"
            >
              Mark all read
            </Button>
          )}
          {notifications.length > 0 && (
            <Tooltip label="Delete all" placement="top" hasArrow openDelay={400}>
              <IconButton
                icon={<FiTrash2 />}
                size="xs"
                variant="ghost"
                aria-label="Delete all notifications"
                color="red.400"
                isLoading={deletingAll}
                onClick={handleDeleteAll}
                _hover={{ bg: "red.50", color: "red.600" }}
                h="26px"
                w="26px"
              />
            </Tooltip>
          )}
        </HStack>
      </Flex>

      {/* ── List ── */}
      <Box
        maxH={maxH}
        overflowY="auto"
        sx={{
          scrollbarWidth: "thin",
          scrollbarColor: "#CBD5E0 transparent",
          "&::-webkit-scrollbar": { width: "4px" },
          "&::-webkit-scrollbar-thumb": { background: "#CBD5E0", borderRadius: "4px" },
        }}
      >
        {loading && (
          <Flex justify="center" align="center" py={10}>
            <Spinner size="sm" color="blue.500" thickness="2px" />
          </Flex>
        )}

        {!loading && notifications.length === 0 && (
          <VStack py={10} spacing={2}>
            <Icon as={FiBellOff} fontSize="xl" color="gray.300" />
            <Text fontSize="sm" color="gray.400">You're all caught up</Text>
          </VStack>
        )}

        {!loading && notifications.map((n) => (
          <Box
            key={n.id}
            display="flex"
            alignItems="flex-start"
            gap={compact ? 2.5 : 3}
            px={4}
            py={compact ? 2.5 : 3}
            borderBottom="0.5px solid"
            borderColor="gray.100"
            bg={n.isRead ? "white" : compact ? "blue.50" : "gray.100"}
            cursor="pointer"
            transition="background 0.15s"
            _hover={{ bg: n.isRead ? "gray.50" : compact ? "blue.100" : "gray.200" }}
            _last={{ borderBottom: "none" }}
            role="group"
            onClick={async () => {
              if (!n.isRead) await handleMarkRead(n.id);
            }}
          >
            {/* Unread dot */}
            <Box
              mt="6px"
              minW={sz.dot}
              h={sz.dot}
              borderRadius="full"
              bg={n.isRead ? "transparent" : "blue.500"}
              flexShrink={0}
            />

            {/* Type icon */}
            <Flex
              w={sz.iconBox} h={sz.iconBox}
              borderRadius={sz.iconBoxR}
              bg={notifBg(n.type)}
              align="center"
              justify="center"
              flexShrink={0}
            >
              <Icon as={notifIcon(n.type)} boxSize={sz.icon} color={notifColor(n.type)} />
            </Flex>

            {/* Text */}
            <Box flex={1} minW={0}>
              <Text
                fontSize={sz.title}
                fontWeight={n.isRead ? "400" : "500"}
                color="gray.800"
                noOfLines={2}
              >
                {n.title}
              </Text>
              <Text _hover={{noOfLines:"5"}} fontSize={sz.body} color="gray.600" noOfLines={2} mt="2px" lineHeight="1.5">
                {n.message}
              </Text>
              <Text fontSize={sz.time} color="gray.500" mt="4px">
                {formatNotificationTime(n.createdAt)}
              </Text>
            </Box>

            {/* Delete button — always visible on mobile (compact), hover-only on desktop */}
            <IconButton
              icon={<FiTrash2 />}
              size="xs"
              variant="ghost"
              aria-label="Delete notification"
              color="gray.400"
              flexShrink={0}
              mt="2px"
              isLoading={deletingId === n.id}
              onClick={(e) => handleDelete(e, n.id)}
              opacity={compact ? 1 : 0}
              _groupHover={{ opacity: 1 }}
              _hover={{ color: "red.500", bg: "red.50" }}
              transition="opacity 0.15s"
              h="24px"
              w="24px"
              minW="24px"
            />
          </Box>
        ))}
      </Box>

      {/* ── Pagination ── */}
      {pagination?.totalPages > 1 && (
  <Flex
    align="center"
    justify="space-between"
    px={4}
    py={2}
    borderTop="0.5px solid"
    borderColor="gray.100"
  >
    <Text fontSize="11px" color="gray.600">
      Page {pagination.page} of {pagination.totalPages}
    </Text>

    <HStack spacing={1}>
      <IconButton
        icon={<FiChevronLeft />}
        size="xs"
        variant="ghost"
        aria-label="Previous page"
        isDisabled={!pagination.hasPrevPage}
        onClick={() => setPage(page - 1)}
      />

      <IconButton
        icon={<FiChevronRight />}
        size="xs"
        variant="ghost"
        aria-label="Next page"
        isDisabled={!pagination.hasNextPage}
        onClick={() => setPage(page + 1)}
      />
    </HStack>
  </Flex>
)}
    </Box>
  );
};

export default NotificationsList;