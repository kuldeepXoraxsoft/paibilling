import React from "react";
import { FormControl, FormErrorMessage, FormHelperText, FormLabel } from "@chakra-ui/react";

// Label + control + error/helper. Every input component below is wrapped in this,
// so label size, spacing and error style are identical everywhere.
const FormField = ({ label, isRequired, isDisabled, error, helperText, children, ...rest }) => (
  <FormControl isRequired={isRequired} isDisabled={isDisabled} isInvalid={Boolean(error)} {...rest}>
    {label && (
      <FormLabel textStyle="label" mb={1} mr={0}>
        {label}
      </FormLabel>
    )}
    {children}
    {error ? (
      <FormErrorMessage fontSize="xs">{error}</FormErrorMessage>
    ) : helperText ? (
      <FormHelperText fontSize="xs" mt={1}>{helperText}</FormHelperText>
    ) : null}
  </FormControl>
);

export default FormField;
