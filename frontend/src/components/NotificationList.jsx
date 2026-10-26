import React, { useState, useCallback, useEffect } from "react";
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
  useColorModeValue,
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
import useNotify from "../utils/notify";
import ConfirmDialog from "../components/modals/ConfirmDialog";

// ─── Type → icon / colour helpers ────────────────────────────────────────────

function notifIcon(type) {
  if (type === "payment") return FiCreditCard;
  if (type === "alert")   return FiAlertTriangle;
  if (type === "invoice") return FiFileText;
  return FiBell;
}

function notifBgKey(type) {
  if (type === "payment") return "green";
  if (type === "alert")   return "red";
  if (type === "invoice") return "orange";
  return "blue";
}

// ─── NotificationsList ────────────────────────────────────────────────────────
//
// Props
//   compact   boolean  — tighter sizing for the mobile sheet (default false)
//   maxH      string   — max-height of the scrollable list area (default "300px")

const NotificationsList = ({ compact = false, maxH = "300px" }) => {
  const notify = useNotify();
  const { notifications, unreadCount, loading, refresh, page, setPage, pagination } = useNotifications();

  const [deletingId, setDeletingId]   = useState(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [markingAll, setMarkingAll]   = useState(false);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);

  // ── Guard: if a delete (single or "delete all") empties out whatever
  // page we're currently on, step back one page automatically instead of
  // sitting on a now-empty/stale page. This fires whenever `notifications`
  // settles to zero for a page > 1 — regardless of which action caused it
  // — so it covers both "deleted the last item on this page" and "deleted
  // everything while on page 3" in one place. Relies on `setPage`
  // triggering NotificationsContext to re-fetch for the new page number;
  // if it doesn't, the fetch/refresh wiring inside NotificationsContext
  // itself needs fixing too (see chat).
  useEffect(() => {
    if (!loading && notifications.length === 0 && page > 1) {
      setPage(page - 1);
    }
  }, [loading, notifications.length, page, setPage]);

  // ── Dark-mode-safe color tokens ─────────────────────────────────────────────
  const unreadRowBg   = useColorModeValue(compact ? "blue.50" : "gray.100", compact ? "blue.900" : "gray.700");
  const unreadHoverBg = useColorModeValue(compact ? "blue.100" : "gray.200", compact ? "blue.800" : "gray.600");
  const readRowBg      = useColorModeValue("white", "gray.800");
  const readHoverBg    = useColorModeValue("gray.50", "gray.700");
  const borderColor    = useColorModeValue("gray.100", "gray.700");
  const titleColor     = useColorModeValue("gray.800", "gray.100");
  const bodyColor      = useColorModeValue("gray.600", "gray.400");
  const timeColor      = useColorModeValue("gray.500", "gray.500");
  const emptyIconColor = useColorModeValue("gray.300", "gray.600");
  const emptyTextColor = useColorModeValue("gray.400", "gray.500");
  const scrollThumb    = useColorModeValue("#CBD5E0", "#4A5568");
  const iconBg = (type) => useColorModeValue(`${notifBgKey(type)}.50`, `${notifBgKey(type)}.900`);
  const iconColor = (type) => useColorModeValue(`${notifBgKey(type)}.600`, `${notifBgKey(type)}.300`);

  // ── Actions — all now surface errors to the user instead of swallowing them ──

  const handleMarkRead = useCallback(async (id) => {
    try {
      await markNotificationRead(id);
      await refresh();
    } catch (error) {
      notify("error", `Failed to mark notification as read: ${error.message}`);
    }
  }, [refresh, notify]);

  const handleMarkAllRead = useCallback(async () => {
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      await refresh();
    } catch (error) {
      notify("error", `Failed to mark all as read: ${error.message}`);
    } finally {
      setMarkingAll(false);
    }
  }, [refresh, notify]);

  const handleDelete = useCallback(async (e, id) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      await deleteNotification(id);
      await refresh();
    } catch (error) {
      notify("error", `Failed to delete notification: ${error.message}`);
    } finally {
      setDeletingId(null);
    }
  }, [refresh, notify]);

  // Delete-all is destructive and irreversible — confirm before firing.
  const handleDeleteAllClick = useCallback(() => {
    
    setConfirmDeleteAllOpen(true);
  }, []);

  const handleDeleteAllConfirmed = useCallback(async () => {
    setDeletingAll(true);
    try {
      await deleteAllNotifications();
      await refresh();
      notify("success", "All notifications deleted.");
    } catch (error) {
      notify("error", `Failed to delete all notifications: ${error.message}`);
    } finally {
      setDeletingAll(false);
      setConfirmDeleteAllOpen(false);
    }
  }, [refresh, notify]);

  // ── Sizes depending on compact prop ─────────────────────────────────────────

  const sz = compact
    ? { title: "12px", body: "11px", time: "10px", iconBox: "30px", iconBoxR: "lg", icon: 3.5, dot: "6px" }
    : { title: "13px", body: "12px", time: "11px", iconBox: "34px", iconBoxR: "full", icon: 4,   dot: "7px" };

  const showListSpinner = loading && notifications.length === 0;
  const showRefreshingBadge = loading && notifications.length > 0;

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <Box>
      {/* ── Header ── */}
      <Flex align="center" justify="space-between" px={4} py={2} flexWrap="wrap" gap={2}>
        <HStack spacing={2}>
          <Text fontWeight={600} color="gray.600" fontSize={compact ? "sm" : "md"}>
            Notifications
            {unreadCount > 0 && (
              <Badge ml={2} colorScheme="red" borderRadius="full" fontSize="10px" px={1.5}>
                {unreadCount > 9 ? "9+" : unreadCount}
              </Badge>
            )}
          </Text>
          {showRefreshingBadge && <Spinner size="xs" color="blue.400" thickness="2px" />}
        </HStack>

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
              isDisabled={loading}
              onClick={handleMarkAllRead}
              _hover={{ bg: "green.50" }}
              px={2}
              h="26px"
            >
              Read all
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
                isDisabled={loading}
                onClick={handleDeleteAllClick}
                _hover={{ bg: "red.50", color: "red.600" }}
                h="26px"
                w="26px"
              />
            </Tooltip>
          )}
        </HStack>
      </Flex>

      {/* ── List — always rendered; only the empty/spinner state swaps inside it,
           so the list never disappears and reflows on every refresh() call ── */}
      <Box
        h={maxH}
        maxH={maxH}
        overflowY="auto"
        display="flex"
        flexDirection="column"
       
      >
        {showListSpinner && (
          <Flex flex="1" justify="center" align="center">
            <Spinner size="sm" color="blue.500" thickness="2px" />
          </Flex>
        )}

        {!showListSpinner && notifications.length === 0 && (
          <Flex flex="1" justify="center" align="center">
            <VStack spacing={2}>
              <Icon as={FiBellOff} fontSize="xl" color={emptyIconColor} />
              <Text fontSize="sm" color={emptyTextColor}>You're all caught up</Text>
            </VStack>
          </Flex>
        )}

        {!showListSpinner && notifications.map((n) => {
          const clickable = !n.isRead;
          return (
            <Box
              key={n.id}
              display="flex"
              alignItems="flex-start"
              gap={compact ? 2.5 : 3}
              px={4}
              py={compact ? 2.5 : 3}
              borderBottom="0.5px solid"
              borderColor={borderColor}
              bg={n.isRead ? readRowBg : unreadRowBg}
              cursor={clickable ? "pointer" : "default"}
              transition="background 0.15s"
              _hover={{ bg: n.isRead ? readHoverBg : unreadHoverBg }}
              _last={{ borderBottom: "none" }}
              role="group"
              tabIndex={clickable ? 0 : -1}
              aria-label={clickable ? `Mark "${n.title}" as read` : n.title}
              _focusVisible={{ outline: "2px solid", outlineColor: "blue.400", outlineOffset: "-2px" }}
              onClick={async () => {
                if (clickable) await handleMarkRead(n.id);
              }}
              onKeyDown={async (e) => {
                if (clickable && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  await handleMarkRead(n.id);
                }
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
                bg={iconBg(n.type)}
                align="center"
                justify="center"
                flexShrink={0}
              >
                <Icon as={notifIcon(n.type)} boxSize={sz.icon} color={iconColor(n.type)} />
              </Flex>

              {/* Text */}
              <Box flex={1} minW={0}>
                <Text
                  fontSize={sz.title}
                  fontWeight={n.isRead ? "400" : "500"}
                  color={titleColor}
                  noOfLines={2}
                >
                  {n.title}
                </Text>
                <Text fontSize={sz.body} color={bodyColor} noOfLines={2} _hover={{noOfLines: 5}} mt="2px" lineHeight="1.5">
                  {n.message}
                </Text>
                <Text fontSize={sz.time} color={timeColor} mt="4px">
                  {formatNotificationTime(n.createdAt)}
                </Text>
              </Box>

              {/* Delete button — always visible on mobile (compact), hover/focus-only on desktop */}
              <Flex direction={"column"} gap={3}>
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
                _groupFocusWithin={{ opacity: 1 }}
                _hover={{ color: "red.500", bg: "red.50" }}
                transition="opacity 0.15s"
                h="24px"
                w="24px"
                minW="24px"
              />
              {clickable && <IconButton
                icon={<FiCheckCircle />}
                size="xs"
                variant="ghost"
                aria-label="Delete notification"
                color="gray.400"
                flexShrink={0}
                mt="2px"
                isLoading={deletingId === n.id}
                onClick={async () => {
                  if (clickable) await handleMarkRead(n.id);
                }}
                opacity={compact ? 1 : 0}
                _groupHover={{ opacity: 1 }}
                _groupFocusWithin={{ opacity: 1 }}
                _hover={{ color: "green.500", bg: "green.50" }}
                transition="opacity 0.15s"
                h="24px"
                w="24px"
                minW="24px"
              />}
            </Flex>
            </Box>
          );
        })}
      </Box>

      {/* ── Pagination ── */}
      {pagination?.totalPages > 1 && (
        <Flex
          align="center"
          justify="space-between"
          px={4}
          py={2}
          borderTop="0.5px solid"
          borderColor={borderColor}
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
              isDisabled={!pagination.hasPrevPage || loading}
              onClick={() => setPage(page - 1)}
            />

            <IconButton
              icon={<FiChevronRight />}
              size="xs"
              variant="ghost"
              aria-label="Next page"
              isDisabled={!pagination.hasNextPage || loading}
              onClick={() => setPage(page + 1)}
            />
          </HStack>
        </Flex>
      )}

      <ConfirmDialog
        isOpen={confirmDeleteAllOpen}
        onClose={() => !deletingAll && setConfirmDeleteAllOpen(false)}
        onConfirm={handleDeleteAllConfirmed}
        title="Delete All Notifications"
        message={`Are you sure you want to delete all ${notifications.length} notification${notifications.length !== 1 ? "s" : ""}? This action cannot be undone.`}
        confirmText="Delete All"
        type="danger"
        isLoading={deletingAll}
      />
    </Box>
  );
};

export default NotificationsList;