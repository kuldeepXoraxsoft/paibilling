import React from "react";
import {
  Box, Button, Divider, Flex, FormControl, FormLabel, Grid, HStack, Icon,
  NumberInput, NumberInputField, NumberInputStepper, NumberIncrementStepper,
  NumberDecrementStepper, Radio, RadioGroup, Switch, Text, VStack,
} from "@chakra-ui/react";
import { FiCalendar, FiFileText, FiMapPin, FiTrendingDown, FiUser } from "react-icons/fi";
import { Globe2, Network, Users } from "lucide-react";
import {
  MemoizedInput as Input,
  MemoizedSelect as Select,
  MemoizedSearchSelect as SearchSelect,
} from "../../../components/memoizedinput/memoizedinput";
import ActionButton from "../../../components/Button";
import { T } from "./theme";

// ─── ReportControls ───────────────────────────────────────────────────────────
// NOTE: the original file had a broken "Destination Breaks" toggle wired to
// `AreaPrefixBreakdown` / `setAreaPrefixBreakdown`, neither of which existed
// anywhere in state — dead/leftover code that would throw if ever triggered.
// It has been removed here; the working "Destination breakdown" toggle
// (tied to `DestinationBreakdown`) covers that need.

const ReportControls = React.memo(({
  activeTab, getDailyReport, setGetDailyReport, isVendorReport, setIsVendorReport,
  selectedAccount, setSelectedAccount,
  DestinationBreakdown, setDestinationBreakdown,
  selectedOwner, setSelectedOwner, ownerOptions,
  selectedCountry, setSelectedCountry, countryOptions, countryLoading,
  countrySearchTerm, setCountrySearchTerm,
  selectedCountryLabel, setSelectedCountryLabel,
  selectedTrunk, setSelectedTrunk,
  trunkOptions,
  accounts, accountsLoading, ownersLoading, isAdmin,
  marginThreshold, setMarginThreshold,
  loading, startDate, endDate, onGenerate, onClearFilters, hasActiveFilters,
}) => {
  const showReportSide   = [0, 1, 3, 6].includes(activeTab);
  const showDailyToggle  = [1, 2, 3, 4, 5].includes(activeTab);
  const showDestinationBreakdown = activeTab === 1;
  const showMarginInput  = activeTab === 2;
  const showTopRow       = showReportSide || showDailyToggle || showDestinationBreakdown || showMarginInput;
  const showFilters      = activeTab !== 6;

  return (
    <Box mb={4} bg={T.card} border="1px solid" borderColor={T.border} borderRadius="16px"
      boxShadow={T.shadow} overflow="hidden">
      <VStack spacing={0} align="stretch">

        {/* ── Report options ── */}
        {showTopRow && (
          <Box p={5} pb={4}>
            <HStack spacing={2} mb={4}>
              <Icon as={FiFileText} color={T.accent} boxSize={4} />
              <Text fontSize="sm" fontWeight={700} color={T.ink}>Report options</Text>
            </HStack>
            <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" }} gap={5} alignItems="end">
              {showReportSide && (
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <FiFileText size={13} />Report side
                  </FormLabel>
                  <RadioGroup
                    value={isVendorReport ? "vendor" : "customer"}
                    onChange={(val) => {
                      setIsVendorReport(val === "vendor");
                      setSelectedOwner("all");
                      setSelectedAccount("all");
                      setSelectedTrunk("all");
                    }}
                  >
                    <HStack spacing={5} h="32px" align="center">
                      <Radio value="customer" size="sm" colorScheme="blue">Customer</Radio>
                      <Radio value="vendor"   size="sm" colorScheme="blue">Vendor</Radio>
                    </HStack>
                  </RadioGroup>
                </FormControl>
              )}

              {showDailyToggle && (
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <FiCalendar size={13} />Daily breakdown
                  </FormLabel>
                  <HStack h="32px" align="center" spacing={3}>
                    <Switch id="daily-toggle" size="sm" colorScheme="blue"
                      isChecked={getDailyReport} onChange={(e) => setGetDailyReport(e.target.checked)} />
                    <FormLabel htmlFor="daily-toggle" mb={0} fontSize="sm" cursor="pointer">
                      Daily report
                    </FormLabel>
                  </HStack>
                </FormControl>
              )}

              {showDestinationBreakdown && (
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <FiMapPin size={13} />Destination breakdown
                  </FormLabel>
                  <HStack h="32px" align="center" spacing={3}>
                    <Switch id="destination-toggle" size="sm" colorScheme="blue"
                      isChecked={DestinationBreakdown} onChange={(e) => setDestinationBreakdown(e.target.checked)} />
                    <FormLabel htmlFor="destination-toggle" mb={0} fontSize="sm" cursor="pointer">
                      Show destination breakdown
                    </FormLabel>
                  </HStack>
                </FormControl>
              )}

              {showMarginInput && (
                <FormControl>
                  <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                    display="flex" alignItems="center" gap={1}>
                    <FiTrendingDown size={13} />Negative margin threshold
                  </FormLabel>
                  <NumberInput
                    value={marginThreshold}
                    onChange={(val) => setMarginThreshold(val)}
                    precision={2} step={0.1} min={-100} max={0}
                    size="sm" maxW="180px" borderRadius="lg"
                  >
                    <NumberInputField h="36px" borderRadius="8px" />
                    <NumberInputStepper>
                      <NumberIncrementStepper />
                      <NumberDecrementStepper />
                    </NumberInputStepper>
                  </NumberInput>
                </FormControl>
              )}
            </Grid>
          </Box>
        )}

        {showTopRow && showFilters && <Divider borderColor={T.border} />}

        {/* ── Filters row ── */}
        {showFilters && (
          <Box p={5} pt={4} pb={4}>
            <HStack spacing={2} mb={4}>
              <Icon as={FiUser} color={T.accent} boxSize={4} />
              <Text fontSize="sm" fontWeight={700} color={T.ink}>Filters</Text>
            </HStack>

            <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" }} gap={5} alignItems="end">
              <FormControl>
                <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                  display="flex" alignItems="center" gap={1}>
                  <Icon as={FiUser} boxSize={3} />Account owner
                </FormLabel>
                <Select
                  size="sm" h="36px" borderRadius="8px"
                  value={selectedOwner}
                  onChange={(e) => { setSelectedOwner(e.target.value); setSelectedAccount("all"); setSelectedTrunk("all"); }}
                  isDisabled={ownersLoading || !isAdmin}
                >
                  {ownerOptions.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
                </Select>
              </FormControl>

              <FormControl>
                <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                  display="flex" alignItems="center" gap={1}>
                  <Icon as={Users} boxSize={3} />
                  {isVendorReport ? "Vendor account" : "Customer account"}
                </FormLabel>
                <SearchSelect
                  name="accountSearch"
                  placeholder={accountsLoading ? "Loading..." : "Search account..."}
                  bg={T.field}
                  data={
                    selectedAccount === "all"
                      ? ""
                      : (() => {
                          const found = accounts.find(
                            (a) => (isVendorReport ? a.vendorCode : a.customerCode) === selectedAccount
                          );
                          if (!found) return "";
                          const roleLabel = found.accountRole === "both" ? "Bilateral" : found.accountRole;
                          return `${found.accountName} (${roleLabel})`;
                        })()
                  }
                  disabled={accountsLoading}
                  revertOnBlur
                  options={[
                    "All accounts",
                    ...accounts.map((account) =>
                      `${account.accountName} (${account.accountRole === "both" ? "Bilateral" : account.accountRole })`
                    ),
                  ]}
                  onSelect={(e) => {
                    const label = e.target.value;
                    if (!label || label === "All accounts") {
                      setSelectedAccount("all");
                      setSelectedTrunk("all");
                      return;
                    }
                    const match = accounts.find((account) =>
                      `${account.accountName} (${account.accountRole === "both" ? "Bilateral" : account.accountRole })` === label
                    );
                    if (match) {
                      setSelectedAccount(isVendorReport ? match.vendorCode : match.customerCode);
                      setSelectedTrunk("all");
                    }
                  }}
                />
              </FormControl>

              <FormControl>
                <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                  display="flex" alignItems="center" gap={1}>
                  <Network size={13} />Trunk
                </FormLabel>
                <Select
                  size="sm" h="36px" borderRadius="8px"
                  value={selectedTrunk}
                  onChange={(e) => setSelectedTrunk(e.target.value)}
                  isDisabled={loading || trunkOptions.length === 0}
                >
                  {trunkOptions.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
                </Select>
              </FormControl>

              <FormControl>
                <FormLabel fontSize="xs" fontWeight="600" color={T.muted} mb={2}
                  display="flex" alignItems="center" gap={1}>
                  <Globe2 size={13} />Country
                </FormLabel>
                <SearchSelect
                  name="countrySearch"
                  placeholder={countryLoading ? "Searching…" : "Type to search country..."}
                  bg={T.field}
                  disabled={loading}
                  revertOnBlur
                  filterLocally={false} /* options already come filtered from the server */
                  data={selectedCountry === "all" ? "" : selectedCountryLabel}
                  options={[
                    "All Countries",
                    ...countryOptions.map((c) =>
                      c.codes?.length ? `${c.label} (${c.codes.join(", ")})` : c.label,
                    ),
                  ]}
                  onChange={(e) => setCountrySearchTerm(e.target.value)}
                  onSelect={(e) => {
                    const label = e.target.value;
                    if (label === "All Countries" || !label) {
                      setSelectedCountry("all");
                      setSelectedCountryLabel("");
                      return;
                    }
                    const match = countryOptions.find((c) => {
                      const formatted = c.codes?.length ? `${c.label} (${c.codes.join(", ")})` : c.label;
                      return formatted === label;
                    });
                    if (match) {
                      setSelectedCountry(match.value);
                      setSelectedCountryLabel(
                        match.codes?.length ? `${match.label} (${match.codes.join(", ")})` : match.label,
                      );
                    }
                  }}
                />
              </FormControl>
            </Grid>
          </Box>
        )}

        {/* ── Actions ── */}
        <Flex px={5} py={4} bg={T.headerBg} borderTop="1px solid" borderColor={T.border}
          justify="flex-end" gap={3} wrap="wrap">
          <Button
            color="red.600" fontWeight={600} border="1px solid" borderColor="red.200"
            size="sm" bg="white" _hover={{ bg: "red.50", borderColor: "red.300" }} borderRadius="8px"
            onClick={onClearFilters}
            isDisabled={!hasActiveFilters}
          >
            Clear filters
          </Button>
          <ActionButton
            leftIcon={<FiFileText />}
            color="blue"
            onClick={onGenerate}
            loading={loading}
            loadingText="Generating..."
            disabled={loading || accountsLoading || !startDate || !endDate}
          >
            Generate Report
          </ActionButton>
        </Flex>
      </VStack>
    </Box>
  );
});
ReportControls.displayName = "ReportControls";

export default ReportControls;