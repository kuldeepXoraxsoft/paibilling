import React, { forwardRef } from "react";
import { Input, InputGroup, InputLeftElement, InputRightElement } from "@chakra-ui/react";
import FormField from "./FormField";

/**
 * <TextInput label="Email" type="email" value={v} onChange={(e) => ...} error={errors.email} />
 * leftIcon / rightElement take any node (an icon, a spinner, a button).
 * `fieldProps` goes to the wrapper (e.g. { w: "300px", flex: 1 }).
 */
const TextInput = forwardRef(
  (
    { label, error, helperText, isRequired, isDisabled, leftIcon, rightElement, fieldProps, ...inputProps },
    ref,
  ) => (
    <FormField
      label={label}
      error={error}
      helperText={helperText}
      isRequired={isRequired}
      isDisabled={isDisabled}
      {...fieldProps}
    >
      <InputGroup>
        {leftIcon && (
          <InputLeftElement pointerEvents="none" h="full" color="gray.400">
            {leftIcon}
          </InputLeftElement>
        )}
        <Input ref={ref} bg="white" pl={leftIcon ? 9 : undefined} pr={rightElement ? 9 : undefined} {...inputProps} />
        {rightElement && <InputRightElement h="full">{rightElement}</InputRightElement>}
      </InputGroup>
    </FormField>
  ),
);
TextInput.displayName = "TextInput";

export default TextInput;
