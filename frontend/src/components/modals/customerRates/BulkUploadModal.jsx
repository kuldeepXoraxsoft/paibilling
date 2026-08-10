import React, { useState, useRef, useCallback } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  Box,
  Button,
  IconButton,
  HStack,
  VStack,
  Text,
  Icon,
  Input,
  RadioGroup,
  Radio,
  FormControl,
  FormLabel,
  Alert,
  AlertIcon,
  AlertDescription,
} from "@chakra-ui/react";
import { FiUploadCloud, FiLoader, FiFile, FiX } from "react-icons/fi";

const VALID_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
];

const BulkUploadModal = ({ isOpen, onClose, uploading, accountLabel, trunkLabel, onUpload }) => {
  const fileInputRef = useRef(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [mode, setMode] = useState("update");
  const [cutoffDate, setCutoffDate] = useState("");
  const [fileError, setFileError] = useState("");

  const resetState = useCallback(() => {
    setSelectedFile(null);
    setMode("update");
    setCutoffDate("");
    setFileError("");
    setIsDragOver(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleClose = () => {
    if (uploading) return;
    resetState();
    onClose();
  };

  const validateAndSetFile = (file) => {
    if (!file) return;
    if (!VALID_TYPES.includes(file.type) && !file.name.match(/\.(xlsx|xls|csv)$/i)) {
      setFileError("Invalid file type. Please upload XLSX, XLS, or CSV.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFileError("File size exceeds 10MB limit.");
      return;
    }
    setFileError("");
    setSelectedFile(file);
  };

  const handleDragOver = (e) => { e.preventDefault(); setIsDragOver(true); };
  const handleDragLeave = (e) => { e.preventDefault(); setIsDragOver(false); };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    validateAndSetFile(e.dataTransfer.files?.[0]);
  };
  const handleInputChange = (e) => validateAndSetFile(e.target.files?.[0]);

  const canSubmit =
    !!selectedFile && !fileError && !uploading && (mode === "update" || (mode === "replace" && !!cutoffDate));

  const handleSubmit = async () => {
    if (!canSubmit) return;
    await onUpload(selectedFile, { mode, cutoffDate: mode === "replace" ? cutoffDate : undefined });
    resetState();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} isCentered size="lg" closeOnOverlayClick={!uploading}>
      <ModalOverlay />
      <ModalContent borderRadius={"lg"}>
        <ModalHeader bg={"blue.500"} color={"white"} borderTopRadius={"lg"}>Upload New Rates</ModalHeader>
        <ModalCloseButton isDisabled={uploading} color={"white"} />
        <ModalBody>
          <VStack align="stretch" spacing={4}>
            {(accountLabel || trunkLabel) && (
              <HStack fontSize="sm" color="gray.600" spacing={4}>
                {accountLabel && <Text><b>Account:</b> {accountLabel}</Text>}
                {trunkLabel && <Text><b>Trunk:</b> {trunkLabel}</Text>}
              </HStack>
            )}

            <Box
              onClick={() => !uploading && fileInputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              border="2px dashed"
              borderColor={isDragOver ? "blue.400" : "gray.300"}
              bg={isDragOver ? "blue.50" : "gray.50"}
              borderRadius="lg"
              px={4}
              py={8}
              textAlign="center"
              cursor={uploading ? "not-allowed" : "pointer"}
              transition="all .2s ease"
              opacity={uploading ? 0.6 : 1}
            >
              {selectedFile ? (
                <HStack justify="center" spacing={3}>
                  <Icon as={FiFile} boxSize={5} color="blue.500" />
                  <Text fontSize="sm" fontWeight={600}>{selectedFile.name}</Text>
                  <IconButton
                    icon={<FiX />}
                    size="xs"
                    variant="ghost"
                    aria-label="Remove file"
                    isDisabled={uploading}
                    onClick={(e) => { e.stopPropagation(); setSelectedFile(null); }}
                  />
                </HStack>
              ) : (
                <VStack spacing={2}>
                  <Icon as={uploading ? FiLoader : FiUploadCloud} boxSize={6} color="gray.400" className={uploading ? "spin" : ""} />
                  <Text fontSize="sm" color="gray.600" fontWeight={600}>
                    Drag & drop your file here, or click to browse
                  </Text>
                  <Text fontSize="xs" color="gray.400">XLSX, XLS, or CSV — up to 10MB</Text>
                </VStack>
              )}
            </Box>

            {fileError && (
              <Alert status="error" borderRadius="md" py={2}>
                <AlertIcon />
                <AlertDescription fontSize="sm">{fileError}</AlertDescription>
              </Alert>
            )}

            <Input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" display="none" onChange={handleInputChange} disabled={uploading} />

            <FormControl>
              <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Upload Mode</FormLabel>
              <RadioGroup value={mode} onChange={setMode} isDisabled={uploading}>
                <VStack align="start" spacing={2}>
                  <Radio value="update">
                    <VStack align="start" spacing={0}>
                      <Text fontSize="sm" fontWeight={600}>Update</Text>
                      <Text fontSize="xs" color="gray.500">
                        Adds new rates and updates existing ones. Rate history is preserved.
                      </Text>
                    </VStack>
                  </Radio>
                  <Radio value="replace">
                    <VStack align="start" spacing={0}>
                      <Text fontSize="sm" fontWeight={600}>Replace</Text>
                      <Text fontSize="xs" color="gray.500">
                        Clears all past and upcoming rate history, starts fresh from a cutoff date.
                      </Text>
                    </VStack>
                  </Radio>
                </VStack>
              </RadioGroup>
            </FormControl>

            {mode === "replace" && (
              <FormControl isRequired>
                <FormLabel fontSize="12px" fontWeight="600" color="gray.500">Cutoff Date</FormLabel>
                <Input
                  type="date"
                  size="sm"
                  value={cutoffDate}
                  onChange={(e) => setCutoffDate(e.target.value)}
                  isDisabled={uploading}
                />
                <Alert status="warning" borderRadius="md" mt={2} py={2}>
                  <AlertIcon />
                  <AlertDescription fontSize="xs">
                    Current rates will be stamped with this cutoff date. Every past & upcoming rate
                    for this account/trunk will be permanently deleted. This cannot be undone.
                  </AlertDescription>
                </Alert>
              </FormControl>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size={"sm"} variant="ghost" mr={3} onClick={handleClose} isDisabled={uploading}>
            Cancel
          </Button>
          <Button
           size={"sm"}
            colorScheme={mode === "replace" ? "red" : "blue"}
            onClick={handleSubmit}
            isDisabled={!canSubmit}
            isLoading={uploading}
            loadingText="Uploading..."
          >
            {mode === "replace" ? "Replace Rates" : "Upload Rates"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default BulkUploadModal;