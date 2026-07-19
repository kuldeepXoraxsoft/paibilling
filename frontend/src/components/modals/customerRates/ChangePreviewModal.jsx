import React from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  VStack,
  SimpleGrid,
  Box,
  Text,
  Badge,
  Divider,
  FormControl,
  FormLabel,
  Checkbox,
  Input,
  Button,
  useColorModeValue,
} from "@chakra-ui/react";
import { FiSave } from "react-icons/fi";
import { MemoizedSelect as Select } from "../../memoizedinput/memoizedinput";

/**
 * Review & apply modal shown after a file is parsed client-side.
 *
 * Props:
 *  - isOpen, onClose
 *  - changeTracking: { added, updated, removed } — CLIENT-SIDE ESTIMATE only
 *    (destination/rate fields), billing cycle is always recalculated server-side.
 *  - changeAction, onChangeActionChange: 'replace-all' | 'update-changed'
 *  - notifyOnUpload, onNotifyToggle: whether to email the rates diff after applying
 *  - effectiveDate, onEffectiveDateChange: version-level effective date, only
 *    used on a fresh upload (i.e. when there's no currentRateId yet — see
 *    handleApplyChanges). Ignored for "update-changed"/"replace-all" on an
 *    already-existing version, since that goes through updateCustomerRates,
 *    which never touches effectiveDate — it's set once at upload and carried
 *    forward through edits/reverts.
 *  - onApply, loading
 */
const ChangePreviewModal = ({
  currentRateId,
  isOpen,
  onClose,
  changeTracking,
  changeAction,
  onChangeActionChange,
  notifyOnUpload,
  onNotifyToggle,
  effectiveDate,
  onEffectiveDateChange,
  onApply,
  loading,
}) => {
  const borderColor = useColorModeValue("gray.200", "gray.700");

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" isCentered>
      <ModalOverlay backdropFilter="blur(1px)" />
      <ModalContent borderRadius="xl" overflow="hidden">
        <ModalHeader
          bg={"blue.500"}
          fontSize="md"
          color={"white"}
        >
          Review & Apply Changes
        </ModalHeader>
        <ModalCloseButton color={"white"} />
        <ModalBody py={5}>
          <VStack spacing={5} align="stretch">
            {changeTracking && (
              <SimpleGrid columns={3} spacing={4}>
                <Box
                  p={2}
                  borderRadius="lg"
                  textAlign="center"
                >
                  <Text fontSize="2xl" fontWeight="700" color="green.500" >
                    {changeTracking.added?.length ?? 0}
                  </Text>
                  <Badge colorScheme="green" mt={1} borderRadius="12px" px={"8px"} py={"1px"} fontSize="xs">
                    Added
                  </Badge>
                  
                </Box>
                <Box
                  p={2}
                  borderRadius="lg"
                  textAlign="center"
                >
                  <Text fontSize="2xl" fontWeight="700" color="yellow.500" >
                    {changeTracking.updated?.length ?? 0}
                  </Text>
                  <Badge colorScheme="yellow" mt={1} borderRadius="12px" px={"8px"} py={"1px"} fontSize="xs">
                    Updated
                  </Badge>
                </Box>
                <Box
                  p={2}
                  borderRadius="lg"
                  textAlign="center"
                >
                  <Text fontSize="2xl" fontWeight="700" color="red.500" >
                    {changeTracking.removed?.length ?? 0}
                  </Text>
                  <Badge colorScheme="red" mt={1} borderRadius="12px" px={"8px"} py={"1px"} fontSize="xs">
                    Removed
                  </Badge>
                </Box>
              </SimpleGrid>
            )}
            <Divider />
            <Box
                border="1px solid"
                borderColor={borderColor}
                borderRadius="lg"
                p={4}
            >
                <Text
                    fontWeight="700"
                    mb={3}
                >
                    Upload Summary
                </Text>

                <VStack
                    align="start"
                    spacing={2}
                >
                    <Text fontSize="sm">
                        New Destinations :
                        {" "}
                        <b>{changeTracking?.added?.length || 0}</b>
                    </Text>

                    <Text fontSize="sm">
                        Updated Destinations :
                        {" "}
                        <b>{changeTracking?.updated?.length || 0}</b>
                    </Text>

                    <Text fontSize="sm">
                        Removed Destinations :
                        {" "}
                        <b>{changeTracking?.removed?.length || 0}</b>
                    </Text>

                    <Text fontSize="sm">
                        Total Changes :
                        {" "}
                        <b>
                            {(changeTracking?.added?.length || 0)
                            +
                            (changeTracking?.updated?.length || 0)
                            +
                            (changeTracking?.removed?.length || 0)}
                        </b>
                    </Text>

                </VStack>

            </Box>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="600" color="gray.500" mb={2}>
                Apply Strategy
              </FormLabel>
              <Select
                size="sm"
                value={changeAction}
                onChange={(e) => onChangeActionChange(e.target.value)}
                borderRadius="md"
              >
                <option value="replace-all">
                  Replace All — Remove existing rates and load new
                </option>
                <option value="update-changed">
                  Update Changed — Keep unchanged rows, update rest
                </option>
              </Select>
              <Text fontSize="xs" color="gray.500" mt={1}>
               {
                changeAction === "replace-all"
                ?
                "Entire existing rate sheet will be replaced by the uploaded sheet."
                :
                "Only changed destinations will be updated. Existing unchanged destinations will remain."
                }
              </Text>
            </FormControl>

           {!currentRateId && (

            <FormControl>

                <FormLabel
                    fontSize="sm"
                    fontWeight="600"
                >
                    Effective Date
                </FormLabel>

                <Input
                    size="sm"
                    type="date"
                    value={
                        effectiveDate
                            ? new Date(effectiveDate)
                                  .toISOString()
                                  .split("T")[0]
                            : ""
                    }
                    onChange={(e) => {

                        const millis = e.target.value
                            ? new Date(e.target.value).getTime()
                            : null;

                        onEffectiveDateChange(millis);

                    }}
                />

            </FormControl>

            )}

            <FormControl>
              <Checkbox
                isChecked={notifyOnUpload}
                onChange={(e) => onNotifyToggle(e.target.checked)}
              >
                <Text fontSize="sm">
                  Send notification email after upload completes.
                </Text>
              </Checkbox>
            </FormControl>
          </VStack>
        </ModalBody>
        {
          changeTracking &&
          (
          (changeTracking.added?.length || 0)
          +
          (changeTracking.updated?.length || 0)
          +
          (changeTracking.removed?.length || 0)
          ===0
          )
          &&

          <Box
              p={3}
              bg="yellow.50"
              borderRadius="md"
              border="1px solid"
              borderColor="yellow.300"
          >
              <Text
                  fontSize="sm"
                  color="yellow.700"
              >
                  Uploaded file does not contain any changes compared to the current active rate sheet.
              </Text>
          </Box>
          }
        <ModalFooter borderTop="1px solid" borderColor={borderColor} gap={3}>
          <Button size={"sm"} variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            isDisabled={
                !changeTracking ||
                (
                    (changeTracking.added?.length || 0)
                    +
                    (changeTracking.updated?.length || 0)
                    +
                    (changeTracking.removed?.length || 0)
                ) === 0
            }
            size={"sm"}
            colorScheme="blue"
            leftIcon={<FiSave />}
            onClick={onApply}
            isLoading={loading}
            loadingText="Applying..."
            fontWeight="600"
          >
            Apply Changes
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default ChangePreviewModal;