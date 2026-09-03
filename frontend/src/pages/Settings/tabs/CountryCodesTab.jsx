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
  Button,
} from "@chakra-ui/react";
import {
  FiEdit,
  FiGlobe,
  FiMap,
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
  addCountryCode,
  deleteCountryCode,
  fetchCountryCodes,
  uploadCountryCodes,
  downloadCountryCodeSample,
downloadCountryCodesSheet,} from "../../../utils/api";
import DataTable from "../../../components/DataTable";
import ActionButton from "../../../components/Button";
import LineTabs from "../../../components/LineTabs";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../Constants";
import SectionHeader from "../components/SectionHeader";
import FileUpload from "../../../components/FileUpload";

const CountryCodesTab = ({ loadNotifications }) => {
  const notify = useNotify();
  const isMounted = useRef(true);

  const [countryCodeFile, setCountryCodeFile] = useState(null);
  const [replaceCountryCodes, setReplaceCountryCodes] = useState(false);
  const [uploadingCountryCodes, setUploadingCountryCodes] = useState(false);
  const [countryCodes, setCountryCodes] = useState([]);
  const [singleInitialIncrement, setSingleInitialIncrement] = useState("60");
  const [singleSubsequentIncrement, setSingleSubsequentIncrement] = useState("60");
  const [loadingCountryCodes, setLoadingCountryCodes] = useState(false);
  const [countryCodesLoaded, setCountryCodesLoaded] = useState(false);
  const [countryCodeSearch, setCountryCodeSearch] = useState("");
  const [debouncedCountryCodeSearch, setDebouncedCountryCodeSearch] = useState("");
  const [countryCodesPage, setCountryCodesPage] = useState(1);
  const [countryCodesPageSize, setCountryCodesPageSize] = useState(25);
  const [countryCodesTotal, setCountryCodesTotal] = useState(0);
  const [singleCountryCode, setSingleCountryCode] = useState("");
  const [singleCountryName, setSingleCountryName] = useState("");
  const [editingCountryCode, setEditingCountryCode] = useState(null);
  const [addingCountryCode, setAddingCountryCode] = useState(false);
  const [deletingCountryCode, setDeletingCountryCode] = useState("");
  const [downloadingCountryCodes, setDownloadingCountryCodes] = useState(false);

  const [activetab, setActivetab] = useState("1");

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCountryCodeSearch(countryCodeSearch.trim());
      setCountryCodesPage(1);
    }, 500);
    return () => clearTimeout(timer);
  }, [countryCodeSearch]);

  const handleFetchCountryCodes = useCallback(async () => {
    setLoadingCountryCodes(true);
    try {
      const response = await fetchCountryCodes({
        search: debouncedCountryCodeSearch,
        page: countryCodesPage,
        limit: countryCodesPageSize,
      });
      if (!isMounted.current) return;
      const nextCountryCodes = Array.isArray(response?.countryCodes)
        ? response.countryCodes
        : [];
      const nextTotal = Number(response?.total || 0);
      const nextTotalPages = Math.max(1, Number(response?.totalPages || 1));
      const requestedPage = Number(response?.page || countryCodesPage);
      const nextPage = Math.min(Math.max(1, requestedPage), nextTotalPages);
      setCountryCodes(nextCountryCodes);
      setCountryCodesTotal(nextTotal);
      setCountryCodesLoaded(true);
      setCountryCodesPage(nextPage);
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to load country codes",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setLoadingCountryCodes(false);
    }
  }, [countryCodesPage, countryCodesPageSize, debouncedCountryCodeSearch, notify]);

  useEffect(() => {
    if (!countryCodesLoaded) return;
    handleFetchCountryCodes();
  }, [countryCodesLoaded, handleFetchCountryCodes]);

  const handleDownloadCountryCodes = async () => {
  setDownloadingCountryCodes(true);
  try {
    await downloadCountryCodesSheet({ search: debouncedCountryCodeSearch });
  } catch (error) {
    notify({
      title: "Download failed",
      description: error.message,
      status: "error",
      isClosable: true,
    });
  } finally {
    if (isMounted.current) setDownloadingCountryCodes(false);
  }
};

  const handleUploadCountryCodes = async () => {
    if (!countryCodeFile) {
      notify({
        title: "CSV / Excel file required",
        description: "Please choose a country code CSV or Excel file first.",
        status: "warning",
        isClosable: true,
      });
      return;
    }
    setUploadingCountryCodes(true);
    try {
      const formData = new FormData();
      formData.append("file", countryCodeFile);
      formData.append("replaceExisting", String(replaceCountryCodes));
      const result = await uploadCountryCodes(formData);
      if (!isMounted.current) return;
      setCountryCodeFile(null);
      notify({
        title: "Country codes uploaded",
        description: `Uploaded ${result.uploadedCount} record(s).${result.replaceExisting ? ` Replaced ${result.deletedCount} existing record(s).` : ""}`,
        status: "success",
        isClosable: true,
      });
      await loadNotifications(true);
      if (countryCodesLoaded) await handleFetchCountryCodes();
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Upload failed",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setUploadingCountryCodes(false);
    }
  };

  
  const resolveIncrement = (rawStringValue) => {
    const n = Number(rawStringValue);
    return Number.isFinite(n) && n >= 1 ? n : 60;
  };

  const handleAddCountryCode = async () => {
    const code = singleCountryCode.trim();
    const country_name = singleCountryName.trim();
    if (!code || !country_name) {
      notify({
        title: "Fields required",
        description: "Please enter both code and country name.",
        status: "warning",
        isClosable: true,
      });
      return;
    }
    setAddingCountryCode(true);
    try {
      const originalCode = String(editingCountryCode?.code || "").trim();
      let result;

      const payload = {
        code,
        country_name,
        initialIncrement: resolveIncrement(singleInitialIncrement),
        subsequentIncrement: resolveIncrement(singleSubsequentIncrement),
      };

      if (originalCode && originalCode !== code) {
        await addCountryCode(payload);
        await deleteCountryCode(originalCode);
        result = {
          updated: true,
          renamed: true,
          countryCode: { code, country_name },
        };
      } else {
        result = await addCountryCode(payload);
      }

      if (!isMounted.current) return;
      setSingleCountryCode("");
      setSingleCountryName("");
      setSingleInitialIncrement("60");
      setSingleSubsequentIncrement("60");
      setEditingCountryCode(null);
      notify({
        title: result.renamed
          ? "Country code updated"
          : result.updated
            ? "Country code updated"
            : "Country code added",
        description: `${result.countryCode.code} - ${result.countryCode.country_name}`,
        status: "success",
        isClosable: true,
      });
      await loadNotifications(true);
      if (countryCodesLoaded) await handleFetchCountryCodes();
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to save country code",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setAddingCountryCode(false);
    }
  };

  const handleEditCountryCode = (item) => {
    const code = String(item?.code || "").trim();
    const country_name = String(item?.country_name || "").trim();
    if (!code || !country_name) return;
    setSingleCountryCode(code);
    setSingleCountryName(country_name);
    setSingleInitialIncrement(String(item.initialIncrement || 60));
    setSingleSubsequentIncrement(String(item.subsequentIncrement || 60));
    setEditingCountryCode({ code });
  };

  const handleDeleteCountryCode = async (item) => {
    const code = String(item?.code || "").trim();
    if (!code) return;
    const confirmed = window.confirm(
      `Delete country code ${code} (${item?.country_name || ""})?`,
    );
    if (!confirmed) return;
    setDeletingCountryCode(code);
    try {
      await deleteCountryCode(code);
      if (!isMounted.current) return;
      notify({
        title: "Country code deleted",
        description: `${code} removed successfully.`,
        status: "success",
        isClosable: true,
      });
      await loadNotifications(true);
      if (countryCodesLoaded) await handleFetchCountryCodes();
    } catch (error) {
      if (!isMounted.current) return;
      notify({
        title: "Failed to delete country code",
        description: error.message,
        status: "error",
        isClosable: true,
      });
    } finally {
      if (isMounted.current) setDeletingCountryCode("");
    }
  };

  const countryCodeColumns = [
    {
      key: "code",
      header: "Code",
      width: "120px",
      render: (value) => (
        <Text fontSize="13px" fontWeight="500" color="gray.700" fontVariantNumeric="tabular-nums">
          {value}
        </Text>
      ),
    },
    {
      key: "country_name",
      header: "Country Name",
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
            onClick={() => handleEditCountryCode(item)}
            isDisabled={Boolean(deletingCountryCode)}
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
            onClick={() => handleDeleteCountryCode(item)}
            isLoading={deletingCountryCode === String(item.code)}
            isDisabled={
              Boolean(deletingCountryCode) && deletingCountryCode !== String(item.code)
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
                  value={countryCodeFile}
                  onChange={setCountryCodeFile}
                  accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  maxSize={10 * 1024 * 1024}
                  width="300px"
                  height="140px"
                  title="Upload CSV or Excel file"
                  description="Drag & drop CSV/XLS/XLSX here or click to browse"
                  browseText="Browse File"
                  loading={uploadingCountryCodes}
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
                    isChecked={replaceCountryCodes}
                    onChange={(e) =>
                    setReplaceCountryCodes(e.target.checked)
                    }
                />

                <Text fontSize="13px" color="gray.600">
                    Replace existing entries
                </Text>
                </HStack>
                <HStack gap={2}>
                <ActionButton leftIcon={<FiPrinter/>} color="purple" onClick={downloadCountryCodeSample}>Sample Sheet</ActionButton>
                <ActionButton
                color="blue"
                leftIcon={<FiUpload />}
                onClick={handleUploadCountryCodes}
                loading={uploadingCountryCodes}
                loadingText="Uploading..."
                disabled={
                    uploadingCountryCodes ||
                    !countryCodeFile
                }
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
          {editingCountryCode && (
            <Text fontSize="11px" color="blue.600" mb={2}>
              Editing country code {editingCountryCode.code}
            </Text>
          )}
          <Grid
            templateColumns={{ base: "1fr", lg: "1fr 2fr 1fr 1fr auto" }}
            gap={3}
            alignItems="end"
          >
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Code</FormLabel>
              <Input
                {...INPUT_PROPS}
                placeholder="e.g. 91"
                value={singleCountryCode}
                onChange={(e) => setSingleCountryCode(e.target.value)}
              />
            </FormControl>
            <FormControl>
              <FormLabel {...FORM_LABEL_PROPS}>Country Name</FormLabel>
              <Input
                {...INPUT_PROPS}
                placeholder="e.g. India"
                value={singleCountryName}
                onChange={(e) => setSingleCountryName(e.target.value)}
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
                onChange={(valueString) => setSingleSubsequentIncrement(valueString)}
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
                onClick={handleAddCountryCode}
                loading={addingCountryCode}
                disabled={addingCountryCode || !singleCountryCode.trim() || !singleCountryName.trim()}
              >
                {editingCountryCode ? "Update" : "Save"}
              </ActionButton>
              {editingCountryCode && (
                <ActionButton
                  color="red"
                  onClick={() => {
                    setSingleCountryCode("");
                    setSingleCountryName("");
                    setSingleInitialIncrement("60");
                    setSingleSubsequentIncrement("60");
                    setEditingCountryCode(null);
                  }}
                  disabled={addingCountryCode}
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
            <SectionHeader>
              Country codes
            </SectionHeader>
            <HStack spacing={2}>
            <ActionButton
              leftIcon={<FiPrinter/>}
              color="purple"
              onClick={handleDownloadCountryCodes}
              loading={downloadingCountryCodes}
              loadingText="Downloading..."
              disabled={downloadingCountryCodes}
            >
              Download Sheet
            </ActionButton>
            <ActionButton
              leftIcon={<FiRefreshCw/>}
              onClick={handleFetchCountryCodes}
              loading={loadingCountryCodes}
              loadingText={"loading..."}
              disabled={loadingCountryCodes}
              color="blue"
              _hover={{ color: "blue.600", bg: "blue.50", border: "1px solid", borderColor: "blue.200" }}
            > Fetch Countries
            </ActionButton>
            </HStack>
          </HStack>

          {countryCodesLoaded ? (
            <>
              <Flex mb={3}>
                <InputGroup width="250px">
                  <InputLeftElement pointerEvents="none">
                    <FiSearch color="gray" />
                  </InputLeftElement>

                  <Input
                    {...INPUT_PROPS}
                    placeholder="Code/country name..."
                    value={countryCodeSearch}
                    onChange={(e) => setCountryCodeSearch(e.target.value)}
                    px="40px"
                  />

                  {countryCodeSearch && (
                    <InputRightElement>
                      <IconButton
                        aria-label="Clear search"
                        icon={<FiX />}
                        size="xs"
                        variant="ghost"
                        borderRadius={"full"}
                        onClick={() => {
                          setCountryCodeSearch("");
                          setDebouncedCountryCodeSearch("");
                          setCountryCodesPage(1);
                        }}
                        _hover={{ color: "red.500", bg: "red.100" }}
                      />
                    </InputRightElement>
                  )}
                </InputGroup>
              </Flex>
              <DataTable
                columns={countryCodeColumns}
                data={countryCodes}
                actions={false}
                compact
                serverPagination
                page={countryCodesPage}
                pageSize={countryCodesPageSize}
                total={countryCodesTotal}
                onPageChange={(p) => setCountryCodesPage(p)}
                onPageSizeChange={(s) => {
                  setCountryCodesPageSize(s);
                  setCountryCodesPage(1);
                }}
                isPaginationDisabled={loadingCountryCodes}
                height="320px"
              />
            </>
          ) : (
            <Box py={8} textAlign="center">
              <Text fontSize="13px" color="gray.400">
                Click Load to fetch country code records.
              </Text>
            </Box>
          )}
        </CardBody>
      </Card>
    </VStack>
  );
};

export default CountryCodesTab;
