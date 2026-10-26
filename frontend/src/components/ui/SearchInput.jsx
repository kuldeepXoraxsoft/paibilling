import React, { useEffect, useRef, useState } from "react";
import { IconButton, Input, InputGroup, InputLeftElement, InputRightElement } from "@chakra-ui/react";
import { FiSearch, FiX } from "react-icons/fi";
import { useDebounce } from "../../hooks/useDebounce";

/**
 * Debounced text search for table filters. The user types freely; the parent is
 * called once typing pauses (`delay`) with the trimmed string.
 *
 *   <SearchInput placeholder="Search invoice / vendor" onSearch={table.setSearch} />
 *
 * Optional `value` = the committed search string. When the parent resets it
 * (e.g. "Clear filters" -> ""), the box empties too.
 * Enter commits immediately, the X button clears immediately.
 */
const SearchInput = ({ value, onSearch, delay = 400, placeholder = "Search…", w = { base: "100%", md: "300px" }, ...inputProps }) => {
  const [text, setText] = useState(value ?? "");
  const debounced = useDebounce(text, delay);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  const isFirst = useRef(true);

  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    onSearchRef.current?.(debounced.trim());
  }, [debounced]);

  useEffect(() => {
    if (value !== undefined && value !== text.trim()) setText(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const clear = () => {
    setText("");
    onSearchRef.current?.("");
  };

  return (
    <InputGroup w={w} flexShrink={0}>
      <InputLeftElement pointerEvents="none" h="full" color="gray.400">
        <FiSearch />
      </InputLeftElement>
      <Input
        bg="white"
        pl={9}
        pr={text ? 9 : undefined}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSearchRef.current?.(text.trim());
          if (e.key === "Escape" && text) clear();
        }}
        {...inputProps}
      />
      {text && (
        <InputRightElement h="full">
          <IconButton aria-label="Clear search" icon={<FiX />} size="xs" variant="ghost" onClick={clear} />
        </InputRightElement>
      )}
    </InputGroup>
  );
};

export default SearchInput;
