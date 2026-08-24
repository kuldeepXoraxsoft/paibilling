import React, { useCallback, useRef, useState } from "react";
import {
  Box,
  HStack,
  VStack,
  Text,
  Icon,
  IconButton,
  Progress,
  useToast,
} from "@chakra-ui/react";
import {
  FiUploadCloud,
  FiFile,
  FiX,
  FiCheckCircle,
} from "react-icons/fi";

const formatFileSize = (bytes) => {
  if (!bytes) return "0 KB";

  const units = ["Bytes", "KB", "MB", "GB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));

  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2)} ${
    units[index]
  }`;
};

const FileUpload = ({
  value,
  onChange,
  onRemove,

  accept,
  multiple = false,
  maxFiles = 1,
  maxSize = 10 * 1024 * 1024,

  disabled = false,
  loading = false,
  progress,

  title = "Upload files",
  description = "Drag & drop your files here or click to browse",
  browseText = "Browse files",

  showFileSize = true,
  showPreview = true,
  showRemove = true,

  height = "100px",
  width = "100%",

  variant = "default",

  icon = FiUploadCloud,

  borderRadius = "lg",

  onError,
}) => {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const toast = useToast();

  const files = Array.isArray(value)
    ? value
    : value
      ? [value]
      : [];

  const validateFiles = useCallback(
    (selectedFiles) => {
      const incoming = Array.from(selectedFiles || []);

      if (!incoming.length) return [];

      if (!multiple && incoming.length > 1) {
        onError?.("Only one file can be uploaded.");
        return [];
      }

      if (multiple && files.length + incoming.length > maxFiles) {
        onError?.(`You can upload maximum ${maxFiles} files.`);
        return [];
      }

      const validFiles = [];

      for (const file of incoming) {
        if (file.size > maxSize) {
          const message = `${file.name} exceeds the maximum size of ${formatFileSize(
            maxSize
          )}.`;

          onError?.(message);

          toast({
            title: "File too large",
            description: message,
            status: "error",
            duration: 4000,
            isClosable: true,
          });

          continue;
        }

        if (accept) {
          const acceptedTypes = accept
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);

          const extension = `.${file.name.split(".").pop().toLowerCase()}`;

          const isAccepted = acceptedTypes.some((type) => {
            if (type.startsWith(".")) {
              return extension === type.toLowerCase();
            }

            if (type.endsWith("/*")) {
              return file.type.startsWith(type.replace("/*", ""));
            }

            return file.type === type;
          });

          if (!isAccepted) {
            const message = `${file.name} is not a supported file type.`;

            onError?.(message);

            toast({
              title: "Unsupported file",
              description: message,
              status: "error",
              duration: 4000,
              isClosable: true,
            });

            continue;
          }
        }

        validFiles.push(file);
      }

      return validFiles;
    },
    [
      accept,
      files.length,
      maxFiles,
      maxSize,
      multiple,
      onError,
      toast,
    ]
  );

  const handleFiles = useCallback(
    (selectedFiles) => {
      const validFiles = validateFiles(selectedFiles);

      if (!validFiles.length) return;

      if (multiple) {
        onChange?.([...files, ...validFiles]);
      } else {
        onChange?.(validFiles[0]);
      }
    },
    [files, multiple, onChange, validateFiles]
  );

  const handleInputChange = (event) => {
    handleFiles(event.target.files);

    // Allows selecting the same file again
    event.target.value = "";
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();

    setIsDragging(false);

    if (disabled || loading) return;

    handleFiles(event.dataTransfer.files);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (!disabled && !loading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();

    setIsDragging(false);
  };

  const handleRemove = (index) => {
    if (multiple) {
      const updatedFiles = files.filter((_, i) => i !== index);

      onChange?.(updatedFiles);
      onRemove?.(files[index], index);
    } else {
      onChange?.(null);
      onRemove?.(files[0], 0);
    }
  };

  const openFilePicker = () => {
    if (disabled || loading) return;

    inputRef.current?.click();
  };

  const isCompact = variant === "compact";

  return (
    <VStack width={width} spacing={3} align="stretch">
      <Box
        position="relative"
        width="100%"
        h={height}
        border="1.5px dashed"
        borderColor={
          isDragging
            ? "blue.400"
            : files.length
              ? "green.300"
              : "gray.300"
        }
        borderRadius={borderRadius}
        bg={
          isDragging
            ? "blue.50"
            : files.length
              ? "green.50"
              : "gray.50"
        }
        cursor={
          disabled || loading
            ? "not-allowed"
            : "pointer"
        }
        opacity={disabled ? 0.6 : 1}
        transition="all 0.2s ease"
        display="flex"
        alignItems="center"
        justifyContent="center"
        onClick={openFilePicker}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        _hover={
          disabled || loading
            ? {}
            : {
                borderColor: "blue.400",
                bg: "blue.50",
              }
        }
      >
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={accept}
          multiple={multiple}
          disabled={disabled || loading}
          onChange={handleInputChange}
        />

        {loading ? (
          <VStack spacing={3} width="70%">
            <Text
              fontSize="sm"
              fontWeight="600"
              color="gray.700"
            >
              Uploading...
            </Text>

            {typeof progress === "number" && (
              <Progress
                value={progress}
                width="100%"
                size="sm"
                borderRadius="full"
                colorScheme="blue"
              />
            )}
          </VStack>
        ) : files.length ? (
          <VStack spacing={2} px={10} width="100%">
            <Icon
              as={FiCheckCircle}
              boxSize={isCompact ? 5 : 6}
              color="green.500"
            />

            <Text
              fontSize="sm"
              fontWeight="600"
              color="gray.700"
              textAlign="center"
              noOfLines={1}
              maxW="80%"
            >
              {multiple
                ? `${files.length} file${
                    files.length > 1 ? "s" : ""
                  } selected`
                : files[0]?.name}
            </Text>

            {!multiple && showFileSize && files[0] && (
              <Text
                fontSize="xs"
                color="green.600"
              >
                {formatFileSize(files[0].size)}
              </Text>
            )}

            <Text
              fontSize="xs"
              color="blue.500"
              fontWeight="500"
            >
              Click to replace
            </Text>
          </VStack>
        ) : (
          <VStack spacing={2} px={6} textAlign="center">
            <Icon
              as={icon}
              boxSize={isCompact ? 6 : 8}
              color="blue.400"
            />

            <Text
              fontSize="sm"
              fontWeight="600"
              color="gray.700"
            >
              {title}
            </Text>

            <Text
              fontSize="xs"
              color="gray.500"
            >
              {description}
            </Text>

            <Text
              fontSize="xs"
              color="blue.500"
              fontWeight="600"
            >
              {browseText}
            </Text>
          </VStack>
        )}
      </Box>

      {showPreview && files.length > 0 && (
        <VStack spacing={2} align="stretch">
          {files.map((file, index) => (
            <HStack
              key={`${file.name}-${file.lastModified}-${index}`}
              px={3}
              py={2.5}
              border="1px solid"
              borderColor="gray.200"
              borderRadius="md"
              bg="white"
              justify="space-between"
            >
              <HStack spacing={3} minW={0}>
                <Box
                  p={2}
                  borderRadius="md"
                  bg="blue.50"
                >
                  <Icon
                    as={FiFile}
                    color="blue.500"
                  />
                </Box>

                <VStack
                  spacing={0}
                  align="start"
                  minW={0}
                >
                  <Text
                    fontSize="sm"
                    fontWeight="500"
                    noOfLines={1}
                  >
                    {file.name}
                  </Text>

                  {showFileSize && (
                    <Text
                      fontSize="xs"
                      color="gray.500"
                    >
                      {formatFileSize(file.size)}
                    </Text>
                  )}
                </VStack>
              </HStack>

              {showRemove && (
                <IconButton
                  icon={<FiX />}
                  size="sm"
                  variant="ghost"
                  colorScheme="red"
                  aria-label={`Remove ${file.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleRemove(index);
                  }}
                />
              )}
            </HStack>
          ))}
        </VStack>
      )}
    </VStack>
  );
};

export default FileUpload;