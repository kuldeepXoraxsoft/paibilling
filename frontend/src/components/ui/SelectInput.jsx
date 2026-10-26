import React, { forwardRef } from "react";
import { Select } from "@chakra-ui/react";
import FormField from "./FormField";

/**
 * <SelectInput label="Status" value={v} onChange={(e) => ...}
 *   options={[{ value: "all", label: "All Statuses" }, ...]} />
 * Pass `children` instead of `options` for custom <option>/<optgroup>.
 */
const SelectInput = forwardRef(
  (
    { label, error, helperText, isRequired, isDisabled, options, placeholder, children, fieldProps, ...selectProps },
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
      <Select ref={ref} bg="white" placeholder={placeholder} {...selectProps}>
        {options
          ? options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))
          : children}
      </Select>
    </FormField>
  ),
);
SelectInput.displayName = "SelectInput";

export default SelectInput;
