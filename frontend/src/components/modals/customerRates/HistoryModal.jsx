import React from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  HStack,
  VStack,
  Box,
  Text,
  Badge,
  Button,
  Icon,
  Alert,
  AlertIcon,
  AlertDescription,
  Spinner,
  Center,
  useColorModeValue,
  IconButton,
} from "@chakra-ui/react";
import { FiClock, FiArrowLeft, FiTrash2 } from "react-icons/fi";

/**
 *  - isOpen, onClose, loading
 *  - rateHistory: array of CustomerRate records
 *  - onRevert(entryId)
 *  - onRequestDelete(entry) — parent owns the confirm dialog, this just asks for it
 */
const HistoryModal = ({ isOpen, onClose, loading, rateHistory, onRevert, onRequestDelete }) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" isCentered>
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader
          bg="blue.500"
          fontSize="md"
        >
          <HStack spacing={2}>
            <Icon color={"white"} as={FiClock} />
            <Text color={"white"}>Rate Version History</Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color={"white"} />
        <ModalBody py={4} maxH="70vh" minH="400px" overflowY="auto">
          {loading ? (
            <Center py={10}>
              <Spinner />
            </Center>
          ) : rateHistory.length === 0 ? (
            <Alert status="info" colorScheme="gray" borderRadius="lg">
              <AlertIcon />
              <AlertDescription>No version history available yet.</AlertDescription>
            </Alert>
          ) : (
            <VStack spacing={3} align="stretch">
              {rateHistory.map((entry, idx) => (
                <Box
                  key={entry.id || entry._id}
                  p={4}
                  border="1px solid"
                  borderColor={entry.isActive ? "green.300" : borderColor}
                  borderRadius="lg"
                  bg={entry.isActive ? useColorModeValue("blue.50", "blue.900") : "transparent"}
                  position="relative"
                  overflow="hidden"
                >
                  {entry.isActive && (
                    <Box position="absolute" top={0} left={0} w="3px" h="full" bg="green.400" />
                  )}
                  <HStack justify="space-between" align="flex-start">
                    <VStack align="start" spacing={1}>
                      <HStack spacing={4}>
                        <Text fontWeight="700" fontSize="sm">
                          {entry.isActive
                            ? "Current Version"
                            : `Version ${rateHistory.length - idx}`}
                        </Text>

                        <Badge colorScheme={entry.isActive ? "green" : "red"} borderRadius="4px" px={"8px"} py={"1px"} fontSize="xs">
                          {entry.isActive ? "ACTIVE" : "OLD"}
                        </Badge>
                      </HStack>

                      <Text fontSize="xs" color="gray.500">
                        Uploaded :
                        {" "}
                        {entry.uploadedAt
                          ? new Date(entry.uploadedAt).toLocaleString()
                          : "-"}
                      </Text>

                      <Text fontSize="xs" color="gray.500">
                        Effective :
                        {" "}
                        {entry.effectiveDate
                          ? new Date(entry.effectiveDate).toLocaleDateString()
                          : "Immediately"}
                      </Text>

                      <Text fontSize="xs" color="gray.500">
                        Rates :
                        {" "}
                        {entry.rateCount || 0}
                      </Text>

                      <Text fontSize="xs" color="gray.500">
                        File :
                        {" "}
                        {entry.fileReference || "-"}
                      </Text>

                      <Text fontSize="xs" color="gray.500">
                       Uploaded By : {
                        entry.uploader?.first_name || ""}{" "}
                        {entry.uploader?.last_name || ""}{" "}
                        {entry.uploader?.email
                          ? `(${entry.uploader.email})`
                          : ""
                       }
                      </Text>
                    </VStack>

                    {!entry.isActive && (
                      <HStack>
                        <Button
                          size="xs"
                          leftIcon={<FiArrowLeft />}
                          colorScheme="blue"
                          variant="outline"
                          onClick={() => onRevert(entry.id || entry._id)}
                        >
                          Revert
                        </Button>
                        <IconButton
                          size="xs"
                          icon={<FiTrash2 />}
                          colorScheme="red"
                          variant="outline"
                          onClick={() => onRequestDelete(entry)}
                        />
                      </HStack>
                    )}
                  </HStack>
                </Box>
              ))}
            </VStack>
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default HistoryModal;