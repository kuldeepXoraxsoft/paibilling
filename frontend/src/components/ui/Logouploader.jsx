import React, { useCallback, useRef, useState } from "react";
import {
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Image,
  Text,
  VStack,
} from "@chakra-ui/react";
import { FiAlertCircle, FiRefreshCw, FiTrash2, FiUploadCloud } from "react-icons/fi";

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_SIZE_MB = 2;

const formatSize = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });

const getDimensions = (src) =>
  new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () =>
      resolve(img.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });

// Checkerboard so transparent PNG logos are visible
const CHECKER = {
  backgroundColor: "#fff",
  backgroundImage:
    "linear-gradient(45deg,#EDF2F7 25%,transparent 25%),linear-gradient(-45deg,#EDF2F7 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#EDF2F7 75%),linear-gradient(-45deg,transparent 75%,#EDF2F7 75%)",
  backgroundSize: "12px 12px",
  backgroundPosition: "0 0,0 6px,6px -6px,-6px 0",
};

/**
 * Props:
 *  value     - current logo (data URL or http URL). Empty string = no logo.
 *  onChange  - (dataUrl: string, file: File | null) => void. Remove calls onChange("", null).
 *  isDisabled
 */
const LogoUploader = ({ value, onChange, isDisabled = false }) => {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState(null); // { name, size, dims }

  const openPicker = () => {
    if (!isDisabled) inputRef.current?.click();
  };

  const handleFile = useCallback(
    async (file) => {
      if (!file) return;
      setError("");

      if (!ACCEPTED_TYPES.includes(file.type)) {
        setError("Unsupported file. Use PNG, JPG or WebP.");
        return;
      }
      if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        setError(`File is ${formatSize(file.size)}. Maximum size is ${MAX_SIZE_MB} MB.`);
        return;
      }

      try {
        const dataUrl = await readAsDataUrl(file);
        const dims = await getDimensions(dataUrl);
        setMeta({ name: file.name, size: file.size, dims });
        onChange?.(dataUrl, file);
      } catch (e) {
        setError(e.message || "Upload failed. Try again.");
      }
    },
    [onChange]
  );

  const handleInputChange = (e) => {
    handleFile(e.target.files?.[0]);
    e.target.value = ""; // allow re-selecting the same file
  };

  const handleRemove = () => {
    setMeta(null);
    setError("");
    onChange?.("", null);
  };

  const dragHandlers = {
    onDragEnter: (e) => {
      e.preventDefault();
      if (!isDisabled) setIsDragging(true);
    },
    onDragOver: (e) => {
      e.preventDefault();
      if (!isDisabled) setIsDragging(true);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false);
    },
    onDrop: (e) => {
      e.preventDefault();
      setIsDragging(false);
      if (!isDisabled) handleFile(e.dataTransfer.files?.[0]);
    },
  };

  const hiddenInput = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPTED_TYPES.join(",")}
      onChange={handleInputChange}
      style={{ display: "none" }}
      aria-label="Upload company logo"
    />
  );

  const errorNode = error ? (
    <HStack spacing={1.5} mt={2} color="red.500" role="alert">
      <Icon as={FiAlertCircle} boxSize={3.5} flexShrink={0} />
      <Text fontSize="12px" lineHeight="1.4">
        {error}
      </Text>
    </HStack>
  ) : null;

  // ---------- Preview state ----------
  if (value) {
    return (
      <Box>
        {hiddenInput}
        <Flex
          align="center"
          gap={4}
          p={3}
          borderWidth="1px"
          borderColor="gray.200"
          borderRadius="xl"
          bg="white"
          {...dragHandlers}
          outline={isDragging ? "2px dashed" : "none"}
          outlineColor="blue.400"
          outlineOffset="2px"
          transition="outline-color 0.15s"
        >
          <Flex
            w="88px"
            h="88px"
            flexShrink={0}
            align="center"
            justify="center"
            borderRadius="lg"
            borderWidth="1px"
            borderColor="gray.200"
            overflow="hidden"
            sx={CHECKER}
          >
            <Image
              src={value}
              alt="Company logo preview"
              maxW="100%"
              maxH="100%"
              objectFit="contain"
              p={2}
            />
          </Flex>

          <VStack align="start" spacing={0.5} flex={1} minW={0}>
            <Text fontSize="13px" fontWeight={600} color="gray.800" noOfLines={1} w="full">
              {meta?.name || "Current logo"}
            </Text>
            {meta && (
              <Text fontSize="12px" color="gray.500">
                {formatSize(meta.size)}
                {meta.dims ? `  ·  ${meta.dims.w} × ${meta.dims.h}px` : ""}
              </Text>
            )}
            <HStack spacing={2} pt={2}>
              <Button
                size="xs"
                height="28px"
                px={3}
                fontSize="12px"
                fontWeight={500}
                variant="outline"
                borderRadius="md"
                leftIcon={<Icon as={FiRefreshCw} boxSize={3} />}
                onClick={openPicker}
                isDisabled={isDisabled}
              >
                Replace
              </Button>
              <Button
                size="xs"
                height="28px"
                px={3}
                fontSize="12px"
                fontWeight={500}
                variant="ghost"
                color="red.500"
                borderRadius="md"
                leftIcon={<Icon as={FiTrash2} boxSize={3} />}
                _hover={{ bg: "red.50" }}
                onClick={handleRemove}
                isDisabled={isDisabled}
              >
                Remove
              </Button>
            </HStack>
          </VStack>
        </Flex>
        {errorNode}
      </Box>
    );
  }

  // ---------- Empty / dropzone state ----------
  return (
    <Box>
      {hiddenInput}
      <Flex
        role="button"
        tabIndex={isDisabled ? -1 : 0}
        aria-label="Upload company logo"
        aria-disabled={isDisabled}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPicker();
          }
        }}
        {...dragHandlers}
        direction="column"
        align="center"
        justify="center"
        textAlign="center"
        gap={1}
        px={6}
        py={7}
        borderWidth="1.5px"
        borderStyle="dashed"
        borderRadius="xl"
        borderColor={isDragging ? "blue.400" : "gray.300"}
        bg={isDragging ? "blue.50" : "gray.50"}
        cursor={isDisabled ? "not-allowed" : "pointer"}
        opacity={isDisabled ? 0.6 : 1}
        transition="all 0.15s ease"
        _hover={isDisabled ? undefined : { borderColor: "blue.300", bg: "blue.50" }}
        _focusVisible={{ outline: "2px solid", outlineColor: "blue.400", outlineOffset: "2px" }}
      >
        <Flex
          w="44px"
          h="44px"
          align="center"
          justify="center"
          borderRadius="full"
          bg={isDragging ? "blue.100" : "white"}
          borderWidth="1px"
          borderColor={isDragging ? "blue.200" : "gray.200"}
          mb={1}
          transition="all 0.15s ease"
          transform={isDragging ? "translateY(-2px)" : "none"}
        >
          <Icon as={FiUploadCloud} boxSize={5} color={isDragging ? "blue.500" : "gray.500"} />
        </Flex>
        <Text fontSize="13px" fontWeight={600} color="gray.700">
          {isDragging ? "Drop to upload" : "Drag your logo here, or browse"}
        </Text>
        <Text fontSize="12px" color="gray.500">
          PNG, JPG or WebP, up to {MAX_SIZE_MB} MB
        </Text>
      </Flex>
      {errorNode}
    </Box>
  );
};

export default LogoUploader;