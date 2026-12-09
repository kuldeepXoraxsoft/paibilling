import React, { useRef, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Circle,
  Flex,
  HStack,
  Icon,
  IconButton,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  SimpleGrid,
  Text,
  VStack,
  useColorModeValue,
} from "@chakra-ui/react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiDownload,
  FiFileText,
  FiUpload,
  FiUploadCloud,
  FiX,
} from "react-icons/fi";

import useNotify from "../../../utils/notify";
import { downloadAccountBulkTemplate, uploadAccountsBulk } from "../../../utils/api";

const MAX_ROWS = 1000;
const MAX_FILE_MB = 5;

const STEPS = [
  "Download the template (dropdowns are filled from the system).",
  "Fill one account per row. Pick values from the dropdowns.",
  "Upload the file. IDs and codes are generated automatically.",
];

const formatFileSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getErrorMessage = (error) =>
  error?.response?.data?.error || error?.message || "Something went wrong";

const BulkAccountUploadModal = ({ isOpen, onClose, onUploaded }) => {
  const toast = useNotify();
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState(null);

  const headerBg = useColorModeValue("blue.500", "blue.600");
  const dropBg = useColorModeValue("gray.50", "whiteAlpha.50");
  const dropHoverBg = useColorModeValue("blue.50", "whiteAlpha.100");
  const borderIdle = useColorModeValue("gray.300", "whiteAlpha.300");
  const cardBg = useColorModeValue("white", "gray.800");
  const cardBorder = useColorModeValue("gray.200", "whiteAlpha.200");
  const mutedText = useColorModeValue("gray.500", "gray.400");

  const hasFailures = Number(result?.failedCount || 0) > 0;
  const showResult = Boolean(result) && hasFailures;

  const resetState = () => {
    setSelectedFile(null);
    setResult(null);
    setIsDragging(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const closeAndReset = () => {
    if (isUploading) return;
    resetState();
    onClose();
  };

  const handleFile = (file) => {
    if (!file) return;

    if (!/\.xlsx$/i.test(file.name)) {
      toast({
        title: "Invalid file",
        description: "Please select the .xlsx template file",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      toast({
        title: "File too large",
        description: `Maximum size is ${MAX_FILE_MB} MB`,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
      return;
    }

    setResult(null);
    setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (isUploading) return;
    handleFile(e.dataTransfer?.files?.[0]);
  };

  const handleDownloadTemplate = async () => {
    setIsDownloading(true);
    try {
      const blob = await downloadAccountBulkTemplate();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "account_bulk_upload_template.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast({
        title: "Could not download template",
        description: getErrorMessage(error),
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile || isUploading) return;

    setIsUploading(true);
    try {
      const response = await uploadAccountsBulk(selectedFile);
      const created = Number(response?.createdCount || 0);
      const failed = Number(response?.failedCount || 0);

      setResult({
        createdCount: created,
        failedCount: failed,
        errors: Array.isArray(response?.errors) ? response.errors : [],
      });

      toast({
        title: "Bulk upload completed",
        description: `Created: ${created}, Failed: ${failed}`,
        status: failed > 0 ? "warning" : "success",
        duration: 5000,
        isClosable: true,
      });

      if (created > 0 && typeof onUploaded === "function") {
        await onUploaded();
      }

      if (failed === 0) {
        resetState();
        onClose();
      }
    } catch (error) {
      toast({
        title: "Bulk upload failed",
        description: getErrorMessage(error),
        status: "error",
        duration: 6000,
        isClosable: true,
      });
    } finally {
      setIsUploading(false);
    }
  };

  const renderSteps = () => (
    <Box borderWidth="1px" borderColor={cardBorder} borderRadius="lg" p={4}>
      <Flex justify="space-between" align="center" gap={3} mb={3}>
        <Box>
          <Text fontSize="sm" fontWeight="600">
            How it works
          </Text>
          <Text fontSize="xs" color={mutedText}>
            Max {MAX_ROWS} accounts per file
          </Text>
        </Box>
        <Button
          size="sm"
          colorScheme="green"
          variant="outline"
          leftIcon={<FiDownload />}
          onClick={handleDownloadTemplate}
          isLoading={isDownloading}
          flexShrink={0}
        >
          Download Template
        </Button>
      </Flex>
      <VStack align="stretch" spacing={2}>
        {STEPS.map((text, i) => (
          <HStack key={text} spacing={3} align="flex-start">
            <Circle size="22px" bg="blue.50" color="blue.600" fontSize="xs" fontWeight="700">
              {i + 1}
            </Circle>
            <Text fontSize="xs" color={mutedText}>
              {text}
            </Text>
          </HStack>
        ))}
      </VStack>
    </Box>
  );

  const renderDropzone = () => (
    <Box
      role="button"
      tabIndex={0}
      onClick={() => !isUploading && fileInputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !isUploading) fileInputRef.current?.click();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isUploading) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      cursor={isUploading ? "not-allowed" : "pointer"}
      borderWidth="2px"
      borderStyle="dashed"
      borderColor={isDragging ? "blue.400" : borderIdle}
      bg={isDragging ? dropHoverBg : dropBg}
      borderRadius="lg"
      px={6}
      py={8}
      textAlign="center"
      transition="all 0.15s ease"
      _hover={{ borderColor: "blue.400", bg: dropHoverBg }}
      _focusVisible={{ outline: "2px solid", outlineColor: "blue.400", outlineOffset: "2px" }}
    >
      <VStack spacing={2}>
        <Circle size="48px" bg="blue.50" color="blue.500">
          <Icon as={FiUploadCloud} boxSize={6} />
        </Circle>
        <Text fontWeight="600" fontSize="sm">
          Drag & drop your filled template here
        </Text>
        <Text fontSize="xs" color={mutedText}>
          or{" "}
          <Text as="span" color="blue.500" fontWeight="600">
            browse files
          </Text>{" "}
          · .xlsx only · max {MAX_FILE_MB} MB
        </Text>
      </VStack>
    </Box>
  );

  const renderFileCard = () => (
    <Box borderWidth="1px" borderColor={cardBorder} bg={cardBg} borderRadius="lg" p={3}>
      <Flex align="center" gap={3}>
        <Circle size="40px" bg="green.50" color="green.500">
          <Icon as={FiFileText} boxSize={5} />
        </Circle>
        <Box flex="1" minW={0}>
          <Text fontSize="sm" fontWeight="600" noOfLines={1}>
            {selectedFile.name}
          </Text>
          <Text fontSize="xs" color={mutedText}>
            {formatFileSize(selectedFile.size)}
          </Text>
        </Box>
        <IconButton
          aria-label="Remove file"
          icon={<FiX />}
          size="sm"
          variant="ghost"
          onClick={resetState}
          isDisabled={isUploading}
        />
      </Flex>
    </Box>
  );

  const renderResult = () => (
    <VStack align="stretch" spacing={3}>
      <SimpleGrid columns={2} spacing={3}>
        <Box borderWidth="1px" borderColor="green.200" bg="green.50" borderRadius="lg" p={3}>
          <HStack>
            <Icon as={FiCheckCircle} color="green.500" />
            <Text fontSize="xs" color="green.700" fontWeight="600">
              Created
            </Text>
          </HStack>
          <Text fontSize="2xl" fontWeight="700" color="green.700">
            {result.createdCount}
          </Text>
        </Box>
        <Box borderWidth="1px" borderColor="red.200" bg="red.50" borderRadius="lg" p={3}>
          <HStack>
            <Icon as={FiAlertTriangle} color="red.500" />
            <Text fontSize="xs" color="red.700" fontWeight="600">
              Failed
            </Text>
          </HStack>
          <Text fontSize="2xl" fontWeight="700" color="red.700">
            {result.failedCount}
          </Text>
        </Box>
      </SimpleGrid>

      {result.errors.length > 0 && (
        <Box>
          <Text
            fontSize="xs"
            fontWeight="600"
            color={mutedText}
            mb={2}
            textTransform="uppercase"
            letterSpacing="0.04em"
          >
            Errors (fix these rows and upload again)
          </Text>
          <VStack
            align="stretch"
            spacing={2}
            maxH="240px"
            overflowY="auto"
            borderWidth="1px"
            borderColor={cardBorder}
            borderRadius="md"
            p={2}
          >
            {result.errors.map((err, i) => (
              <Flex key={`${err.row}-${i}`} gap={2} align="flex-start">
                <Badge colorScheme="red" flexShrink={0}>
                  Row {err.row ?? "?"}
                </Badge>
                <Text fontSize="xs">
                  {err.name ? <b>{err.name}: </b> : null}
                  {err.error}
                </Text>
              </Flex>
            ))}
          </VStack>
          <Text fontSize="xs" color={mutedText} mt={2}>
            Created accounts are already saved. Upload only the failed rows again.
          </Text>
        </Box>
      )}
    </VStack>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeAndReset}
      size="xl"
      closeOnOverlayClick={!isUploading}
      scrollBehavior="inside"
      isCentered
    >
      <ModalOverlay backdropFilter="blur(2px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader bg={headerBg} color="white" py={4}>
          <HStack spacing={3}>
            <Circle size="36px" bg="whiteAlpha.300">
              <Icon as={FiUpload} />
            </Circle>
            <Box>
              <Text fontSize="md" fontWeight="700" lineHeight="short">
                Bulk Upload Accounts
              </Text>
              <Text fontSize="xs" fontWeight="400" opacity={0.85}>
                Import multiple customers / vendors from an Excel file
              </Text>
            </Box>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color="white" isDisabled={isUploading} top={4} />

        <ModalBody py={5}>
          <VStack spacing={5} align="stretch">
            {showResult ? (
              renderResult()
            ) : (
              <>
                {renderSteps()}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                  disabled={isUploading}
                  style={{ display: "none" }}
                />
                {selectedFile ? renderFileCard() : renderDropzone()}
              </>
            )}
          </VStack>
        </ModalBody>

        <ModalFooter borderTopWidth="1px" borderColor={cardBorder}>
          {showResult ? (
            <HStack>
              <Button variant="outline" onClick={resetState}>
                Upload another file
              </Button>
              <Button colorScheme="blue" onClick={closeAndReset}>
                Done
              </Button>
            </HStack>
          ) : (
            <HStack>
              <Button variant="ghost" onClick={closeAndReset} isDisabled={isUploading}>
                Cancel
              </Button>
              <Button
                colorScheme="blue"
                leftIcon={<FiUpload />}
                onClick={handleUpload}
                isLoading={isUploading}
                loadingText="Uploading…"
                isDisabled={!selectedFile || isUploading}
              >
                Upload Accounts
              </Button>
            </HStack>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default BulkAccountUploadModal;