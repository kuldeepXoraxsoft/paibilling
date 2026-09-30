import React, { forwardRef } from "react";
import { MemoizedInput as Input } from "../../../components/memoizedinput/memoizedinput";

// Custom input so react-datepicker renders our app's styled Input instead
// of a bare <input>.
const DatePickerInput = forwardRef(({ value, onClick, size, w }, ref) => (
  <Input
    ref={ref}
    value={value}
    onClick={onClick}
    onChange={() => {}}
    size={size}
    w={w}
    readOnly
    cursor="pointer"
  />
));
DatePickerInput.displayName = "DatePickerInput";

export default DatePickerInput;