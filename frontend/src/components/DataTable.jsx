import React, { useState, useMemo } from 'react';
import {
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Box,
  Flex,
  Text,
  IconButton,
  Badge,
  Tooltip,
  useColorModeValue,
  HStack,
  VStack,
  Spinner,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  MenuDivider,
  Portal,
} from '@chakra-ui/react';
import { FiEdit2, FiTrash2, FiEye, FiInbox, FiMoreVertical, FiArrowUp, FiArrowDown, FiX } from 'react-icons/fi';
import TablePagination from './TablePagination';

/**
 * Column options (all optional except key/header):
 *  - width / minWidth / maxWidth : sizing. Content stays on ONE line by default.
 *  - wrap: true                  : allow this column's content to wrap to multiple lines.
 *  - isNumeric, align, tooltip, render, type ('badge' | 'date' | 'currency' | 'duration' | 'textWithLabel')
 */
const DataTable = ({
  columns,
  data,
  onEdit,
  onDelete,
  onView,
  rowActions,
  getRowBg,
  actions = true,
  compact = false,
  striped = false,
  height = 'calc(100vh - 400px)',
  serverPagination = false,
  page,
  pageSize: externalPageSize,
  total,
  onPageChange,
  onPageSizeChange,
  isPaginationDisabled = false,
  isLoading = false,
  emptyMessage = 'No results found',
  emptyHint = 'Try adjusting your filters or search',
  serverSorting = false,   // true = parent does the sorting
  onSortChange,            // (key, direction) => void   direction: 'asc' | 'desc' | null
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSizeLocal, setPageSizeLocal] = useState(10);
  const [sort, setSort] = useState({ key: null, direction: null });

  // ── Tokens ────────────────────────────────────────────────────────────────
  const shellBorder   = useColorModeValue('#E6E8F0', '#232B42');
  const shellShadow   = useColorModeValue(
    '0 1px 2px rgba(15,23,42,0.04), 0 10px 28px -16px rgba(15,23,42,0.12)',
    '0 1px 2px rgba(0,0,0,0.4)',
  );
  const tableBg       = useColorModeValue('#FFFFFF', '#121829');
  const headerBg      = useColorModeValue('#F3F5F9', '#171E33');
  const headerColor   = useColorModeValue('#475569', '#A8B3C7');
  const headerBorder  = useColorModeValue('#E1E5EE', '#2A3350');
  const rowBorder     = useColorModeValue('#EEF0F5', '#1E2640');
  const stripedBg     = useColorModeValue('#FAFBFD', '#0F1526');
  const rowHoverBg    = useColorModeValue('#EEF4FF', '#1A2440');
  const mutedText     = useColorModeValue('#64748B', '#94A3B8');
  const emptyIconBg   = useColorModeValue('#F3F5F9', '#171E33');
  const thumb         = useColorModeValue('#CBD2E0', '#33405F');

  const showActionsColumn =
    actions !== false &&
    rowActions !== false &&
    (typeof rowActions === 'function' || onEdit || onDelete || onView);

  const activePage     = serverPagination ? (Number(page)             || 1)  : currentPage;
  const activePageSize = serverPagination ? (Number(externalPageSize) || 10) : pageSizeLocal;
  const totalItems     = serverPagination ? (Number(total)            || 0)  : data.length;
  const totalPages     = Math.max(1, Math.ceil(totalItems / activePageSize));
  const startIndex     = (activePage - 1) * activePageSize;
  const toComparable = (value, column) => {
  if (value == null || value === '' || value === 'N/A') return null;
  if (column.type === 'date') {
    const d = isNaN(value) ? new Date(value) : new Date(parseInt(value));
    return isNaN(d.getTime()) ? null : d.getTime();
  }
  if (typeof value === 'number') return value;
  if (column.isNumeric || column.type === 'currency' || column.type === 'duration') {
    const n = parseFloat(value);
    return isNaN(n) ? null : n;
  }
  return String(value);
};

const sortedData = useMemo(() => {
  if (serverSorting || !sort.key || !sort.direction) return data;
  const column = columns.find((c) => c.key === sort.key);
  if (!column) return data;

  const dir = sort.direction === 'asc' ? 1 : -1;
  return [...data].sort((a, b) => {
    const av = toComparable(column.sortValue ? column.sortValue(a) : a[column.key], column);
    const bv = toComparable(column.sortValue ? column.sortValue(b) : b[column.key], column);

    if (av === null && bv === null) return 0;
    if (av === null) return 1;      // empty values always last
    if (bv === null) return -1;

    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' }) * dir;
  });
}, [data, columns, sort, serverSorting]);

const handleSort = (key, direction) => {
  setSort({ key, direction });
  if (serverPagination) onPageChange?.(1);
  else setCurrentPage(1);
  onSortChange?.(direction ? key : null, direction);
};
  const paginatedData  = serverPagination
    ? data
    : data.slice(startIndex, startIndex + activePageSize);

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages) return;
    if (serverPagination) {
      onPageChange?.(newPage);
    } else {
      setCurrentPage(newPage);
    }
  };

  const renderCell = (item, column) => {
    if (column.render) return column.render(item[column.key], item);

    const raw = item[column.key];

    if (column.type === 'badge') {
      const colorScheme = column.colorMap?.[raw] || 'gray';
      return (
        <Badge colorScheme={colorScheme} variant="subtle" fontSize="11px" px={2} py="2px"
          borderRadius="full" textTransform="none" fontWeight={600}>
          {raw}
        </Badge>
      );
    }

    if (column.type === 'date') {
      const date = !raw || raw === 'N/A'
        ? null
        : (isNaN(raw) ? new Date(raw) : new Date(parseInt(raw)));
      if (!date || isNaN(date.getTime())) {
        return <Text fontSize="sm" color={mutedText}>N/A</Text>;
      }
      return (
        <VStack align="start" spacing={0}>
          <Text fontSize="sm" fontWeight="medium">{date.toLocaleDateString()}</Text>
          <Text fontSize="xs" color={mutedText}>
            {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </VStack>
      );
    }

    if (column.type === 'currency') {
      return <Text fontWeight="medium">${parseFloat(raw).toFixed(4)}</Text>;
    }

    if (column.type === 'duration') {
      if (raw < 60) return `${raw}s`;
      return `${Math.floor(raw / 60)}m ${raw % 60}s`;
    }

    if (column.type === 'textWithLabel') {
      return (
        <VStack align="start" spacing={0}>
          <Text fontSize="xs" color={mutedText}>{column.label}</Text>
          <Text fontSize="sm" fontWeight="medium" noOfLines={1}>{raw}</Text>
        </VStack>
      );
    }

    return (
      <Text fontSize="sm" noOfLines={column.wrap ? undefined : 1} title={raw != null ? String(raw) : undefined}>
        {raw}
      </Text>
    );
  };

  const getColumnWidth = (column) =>
    column.width || column.maxWidth || column.minWidth || undefined;

  const colSpan = columns.length + (showActionsColumn ? 1 : 0);

  return (
    <Box
      className="app-table-shell"
      border="1px solid"
      borderRadius="16px"
      borderColor={shellBorder}
      bg={tableBg}
      width="100%"
      boxShadow={shellShadow}
      overflow="hidden"
    >
      <Box
        overflowY="auto"
        overflowX="auto"
        height={height}
        position="relative"
        sx={{
          '&::-webkit-scrollbar': { width: '8px', height: '8px' },
          '&::-webkit-scrollbar-thumb': { background: thumb, borderRadius: '8px' },
          '&::-webkit-scrollbar-track': { background: 'transparent' },
        }}
      >
        <Table
          className="app-table"
          variant="simple"
          size={compact ? 'xs' : 'sm'}
          width="max-content"
          minWidth="100%"
          sx={{
            borderCollapse: 'separate',
            borderSpacing: 0,
            th: {
              py: compact ? 2 : 3,
              px: 4,
              fontWeight: 600,
              fontSize: '12px',
              textTransform: 'none',
              letterSpacing: '0.01em',
              color: headerColor,
              bg: headerBg,
              borderBottom: '1px solid',
              borderColor: headerBorder,
              whiteSpace: 'nowrap',          // headers never wrap
              position: 'sticky',
              top: 0,
              zIndex: 2,
            },
            td: {
              py: compact ? 2 : 2.5,
              px: 4,
              fontSize: 'sm',
              borderBottom: '1px solid',
              borderColor: rowBorder,
              whiteSpace: 'nowrap',          // cells stay on one line → no extra row height
              verticalAlign: 'middle',
            },
            'td[data-is-numeric=true]': {
              fontVariantNumeric: 'tabular-nums',
            },
            'tbody tr:last-of-type td': { borderBottom: 'none' },
          }}
        >
          <Thead>
            <Tr>
              {columns.map((column) => (
                <Th
                  className="app-table-header-cell"
                  key={column.key}
                  width={getColumnWidth(column)}
                  minWidth={column.minWidth || column.width || column.maxWidth || 'auto'}
                  maxWidth={column.maxWidth || column.width || undefined}
                  isNumeric={column.isNumeric}
                  textAlign={column.align}
                >
                 <Flex align="center" justify={column.isNumeric ? 'flex-end' : 'flex-start'}>
  {column.header}

  {column.tooltip && (
    <Tooltip borderRadius="8px" hasArrow label={column.tooltip}>
      <Box as="span" ml={1} fontSize="xs" opacity={0.6} cursor="help">ⓘ</Box>
    </Tooltip>
  )}

  {column.sortable && (
    <>
      {/* small indicator of the active sort */}
      {sort.key === column.key && sort.direction && (
        <Box as="span" ml={1.5} color="blue.500" display="inline-flex">
          {sort.direction === 'asc' ? <FiArrowUp size={12} /> : <FiArrowDown size={12} />}
        </Box>
      )}

      <Menu isLazy placement="bottom-end">
        <MenuButton
          as={IconButton}
          aria-label={`Sort ${column.header}`}
          icon={<FiMoreVertical />}
          size="xs"
          variant="ghost"
          ml={1}
          minW="22px"
          h="22px"
          borderRadius="6px"
        />
        {/* Portal is required: the table container has overflow, which would clip the menu */}
        <Portal>
          <MenuList minW="160px" fontSize="sm" zIndex={20}>
            <MenuItem
              icon={<FiArrowUp />}
              onClick={() => handleSort(column.key, 'asc')}
              fontWeight={sort.key === column.key && sort.direction === 'asc' ? 600 : 400}
              color={"green.500"}
            >
              Sort Ascending
            </MenuItem>
            <MenuItem
              icon={<FiArrowDown />}
              color={"red.500"}
              onClick={() => handleSort(column.key, 'desc')}
              fontWeight={sort.key === column.key && sort.direction === 'desc' ? 600 : 400}
            >
              Sort Descending
            </MenuItem>
            {sort.key === column.key && sort.direction && (
              <>
                <MenuDivider />
                <MenuItem color={"gray.700"} icon={<FiX />} onClick={() => handleSort(null, null)}>
                  Clear Sort
                </MenuItem>
              </>
            )}
          </MenuList>
        </Portal>
      </Menu>
    </>
  )}
</Flex>
                </Th>
              ))}

              {showActionsColumn && (
                <Th
                  className="app-table-header-cell"
                  w="1%"
                  textAlign="center"
                  position="sticky"
                  right={0}
                  zIndex={3}
                >
                  Actions
                </Th>
              )}
            </Tr>
          </Thead>

          <Tbody>
            {isLoading ? (
              <Tr>
                <Td colSpan={colSpan} border="none !important">
                  <Flex
                    justify="center" align="center" direction="column" gap={3}
                    minH="260px" position="sticky" left={0} right={0}
                  >
                    <Spinner size="lg" color="blue.500" thickness="3px" speed="0.7s" />
                    <Text color={mutedText} fontSize="sm" fontWeight="medium">Loading data…</Text>
                  </Flex>
                </Td>
              </Tr>
            ) : paginatedData.length === 0 ? (
              <Tr>
                <Td colSpan={colSpan} border="none !important">
                  <Flex
                    justify="center" align="center" direction="column" gap={3}
                    minH="260px" position="sticky" left={0} right={0}
                  >
                    <Flex boxSize="52px" borderRadius="full" bg={emptyIconBg} color={mutedText}
                      align="center" justify="center">
                      <FiInbox size={22} />
                    </Flex>
                    <Box textAlign="center" maxW="360px" whiteSpace="normal">
                      <Text fontWeight={600} fontSize="sm">{emptyMessage}</Text>
                      {emptyHint && <Text color={mutedText} fontSize="xs" mt={1}>{emptyHint}</Text>}
                    </Box>
                  </Flex>
                </Td>
              </Tr>
            ) : (
              paginatedData.map((item, index) => {
                const rowBgColor = getRowBg
                  ? getRowBg(item)
                  : striped && index % 2 === 1
                  ? stripedBg
                  : 'transparent';

                const rowKey = item.id != null ? String(item.id) : `row-${index}`;

                return (
                  <Tr
                    className="app-table-row"
                    key={rowKey}
                    role="group"
                    _hover={{ bg: rowHoverBg }}
                    transition="background 0.12s ease"
                    bg={rowBgColor}
                  >
                    {columns.map((column) => {
                      const constrained = !!(column.maxWidth || column.width);
                      return (
                        <Td
                          className="app-table-cell"
                          key={`${rowKey}-${column.key}`}
                          minWidth={column.minWidth || 'auto'}
                          isNumeric={column.isNumeric}
                          textAlign={column.align}
                          whiteSpace={column.wrap ? 'normal' : 'nowrap'}
                        >
                          <Box
                            width={getColumnWidth(column)}
                            maxWidth={column.maxWidth || column.width || undefined}
                            overflow={constrained ? 'hidden' : 'visible'}
                            textOverflow={constrained ? 'ellipsis' : 'clip'}
                            whiteSpace={column.wrap ? 'normal' : 'nowrap'}
                          >
                            {renderCell(item, column)}
                          </Box>
                        </Td>
                      );
                    })}

                    {showActionsColumn && (
                      <Td
                        className="app-table-cell"
                        position="sticky"
                        right={0}
                        bg={rowBgColor === 'transparent' ? tableBg : rowBgColor}
                        _groupHover={{ bg: rowHoverBg }}
                        textAlign="center"
                      >
                        <HStack justify="center" spacing={0.5}>
                          {typeof rowActions === 'function' && rowActions(item)}

                          {onView && (
                            <Tooltip label="View" hasArrow borderRadius="6px">
                              <IconButton size="sm" variant="ghost" borderRadius="8px"
                                icon={<FiEye />} onClick={() => onView(item)} aria-label="View" />
                            </Tooltip>
                          )}
                          {onEdit && (
                            <Tooltip label="Edit" hasArrow borderRadius="6px">
                              <IconButton size="sm" variant="ghost" borderRadius="8px" colorScheme="blue"
                                icon={<FiEdit2 />} onClick={() => onEdit(item)} aria-label="Edit" />
                            </Tooltip>
                          )}
                          {onDelete && (
                            <Tooltip label="Delete" hasArrow borderRadius="6px">
                              <IconButton size="sm" variant="ghost" borderRadius="8px" colorScheme="red"
                                icon={<FiTrash2 />} onClick={() => onDelete(item)} aria-label="Delete" />
                            </Tooltip>
                          )}
                        </HStack>
                      </Td>
                    )}
                  </Tr>
                );
              })
            )}
          </Tbody>
        </Table>
      </Box>

      <TablePagination
        page={activePage}
        pageSize={activePageSize}
        total={totalItems}
        onPageChange={handlePageChange}
        onPageSizeChange={(size) => {
          if (serverPagination) {
            onPageSizeChange?.(size);
          } else {
            setPageSizeLocal(size);
            setCurrentPage(1);
          }
        }}
        isDisabled={isPaginationDisabled}
      />
    </Box>
  );
};

export default DataTable;