import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Card,
  CardBody,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  HStack,
  IconButton,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  NumberInput,
  NumberInputField,
  Switch,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  FiEdit,
  FiPrinter,
  FiRefreshCw,
  FiSave,
  FiSearch,
  FiTrash2,
  FiUpload,
  FiX,
} from "react-icons/fi";

import useNotify from "../../../utils/notify";
import { MemoizedInput as Input } from "../../../components/memoizedinput/memoizedinput";
import {
  addAreaPrefix,
  deleteAreaPrefix,
  fetchAreaPrefixes,
  uploadAreaPrefixes,
  downloadAreaPrefixSample,
  downloadAreaPrefixesSheet,
} from "../../../utils/api";
import DataTable from "../../../components/DataTable";
import ActionButton from "../../../components/Button";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../Constants";
import SectionHeader from "../components/SectionHeader";
import FileUpload from "../../../components/FileUpload";

const AreaPrefixesTab = ({ loadNotifications }) => {
  const notify = useNotify();
  const isMounted = useRef(true);

  const [areaPrefixFile, setAreaPrefixFile] = useState(null);
  const [replaceAreaPrefixes, setReplaceAreaPrefixes] = useState(false);
  const [uploadingAreaPrefixes, setUploadingAreaPrefixes] = useState(false);
  const [areaPrefixes, setAreaPrefixes] = useState([]);
  const [singleInitialIncrement, setSingleInitialIncrement] = useState("60");
  const [singleSubsequentIncrement, setSingleSubsequentIncrement] = useState("60");
  const [loadingAreaPrefixes, setLoadingAreaPrefixes] = useState(false);
  const [areaPrefixesLoaded, setAreaPrefixesLoaded] = useState(false);
  const [areaPrefixSearch, setAreaPrefixSearch] = useState("");
  const [debouncedAreaPrefixSearch, setDebouncedAreaPrefixSearch] = useState("");
  const [areaPrefixesPage, setAreaPrefixesPage] = useState(1);
  const [areaPrefixesPageSize, setAreaPrefixesPageSize] = useState(25);
  const [areaPrefixesTotal, setAreaPrefixesTotal] = useState(0);
  const [singleAreaPrefix, setSingleAreaPrefix] = useState("");
  const [singleAreaName, setSingleAreaName] = useState("");
  const [editingAreaPrefix, setEditingAreaPrefix] = useState(null);
  const [addingAreaPrefix, setAddingAreaPrefix] = useState(false);
  const [deletingAreaPrefix, setDeletingAreaPrefix] = useState("");
  const [downloadingAreaPrefixes, setDownloadingAreaPrefixes] = useState(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedAreaPrefixSearch(areaPrefixSearch.trim());
      setAreaPrefixesPage(1);
    }, 500);
    return () => clearTimeout(timer);
  }, [areaPrefixSearch]);

  const handleFetchAreaPrefixes = useCallback(async () => {
    setLoadingAreaPrefixes(true);
    try {
      const response = await fetchAreaPrefixes({
        search: debouncedAreaPrefixSearch,
        page: areaPrefixesPage,
        limit: areaPrefixesPageSize,
      });
      if (!isMounted.current) return;
      const nextAreaPrefixes = Array.isArray(response?.areaPrefixes)
        ? response.areaPrefixes
        : [];
      const nextTotal = Number(response?.total || 0);
      const nextTotalPages = Math.max(1, Number(response?.totalPages || 1));
      const requestedPage = Number(response?.page || areaPrefixesPage);
      const nextPage = Math.min(Math.max(1, requestedPage), nextTotalPages);
      setAreaPrefixes(nextAreaPrefixes);
      setAreaPrefixesTotal(nextTotal);
      setAreaPrefixesLoaded(true);
      setAreaPrefixesPage(nextPage);
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to load area prefixes",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setLoadingAreaPrefixes(false);
    }
  }, [areaPrefixesPage, areaPrefixesPageSize, debouncedAreaPrefixSearch, notify]);

  useEffect(() => {
    if (!areaPrefixesLoaded) return;
    handleFetchAreaPrefixes();
  }, [areaPrefixesLoaded, handleFetchAreaPrefixes]);

  const handleDownloadAreaPrefixes = async () => {
    setDownloadingAreaPrefixes(true);
    try {
      await downloadAreaPrefixesSheet({ search: debouncedAreaPrefixSearch });
    } catch (error) {
      notify({
        title: "Download failed",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setDownloadingAreaPrefixes(false);
    }
  };

  const handleDownloadSample = async () => {
    try {
      await downloadAreaPrefixSample();
    } catch (error) {
      notify({
        title: "Sample download failed",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    }
  };

  const handleUploadAreaPrefixes = async () => {
    if (!areaPrefixFile) {
      notify({
        title: "CSV / Excel file required",
        description: "Please choose an area prefix CSV or Excel file first.",
        status: "warning",
        isClosable: true,
      });
      return;
    }
    setUploadingAreaPrefixes(true);
    try {
      const formData = new FormData();
      formData.append("file", areaPrefixFile);
      formData.append("replaceExisting", String(replaceAreaPrefixes));
      const result = await uploadAreaPrefixes(formData);
      if (!isMounted.current) return;
      setAreaPrefixFile(null);
      notify({
        title: "Area prefixes uploaded",
        description: `Uploaded ${result.uploadedCount} record(s).${result.replaceExisting ? ` Replaced ${result.deletedCount} existing record(s).` : ""}`,
        status: "success",
        isClosable: true,
      });
      await loadNotifications(true);
      if (areaPrefixesLoaded) await handleFetchAreaPrefixes();
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Upload failed",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setUploadingAreaPrefixes(false);
    }
  };

  const resolveIncrement = (rawStringValue) => {
    const n = Number(rawStringValue);
    return Number.isFinite(n) && n >= 1 ? n : 60;
  };

  const resetSingleForm = () => {
    setSingleAreaPrefix("");
    setSingleAreaName("");
    setSingleInitialIncrement("60");
    setSingleSubsequentIncrement("60");
    setEditingAreaPrefix(null);
  };

  const handleAddAreaPrefix = async () => {
    const prefix = singleAreaPrefix.trim();
    const area_name = singleAreaName.trim();
    if (!prefix || !area_name) {
      notify({
        title: "Fields required",
        description: "Please enter both prefix and area name.",
        status: "warning",
        isClosable: true,
      });
      return;
    }
    setAddingAreaPrefix(true);
    try {
      const originalPrefix = String(editingAreaPrefix?.prefix || "").trim();
      let result;

      const payload = {
        prefix,
        area_name,
        initialIncrement: resolveIncrement(singleInitialIncrement),
        subsequentIncrement: resolveIncrement(singleSubsequentIncrement),
      };

      if (originalPrefix && originalPrefix !== prefix) {
        await addAreaPrefix(payload);
        await deleteAreaPrefix(originalPrefix);
        result = {
          updated: true,
          renamed: true,
          areaPrefix: { prefix, area_name },
        };
      } else {
        result = await addAreaPrefix(payload);
      }

      if (!isMounted.current) return;
      resetSingleForm();
      notify({
        title:
          result.renamed || result.updated
            ? "Area prefix updated"
            : "Area prefix added",
        description: `${result.areaPrefix.prefix} - ${result.areaPrefix.area_name}`,
        status: "success",
        isClosable: true,
      });
      await loadNotifications(true);
      if (areaPrefixesLoaded) await handleFetchAreaPrefixes();
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to save area prefix",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setAddingAreaPrefix(false);
    }
  };

  const handleEditAreaPrefix = (item) => {
    const prefix = String(item?.prefix || "").trim();
    const area_name = String(item?.area_name || "").trim();
    if (!prefix || !area_name) return;
    setSingleAreaPrefix(prefix);
    setSingleAreaName(area_name);
    setSingleInitialIncrement(String(item.initialIncrement || 60));
    setSingleSubsequentIncrement(String(item.subsequentIncrement || 60));
    setEditingAreaPrefix({ prefix });
  };

  const handleDeleteAreaPrefix = async (item) => {
    const prefix = String(item?.prefix || "").trim();
    if (!prefix) return;
    const confirmed = window.confirm(
      `Delete area prefix ${prefix} (${item?.area_name || ""})?`,
    );
    if (!confirmed) return;
    setDeletingAreaPrefix(prefix);
    try {
      await deleteAreaPrefix(prefix);
      if (!isMounted.current) return;
      notify({
        title: "Area prefix deleted",
        description: `${prefix} removed successfully.`,
        status: "success",
        isClosable: true,
      });
      await loadNotifications(true);
      if (areaPrefixesLoaded) await handleFetchAreaPrefixes();
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to delete area prefix",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setDeletingAreaPrefix("");
    }
  };

  const areaPrefixColumns = [
    {
      key: "prefix",
      header: "Prefix",
      width: "140px",
      render: (value) => (
        <Text
          fontSize="13px"
          fontWeight="500"
          color="gray.700"
          fontVariantNumeric="tabular-nums"
        >
          {value}
        </Text>
      ),
    },
    {
      key: "area_name",
      header: "Area Name",
      minWidth: "240px",
      render: (value) => (
        <Text fontSize="13px" color="gray.600">
          {value}
        </Text>
      ),
    },
    {
      key: "initialIncrement",
      header: "Billing Plan",
      width: "140px",
      render: (_value, item) => (
        <Text fontSize="13px">
          {item.initialIncrement}/{item.subsequentIncrement}
        </Text>
      ),
    },
    {
      key: "action",
      header: "",
      width: "150px",
      render: (_value, item) => (
        <HStack spacing={2} justify="flex-end">
          <IconButton
            size="xs"
            icon={<FiEdit size={14} />}
            aria-label="Edit"
            bg="gray.50"
            color="gray.600"
            borderWidth="0.5px"
            borderColor="gray.200"
            fontWeight="400"
            fontSize="11px"
            borderRadius="6px"
            boxShadow="none"
            _hover={{ bg: "gray.100" }}
            onClick={() => handleEditAreaPrefix(item)}
            isDisabled={Boolean(deletingAreaPrefix)}
          />
          <IconButton
            size="xs"
            icon={<FiTrash2 size={14} />}
            aria-label="Delete"
            bg="red.50"
            color="red.500"
            borderWidth="0.5px"
            borderColor="red.100"
            fontWeight="400"
            fontSize="11px"
            borderRadius="6px"
            boxShadow="none"
            _hover={{ bg: "red.100" }}
            onClick={() => handleDeleteAreaPrefix(item)}
            isLoading={deletingAreaPrefix === String(item.prefix)}
            isDisabled={
              Boolean(deletingAreaPrefix) &&
              deletingAreaPrefix !== String(item.prefix)
            }
          />
        </HStack>
      ),
    },
  ];

  return (
    <VStack spacing={5} align="stretch">
      {/* CSV upload */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Bulk Upload via CSV</SectionHeader>

          <VStack spacing={4} align="stretch">
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>CSV File</FormLabel>

              <FileUpload
                value={areaPrefixFile}
                onChange={setAreaPrefixFile}
                accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                maxSize={10 * 1024 * 1024}
                width="300px"
                height="140px"
                title="Upload CSV or Excel file"
                description="Drag & drop CSV/XLS/XLSX here or click to browse"
                browseText="Browse File"
                loading={uploadingAreaPrefixes}
              />
            </FormControl>

            <HStack
              justify="space-between"
              align="center"
              flexWrap="wrap"
              gap={3}
            >
              <HStack spacing={3}>
                <Switch
                  size="sm"
                  colorScheme="blue"
                  isChecked={replaceAreaPrefixes}
                  onChange={(e) => setReplaceAreaPrefixes(e.target.checked)}
                />

                <Text fontSize="13px" color="gray.600">
                  Replace existing entries
                </Text>
              </HStack>
              <HStack gap={2}>
                <ActionButton
                  leftIcon={<FiPrinter />}
                  color="purple"
                  onClick={handleDownloadSample}
                >
                  Sample Sheet
                </ActionButton>
                <ActionButton
                  color="blue"
                  leftIcon={<FiUpload />}
                  onClick={handleUploadAreaPrefixes}
                  loading={uploadingAreaPrefixes}
                  loadingText="Uploading..."
                  disabled={uploadingAreaPrefixes || !areaPrefixFile}
                >
                  Upload
                </ActionButton>
              </HStack>
            </HStack>
          </VStack>
        </CardBody>
      </Card>

      {/* Add single */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <SectionHeader>Add Single Entry</SectionHeader>
          {editingAreaPrefix && (
            <Text fontSize="11px" color="blue.600" mb={2}>
              Editing area prefix {editingAreaPrefix.prefix}
            </Text>
          )}
          <Grid
            templateColumns={{ base: "1fr", lg: "1fr 2fr 1fr 1fr auto" }}
            gap={3}
            alignItems="end"
          >
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Prefix</FormLabel>
              <Input
                {...INPUT_PROPS}
                placeholder="e.g. 9111"
                value={singleAreaPrefix}
                onChange={(e) => setSingleAreaPrefix(e.target.value)}
              />
            </FormControl>
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Area Name</FormLabel>
              <Input
                {...INPUT_PROPS}
                placeholder="e.g. India - Delhi"
                value={singleAreaName}
                onChange={(e) => setSingleAreaName(e.target.value)}
              />
            </FormControl>
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Initial Increment</FormLabel>
              <NumberInput
                min={1}
                value={singleInitialIncrement}
                onChange={(valueString) => setSingleInitialIncrement(valueString)}
                onBlur={() => {
                  if (singleInitialIncrement.trim() === "") {
                    setSingleInitialIncrement("60");
                  }
                }}
              >
                <NumberInputField {...INPUT_PROPS} placeholder="60" />
              </NumberInput>
            </FormControl>

            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Subsequent Increment</FormLabel>
              <NumberInput
                min={1}
                value={singleSubsequentIncrement}
                onChange={(valueString) =>
                  setSingleSubsequentIncrement(valueString)
                }
                onBlur={() => {
                  if (singleSubsequentIncrement.trim() === "") {
                    setSingleSubsequentIncrement("60");
                  }
                }}
              >
                <NumberInputField {...INPUT_PROPS} placeholder="60" />
              </NumberInput>
            </FormControl>
            <HStack spacing={2}>
              <ActionButton
                color="blue"
                leftIcon={<FiSave />}
                onClick={handleAddAreaPrefix}
                loading={addingAreaPrefix}
                disabled={
                  addingAreaPrefix ||
                  !singleAreaPrefix.trim() ||
                  !singleAreaName.trim()
                }
              >
                {editingAreaPrefix ? "Update" : "Save"}
              </ActionButton>
              {editingAreaPrefix && (
                <ActionButton
                  color="red"
                  onClick={resetSingleForm}
                  disabled={addingAreaPrefix}
                >
                  Cancel
                </ActionButton>
              )}
            </HStack>
          </Grid>
        </CardBody>
      </Card>

      {/* Table */}
      <Card {...CARD_PROPS}>
        <CardBody px={5} py={5}>
          <HStack justify="space-between" align="center" mb={3}>
            <SectionHeader>Area prefixes</SectionHeader>
            <HStack spacing={2}>
              <ActionButton
                leftIcon={<FiPrinter />}
                color="purple"
                onClick={handleDownloadAreaPrefixes}
                loading={downloadingAreaPrefixes}
                loadingText="Downloading..."
                disabled={downloadingAreaPrefixes}
              >
                Download Sheet
              </ActionButton>
              <ActionButton
                leftIcon={<FiRefreshCw />}
                onClick={handleFetchAreaPrefixes}
                loading={loadingAreaPrefixes}
                loadingText="loading..."
                disabled={loadingAreaPrefixes}
                color="blue"
                _hover={{
                  color: "blue.600",
                  bg: "blue.50",
                  border: "1px solid",
                  borderColor: "blue.200",
                }}
              >
                Fetch Area Prefixes
              </ActionButton>
            </HStack>
          </HStack>

          {areaPrefixesLoaded ? (
            <>
              <Flex mb={3}>
                <InputGroup width="250px">
                  <InputLeftElement pointerEvents="none">
                    <FiSearch color="gray" />
                  </InputLeftElement>

                  <Input
                    {...INPUT_PROPS}
                    placeholder="Prefix/area name..."
                    value={areaPrefixSearch}
                    onChange={(e) => setAreaPrefixSearch(e.target.value)}
                    px="40px"
                  />

                  {areaPrefixSearch && (
                    <InputRightElement>
                      <IconButton
                        aria-label="Clear search"
                        icon={<FiX />}
                        size="xs"
                        variant="ghost"
                        borderRadius="full"
                        onClick={() => {
                          setAreaPrefixSearch("");
                          setDebouncedAreaPrefixSearch("");
                          setAreaPrefixesPage(1);
                        }}
                        _hover={{ color: "red.500", bg: "red.100" }}
                      />
                    </InputRightElement>
                  )}
                </InputGroup>
              </Flex>
              <DataTable
                columns={areaPrefixColumns}
                data={areaPrefixes}
                actions={false}
                compact
                serverPagination
                page={areaPrefixesPage}
                pageSize={areaPrefixesPageSize}
                total={areaPrefixesTotal}
                onPageChange={(p) => setAreaPrefixesPage(p)}
                onPageSizeChange={(s) => {
                  setAreaPrefixesPageSize(s);
                  setAreaPrefixesPage(1);
                }}
                isPaginationDisabled={loadingAreaPrefixes}
                height="320px"
              />
            </>
          ) : (
            <Box py={8} textAlign="center">
              <Text fontSize="13px" color="gray.400">
                Click Fetch Area Prefixes to load area prefix records.
              </Text>
            </Box>
          )}
        </CardBody>
      </Card>
    </VStack>
  );
};

export default AreaPrefixesTab;