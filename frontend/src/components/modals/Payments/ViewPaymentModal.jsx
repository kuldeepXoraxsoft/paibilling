import React from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Button,
  VStack,
  HStack,
  Text,
  Badge,
  Divider,
  SimpleGrid,
  Box,
  Heading,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Icon,
} from "@chakra-ui/react";
import {
  FiDollarSign,
  FiCalendar,
  FiUser,
  FiCreditCard,
  FiHash,
  FiInfo,
  FiArrowDown,
  FiArrowUp,
  FiX,
} from "react-icons/fi";
import { format } from "date-fns";

const ViewPaymentModal = ({ isOpen, onClose, payment, recordedByUsers }) => {
  if (!payment) return null;

  const formatDate = (dateValue) => {
    if (!dateValue) return "N/A";
    try {
      const date = isNaN(dateValue)
        ? new Date(dateValue)
        : new Date(parseInt(dateValue));
      return format(date, "MMM dd, yyyy");
    } catch (e) {
      return "Invalid Date";
    }
  };
  const recordedByUser = recordedByUsers?.find(
    (u) => Number(u.id) === Number(payment.recordedBy),
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl">
      <ModalOverlay />
      <ModalContent mt={7} mb={4}>
        <ModalHeader
          borderBottomWidth="1px"
          bg={"blue.500"}
          borderTopRadius={"md"}
        >
          <HStack justify="space-between" pr={8}>
            <VStack align="start" spacing={0}>
              <Text fontSize="sm" color="white" fontWeight="normal">
                Payment Receipt
              </Text>
              <Heading size="md" color={"white"}>
                {payment.paymentNumber}
              </Heading>
            </VStack>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color={"white"} />

        <ModalBody py={6} maxH={"500px"} overflowY={"auto"}>
          <VStack spacing={6} align="stretch">
            <SimpleGrid columns={{ base: 1, md: 1 }} spacing={8}>
              <VStack spacing={1} align="stretch">
                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Account Name
                  </Text>
                  <Text>{payment.AccountName}</Text>
                </HStack>

                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Payment Direction
                  </Text>
                  <Badge
                    borderRadius="full"
                    px="8px"
                    py="2px"
                    mt={2}
                    display="inline-flex"
                    alignItems="center"
                    gap={1}
                    fontWeight="500"
                    fontSize="11px"
                    colorScheme={
                      String(payment.paymentDirection).toLowerCase() ===
                      "outbound"
                        ? "red"
                        : "green"
                    }
                  >
                    {payment.paymentDirection || "Inbound"}
                  </Badge>
                </HStack>
              </VStack>
            </SimpleGrid>

            <Divider />

            <SimpleGrid columns={{ base: 1, md: 1 }} spacing={8}>
              <VStack spacing={1} align="stretch">
                <HStack justify="space-between">
                  <Text fontSize="xs" color="gray.500" fontWeight="bold">
                    Total Amount
                  </Text>
                  <Text fontSize="xl" fontWeight="bold" color="blue.600">
                    ${parseFloat(payment.amount).toFixed(4)}
                  </Text>
                </HStack>
                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Payment Date
                  </Text>
                  <Text>{formatDate(payment.paymentDate)}</Text>
                </HStack>

                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Payment Method
                  </Text>
                  <Badge
                    borderRadius="full"
                    px="8px"
                    py="2px"
                    mt={2}
                    display="inline-flex"
                    alignItems="center"
                    gap={1}
                    fontWeight="500"
                    fontSize="11px"
                    colorScheme="purple"
                  >
                    {payment.paymentMethod?.replace(/_/g, " ")}
                  </Badge>
                </HStack>
              </VStack>
            </SimpleGrid>
            <Divider />
            <SimpleGrid columns={{ base: 1, md: 1 }} spacing={8}>
              <VStack spacing={1} align="stretch">
                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Recorded By
                  </Text>
                  <Text>
                    {recordedByUser
                      ? `${recordedByUser.first_name} ${recordedByUser.last_name}`
                      : "N/A"} ({recordedByUser ? recordedByUser.role : "N/A"})
                  </Text>
                </HStack>
                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Recorded By Email
                  </Text>
                  <Text>{recordedByUser ? recordedByUser.email : "N/A"}</Text>
                </HStack>
                <HStack justify="space-between">
                  <Text fontWeight="semibold" fontSize={"sm"} color="gray.500">
                    Recorded At
                  </Text>
                  <Text>{formatDate(payment.createdAt)}</Text>
                </HStack>
              </VStack>
            </SimpleGrid>
          </VStack>
        </ModalBody>

        <ModalFooter borderTopWidth="1px">
          <Button colorScheme="gray" size={"sm"} onClick={onClose}>
            Close
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default ViewPaymentModal;
