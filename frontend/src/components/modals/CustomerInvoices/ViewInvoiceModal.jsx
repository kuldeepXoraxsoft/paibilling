import React, { useState, useEffect } from "react";
import {
  Box,
  Heading,
  VStack,
  Text,
  Button,
  HStack,
  Badge,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Table,
  Thead,
  Tbody,
  Tr,
  Icon,
  Th,
  Td,
  Card,
  CardBody,
  SimpleGrid,
  Flex,
  Divider,
  Grid,
  TableContainer,
  CardHeader,
  Menu,
  MenuButton,
  MenuList,
  InputGroup,
  InputLeftElement,
  Spinner,
  Center,
  InputRightElement,
  IconButton,
} from "@chakra-ui/react";
import { MemoizedInput as Input } from "../../memoizedinput/memoizedinput";
import {
  FiDownload,
  FiMail,
  FiPhone,
  FiCreditCard,
  FiSearch,
  FiX,
} from "react-icons/fi";
import { fetchInvoiceItems } from "../../../utils/api";
import DataTable from "../../DataTable";
import ActionButton from "../../Button";

// const formatUtcDate = (value, options) => {
//   if (!value) return "N/A";
//   const date = new Date(Number(value));
//   if (Number.isNaN(date.getTime())) return "N/A";
//   return new Intl.DateTimeFormat("en-US", {
//     timeZone: "UTC",
//     ...options,
//   }).format(date);
// };

const ViewInvoiceModal = ({
  isOpen,
  onClose,
  selectedInvoice,
  getStatusColor,
  onRecordPayment,
  onDownload,
  onSendEmail,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(false);


    const loadInvoiceItems = async () => {
    try {
      setIsLoading(true);
      const response = await fetchInvoiceItems(selectedInvoice.id);
      if (response.success) {
        setItems(response.items);
      }
    } catch (error) {
      console.error("Error loading invoice items:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && selectedInvoice) {
      if (selectedInvoice.items && selectedInvoice.items.length > 0) {
        setItems(selectedInvoice.items);
      } else {
        loadInvoiceItems();
      }
    }
  }, [isOpen, selectedInvoice]);



  if (!selectedInvoice) return null;

  const filteredItems = items?.filter((item) => {
    const term = searchTerm.toLowerCase();

    return (
      item.destination?.toLowerCase().includes(term) ||
      item.trunk?.toLowerCase().includes(term)
    );
  });

  const columns = [
    {
      header: "Trunk",
      key: "trunk",
    },
    {
      header: "Country Code",
      key: "prefix",
    },
    {
      header: "Destination",
      key: "destination",
    },
    {
      header: "Compt calls",
      key: "completedCalls",
      isNumeric: true,
    },
    {
      header: "Duration (Sec)",
      key: "duration",
      isNumeric: true,
      render: (_, row) => row.duration?.toFixed(2),
    },
    {
      header: "Duration (Min)",
      key: "duration",
      isNumeric: true,
      render: (_, row) => (row.duration / 60)?.toFixed(2),
    },
    {
      header: "Rate / Min",
      key: "unitPrice",
      isNumeric: true,
      render: (_, row) => `$ ${parseFloat(row.unitPrice || 0).toFixed(4)}`,
    },
    {
      header: "Amount",
      key: "amount",
      isNumeric: true,
      render: (_, row) => `$ ${parseFloat(row.amount || 0).toFixed(4)}`,
    },
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="6xl">
      <ModalOverlay />
      <ModalContent maxH="90vh" overflow="hidden" mt={6} mb={2}>
        <ModalHeader borderBottomWidth="1px" bg={"blue.500"}>
          <Flex gap={6} align="center">
            <Box>
              <Heading color={"white"} size="md">
                Invoice Details
              </Heading>
              <Text color="gray.300" fontSize="sm">
                {selectedInvoice.invoiceNumber} • {selectedInvoice.customerName}
              </Text>
            </Box>
            <Badge
              colorScheme={getStatusColor(selectedInvoice.status)}
              fontSize="sm"
              px={3}
              py={1}
              borderRadius="full"
            >
              {selectedInvoice.status?.toUpperCase()}
            </Badge>
          </Flex>
        </ModalHeader>
        <ModalCloseButton color={"white"} />

        <ModalBody px={2} overflowY="auto" mb={2}>
          <VStack spacing={3} align="stretch">
            <Grid
              templateColumns={{
                base: "repeat(2, minmax(0, 1fr))",
                md: "1fr auto auto auto",
              }}
              gap={3}
              alignItems="center"
            >
              {/* Search */}
              <InputGroup
                borderRadius={"8px"}
                maxW={{ base: "100%", md: "300px" }}
                size="sm"
                gridColumn={{
                  base: "1 / -1",
                  md: "auto",
                }}
              >
                <InputLeftElement
                  borderRadius={"12px"}
                  bg="gray.100"
                  pointerEvents="none"
                >
                  <FiSearch color="gray" />
                </InputLeftElement>

                <Input
                  pl={10}
                  placeholder="Search Destination...."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm !== "" && (
                  <InputRightElement>
                    <IconButton
                      variant="ghost"
                      borderRadius={"12px"}
                      size="sm"
                      px={2}
                      icon={<FiX />}
                      onClick={() => setSearchTerm("")}
                      aria-label="Clear search"
                    />
                  </InputRightElement>
                )}
              </InputGroup>

             
              <ActionButton
                color="green"
                leftIcon={<FiCreditCard/>}
                onClick={()=> onRecordPayment(selectedInvoice)}
                isDisabled={selectedInvoice.status === "paid"}
              >
                Record Payment
              </ActionButton>
              <ActionButton
                color="blue"
                leftIcon={<FiMail/>}
                onClick={() => onSendEmail(selectedInvoice)}
              >
               Send on Mail
              </ActionButton>

              <ActionButton
                color="gray"
                leftIcon={<FiDownload/>}
                onClick={() => onDownload(selectedInvoice)}
              >
               Download PDF
              </ActionButton>
            </Grid>
            <DataTable
              columns={columns}
              data={filteredItems}
              isLoading={isLoading}
              emptyMessage="No call details found for this invoice."
            />
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default ViewInvoiceModal;
