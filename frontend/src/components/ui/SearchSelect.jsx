import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Flex, Icon, IconButton, Input, Spinner, Text } from "@chakra-ui/react";
import { FiChevronDown, FiX } from "react-icons/fi";
import FormField from "./FormField";
import { useAsyncSearch } from "../../hooks/useAsyncSearch";
import { useClickOutside } from "../../hooks/useClickOutside";

/**
 * Searchable single select with two modes. Value/options are objects: { value, label, ...extra }.
 *
 * LOCAL  - options already loaded, filtered in the browser:
 *   <SearchSelect label="Account" options={opts} value={sel} onChange={setSel} />
 *
 * API    - typing calls the server (debounced, stale responses ignored):
 *   <SearchSelect
 *     label="Account"
 *     value={sel}
 *     onChange={setSel}                       // option | null
 *     loadOptions={async (term) => toOptions(await fetchAccounts({ search: term }), "id", "accountName")}
 *     minChars={0}                            // 0 = loads a default list when opened
 *   />
 *
 * Keyboard: ArrowUp/Down, Enter, Escape, Tab. Clear (X) calls onChange(null).
 */
const SearchSelect = ({
  label,
  error,
  helperText,
  isRequired,
  isDisabled,
  value = null,
  onChange,
  options,
  loadOptions,
  minChars = 0,
  debounceMs = 400,
  placeholder = "Search…",
  isClearable = true,
  noOptionsText = "No results found",
  renderOption,
  maxMenuHeight = "240px",
  fieldProps,
}) => {
  const isAsync = typeof loadOptions === "function";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef(null);
  const itemRefs = useRef([]);

  const close = useCallback(() => {
    setOpen(false);
    setTyping(false);
    setQuery("");
    setActive(-1);
  }, []);
  useClickOutside(wrapRef, close, open);

  const remote = useAsyncSearch(loadOptions, query, {
    enabled: isAsync && open,
    minChars,
    delay: debounceMs,
  });

  const localItems = useMemo(() => {
    if (isAsync) return [];
    const list = options || [];
    const term = query.trim().toLowerCase();
    return term ? list.filter((o) => String(o.label).toLowerCase().includes(term)) : list;
  }, [isAsync, options, query]);

  const items = isAsync ? remote.options : localItems;
  const loading = isAsync && open && remote.loading;
  const needsMoreChars = isAsync && query.trim().length < minChars;

  useEffect(() => setActive(-1), [query, open]);

  useEffect(() => {
    if (active >= 0) itemRefs.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const select = (opt) => {
    onChange?.(opt);
    close();
  };

  const clear = (e) => {
    e.stopPropagation();
    onChange?.(null);
    setQuery("");
    setTyping(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!items.length) return undefined;
      const step = e.key === "ArrowDown" ? 1 : -1;
      return setActive((p) => (p + step + items.length) % items.length);
    }
    if (e.key === "Enter" && open) {
      const target = active >= 0 ? items[active] : typing && items.length === 1 ? items[0] : null;
      if (target) {
        e.preventDefault();
        select(target);
      }
    }
    if (e.key === "Escape" || e.key === "Tab") close();
    return undefined;
  };

  const showClear = isClearable && value && !isDisabled;

  return (
    <FormField label={label} error={error} helperText={helperText} isRequired={isRequired} isDisabled={isDisabled} {...fieldProps}>
      <Box ref={wrapRef} position="relative" w="full">
        <Input
          bg="white"
          pr={showClear ? "64px" : "40px"}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          placeholder={placeholder}
          value={typing ? query : value?.label ?? ""}
          isDisabled={isDisabled}
          onFocus={(e) => {
            setOpen(true);
            e.target.select(); // typing replaces the selected label
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setTyping(true);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />

        <Flex position="absolute" top={0} bottom={0} right={2} align="center" gap={1} pointerEvents="none">
          {loading && <Spinner size="xs" color="blue.500" />}
          {showClear && (
            <IconButton
              aria-label="Clear selection"
              icon={<FiX />}
              size="xs"
              variant="ghost"
              pointerEvents="auto"
              onMouseDown={(e) => e.preventDefault()}
              onClick={clear}
            />
          )}
          <Icon as={FiChevronDown} color="gray.400" />
        </Flex>

        {open && !isDisabled && (
          <Box
            role="listbox"
            position="absolute"
            top="calc(100% + 4px)"
            left={0}
            right={0}
            zIndex="dropdown"
            bg="white"
            border="1px solid"
            borderColor="gray.200"
            borderRadius="8px"
            boxShadow="lg"
            maxH={maxMenuHeight}
            overflowY="auto"
            py={1}
          >
            {needsMoreChars ? (
              <Text textStyle="caption" px={3} py={2}>Type at least {minChars} characters</Text>
            ) : remote.error && isAsync ? (
              <Text textStyle="caption" color="red.500" px={3} py={2}>Could not load results</Text>
            ) : items.length === 0 ? (
              <Text textStyle="caption" px={3} py={2}>{loading ? "Searching…" : noOptionsText}</Text>
            ) : (
              items.map((opt, i) => {
                const selected = value && opt.value === value.value;
                return (
                  <Box
                    key={`${opt.value}-${i}`}
                    ref={(el) => (itemRefs.current[i] = el)}
                    role="option"
                    aria-selected={Boolean(selected)}
                    px={3}
                    py={2}
                    fontSize="13px"
                    cursor="pointer"
                    fontWeight={selected ? 600 : 500}
                    color={selected ? "blue.600" : "gray.700"}
                    bg={i === active ? "blue.50" : "transparent"}
                    _hover={{ bg: "blue.50" }}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()} // keep input focus
                    onClick={() => select(opt)}
                  >
                    {renderOption ? renderOption(opt) : opt.label}
                  </Box>
                );
              })
            )}
          </Box>
        )}
      </Box>
    </FormField>
  );
};

export default SearchSelect;
